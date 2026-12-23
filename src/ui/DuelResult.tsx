import { REACTIONS } from '../engine/data';
import { equationText } from '../engine/equation';
import { CHEMISTS } from '../pvp/chemists';
import type { RoomView } from '../pvp/protocol';
import { attackImpact, MAX_HP, MAX_ROUNDS, otherSeat } from '../pvp/rules';
import type { Attack, SeatIndex } from '../pvp/rules';
import SoundButton from './SoundButton';
import { ReactionConditionLabel, ReactionTypeLabel } from './ReactionConditions';

export const attackLabels = { balanced: '配平正确', wrong: '配平有误', skipped: '基础伤害', passed: '本回合未出招' };

function finishReason(room: RoomView) {
  if (room.forfeit) return room.winner === room.seat ? '对手主动认输' : '你已认输';
  const [left, right] = room.players.map((player) => player?.hp);
  if (left === 0 && right === 0) return '双方生命同时耗尽';
  if (left === 0 || right === 0) return room.winner === room.seat ? '对手生命耗尽' : '你的生命耗尽';
  return room.winner === 'draw' ? '最终剩余生命相同' : '回合结束，按剩余生命决定胜负';
}

function RecordedAttack({ attack }: { attack: Attack }) {
  const reaction = attack.reactionId ? REACTIONS[attack.reactionId] : undefined;
  return <div>
    {reaction && <ReactionConditionLabel reaction={reaction} />}
    <strong>{reaction ? equationText(reaction) : '—'}</strong>
    <small>{reaction && <ReactionTypeLabel reaction={reaction} />} {attackLabels[attack.accuracy]}{attack.difficulty && ` · ${attack.difficulty}`}
      {Boolean(attack.balanceBonus) && <span className="duel-balance-bonus"> · 配平 +{attack.balanceBonus}</span>}
      {attack.blessing && <span> · {attack.blessing}{attack.blessingDamage ? ` +${attack.blessingDamage} 伤害` : ''}</span>}</small>
  </div>;
}

export default function DuelResult({ room, onRematch, onExit }: {
  room: RoomView; onRematch: () => void; onExit: () => void;
}) {
  const result = room.winner === 'draw' ? 'draw' : room.winner === room.seat ? 'win' : 'lose';
  const title = { win: '对战胜利', lose: '对战落败', draw: '势均力敌 · 平局' }[result];
  const opponent = otherSeat(room.seat);
  const completed = room.result?.completedRounds ?? (room.attacks ? room.round : Math.max(0, room.round - 1));
  const recorded = room.result?.history ?? [];
  const history = room.attacks && !recorded.some((entry) => entry.round === room.round) ?
    [...recorded, { round: room.round, attacks: room.attacks, hp: [room.players[0].hp, room.players[1]?.hp ?? 0] }] : recorded;
  const allRecorded = history.length === completed;
  function playerCard(index: SeatIndex) {
    const player = room.players[index];
    const id = room.result?.chemists[index] ?? player?.chemist;
    const hp = player?.hp ?? 0;
    const played = history.filter((entry) => entry.attacks[index].reactionId).length;
    const balanced = history.filter((entry) => entry.attacks[index].accuracy === 'balanced').length;
    const damage = history.reduce((sum, entry) => sum + attackImpact(entry.attacks[index], entry.attacks[otherSeat(index)]).damage, 0);
    return <section className={`duel-result-player ${index === room.seat ? 'own' : 'opponent'}`} key={index}>
      <div className="duel-result-name"><span>{id && CHEMISTS[id].mark}</span>
        <div><small>{index === room.seat ? '你' : '对手'}</small><h3>{id ? CHEMISTS[id].name : '配方师'}</h3></div>
        {room.winner === index && <b className="duel-result-winner">胜者</b>}
      </div>
      <div className="duel-result-hp"><span>剩余生命</span><b>{hp} <small>/ {MAX_HP}</small></b></div>
      <div className="duel-health"><div style={{ width: `${hp / MAX_HP * 100}%` }} /></div>
      <dl className="duel-result-stats">
        <div><dt>有效反应</dt><dd>{played}</dd></div>
        <div><dt>正确配平</dt><dd>{balanced} <small>/ {played}</small></dd></div>
        <div><dt>累计伤害</dt><dd>{damage}</dd></div>
      </dl>
    </section>;
  }

  return <main className={`duel-result ${result}`}>
    <div className="duel-result-title">
      <h2>{title}</h2><p>{finishReason(room)} · 已完成 {completed} / {MAX_ROUNDS} 回合</p>
    </div>
    <div className="duel-result-score">
      {playerCard(room.seat)}<span className="duel-result-versus">VS</span>{playerCard(opponent)}
    </div>
    <section className="duel-result-review" aria-label="回合回顾">
      <div className="duel-review-heading"><h3>回合回顾</h3><span>{allRecorded ? '累计伤害已扣除护盾' : `统计来自已保存的 ${history.length} 个回合`}</span></div>
      {history.length > 0 ? <>
        <div className="duel-review-columns"><span>回合 / 生命</span><span>你的反应</span><span>对手反应</span></div>
        <div className="duel-review-list" tabIndex={0} aria-label="滚动查看每回合记录">
        {history.map(({ round, attacks, hp }) => <div className="duel-review-row" key={round}>
          <span className="duel-review-round">第 {round} 回合<small>{hp[room.seat]} / {hp[opponent]} HP</small></span>
          <RecordedAttack attack={attacks[room.seat]} />
          <RecordedAttack attack={attacks[opponent]} />
        </div>)}
        </div></> : <p className="duel-review-empty">{completed > 0 ? '当前对局暂无可回顾的反应记录。' : '本局尚未完成任何回合。'}</p>}
    </section>
    <div className="duel-result-actions">
      <SoundButton sound="back" className="btn-ghost" onClick={onExit}>返回模式选择</SoundButton>
      <SoundButton sound="enter" className="btn-primary" onClick={onRematch}>再来一局</SoundButton>
    </div>
  </main>;
}
