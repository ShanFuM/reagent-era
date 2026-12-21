import { REACTIONS, substance } from '../engine/data';
import type { Reaction } from '../engine/data';
import { blessingLimit, CHEMISTS } from './chemists';
import type { ChemistId } from './chemists';

export const MAX_HP = 105;
export const MAX_ROUNDS = 8;
export const ROUND_MS = 25_000;
export const REVEAL_MS = 3_600;
export type SeatIndex = 0 | 1;
export const otherSeat = (seat: SeatIndex): SeatIndex => seat === 0 ? 1 : 0;

export { DUEL_HAND_SIZE, duelReaction, optionsFor, shuffledHands, swapOptions, swapOptionsForRound } from './deck';

export const coefficientsOf = (reaction: Reaction) =>
  [...reaction.reactants, ...reaction.products].map(([, n]) => n);

const DAMAGE_TIERS = [
  { difficulty: '基础', base: 12, bonus: 4 },
  { difficulty: '进阶', base: 13, bonus: 6 },
  { difficulty: '困难', base: 14, bonus: 8 },
  { difficulty: '专家', base: 15, bonus: 10 },
] as const;

type DuelDifficulty = typeof DAMAGE_TIERS[number]['difficulty'];

/** 项数和从全 1 系数达到最简整数比的操作量共同衡量限时配平难度。 */
export function duelDamageProfile(reaction: Reaction) {
  const coefficients = coefficientsOf(reaction);
  const score = Math.max(0, coefficients.length - 3) + coefficients.reduce((sum, n) => sum + n - 1, 0);
  const tier = score <= 2 ? 0 : score <= 5 ? 1 : score <= 9 ? 2 : 3;
  const profile = DAMAGE_TIERS[tier];
  return { ...profile, wrong: Math.round(profile.base * .75) };
}

export function isBalanced(reaction: Reaction, supplied: number[] | null) {
  const expected = coefficientsOf(reaction);
  return supplied !== null && supplied.length === expected.length && supplied.every((n, i) => n === expected[i]);
}

export interface Fighter {
  chemist: ChemistId;
  hp: number;
  uses: number;
  seen: Record<string, number>;
  swapReward?: string[];
}

export interface Move {
  reactionId: string | null;
  coefficients: number[] | null;
}

export interface Attack {
  reactionId: string | null;
  accuracy: 'balanced' | 'wrong' | 'skipped' | 'passed';
  damage: number;
  shield: number;
  healing: number;
  pierce: number;
  blessing: string | null;
  difficulty?: DuelDifficulty;
  balanceBonus?: number;
  blessingDamage?: number;
}

/** 计算入射伤害及实际格挡量，供伤害结算、动画和整局复盘共用。 */
export function attackImpact(incoming: Attack, defender: Attack) {
  const blocked = Math.min(incoming.damage, Math.max(0, defender.shield - incoming.pierce));
  return { blocked, damage: incoming.damage - blocked };
}

export function canDuelSwap(fighter: Fighter, rebalanced = true) {
  return fighter.chemist === 'mendeleev' && fighter.uses < blessingLimit(fighter.chemist, rebalanced) && !fighter.swapReward;
}

/** 换牌次数在执行时消耗，新解锁方程式的奖励仅在当回合有效。 */
export function applyDuelSwap(fighter: Fighter, added: string[], rebalanced = true): Fighter {
  return { ...fighter, uses: fighter.uses + 1, swapReward: rebalanced ? added : undefined };
}

export function duelAttack(fighter: Fighter, move: Move, difficultyDamage = true, rebalanced = true): Attack {
  const reaction = move.reactionId ? REACTIONS[move.reactionId] : undefined;
  const attack: Attack = { reactionId: reaction ? move.reactionId : null, accuracy: 'passed',
    damage: 0, shield: 0, healing: 0, pierce: 0, blessing: null };
  if (!reaction || !move.reactionId) return attack;
  const balanced = isBalanced(reaction, move.coefficients);
  attack.accuracy = balanced ? 'balanced' : move.coefficients !== null ? 'wrong' : 'skipped';
  const repetition = fighter.seen[move.reactionId] ?? 0;
  const multiplier = [1, .9, .75, .65][Math.min(3, repetition)];
  const profile = duelDamageProfile(reaction);
  const raw = difficultyDamage
    ? balanced ? profile.base + profile.bonus : attack.accuracy === 'wrong' ? profile.wrong : profile.base
    : balanced ? 18 : attack.accuracy === 'wrong' ? 10 : 13;
  const baseDamage = Math.round(raw * multiplier);
  if (difficultyDamage) {
    attack.difficulty = profile.difficulty;
    attack.balanceBonus = balanced ? baseDamage - Math.round(profile.base * multiplier) : 0;
  }
  attack.damage = baseDamage;
  const gas = Boolean(reaction.gas?.length);
  const uses = fighter.uses;
  const available = uses < blessingLimit(fighter.chemist, rebalanced);
  switch (fighter.chemist) {
    case 'lavoisier': if (balanced && available) attack.shield = rebalanced ? 5 : 6; break;
    case 'boyle': if (gas && available) attack.damage += 10; break;
    case 'mendeleev': if (rebalanced && fighter.swapReward?.includes(move.reactionId)) attack.damage += 5; break;
    case 'avogadro': if (gas && balanced && available) attack.damage += rebalanced ? 5 : 6; break;
    case 'faraday':
      if (available && (reaction.condition === '通电' || rebalanced && ['氧化还原', '置换'].includes(reaction.type))) {
        attack.damage += 5;
        if (reaction.condition === '通电') attack.pierce = 5;
      }
      break;
    case 'arrhenius':
      if (available && (reaction.type === '沉淀' || reaction.type === '中和' || rebalanced && ['复分解', '产气'].includes(reaction.type))) {
        attack.damage += rebalanced && !balanced ? 4 : 6;
      }
      break;
    case 'sorensen':
      if (available && (rebalanced ? reaction.reactants.some(([id]) => ['酸', '碱'].includes(substance(id).kind)) : reaction.type === '中和')) {
        attack.healing = Math.min(rebalanced ? 5 : 7, MAX_HP - fighter.hp);
      }
      break;
    case 'curie': if (fighter.hp <= (rebalanced ? 45 : 35) && balanced && available) attack.shield = rebalanced ? 10 : 12; break;
  }
  if (attack.shield || attack.healing || attack.damage > baseDamage) {
    attack.blessing = CHEMISTS[fighter.chemist].title;
    if (attack.damage > baseDamage) attack.blessingDamage = attack.damage - baseDamage;
  }
  return attack;
}

export function settleDuel(fighters: [Fighter, Fighter], moves: [Move, Move], round: number, difficultyDamage = true, rebalanced = true) {
  const attacks: [Attack, Attack] = [duelAttack(fighters[0], moves[0], difficultyDamage, rebalanced), duelAttack(fighters[1], moves[1], difficultyDamage, rebalanced)];
  const apply = (seat: SeatIndex): Fighter => {
    const old = fighters[seat];
    const own = attacks[seat];
    const incoming = attacks[otherSeat(seat)];
    const hp = Math.max(0, old.hp + own.healing - attackImpact(incoming, own).damage);
    const seen = own.reactionId
      ? { ...old.seen, [own.reactionId]: (old.seen[own.reactionId] ?? 0) + 1 } : old.seen;
    const { swapReward: _expired, ...remaining } = old;
    return { ...remaining, hp, seen, uses: old.uses + Number(Boolean(own.blessing) && old.chemist !== 'mendeleev') };
  };
  const next: [Fighter, Fighter] = [apply(0), apply(1)];
  const [a, b] = next.map((player) => player.hp);
  const done = a === 0 || b === 0 || round >= MAX_ROUNDS;
  const winner: SeatIndex | 'draw' | null = !done ? null : a === b ? 'draw' : a > b ? 0 : 1;
  return { fighters: next, attacks, winner };
}
