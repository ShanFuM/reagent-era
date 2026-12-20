import assert from 'node:assert/strict';
import { REACTIONS } from '../src/engine/data';
import { CHEMIST_IDS } from '../src/pvp/chemists';
import type { ChemistId } from '../src/pvp/chemists';
import { attackImpact, coefficientsOf, duelReaction, isBalanced, MAX_HP, MAX_ROUNDS, optionsFor, settleDuel,
  shuffledHands, swapOptions } from '../src/pvp/rules';
import type { Fighter, Move } from '../src/pvp/rules';

assert.equal(CHEMIST_IDS.length, 8);
assert.deepEqual(shuffledHands(17), shuffledHands(17));
assert.notDeepEqual(shuffledHands(17), shuffledHands(18));
const hands = shuffledHands(17);
for (const hand of hands) {
  assert.equal(hand.length, 6);
  assert(optionsFor(hand).size >= 2);
  for (let index = 0; index < hand.length; index++) {
    const choices = swapOptions(hand, index);
    assert.equal(new Set(choices).size, choices.length);
    for (const reagent of choices) {
      assert(!hand.includes(reagent));
      const changed = hand.slice();
      changed[index] = reagent;
      const without = optionsFor(hand.filter((_, at) => at !== index));
      assert([...optionsFor(changed)].some((id) => !without.has(id)));
    }
  }
}
const available = hands.map(optionsFor);
assert(available.filter((hand) => [...hand].some((id) => REACTIONS[id].condition === '通电')).length >= 2);
assert.equal(duelReaction(['HCl', 'Zn'])?.id, 'r01');
assert.equal(duelReaction(['HCl', 'HCl']), null);
assert(!isBalanced(REACTIONS.r01, coefficientsOf(REACTIONS.r01).map((n) => n * 2)));

const fighter = (chemist: ChemistId, hp = MAX_HP, uses = 0): Fighter => ({ chemist, hp, uses, seen: {} });
const move = (id: string, correct = true): Move =>
  ({ reactionId: id, coefficients: correct ? coefficientsOf(REACTIONS[id]) : null });
const none: Move = { reactionId: null, coefficients: null };
const compare = (chemist: ChemistId, id: string, hp = MAX_HP, correct = true) =>
  settleDuel([fighter(chemist, hp), fighter('mendeleev')], [move(id, correct), none], 1);

assert.equal(compare('lavoisier', 'r01').attacks[0].shield, 6);
assert.equal(compare('boyle', 'r01', MAX_HP, false).attacks[0].damage, 23);
assert.equal(compare('avogadro', 'r01').attacks[0].damage, 24);
assert.equal(compare('avogadro', 'r01', MAX_HP, false).attacks[0].damage, 13);
assert.equal(compare('faraday', 'r130').attacks[0].pierce, 5);
assert.equal(compare('arrhenius', 'r12').attacks[0].damage, 24);
assert.equal(compare('sorensen', 'r12', MAX_HP - 5).fighters[0].hp, MAX_HP);
assert.equal(compare('sorensen', 'r12').fighters[0].uses, 0);
assert.equal(compare('curie', 'r12', 35).attacks[0].shield, 12);
assert.equal(compare('curie', 'r12', 36).attacks[0].shield, 0);

const simultaneous = settleDuel([fighter('mendeleev', 12), fighter('mendeleev', 10)],
  [move('r01'), move('r12')], 2);
assert.deepEqual(simultaneous.fighters.map(({ hp }) => hp), [0, 0]);
assert.equal(simultaneous.winner, 'draw');
const shield = settleDuel([fighter('lavoisier'), fighter('faraday')], [move('r12'), move('r130')], 1);
assert.equal(shield.fighters[0].hp, MAX_HP - 22);
assert.deepEqual(attackImpact(shield.attacks[1], shield.attacks[0]), { damage: 22, blocked: 1 });
assert.deepEqual(attackImpact({ ...shield.attacks[1], damage: 3, pierce: 0 }, shield.attacks[0]), { damage: 0, blocked: 3 });
assert.equal(settleDuel([fighter('boyle', 20), fighter('faraday', 18)], [none, none], MAX_ROUNDS).winner, 0);
assert.equal(settleDuel([fighter('boyle', 20), fighter('faraday', 18)], [none, none], 1).winner, null);
assert.equal(settleDuel([fighter('boyle', 30, 1), fighter('faraday')], [move('r01'), none], 1).attacks[0].blessing, null);
const repeated = compare('mendeleev', 'r01').fighters[0];
assert(settleDuel([repeated, fighter('mendeleev')], [move('r01'), none], 2).attacks[0].damage < 18);
console.log('✓ 八位化学家、八组发牌、换牌有效性、配平、同步伤害与平局规则');
