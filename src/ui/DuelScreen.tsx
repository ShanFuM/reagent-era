import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { CHEMISTS, CHEMIST_IDS } from '../pvp/chemists';
import type { ChemistId } from '../pvp/chemists';
import { roomFromHash, useDuel } from '../pvp/client';
import type { ClientAction, RoomView, SeatView } from '../pvp/protocol';
import { MAX_HP, MAX_ROUNDS, otherSeat } from '../pvp/rules';
import type { Attack } from '../pvp/rules';
import { REACTIONS, substance } from '../engine/data';
import type { Reaction } from '../engine/data';
import { conditionText, equationOperator, equationText, productMark } from '../engine/equation';
import { formatFormula } from '../engine/formula.js';
import { playAttackSound, setMusicFocus, setMusicScene, sfx } from '../audio/sound';
import { reactionCombatLook } from './CombatEffect';
import { CombatFlight } from './CombatFlight';
import ReactionConditions from './ReactionConditions';
import SoundButton from './SoundButton';
import portraitAtlas from '../assets/chemists/chemist-atlas.webp';
import './duel.css';

let portraitPreload: HTMLImageElement | undefined;
export function warmPortraits() {
  if (portraitPreload || typeof Image === 'undefined') return;
  portraitPreload = new Image();
  portraitPreload.decoding = 'async';
  portraitPreload.src = portraitAtlas;
  void portraitPreload.decode().catch(() => { portraitPreload = undefined; });
}

const labels = { balanced: '配平正确', wrong: '配平有误', skipped: '基础伤害', passed: '本回合未出招' };
const COUNTER_DELAY = 510;
const tint = (id: ChemistId) => ({ '--chemist-tint': CHEMISTS[id].tint }) as CSSProperties;

function Portrait({ id }: { id: ChemistId }) {
  return <div className={`duel-portrait portrait-${id}`} style={tint(id)} aria-hidden="true">
    <span>{CHEMISTS[id].mark}</span>
  </div>;
}

function Countdown({ deadline, offset }: { deadline: number; offset: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 150);
    return () => window.clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.ceil((deadline - now - offset) / 1000));
  return <span className={seconds <= 5 ? 'duel-countdown urgent' : 'duel-countdown'}>{seconds}s</span>;
}

function Balance({ reaction, enabled, deadline, offset, onLock, onBack }: {
  reaction: Reaction; enabled: boolean; deadline: number; offset: number;
  onLock: (values: number[] | null) => void; onBack: () => void;
}) {
  const terms = [...reaction.reactants, ...reaction.products];
  const [values, setValues] = useState(() => terms.map(() => 1));
  const left = reaction.reactants.length;
  const bump = (index: number, amount: number) => setValues((prev) =>
    prev.map((value, i) => i === index ? Math.max(1, Math.min(30, value + amount)) : value));
  return <div className="duel-overlay">
    <section className="duel-dialog" aria-label="限时配平">
      <div className="duel-dialog-heading"><h2>限时配平</h2><Countdown deadline={deadline} offset={offset} /></div>
      <p>{reaction.type} · {conditionText(reaction)} · 将系数调为最简整数比</p>
      <div className="duel-equation">
        {terms.map(([id], i) => <div className="duel-term" key={`${i}-${id}`}>
          {i > 0 && <strong>{i === left ? equationOperator(reaction) : '+'}</strong>}
          <div className="duel-coefficient">
            <SoundButton sound="decrease" disabled={!enabled || values[i] === 1} onClick={() => bump(i, -1)}
              aria-label={`降低第 ${i + 1} 项系数`}>−</SoundButton>
            <b>{values[i]}</b>
            <SoundButton sound="increase" disabled={!enabled || values[i] === 30} onClick={() => bump(i, 1)}
              aria-label={`提高第 ${i + 1} 项系数`}>+</SoundButton>
          </div>
          <span>{formatFormula(id)}{i >= left && productMark(reaction, id)}</span>
        </div>)}
      </div>
      <p>现象 · {reaction.phenomenon}</p>
      <ReactionConditions reaction={reaction} />
      <div className="duel-actions">
        <SoundButton sound="back" className="btn-ghost" disabled={!enabled} onClick={onBack}>重选试剂</SoundButton>
        <SoundButton sound="skip" className="btn-ghost" disabled={!enabled} onClick={() => onLock(null)}>跳过配平</SoundButton>
        <SoundButton sound="confirm" className="btn-primary" disabled={!enabled}
          onClick={() => onLock(values)}>确认并锁定</SoundButton>
      </div>
    </section>
  </div>;
}

function FighterPanel({ seat, own, animated }: { seat: SeatView; own: boolean; animated: boolean }) {
  const id = seat.chemist;
  return <section className={`duel-fighter ${own ? 'duel-self' : 'duel-enemy'} ${animated ? 'duel-striking' : ''}`}>
    <div className="duel-fighter-label">
      <span>{own ? '你' : '对手'} · {id ? CHEMISTS[id].name : '配方师'}</span>
      <small>{seat.online ? seat.locked ? '已锁定' : '在线' : '已断线'}</small>
    </div>
    <div className="duel-health" role="meter" aria-label={own ? '你的生命' : '对手生命'} aria-valuenow={seat.hp}
      aria-valuemax={MAX_HP}><div style={{ width: `${seat.hp / MAX_HP * 100}%` }} />
      <b>{seat.hp} / {MAX_HP}</b>
    </div>
    {id && <Portrait id={id} />}
    {id && <p className="duel-blessing">{CHEMISTS[id].title}</p>}
  </section>;
}

function AttackCard({ label, attack }: { label: string; attack: Attack }) {
  const reaction = attack.reactionId ? REACTIONS[attack.reactionId] : null;
  return <div className="duel-report">
    <strong>{label} · {labels[attack.accuracy]}</strong>
    <div className="duel-report-formula">{reaction ? equationText(reaction) : '—'}</div>
    <p>{attack.damage} 伤害 {attack.shield > 0 && `· ${attack.shield} 护盾 `}
      {attack.healing > 0 && `· 回复 ${attack.healing} `}{attack.pierce > 0 && `· 穿透 ${attack.pierce}`}</p>
    {attack.blessing && <b>{attack.blessing}</b>}
  </div>;
}

function Arena({ room, enabled, offset, send }: {
  room: RoomView; enabled: boolean; offset: number; send: (action: ClientAction) => void;
}) {
  const [selected, setSelected] = useState<number[]>([]);
  const [swap, setSwap] = useState<number | null>(null);
  const [expanded, setExpanded] = useState(false);
  const own = room.players[room.seat]!;
  const opposing = room.players[otherSeat(room.seat)]!;
  const pending = room.pending && REACTIONS[room.pending];
  const action = { match: room.match, round: room.round };
  const choosing = enabled && room.phase === 'plan' && !own.locked && !pending;
  const revealing = room.phase === 'reveal';
  const ownAttack = room.attacks?.[room.seat];
  const opposingAttack = room.attacks?.[otherSeat(room.seat)];
  const ownReactionId = ownAttack?.reactionId;
  const opposingReactionId = opposingAttack?.reactionId;
  const blocked = Boolean(ownAttack?.shield || opposingAttack?.shield);
  useEffect(() => {
    setMusicFocus(Boolean(pending && room.phase === 'plan' && !own.locked));
    return () => setMusicFocus(false);
  }, [pending, room.phase, own.locked]);
  useEffect(() => {
    if (!revealing) return;
    if (ownReactionId) playAttackSound(reactionCombatLook(REACTIONS[ownReactionId]));
    const timer = window.setTimeout(() => {
      if (opposingReactionId) playAttackSound(reactionCombatLook(REACTIONS[opposingReactionId]), true);
      if (blocked) sfx('shield');
    }, COUNTER_DELAY);
    return () => window.clearTimeout(timer);
  }, [revealing, ownReactionId, opposingReactionId, blocked]);
  function toggle(index: number) {
    const picked = selected.includes(index);
    if (!picked && selected.length === 3) return;
    sfx(picked ? 'deselect' : 'select');
    setSelected(picked ? selected.filter((i) => i !== index) : [...selected, index]);
  }

  return <>
    <div className="duel-arena">
      <FighterPanel seat={own} own animated={revealing && Boolean(room.attacks?.[room.seat].reactionId)} />
      <div className="duel-center">
        <b>第 {room.round} / {MAX_ROUNDS} 回合</b>
        {room.phase === 'plan' ? <Countdown deadline={room.deadline} offset={offset} /> : <strong>揭晓</strong>}
        <span>{revealing ? '双方同时结算' : own.locked ? '已锁定，等待揭晓' : '选牌 · 配平 · 锁定'}</span>
        <SoundButton sound="answer" className="btn-ghost small" onClick={() => setExpanded(!expanded)}>
          {expanded ? '收起祝福' : '查看祝福'}
        </SoundButton>
        {expanded && <div className="duel-skill-tip">{own.chemist && CHEMISTS[own.chemist].skill}</div>}
      </div>
      <FighterPanel seat={opposing} own={false} animated={revealing && Boolean(room.attacks?.[otherSeat(room.seat)].reactionId)} />
      {revealing && <div className="duel-flights">
        {ownReactionId && <CombatFlight look={reactionCombatLook(REACTIONS[ownReactionId])}
          tone={opposingAttack?.shield ? 'guard' : 'normal'} />}
        {opposingReactionId && <CombatFlight look={reactionCombatLook(REACTIONS[opposingReactionId])}
          tone={ownAttack?.shield ? 'guard' : 'hurt'} direction="left" delay={COUNTER_DELAY} />}
      </div>}
    </div>
    {revealing && room.attacks ? <div className="duel-reports" aria-live="polite">
      <AttackCard label="你的反应" attack={room.attacks[room.seat]} />
      <AttackCard label="对手反应" attack={room.attacks[otherSeat(room.seat)]} />
    </div> : <div className="duel-hand-row">
      <div className="duel-hand" aria-label="你的试剂">
        {room.hand.map((id, index) => <button key={id} type="button" className={selected.includes(index) ? 'picked' : ''}
          disabled={!choosing} onClick={() => toggle(index)} aria-pressed={selected.includes(index)}>
          <b>{formatFormula(id)}</b><span>{substance(id).name}</span><small>{substance(id).kind}</small>
        </button>)}
      </div>
      <div className="duel-turn-actions">
        {choosing && room.swaps.length > 0 && <SoundButton sound="boostOn" className="btn-ghost"
          disabled={selected.length !== 1 || !room.swaps[selected[0]]?.length}
          onClick={() => setSwap(selected[0])}>换掉所选试剂</SoundButton>}
        <SoundButton sound="cast" className="btn-primary" disabled={!choosing || selected.length === 0}
          onClick={() => send({ type: 'select', cards: selected.map((index) => room.hand[index]), ...action })}>
          {own.locked ? '已锁定' : '开始配平'}
        </SoundButton>
        <small>{own.locked ? '对手只能看到你已锁定。' : '同种试剂选一张，数量在配平时填写。'}</small>
      </div>
    </div>}
    {swap !== null && choosing && <div className="duel-overlay">
      <section className="duel-dialog duel-swap" aria-label="选择替换试剂">
        <h2>周期表的祝福</h2><p>替换 {formatFormula(room.hand[swap])} · 每局可用一次</p>
        <div className="duel-actions">
          {room.swaps[swap]?.map((id) => <SoundButton key={id} sound="confirm" className="btn-primary"
            onClick={() => { send({ type: 'swap', index: swap, id, ...action }); setSelected([]); setSwap(null); }}>
            {formatFormula(id)} · {substance(id).name}
          </SoundButton>)}
          <SoundButton sound="back" className="btn-ghost" onClick={() => setSwap(null)}>取消</SoundButton>
        </div>
      </section>
    </div>}
    {pending && room.phase === 'plan' && !own.locked && <Balance key={room.pending} reaction={pending}
      enabled={enabled} deadline={room.deadline} offset={offset} onLock={(coefficients) => send({ type: 'lock', coefficients, ...action })}
      onBack={() => send({ type: 'cancel', ...action })} />}
  </>;
}

function Lobby({ room, enabled, connecting, send, cancel }: {
  room: RoomView | null; enabled: boolean; connecting: string; send: (action: ClientAction) => void;
  cancel: () => void;
}) {
  const own = room?.players[room.seat];
  const opponent = room?.players[otherSeat(room.seat)];
  const [choice, inspect] = useState<ChemistId | null>(null);
  const inspected = own?.ready && own.chemist ? own.chemist : choice ?? own?.chemist ?? 'lavoisier';
  const [copied, setCopied] = useState(false);
  const finished = room?.phase === 'finish';
  const winnerTitle = room?.winner === 'draw' ? '平局' : room?.winner === room?.seat ? '对战胜利' : '对战结束';
  const reason = room?.forfeit ? room.winner === room.seat ? '对方认输' : '你已认输' : '双方最终生命';
  const chemist = CHEMISTS[inspected];
  const copy = async () => {
    try { await navigator.clipboard.writeText(location.href); setCopied(true); }
    catch { window.prompt('复制邀请链接', location.href); }
  };
  return <div className="duel-lobby">
    <div className="duel-lobby-status">
      <div>
        <h2>{finished ? winnerTitle : '挑选化学家'}</h2>
        <p>{finished ? `${reason} · 你 ${own?.hp ?? 0} / 对手 ${opponent?.hp ?? 0}` :
          '裂谷实验站里保存着八位化学家的手记。点亮一件旧仪器，继承本局祝福。'}</p>
      </div>
      {room ? <div className="duel-room-code"><span>房间码</span><b>{room.code}</b>
        <SoundButton sound="confirm" className="btn-ghost small" onClick={() => { void copy(); }}>
          {copied ? '已复制' : '复制邀请'}
        </SoundButton>
      </div> : <div className="duel-room-code" role="status">{connecting}</div>}
    </div>
    <div className="duel-selection">
      <div className="duel-roster" aria-label="化学家">
        {CHEMIST_IDS.map((id) => <button key={id} className={inspected === id ? 'inspected' : ''}
          type="button" disabled={own?.ready} aria-pressed={inspected === id} onClick={() => { inspect(id); sfx('select'); }}>
          <Portrait id={id} />
          <span>{CHEMISTS[id].name}</span><small>{own?.ready && own.chemist === id ? '已锁定' : CHEMISTS[id].role}</small>
        </button>)}
      </div>
      <section className="duel-bio" style={tint(inspected)}>
        <span className="duel-years">{chemist.years} · {chemist.role}</span>
        <h3>{chemist.full}</h3>
        <p className="duel-history"><b>研究成果</b> {chemist.history}</p>
        <h4>{chemist.title}</h4>
        <p>{chemist.story}</p>
        <p className="duel-perk">{chemist.skill}</p>
        <a href={chemist.source} target="_blank" rel="noreferrer">查看史实来源 ↗</a>
      </section>
    </div>
    <div className="duel-lobby-foot">
      <span>{!room ? '连接时可以先查看或挑选化学家。' :
        opponent ? opponent.online ? opponent.ready ? '对手已准备' : '对手正在选择' : '对手正在重连' : '等待好友加入'}</span>
      <div className="duel-actions">
        {!room && <SoundButton sound="back" className="btn-ghost" onClick={cancel}>取消连接</SoundButton>}
        <SoundButton sound="enter" className="btn-primary" disabled={!enabled || !own}
          onClick={() => send({ type: 'ready', value: !own?.ready, chemist: inspected })}>
          {own?.ready ? '取消准备' : finished ? '再战准备' : '准备对战'}
        </SoundButton>
      </div>
    </div>
  </div>;
}

export default function DuelScreen({ onExit, audioControl }: { onExit: () => void; audioControl?: ReactNode }) {
  const { room, status, entry, awaitingRoom, error, offset, enter, send, reset } = useDuel();
  const [code, setCode] = useState(roomFromHash);
  const enabled = status === 'online';
  const active = room?.phase === 'plan' || room?.phase === 'reveal';
  const [resign, setResign] = useState(false);
  const resultPlayed = useRef<number | null>(null);
  useEffect(warmPortraits, []);
  useEffect(() => {
    setMusicScene(active ? 'battle' : room?.phase === 'finish' ? 'result' : 'menu');
    return () => setMusicScene('menu');
  }, [active, room?.phase]);
  useEffect(() => {
    if (room?.phase === 'finish' && room.match !== resultPlayed.current) {
      resultPlayed.current = room.match;
      sfx(room.winner === 'draw' ? 'back' : room.winner === room.seat ? 'win' : 'lose');
      setResign(false);
    }
  }, [room]);

  return <section className="duel-screen">
    <header className="duel-head">
      <SoundButton sound="back" className="btn-ghost" onClick={() => active ? setResign(true) : onExit()}>
        {active ? '认输' : '← 模式选择'}
      </SoundButton>
      <h1>化学家对决</h1>
      <div>{room && status === 'retry' && <span role="status">连接中断 · 正在重连</span>}{audioControl}</div>
    </header>
    {error && <div className="duel-error" role="alert">{error}</div>}
    {active && room
      ? <Arena key={`${room.match}-${room.round}`} room={room} enabled={enabled} offset={offset} send={send} />
      : room || awaitingRoom
      ? <Lobby room={room} enabled={enabled} send={send} cancel={reset}
          connecting={status === 'retry' ? '正在重连…' : entry === 'create' ? '正在创建好友房…' : '正在连接好友房…'} />
      : <div className="duel-entrance">
        <div className="duel-entrance-copy">
          <h2>元素裂谷实验站</h2>
          <p>从八位化学家中选择一位。和好友在同一倒计时内配方、配平，用反应决定胜负。</p>
        </div>
        <div className="duel-entry-card">
          <SoundButton sound="enter" className="btn-primary"
            onClick={() => { void enter(); }}>创建好友房</SoundButton>
          <form onSubmit={(event) => { event.preventDefault(); void enter(code); }}>
            <label htmlFor="duel-code">好友房间码</label>
            <input id="duel-code" autoComplete="off" placeholder="输入 8 位房间码" value={code} maxLength={8}
              onChange={(event) => setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
            <SoundButton type="submit" sound="enter" className="btn-ghost">
              加入对战
            </SoundButton>
          </form>
        </div>
      </div>}
    {resign && room && <div className="duel-overlay">
      <section className="duel-dialog duel-swap" aria-label="结束当前对战">
        <h2>结束当前对战？</h2><p>认输会让对方直接获胜。</p>
        <div className="duel-actions">
          <SoundButton sound="back" className="btn-ghost" onClick={() => setResign(false)}>继续对战</SoundButton>
          <SoundButton sound="confirm" className="btn-primary" disabled={!enabled}
            onClick={() => send({ type: 'forfeit', match: room.match })}>确认认输</SoundButton>
          {!enabled && <SoundButton sound="back" className="btn-ghost" onClick={onExit}>返回主界面</SoundButton>}
        </div>
      </section>
    </div>}
  </section>;
}
