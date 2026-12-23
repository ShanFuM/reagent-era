import { memo, useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { blessingLimit, blessingSkill, CHEMISTS, CHEMIST_IDS } from '../pvp/chemists';
import type { ChemistId } from '../pvp/chemists';
import { roomFromHash, useDuel } from '../pvp/client';
import type { ClientAction, RoomView, SeatView } from '../pvp/protocol';
import { attackImpact, coefficientsOf, duelAttack, duelDamageProfile, duelReaction, MAX_HP, MAX_ROUNDS, optionsFor, otherSeat } from '../pvp/rules';
import type { Attack } from '../pvp/rules';
import { REACTIONS, reactionCardOptions, substance } from '../engine/data';
import type { Reaction } from '../engine/data';
import { equationOperator, equationText, productMark } from '../engine/equation';
import { formatFormula } from '../engine/formula.js';
import { playAttackSound, setMusicFocus, setMusicScene, sfx } from '../audio/sound';
import { reactionCombatLook } from './CombatEffect';
import { CombatFlight } from './CombatFlight';
import { InheritorSprite, ResearchCast } from './DuelInheritor';
import { DuelAttackEffect } from './DuelAttackEffect';
import { CAST_DURATION_MS, CAST_IMPACT_MS, CAST_RELEASE_MS, CAST_STAGGER_MS } from './duelTiming';
import DuelResult, { attackLabels } from './DuelResult';
import ReactionConditions, { ReactionConditionLabel, ReactionTypeLabel } from './ReactionConditions';
import SoundButton from './SoundButton';
import portraitAtlas from '../assets/chemists/chemist-atlas.webp';
import inheritorAtlas from '../assets/chemists/inheritor-atlas.webp';
import './duel.css';

let portraitPreload: HTMLImageElement[] | undefined;
export function warmPortraits() {
  if (portraitPreload || typeof Image === 'undefined') return;
  portraitPreload = [inheritorAtlas, portraitAtlas].map((source) => {
    const image = new Image();
    image.decoding = 'async';
    image.src = source;
    return image;
  });
  void Promise.all(portraitPreload.map((image) => image.decode())).catch(() => { portraitPreload = undefined; });
}

const tint = (id: ChemistId) => ({ '--chemist-tint': CHEMISTS[id].tint }) as CSSProperties;

function Portrait({ id }: { id: ChemistId }) {
  return <div className={`duel-portrait portrait-${id}`} style={tint(id)} aria-hidden="true">
    <span>{CHEMISTS[id].mark}</span>
  </div>;
}

function Countdown({ deadline, offset }: { deadline: number; offset: number }) {
  const remaining = () => Math.max(0, Math.ceil((deadline - Date.now() - offset) / 1000));
  const [seconds, setSeconds] = useState(remaining);
  useEffect(() => {
    let timer = 0;
    const tick = () => {
      const ms = Math.max(0, deadline - Date.now() - offset);
      setSeconds(Math.ceil(ms / 1000));
      if (ms > 0) timer = window.setTimeout(tick, (ms % 1000 || 1000) + 10);
    };
    tick();
    return () => window.clearTimeout(timer);
  }, [deadline, offset]);
  return <span className={seconds <= 5 ? 'duel-countdown urgent' : 'duel-countdown'}>{seconds}s</span>;
}

function blessingEffect(attack?: Attack) {
  if (!attack?.blessing) return '';
  return [attack.blessingDamage && `伤害 +${attack.blessingDamage}`, attack.shield && `护盾 +${attack.shield}`,
    attack.healing && `回复 ${attack.healing}`, attack.pierce && `穿透至多 ${attack.pierce}`].filter(Boolean).join(' · ');
}

function Balance({ reaction, enabled, deadline, offset, difficultyDamage, blessing, skippedBlessing, onLock, onBack }: {
  reaction: Reaction; enabled: boolean; deadline: number; offset: number; difficultyDamage?: boolean;
  blessing?: Attack; skippedBlessing?: Attack;
  onLock: (values: number[] | null) => void; onBack: () => void;
}) {
  const terms = [...reaction.reactants, ...reaction.products];
  const [values, setValues] = useState(() => terms.map(() => 1));
  const left = reaction.reactants.length;
  const profile = duelDamageProfile(reaction);
  const correctEffect = blessingEffect(blessing);
  const skippedEffect = blessingEffect(skippedBlessing);
  const bump = (index: number, amount: number) => setValues((prev) =>
    prev.map((value, i) => i === index ? Math.max(1, Math.min(30, value + amount)) : value));
  return <div className="duel-overlay">
    <section className="duel-dialog" aria-label="限时配平">
      <div className="duel-dialog-heading"><h2>限时配平</h2><Countdown deadline={deadline} offset={offset} /></div>
      <p>将系数调为最简整数比</p>
      {difficultyDamage ? <div className="duel-damage-preview">
        <span>{profile.difficulty}反应</span><span>基础伤害 <b>{profile.base}</b></span>
        <span>正确配平 <b>+{profile.bonus}</b></span><span>合计 <b>{profile.base + profile.bonus}</b></span>
      </div> : <p>基础伤害 13 · 正确配平 +5</p>}
      {correctEffect && <div className="duel-blessing-preview">
        {correctEffect === skippedEffect ? `祝福可触发 · ${correctEffect}` : `正确配平触发祝福 · ${correctEffect}${skippedEffect ? `；跳过配平 · ${skippedEffect}` : ''}`}
      </div>}
      <ReactionConditionLabel reaction={reaction} />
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
      <div className="duel-reaction-type"><ReactionTypeLabel reaction={reaction} /></div>
      {reaction.reactants.some(([id]) => id === 'H2O') && reaction.cardAliases?.some(cards => !cards.includes('H2O')) && (
        <p>水溶液中的水可省选试剂牌，配平时仍须计入。</p>
      )}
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

const FighterPanel = memo(function FighterPanel({ seat, own, attack, incoming, swapPulse = false, rebalanced }: {
  seat: SeatView; own: boolean; attack?: Attack; incoming?: Attack; swapPulse?: boolean; rebalanced: boolean;
}) {
  const id = seat.chemist;
  const impact = attack && incoming ? attackImpact(incoming, attack) : null;
  const castDelay = own ? 0 : CAST_STAGGER_MS;
  const hitDelay = (own ? CAST_STAGGER_MS : 0) + CAST_IMPACT_MS;
  const healthDelay = incoming?.reactionId ? hitDelay : attack?.healing ? castDelay + CAST_RELEASE_MS : 0;
  const [shownHp, setShownHp] = useState(seat.hp);
  useEffect(() => {
    if (!healthDelay || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setShownHp(seat.hp);
      return;
    }
    const timer = window.setTimeout(() => setShownHp(seat.hp), healthDelay);
    return () => window.clearTimeout(timer);
  }, [seat.hp, healthDelay]);
  const instrumentAction = attack?.reactionId ? 'cast' : swapPulse ? 'swap' : undefined;
  const style = { '--duel-cast-delay': `${castDelay}ms`, '--duel-hit-delay': `${hitDelay}ms`,
    '--duel-cast-duration': `${CAST_DURATION_MS}ms`, '--duel-release-delay': `${castDelay + CAST_RELEASE_MS}ms` } as CSSProperties;
  return <section className={`duel-fighter ${own ? 'duel-self' : 'duel-enemy'}${attack?.reactionId ? ' duel-striking' : ''}`} style={style} data-chemist={id}>
    <div className="duel-fighter-label">
      <span>{own ? '你' : '对手'} · {id ? CHEMISTS[id].name : '配方师'}</span>
      <small>{seat.online ? seat.locked ? '已锁定' : '在线' : '已断线'}</small>
    </div>
    <div className="duel-health" role="meter" aria-label={own ? '你的生命' : '对手生命'} aria-valuenow={shownHp}
      aria-valuemax={MAX_HP}><div style={{ width: `${shownHp / MAX_HP * 100}%` }} />
      <b>{shownHp} / {MAX_HP}</b>
    </div>
    <div className="duel-avatar" style={id ? tint(id) : undefined}>
      <div className="duel-ground" aria-hidden="true" />
      <div className={`duel-actor${impact?.damage ? ' receiving' : ''}`}>
        {id && <InheritorSprite id={id} action={instrumentAction} delay={castDelay} />}
      </div>
      {id && (attack?.blessing || swapPulse) && <ResearchCast key={instrumentAction} id={id}
        shield={Boolean(attack?.shield)} />}
      {impact && (impact.damage > 0 || impact.blocked > 0) && <div className="duel-impact-number" aria-hidden="true">
        {impact.damage > 0 && <b>−{impact.damage}</b>}
        {impact.blocked > 0 && <span>格挡 {impact.blocked}</span>}
      </div>}
      {attack && attack.healing > 0 && <div className="duel-heal-number" aria-hidden="true">+{attack.healing} 回复</div>}
    </div>
    {id && <p className="duel-blessing">{CHEMISTS[id].title} <small>· 剩余 {Math.max(0, blessingLimit(id, rebalanced) - seat.uses)} 次</small></p>}
  </section>;
});

function AttackCard({ label, attack, opposing, chemist }: { label: string; attack: Attack; opposing: Attack; chemist: ChemistId | null }) {
  const reaction = attack.reactionId ? REACTIONS[attack.reactionId] : null;
  const dealt = attackImpact(attack, opposing).damage;
  const blocked = attackImpact(opposing, attack).blocked;
  return <div className="duel-report" data-accuracy={attack.accuracy}>
    <div className="duel-report-head"><span>{label}</span><strong>{attackLabels[attack.accuracy]}</strong></div>
    {reaction && <ReactionConditionLabel reaction={reaction} />}
    <div className="duel-report-formula">{reaction ? equationText(reaction) : '—'}</div>
    {reaction && <small className="duel-report-condition"><ReactionTypeLabel reaction={reaction} />{attack.difficulty && ` · ${attack.difficulty}`}
      {Boolean(attack.balanceBonus) && <span className="duel-balance-bonus"> · 配平 +{attack.balanceBonus}</span>}</small>}
    <p><b>{dealt}</b> 伤害 {blocked > 0 && `· 格挡 ${blocked} `}
      {attack.healing > 0 && `· 回复 ${attack.healing} `}{attack.pierce > 0 && `· 穿透 ${attack.pierce}`}</p>
    {attack.blessing && <b>{chemist ? CHEMISTS[chemist].title : attack.blessing}{attack.blessingDamage ? ` · 伤害 +${attack.blessingDamage}` : ''}</b>}
  </div>;
}

function Arena({ room, enabled, offset, send }: {
  room: RoomView; enabled: boolean; offset: number; send: (action: ClientAction) => void;
}) {
  const [selected, setSelected] = useState<number[]>([]);
  const [swap, setSwap] = useState<number | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [swapPulse, setSwapPulse] = useState(false);
  const own = room.players[room.seat]!;
  const opposing = room.players[otherSeat(room.seat)]!;
  const rebalanced = room.rebalancedBlessings === true;
  const priorUses = useRef(own.uses);
  const pending = room.pending && REACTIONS[room.pending];
  const fighter = own.chemist ? { chemist: own.chemist, hp: own.hp, uses: own.uses, seen: {}, swapReward: room.swapReward } : null;
  const blessing = pending && fighter ? duelAttack(fighter, { reactionId: room.pending, coefficients: coefficientsOf(pending) }, room.difficultyDamage === true, rebalanced) : undefined;
  const skippedBlessing = pending && fighter ? duelAttack(fighter, { reactionId: room.pending, coefficients: null }, room.difficultyDamage === true, rebalanced) : undefined;
  const action = { match: room.match, round: room.round };
  const choosing = enabled && room.phase === 'plan' && !own.locked && !pending;
  const revealing = room.phase === 'reveal';
  const ownAttack = room.attacks?.[room.seat];
  const opposingAttack = room.attacks?.[otherSeat(room.seat)];
  const ownReactionId = ownAttack?.reactionId;
  const opposingReactionId = opposingAttack?.reactionId;
  const ownImpact = ownAttack && opposingAttack ? attackImpact(ownAttack, opposingAttack) : null;
  const opposingImpact = ownAttack && opposingAttack ? attackImpact(opposingAttack, ownAttack) : null;
  const ownDamage = ownImpact?.damage ?? 0;
  const ownBlocked = ownImpact?.blocked ?? 0;
  const opposingDamage = opposingImpact?.damage ?? 0;
  const opposingBlocked = opposingImpact?.blocked ?? 0;
  useEffect(() => {
    if (room.phase === 'plan' && own.chemist === 'mendeleev' && own.uses > priorUses.current) {
      setSwapPulse(true);
      sfx('boostOn');
    }
    priorUses.current = own.uses;
  }, [room.phase, own.chemist, own.uses]);
  useEffect(() => {
    setMusicFocus(Boolean(pending && room.phase === 'plan' && !own.locked));
    return () => setMusicFocus(false);
  }, [pending, room.phase, own.locked]);
  useEffect(() => {
    if (!revealing) return;
    const timers: number[] = [];
    if (ownReactionId) {
      sfx('cast');
      timers.push(window.setTimeout(() => playAttackSound(reactionCombatLook(REACTIONS[ownReactionId])), CAST_RELEASE_MS));
      if (ownBlocked) sfx('block', CAST_IMPACT_MS / 1000);
      if (ownDamage) sfx('hit', CAST_IMPACT_MS / 1000);
    }
    if (opposingReactionId) {
      sfx('cast', CAST_STAGGER_MS / 1000);
      timers.push(window.setTimeout(() => playAttackSound(reactionCombatLook(REACTIONS[opposingReactionId]), true), CAST_STAGGER_MS + CAST_RELEASE_MS));
      if (opposingBlocked) sfx('block', (CAST_STAGGER_MS + CAST_IMPACT_MS) / 1000);
      if (opposingDamage) sfx('hurt', (CAST_STAGGER_MS + CAST_IMPACT_MS) / 1000);
    }
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [revealing, ownReactionId, opposingReactionId, ownDamage, ownBlocked, opposingDamage, opposingBlocked]);
  function toggle(index: number) {
    const picked = selected.includes(index);
    if (!picked && selected.length === 3) return;
    sfx(picked ? 'deselect' : 'select');
    setSelected(picked ? selected.filter((i) => i !== index) : [...selected, index]);
  }

  return <>
    <div className="duel-arena">
      <FighterPanel seat={own} own attack={ownAttack} incoming={opposingAttack} swapPulse={!revealing && swapPulse} rebalanced={rebalanced} />
      <div className="duel-center">
        <b>第 {room.round} / {MAX_ROUNDS} 回合</b>
        {room.phase === 'plan' ? <Countdown deadline={room.deadline} offset={offset} /> : <strong>揭晓</strong>}
        <span>{revealing ? '双方同时结算' : own.locked ? '已锁定，等待揭晓' : '选牌 · 配平 · 锁定'}</span>
        {revealing ? <div className="duel-reveal-clock">继续 <Countdown deadline={room.deadline} offset={offset} /></div> : <>
          <SoundButton sound="answer" className="btn-ghost small" onClick={() => setExpanded(!expanded)}>
            {expanded ? '收起祝福' : '查看祝福'}
          </SoundButton>
          {expanded && <div className="duel-skill-tip">{own.chemist && blessingSkill(own.chemist, rebalanced)}</div>}
        </>}
      </div>
      <FighterPanel seat={opposing} own={false} attack={opposingAttack} incoming={ownAttack} rebalanced={rebalanced} />
      {revealing && <>
        {ownReactionId && own.chemist && <DuelAttackEffect id={own.chemist} own delay={0} />}
        {opposingReactionId && opposing.chemist && <DuelAttackEffect id={opposing.chemist} own={false} delay={CAST_STAGGER_MS} />}
        <div className="duel-flights">
          {ownReactionId && <CombatFlight look={reactionCombatLook(REACTIONS[ownReactionId])} impactOnly delay={CAST_IMPACT_MS}
            tone={ownBlocked ? 'guard' : ownAttack?.accuracy === 'balanced' ? 'perfect' : 'normal'} />}
          {opposingReactionId && <CombatFlight look={reactionCombatLook(REACTIONS[opposingReactionId])} impactOnly
            tone={opposingBlocked ? 'guard' : 'hurt'} direction="left" delay={CAST_STAGGER_MS + CAST_IMPACT_MS} />}
        </div>
      </>}
    </div>
    {revealing && room.attacks ? <div className="duel-reports" aria-live="polite">
      <AttackCard label="你的反应" attack={room.attacks[room.seat]} opposing={room.attacks[otherSeat(room.seat)]} chemist={own.chemist} />
      <AttackCard label="对手反应" attack={room.attacks[otherSeat(room.seat)]} opposing={room.attacks[room.seat]} chemist={opposing.chemist} />
    </div> : <div className="duel-hand-row">
      <div className={`duel-hand${room.hand.length > 6 ? ' expanded-hand' : ''}`} aria-label="你的试剂"
        style={{ '--duel-hand-size': Math.max(1, room.hand.length) } as CSSProperties}>
        {room.hand.map((id, index) => {
          const formula = formatFormula(id);
          const item = substance(id);
          return <button key={id} type="button" className={selected.includes(index) ? 'picked' : ''}
            disabled={!choosing} onClick={() => toggle(index)} aria-pressed={selected.includes(index)}>
            <b className={formula.length > 10 ? 'extra-long' : formula.length > 7 ? 'long' : undefined}>{formula}</b>
            <span>{item.name}</span><small>{item.kind}</small>
          </button>;
        })}
      </div>
      <div className="duel-turn-actions">
        {choosing && room.swaps.length > 0 && <SoundButton sound="boostOn" className="btn-ghost"
          disabled={selected.length !== 1 || !room.swaps[selected[0]]?.length}
          onClick={() => setSwap(selected[0])}>换掉所选试剂</SoundButton>}
        <SoundButton sound="cast" className="btn-primary" disabled={!choosing || selected.length === 0}
          onClick={() => send({ type: 'select', cards: selected.map((index) => room.hand[index]), ...action })}>
          {own.locked ? '已锁定' : '开始配平'}
        </SoundButton>
        <small>{own.locked ? '对手只能看到你已锁定。' : `本回合 ${room.hand.length} 种试剂，选择 1–3 种，系数在配平时填写。`}</small>
      </div>
    </div>}
    {swap !== null && choosing && <div className="duel-overlay">
      <section className="duel-dialog duel-swap" aria-label="选择替换试剂">
        <h2>周期表的祝福</h2><p>替换 {formatFormula(room.hand[swap])} · 剩余 {Math.max(0, blessingLimit('mendeleev', rebalanced) - own.uses)} 次</p>
        {rebalanced && <p className="duel-blessing-preview">本次换牌新解锁的反应可追加 5 点伤害。</p>}
        <div className="duel-actions">
          {room.swaps[swap]?.map((id) => {
            const next = room.hand.slice();
            next[swap] = id;
            const before = optionsFor(room.hand);
            const added = [...optionsFor(next)].filter(reaction => !before.has(reaction));
            const example = added.flatMap(reaction => reactionCardOptions(reaction).filter(cards =>
              cards.every(card => next.includes(card)) && duelReaction(cards)?.id === reaction))[0];
            return <SoundButton key={id} sound="confirm" className="btn-primary duel-swap-option"
              onClick={() => { send({ type: 'swap', index: swap, id, ...action }); setSelected([]); setSwap(null); }}>
              {formatFormula(id)} · {substance(id).name}
              {rebalanced && example && <small>新增 {added.length} 种反应 · 试试 {example.map(formatFormula).join(' + ')}</small>}
            </SoundButton>;
          })}
          <SoundButton sound="back" className="btn-ghost" onClick={() => setSwap(null)}>取消</SoundButton>
        </div>
      </section>
    </div>}
    {pending && room.phase === 'plan' && !own.locked && <Balance key={room.pending} reaction={pending} difficultyDamage={room.difficultyDamage}
      blessing={blessing} skippedBlessing={skippedBlessing}
      enabled={enabled} deadline={room.deadline} offset={offset} onLock={(coefficients) => send({ type: 'lock', coefficients, ...action })}
      onBack={() => send({ type: 'cancel', ...action })} />}
  </>;
}

function Lobby({ room, enabled, connecting, send, cancel, backToResult }: {
  room: RoomView | null; enabled: boolean; connecting: string; send: (action: ClientAction) => void;
  cancel: () => void; backToResult?: () => void;
}) {
  const own = room?.players[room.seat];
  const opponent = room?.players[otherSeat(room.seat)];
  const [choice, inspect] = useState<ChemistId | null>(null);
  const inspected = own?.ready && own.chemist ? own.chemist : choice ?? own?.chemist ?? 'lavoisier';
  const [copied, setCopied] = useState(false);
  const finished = room?.phase === 'finish';
  const chemist = CHEMISTS[inspected];
  const copy = async () => {
    const invitation = new URL(location.href);
    invitation.searchParams.delete('desktopFallback');
    try { await navigator.clipboard.writeText(invitation.href); setCopied(true); }
    catch { window.prompt('复制邀请链接', invitation.href); }
  };
  return <div className="duel-lobby">
    <div className="duel-lobby-status">
      <div>
        <h2>{finished ? '再战 · 挑选化学家' : '挑选化学家'}</h2>
        <p>{finished ? '留在原好友房，可重新选择祝福。双方同意后开始下一局。' :
          '灾变后的实验站保存着八位化学家的手记。选择一件旧仪器，继承祝福，参与远征前的对决演练。'}</p>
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
          <div className="duel-roster-art" style={tint(id)}>
            <InheritorSprite id={id} /><span className="duel-roster-mark">{CHEMISTS[id].mark}</span>
          </div>
          <span>{CHEMISTS[id].name}</span><small>{own?.ready && own.chemist === id ? '已锁定' : CHEMISTS[id].role}</small>
        </button>)}
      </div>
      <section className="duel-bio" style={tint(inspected)}>
        <div className="duel-bio-head">
          <Portrait id={inspected} />
          <div><span className="duel-years">{chemist.years} · {chemist.role}</span><h3>{chemist.full}</h3></div>
        </div>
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
        {backToResult && <SoundButton sound="back" className="btn-ghost" onClick={backToResult}>返回结算</SoundButton>}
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
  const [rematch, setRematch] = useState<number | null>(null);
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
    {room?.phase === 'finish' && rematch !== room.match
      ? <DuelResult room={room} onExit={onExit} onRematch={() => setRematch(room.match)} />
      : active && room
      ? <Arena key={`${room.match}-${room.round}`} room={room} enabled={enabled} offset={offset} send={send} />
      : room || awaitingRoom
      ? <Lobby room={room} enabled={enabled} send={send} cancel={reset}
          backToResult={room?.phase === 'finish' ? () => setRematch(null) : undefined}
          connecting={status === 'retry' ? '正在重连…' : entry === 'create' ? '正在创建好友房…' : '正在连接好友房…'} />
      : <div className="duel-entrance">
        <div className="duel-entrance-copy">
          <h2>元素裂谷实验站</h2>
          <p>远征之前，配方师们在这里进行模拟演练。继承化学家的祝福，与好友比拼反应选择和配平技巧。</p>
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
