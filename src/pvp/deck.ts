import deckData from '../../data/duel-decks.json';
import { REACTIONS, lookupListedReaction, reactionCardOptions, substance } from '../engine/data';
import { conditionText } from '../engine/equation';
import type { Reaction } from '../engine/data';

export const DUEL_HAND_SIZE = 9;

const DECKS: string[][][] = deckData;

/** 随机选择方案、起始回合、方向及牌面顺序，保留生成时优化的相邻回合顺序。 */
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
  const start = Math.floor(random() * deck.length);
  const direction = random() < .5 ? -1 : 1;
  return deck.map((_, index) => shuffle(deck[(start + index * direction + deck.length) % deck.length].slice()));
}

export function duelReaction(cards: string[]): { id: string; reaction: Reaction } | null {
  if (cards.length < 1 || cards.length > 3 || new Set(cards).size !== cards.length) return null;
  return lookupListedReaction(cards);
}

// 只有实际可通过联机选牌判定的组合才计入统计，别名也归入同一条方程式。
const variants = Object.keys(REACTIONS).flatMap((id) => reactionCardOptions(id)
  .filter((cards) => duelReaction(cards)?.id === id)
  .map((cards) => ({ id, cards })));

/** 只提示当前手牌中恰好缺少的一种反应物；不把未收录的组合解释成绝对不反应。 */
export function duelSelectionHint(selected: string[], hand: string[]): string {
  if (selected.length > 0 && selected.length < 3 && new Set(selected).size === selected.length) {
    const match = variants.find(({ cards }) => cards.length === selected.length + 1 &&
      selected.every(id => cards.includes(id)) && cards.every(id => hand.includes(id)));
    if (match) {
      const missing = match.cards.find(id => !selected.includes(id))!;
      return `试试再加入${substance(missing).name}，反应条件为${conditionText(REACTIONS[match.id])}。`;
    }
  }
  return '这组试剂暂未匹配到对战题库中的反应，请检查所需条件和其他反应物后重选。';
}

export function optionsFor(hand: string[]) {
  const cards = new Set(hand);
  const known = new Set<string>();
  for (const variant of variants) {
    if (variant.cards.every((card) => cards.has(card))) known.add(variant.id);
  }
  return known;
}

export function swapOptions(hand: string[], index: number, otherRounds: ReadonlySet<string> = new Set(), disjoint = false,
  reagentPriority: ReadonlyMap<string, number> = new Map()) {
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
    .sort((a, b) => a.overlap - b.overlap || (reagentPriority.get(a.card) ?? 0) - (reagentPriority.get(b.card) ?? 0)
      || b.fresh - a.fresh || b.added - a.added || a.card.localeCompare(b.card))
    .slice(0, 2).map((entry) => entry.card);
}

/** 同一方案的其他回合用于换牌排序，兼容更新前已发出六张手牌的房间。 */
export function swapOptionsForRound(hand: string[], hands: string[][], round: number) {
  const reserved = new Set<string>();
  const reagentPriority = new Map<string, number>();
  for (const [index, otherHand] of hands.entries()) {
    if (index === round - 1) continue;
    for (const id of optionsFor(otherHand)) reserved.add(id);
    for (const card of otherHand) {
      const penalty = Math.abs(index - (round - 1)) === 1 ? 10 : 1;
      reagentPriority.set(card, (reagentPriority.get(card) ?? 0) + penalty);
    }
  }
  return hand.map((_, index) => swapOptions(hand, index, reserved, hand.length === DUEL_HAND_SIZE, reagentPriority));
}
