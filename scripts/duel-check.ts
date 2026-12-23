import assert from 'node:assert/strict';
import deckData from '../data/duel-decks.json';
import { REACTIONS, reactionCardOptions, SUBSTANCES, lookupReaction } from '../src/engine/data';
import { duelSelectionHint } from '../src/pvp/deck';
import { CHEMISTS, CHEMIST_IDS } from '../src/pvp/chemists';
import type { ChemistId } from '../src/pvp/chemists';
import { applyDuelSwap, attackImpact, canDuelSwap, coefficientsOf, duelDamageProfile, duelReaction, DUEL_HAND_SIZE, isBalanced, MAX_HP, MAX_ROUNDS, optionsFor, settleDuel,
  shuffledHands, swapOptions, swapOptionsForRound } from '../src/pvp/rules';
import type { Fighter, Move } from '../src/pvp/rules';

assert.equal(CHEMIST_IDS.length, 8);
assert.equal(CHEMISTS.curie.full, '玛丽·居里');
assert.equal(CHEMISTS.curie.title, '透视的祝福');
assert.deepEqual(shuffledHands(17), shuffledHands(17));
assert.notDeepEqual(shuffledHands(17), shuffledHands(18));
assert.equal(DUEL_HAND_SIZE, 9);
const copperNitrate = duelReaction(['HNO3', 'Cu(OH)2']);
assert(copperNitrate);
assert.equal(copperNitrate.reaction.type, '中和');
assert.deepEqual(copperNitrate.reaction.products, [['Cu(NO3)2', 1], ['H2O', 2]]);
assert(isBalanced(copperNitrate.reaction, [1, 2, 1, 2]));
assert.equal(duelReaction(['Cu(OH)2', 'HNO3'])?.id, copperNitrate.id);
for (const id of ['Mg(OH)2', 'Fe(OH)3', 'NaOH', 'CaO', 'CaCO3']) assert(duelReaction([id, 'HNO3']));
const alumina = duelReaction(['HCl', 'Al2O3']);
assert(alumina);
assert.deepEqual(alumina.reaction.products, [['AlCl3', 2], ['H2O', 3]]);
assert(isBalanced(alumina.reaction, [1, 6, 2, 3]));
assert(alumina.reaction.otherConditions?.some(({ outcome }) => outcome.includes('[Al(OH)₄]')));
assert.equal(duelReaction(['Al2O3', 'HCl'])?.id, alumina.id);
const sulfide = duelReaction(['Na2S', 'O2']);
assert(sulfide);
assert.deepEqual(sulfide.reaction.products, [['Na2SO4', 1]]);
assert(isBalanced(sulfide.reaction, [1, 2, 1]));
assert(sulfide.reaction.otherConditions?.some(({ outcome }) => outcome.includes('Na₂S₂O₃')));
assert.equal(duelReaction(['H2O', 'O2', 'Na2S'])?.id, sulfide.id);
const ferrousOxidation = duelReaction(['O2', 'FeCl2']);
assert.equal(ferrousOxidation?.id, 'r543');
assert(isBalanced(ferrousOxidation!.reaction, [12, 3, 6, 8, 4]));
assert.equal(duelReaction(['FeCl2', 'O2', 'H2O'])?.id, 'r543');
assert.equal(duelReaction(['FeCl2', 'O2', 'HCl'])?.id, 'r161');
for (const cards of [['FeCl3','Zn'], ['CuSO4','KI'], ['NaHCO3','KOH'], ['HNO3','Na2SO3'], ['AlCl3','Na2SO3'], ['CaO','NH4Cl'], ['Na[Al(OH)4]','HCl'], ['C2H5OH','CuO'], ['AgCl'], ['NH3','AlCl3','H2O']]) {
  assert(duelReaction(cards), `缺少教材规律反应 ${cards.join('+')}`);
}
for (const cards of [['BaCl2','Na2S'], ['FeSO4','H2S'], ['NaCl','Na2SO4'], ['Cu','HCl'], ['FeCl2','NaCl'], ['HCl','H2O']]) {
  assert.equal(duelReaction(cards), null, `误判 ${cards.join('+')}`);
}
assert(duelSelectionHint(['KMnO4', 'FeSO4'], ['KMnO4', 'FeSO4', 'H2SO4']).includes('硫酸'));
assert(duelSelectionHint(['NaCl', 'Na2SO4'], ['NaCl', 'Na2SO4']).includes('暂未匹配'));

// 枚举全卡池，而不仅是抽到的某套手牌；任何单人规则新支持的常规组合都需要显式收录。
const catalog = new Map<string, string>();
const cardKey = (cards: string[]) => [...cards].sort().join('+');
for (const id of Object.keys(REACTIONS)) {
  for (const cards of reactionCardOptions(id)) {
    const key = cardKey(cards);
    assert(!catalog.has(key), `重复选牌签名 ${key}`);
    catalog.set(key, id);
  }
}
const allCards = [...new Set(Object.keys(REACTIONS).flatMap(id => reactionCardOptions(id)).flat())].sort();
let combinationCount = 0;
let validCombinationCount = 0;
const verifyCombination = (cards: string[]) => {
  combinationCount++;
  const expected = catalog.get(cardKey(cards));
  const found = duelReaction(cards);
  assert.equal(found?.id, expected, `全库选牌不一致 ${cards.join('+')}`);
  assert.equal(duelReaction([...cards].reverse())?.id, expected);
  if (expected) validCombinationCount++;
  if (cards.length === 2) assert.equal(lookupReaction(cards)?.id, expected,
    `单人化学规则已支持但联机未收录 ${cards.join('+')}`);
};
for (let i = 0; i < allCards.length; i++) {
  verifyCombination([allCards[i]]);
  for (let j = i + 1; j < allCards.length; j++) {
    verifyCombination([allCards[i], allCards[j]]);
    for (let k = j + 1; k < allCards.length; k++) verifyCombination([allCards[i], allCards[j], allCards[k]]);
  }
}
assert.equal(validCombinationCount, catalog.size);
console.log(`✓ 全卡池 ${allCards.length} 种试剂 · ${combinationCount} 个单、双、三选组合 · ${validCombinationCount} 个已支持的选牌签名`);

const covered = new Set<string>();
const appearances = new Map<string, number>();
const dealtReagents = new Set<string>();
const plannedDecks = new Set<string>();
let smallestRound = Infinity;
let largestRound = 0;
let smallestMatch = Infinity;
let largestMatch = 0;
let smallestReagents = Infinity;
let largestReagents = 0;
let adjacentOverlaps = 0;
for (const deck of deckData) {
  assert.equal(deck.length, MAX_ROUNDS);
  const signature = deck.map((hand) => hand.slice().sort().join('+')).sort().join('|');
  assert(!plannedDecks.has(signature), '重复的发牌方案');
  plannedDecks.add(signature);
  const used = new Set<string>();
  const reagentCounts = new Map<string, number>();
  let electrolysis = 0;
  let neutralisation = 0;
  let gas = 0;
  for (const [round, hand] of deck.entries()) {
    assert.equal(hand.length, DUEL_HAND_SIZE);
    assert.equal(new Set(hand).size, DUEL_HAND_SIZE);
    for (const reagent of hand) {
      assert(Object.hasOwn(SUBSTANCES, reagent));
      dealtReagents.add(reagent);
      reagentCounts.set(reagent, (reagentCounts.get(reagent) ?? 0) + 1);
    }
    const nextHand = deck[(round + 1) % deck.length];
    const overlap = hand.filter(reagent => nextHand.includes(reagent)).length;
    assert(overlap <= 1, '相邻回合至少八张新试剂');
    adjacentOverlaps += overlap;
    const available = optionsFor(hand);
    assert(available.size >= 8);
    assert(new Set([...available].map((id) => REACTIONS[id].type)).size >= 3);
    smallestRound = Math.min(smallestRound, available.size);
    largestRound = Math.max(largestRound, available.size);
    electrolysis += Number([...available].some((id) => REACTIONS[id].condition === '通电'));
    neutralisation += Number([...available].some((id) => REACTIONS[id].type === '中和'));
    gas += Number([...available].some((id) => REACTIONS[id].gas?.length));
    for (const id of available) {
      assert(!used.has(id), `同一局跨回合重复 ${id}`);
      used.add(id);
      covered.add(id);
    }

    const other = new Set(deck.flatMap((otherHand, index) => index === round ? [] : [...optionsFor(otherHand)]));
    const swaps = swapOptionsForRound(hand, deck, round + 1);
    assert(swaps.some((choices) => choices.length > 0), '门捷列夫必须有可换试剂');
    for (const [index, choices] of swaps.entries()) {
      assert(choices.length <= 2 && new Set(choices).size === choices.length);
      for (const reagent of choices) {
        assert(!hand.includes(reagent));
        const changed = hand.slice();
        changed[index] = reagent;
        const updated = optionsFor(changed);
        assert([...updated].some((id) => !available.has(id)));
        assert([...updated].every((id) => !other.has(id)), '换牌引入了其他回合的方程式');
      }
    }
  }
  assert(used.size >= 100);
  assert(reagentCounts.size >= 54, '整局必须至少包含 54 种试剂');
  assert([...reagentCounts.values()].every(count => count <= 3), '任何基础试剂至多出现在三回合');
  smallestReagents = Math.min(smallestReagents, reagentCounts.size);
  largestReagents = Math.max(largestReagents, reagentCounts.size);
  for (const id of used) appearances.set(id, (appearances.get(id) ?? 0) + 1);
  assert(electrolysis >= 2 && neutralisation >= 3 && gas >= 3);
  smallestMatch = Math.min(smallestMatch, used.size);
  largestMatch = Math.max(largestMatch, used.size);
}
assert(plannedDecks.size >= 128);
assert.deepEqual(covered, new Set(Object.keys(REACTIONS)));
assert([...appearances.values()].every(count => count >= 4), '每条方程式至少出现在四种发牌方案中');
assert.deepEqual(dealtReagents, new Set(Object.keys(REACTIONS).flatMap((id) => reactionCardOptions(id)).flat()));

const hands = shuffledHands(17);
for (let seed = 0; seed < 512; seed++) {
  const deal = shuffledHands(Math.imul(seed, 2654435761));
  assert(deal.every((hand, index) => index === 0 || hand.filter(card => deal[index - 1].includes(card)).length <= 1));
}
for (const hand of hands) {
  assert.equal(hand.length, DUEL_HAND_SIZE);
  const bruteForce = new Set<string>();
  for (let i = 0; i < hand.length; i++) {
    const combinations = [[hand[i]]];
    for (let j = i + 1; j < hand.length; j++) {
      combinations.push([hand[i], hand[j]]);
      for (let k = j + 1; k < hand.length; k++) combinations.push([hand[i], hand[j], hand[k]]);
    }
    for (const cards of combinations) {
      const result = duelReaction(cards);
      if (result) bruteForce.add(result.id);
    }
  }
  assert.deepEqual(optionsFor(hand), bruteForce);
  for (let index = 0; index < hand.length; index++) {
    const choices = swapOptions(hand, index);
    assert.equal(new Set(choices).size, choices.length);
    for (const reagent of choices) {
      assert(!hand.includes(reagent));
      const changed = hand.slice();
      changed[index] = reagent;
      assert([...optionsFor(changed)].some((id) => !optionsFor(hand).has(id)));
    }
  }
}
const available = hands.map(optionsFor);
assert(available.filter((hand) => [...hand].some((id) => REACTIONS[id].condition === '通电')).length >= 2);
assert.deepEqual(swapOptions(hands[0], -1), []);
assert(swapOptionsForRound(['Zn', 'HCl', 'NaOH', 'CuSO4', 'H2O', 'CaCO3'],
  [['Zn', 'HCl', 'NaOH', 'CuSO4', 'H2O', 'CaCO3']], 1).some((choices) => choices.length > 0));
assert.equal(duelReaction(['HCl', 'Zn'])?.id, 'r01');
assert.equal(duelReaction(['HCl', 'HCl']), null);
assert(!isBalanced(REACTIONS.r01, coefficientsOf(REACTIONS.r01).map((n) => n * 2)));

const fighter = (chemist: ChemistId, hp = MAX_HP, uses = 0): Fighter => ({ chemist, hp, uses, seen: {} });
const move = (id: string, correct = true): Move =>
  ({ reactionId: id, coefficients: correct ? coefficientsOf(REACTIONS[id]) : null });
const none: Move = { reactionId: null, coefficients: null };
const compare = (chemist: ChemistId, id: string, hp = MAX_HP, correct = true) =>
  settleDuel([fighter(chemist, hp), fighter('mendeleev')], [move(id, correct), none], 1);

assert.equal(compare('lavoisier', 'r01').attacks[0].shield, 5);
assert.equal(compare('boyle', 'r01', MAX_HP, false).attacks[0].damage, 22);
assert.equal(compare('avogadro', 'r01').attacks[0].damage, 21);
assert.equal(compare('avogadro', 'r01', MAX_HP, false).attacks[0].damage, 12);
assert.equal(compare('faraday', 'r130').attacks[0].pierce, 5);
assert.equal(compare('faraday', 'r01').attacks[0].blessingDamage, 5);
assert.equal(compare('faraday', 'r01').attacks[0].pierce, 0);
assert.equal(compare('faraday', 'r12').attacks[0].blessing, null);
assert.equal(compare('arrhenius', 'r12').attacks[0].damage, 22);
assert.equal(compare('arrhenius', 'r22', MAX_HP, false).attacks[0].blessingDamage, 4);
assert.equal(compare('arrhenius', 'r22').attacks[0].blessingDamage, 6);
assert.equal(compare('sorensen', 'r01', MAX_HP - 15).attacks[0].healing, 5);
assert.equal(compare('sorensen', 'r12', MAX_HP - 5).fighters[0].hp, MAX_HP);
assert.equal(compare('sorensen', 'r12').fighters[0].uses, 0);
assert.equal(compare('curie', 'r12', 45).attacks[0].shield, 10);
assert.equal(compare('curie', 'r12', 46).attacks[0].shield, 0);
assert.equal(compare('curie', 'r12', 45, false).attacks[0].shield, 0);

const mendeleev = fighter('mendeleev');
assert(canDuelSwap(mendeleev));
const firstSwap = applyDuelSwap(mendeleev, ['r01']);
assert.equal(firstSwap.uses, 1);
assert(!canDuelSwap(firstSwap), '同回合不得重复换牌');
const swapped = settleDuel([firstSwap, fighter('boyle')], [move('r01'), none], 1);
assert.equal(swapped.attacks[0].blessingDamage, 5);
assert.equal(swapped.fighters[0].uses, 1, '换牌奖励不得重复消耗次数');
assert(canDuelSwap(swapped.fighters[0]));
assert.equal(swapped.fighters[0].swapReward, undefined);
const secondSwap = applyDuelSwap(swapped.fighters[0], ['r12']);
const unused = settleDuel([secondSwap, fighter('boyle')], [move('r01'), none], 2);
assert.equal(unused.attacks[0].blessing, null, '原手牌反应没有换牌奖励');
assert.equal(unused.fighters[0].uses, 2);
assert(!canDuelSwap(unused.fighters[0]));
assert.equal(settleDuel([unused.fighters[0], fighter('boyle')], [move('r12'), none], 3).attacks[0].blessing, null);
const legacySwap = applyDuelSwap(mendeleev, ['r01'], false);
assert(!canDuelSwap(legacySwap, false));
assert.equal(settleDuel([legacySwap, fighter('boyle')], [move('r01'), none], 1, true, false).attacks[0].blessing, null);
assert.equal(settleDuel([fighter('lavoisier'), fighter('boyle')], [move('r01'), none], 1, true, false).attacks[0].shield, 6);

const simultaneous = settleDuel([fighter('mendeleev', 12), fighter('mendeleev', 10)],
  [move('r01'), move('r12')], 2);
assert.deepEqual(simultaneous.fighters.map(({ hp }) => hp), [0, 0]);
assert.equal(simultaneous.winner, 'draw');
const shield = settleDuel([fighter('lavoisier'), fighter('faraday')], [move('r12'), move('r130')], 1);
assert.equal(shield.fighters[0].hp, MAX_HP - 21);
assert.deepEqual(attackImpact(shield.attacks[1], shield.attacks[0]), { damage: 21, blocked: 0 });
assert.deepEqual(attackImpact({ ...shield.attacks[1], damage: 3, pierce: 0 }, shield.attacks[0]), { damage: 0, blocked: 3 });
assert.equal(settleDuel([fighter('boyle', 20), fighter('faraday', 18)], [none, none], MAX_ROUNDS).winner, 0);
assert.equal(settleDuel([fighter('boyle', 20), fighter('faraday', 18)], [none, none], 1).winner, null);
assert.equal(settleDuel([fighter('boyle', 30, 1), fighter('faraday')], [move('r01'), none], 1).attacks[0].blessing, null);
const repeated = compare('mendeleev', 'r01').fighters[0];
assert(settleDuel([repeated, fighter('mendeleev')], [move('r01'), none], 2).attacks[0].damage < 16);
const tiers = new Set<string>();
for (const [id, reaction] of Object.entries(REACTIONS)) {
  const profile = duelDamageProfile(reaction);
  tiers.add(profile.difficulty);
  const correct = compare('mendeleev', id).attacks[0];
  const skipped = compare('mendeleev', id, MAX_HP, false).attacks[0];
  const wrong = settleDuel([fighter('mendeleev'), fighter('mendeleev')],
    [{ reactionId: id, coefficients: coefficientsOf(reaction).map(n => n * 2) }, none], 1).attacks[0];
  assert.equal(correct.damage, profile.base + profile.bonus);
  assert.equal(correct.balanceBonus, profile.bonus);
  assert.equal(correct.difficulty, profile.difficulty);
  assert.equal(skipped.damage, profile.base);
  assert.equal(skipped.balanceBonus, 0);
  assert.equal(wrong.damage, profile.wrong);
  assert(wrong.damage < skipped.damage && skipped.damage < correct.damage);
}
assert.deepEqual(tiers, new Set(['基础', '进阶', '困难', '专家']));
assert.equal(settleDuel([fighter('mendeleev'), fighter('mendeleev')], [move('r01'), none], 1, false).attacks[0].damage, 18);
console.log(`✓ ${plannedDecks.size} 套发牌 · ${dealtReagents.size} 种试剂 · ${covered.size} 条方程式 · 每回合 ${smallestRound}–${largestRound} 条 · 每局 ${smallestMatch}–${largestMatch} 条，同局无重复`);
console.log(`✓ 每局 ${smallestReagents}–${largestReagents} 种不同试剂 · ${adjacentOverlaps} 张相邻回合重复试剂 / ${plannedDecks.size * MAX_ROUNDS} 对相邻手牌`);
console.log('✓ 八位化学家、换牌、全题库四级难度、配平奖励、同步伤害与平局规则');
