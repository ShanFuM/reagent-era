import deckData from '../../data/duel-decks.json';
import { REACTIONS, lookupListedReaction, reactionCardOptions } from '../engine/data';
import type { Reaction } from '../engine/data';

export const DUEL_HAND_SIZE = 9;

const DECKS: string[][][] = deckData;

/** 开局选中一个覆盖八回合的发牌方案，再打乱回合及牌面顺序。 */
export function shuffledHands(seed: number): string[][] {
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x1_0000_0000;
  };
  const shuffle = <T,>(items: T[]) => {
    for (let index = items.length - 1; index > 0; index--) {
      const other = Math.floor(random() * (index + 1));
      [items[index], items[other]] = [items[other], items[index]];
    }
    return items;
  };
  const deck = DECKS[Math.floor(random() * DECKS.length)];
  return shuffle(deck.map((hand) => shuffle(hand.slice())));
}

export function duelReaction(cards: string[]): { id: string; reaction: Reaction } | null {
  if (cards.length < 1 || cards.length > 3 || new Set(cards).size !== cards.length) return null;
  return lookupListedReaction(cards);
}

// 只有实际可通过联机选牌判定的组合才计入统计，别名也归入同一条方程式。
const variants = Object.keys(REACTIONS).flatMap((id) => reactionCardOptions(id)
  .filter((cards) => duelReaction(cards)?.id === id)
  .map((cards) => ({ id, cards })));

export function optionsFor(hand: string[]) {
  const cards = new Set(hand);
  const known = new Set<string>();
  for (const variant of variants) {
    if (variant.cards.every((card) => cards.has(card))) known.add(variant.id);
  }
  return known;
}

export function swapOptions(hand: string[], index: number, otherRounds: ReadonlySet<string> = new Set(), disjoint = false) {
  if (!Number.isInteger(index) || index < 0 || index >= hand.length) return [];
  const held = hand.filter((_, at) => at !== index);
  const heldCards = new Set(held);
  const previous = optionsFor(hand);
  const retained = optionsFor(held);
  const unlocked = new Map<string, Set<string>>();

  // 只需扫描一次组合表：仅缺一种试剂的反应，就是换牌后可能新增的反应。
  for (const { id, cards } of variants) {
    if (retained.has(id)) continue;
    const missing = cards.filter((card) => !heldCards.has(card));
    if (missing.length !== 1 || hand.includes(missing[0])) continue;
    const candidate = missing[0];
    if (!unlocked.has(candidate)) unlocked.set(candidate, new Set());
    unlocked.get(candidate)!.add(id);
  }

  const candidates = [...unlocked].map(([card, ids]) => {
    const added = [...ids].filter((id) => !previous.has(id));
    return { card, added: added.length, overlap: [...ids].filter((id) => otherRounds.has(id)).length,
      fresh: added.filter((id) => !otherRounds.has(id)).length };
  });
  return candidates.filter((entry) => entry.added > 0 && (!disjoint || entry.overlap === 0))
    .sort((a, b) => a.overlap - b.overlap || b.fresh - a.fresh || b.added - a.added || a.card.localeCompare(b.card))
    .slice(0, 2).map((entry) => entry.card);
}

/** 同一方案的其他回合用于换牌排序，兼容更新前已发出六张手牌的房间。 */
export function swapOptionsForRound(hand: string[], hands: string[][], round: number) {
  const reserved = new Set<string>();
  for (const [index, otherHand] of hands.entries()) {
    if (index === round - 1) continue;
    for (const id of optionsFor(otherHand)) reserved.add(id);
  }
  return hand.map((_, index) => swapOptions(hand, index, reserved, hand.length === DUEL_HAND_SIZE));
}
