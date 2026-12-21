import { REACTIONS } from '../engine/data';
import type { Reaction } from '../engine/data';
import { CHEMISTS } from './chemists';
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

export function isBalanced(reaction: Reaction, supplied: number[] | null) {
  const expected = coefficientsOf(reaction);
  return supplied !== null && supplied.length === expected.length && supplied.every((n, i) => n === expected[i]);
}

export interface Fighter {
  chemist: ChemistId;
  hp: number;
  uses: number;
  seen: Record<string, number>;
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
}

/** 计算入射伤害及实际格挡量，供伤害结算、动画和整局复盘共用。 */
export function attackImpact(incoming: Attack, defender: Attack) {
  const blocked = Math.min(incoming.damage, Math.max(0, defender.shield - incoming.pierce));
  return { blocked, damage: incoming.damage - blocked };
}

function attackFor(fighter: Fighter, move: Move): Attack {
  const reaction = move.reactionId ? REACTIONS[move.reactionId] : undefined;
  const attack: Attack = { reactionId: reaction ? move.reactionId : null, accuracy: 'passed',
    damage: 0, shield: 0, healing: 0, pierce: 0, blessing: null };
  if (!reaction || !move.reactionId) return attack;
  const balanced = isBalanced(reaction, move.coefficients);
  attack.accuracy = balanced ? 'balanced' : move.coefficients !== null ? 'wrong' : 'skipped';
  const repetition = fighter.seen[move.reactionId] ?? 0;
  const multiplier = [1, .9, .75, .65][Math.min(3, repetition)];
  const baseDamage = Math.round((balanced ? 18 : attack.accuracy === 'wrong' ? 10 : 13) * multiplier);
  attack.damage = baseDamage;
  const gas = Boolean(reaction.gas?.length);
  const uses = fighter.uses;
  switch (fighter.chemist) {
    case 'lavoisier': if (balanced && uses < 2) attack.shield = 6; break;
    case 'boyle': if (gas && uses === 0) attack.damage += 10; break;
    case 'avogadro': if (gas && balanced && uses < 2) attack.damage += 6; break;
    case 'faraday':
      if (reaction.condition === '通电' && uses < 2) {
        attack.damage += 5;
        attack.pierce = 5;
      }
      break;
    case 'arrhenius':
      if ((reaction.type === '沉淀' || reaction.type === '中和') && uses < 2) attack.damage += 6;
      break;
    case 'sorensen':
      if (reaction.type === '中和' && uses < 2) attack.healing = Math.min(7, MAX_HP - fighter.hp);
      break;
    case 'curie': if (fighter.hp <= 35 && balanced && uses === 0) attack.shield = 12; break;
  }
  if (attack.shield || attack.healing || attack.damage > baseDamage) {
    attack.blessing = CHEMISTS[fighter.chemist].title;
  }
  return attack;
}

export function settleDuel(fighters: [Fighter, Fighter], moves: [Move, Move], round: number) {
  const attacks: [Attack, Attack] = [attackFor(fighters[0], moves[0]), attackFor(fighters[1], moves[1])];
  const apply = (seat: SeatIndex): Fighter => {
    const old = fighters[seat];
    const own = attacks[seat];
    const incoming = attacks[otherSeat(seat)];
    const hp = Math.max(0, old.hp + own.healing - attackImpact(incoming, own).damage);
    const seen = own.reactionId
      ? { ...old.seen, [own.reactionId]: (old.seen[own.reactionId] ?? 0) + 1 } : old.seen;
    return { ...old, hp, seen, uses: old.uses + Number(Boolean(own.blessing)) };
  };
  const next: [Fighter, Fighter] = [apply(0), apply(1)];
  const [a, b] = next.map((player) => player.hp);
  const done = a === 0 || b === 0 || round >= MAX_ROUNDS;
  const winner: SeatIndex | 'draw' | null = !done ? null : a === b ? 'draw' : a > b ? 0 : 1;
  return { fighters: next, attacks, winner };
}
