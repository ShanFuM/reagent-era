import assert from 'node:assert/strict';
import deckData from '../data/duel-decks.json';
import { REACTIONS } from '../src/engine/data';
import { CHEMISTS, CHEMIST_IDS } from '../src/pvp/chemists';
import type { ChemistId } from '../src/pvp/chemists';
import { applyDuelSwap, attackImpact, canDuelSwap, coefficientsOf, duelAttack, duelDamageProfile, MAX_HP, MAX_ROUNDS, optionsFor,
  settleDuel, swapOptionsForRound } from '../src/pvp/rules';
import type { Fighter, Move } from '../src/pvp/rules';

// Equal skill on both sides. Recognition and accuracy are model assumptions, not player telemetry.
const profiles = [
  { name: '入门', correct: [.82, .57, .30, .13], wrong: [.08, .17, .24, .22], recognition: .45, noise: 1.8 },
  { name: '熟练', correct: [.97, .88, .69, .44], wrong: [.02, .07, .13, .17], recognition: .75, noise: .8 },
  { name: '高手', correct: [.995, .98, .94, .83], wrong: [.002, .015, .045, .10], recognition: 1, noise: .25 },
  { name: '完美配平', correct: [1, 1, 1, 1], wrong: [0, 0, 0, 0], recognition: 1, noise: .05 },
] as const;
type Profile = typeof profiles[number];

const difficulties = ['基础', '进阶', '困难', '专家'];
const rebalanced = !process.argv.includes('--legacy');
const seedSalt = Number(process.argv.find(arg => arg.startsWith('--seed='))?.split('=')[1] ?? 0) >>> 0;
const choices = Object.fromEntries(Object.entries(REACTIONS).map(([id, reaction]) => {
  const coefficients = coefficientsOf(reaction);
  const profile = duelDamageProfile(reaction);
  const moves: [Move, Move, Move] = [
    { reactionId: id, coefficients },
    { reactionId: id, coefficients: coefficients.map((n, index) => index === 0 ? (n === 30 ? 29 : n + 1) : n) },
    { reactionId: id, coefficients: null },
  ];
  return [id, { id, tier: difficulties.indexOf(profile.difficulty), moves, base: [profile.base + profile.bonus, profile.wrong, profile.base] }];
}));
type Choice = typeof choices[string];

interface Swap { added: string[] }
interface Round { cards: Choice[]; swaps: Map<string, Swap> }

// Precompute the server's actual allowed hands, including the two suggested swaps per card.
const plans = deckData.map((hands, deckIndex) => {
  const start = (deckIndex + seedSalt) % MAX_ROUNDS;
  const ordered = hands.map((_, n) => hands[(start + ((deckIndex + seedSalt) % 2 ? -n : n) + MAX_ROUNDS) % MAX_ROUNDS]);
  return ordered.map((hand, round): Round => {
    const available = optionsFor(hand);
    const swaps = new Map<string, Swap>();
    for (const [index, candidates] of swapOptionsForRound(hand, ordered, round + 1).entries()) {
      for (const reagent of candidates) {
        const changed = hand.slice();
        changed[index] = reagent;
        const added = [...optionsFor(changed)].filter(id => !available.has(id));
        for (const id of added) if (!swaps.has(id)) swaps.set(id, { added });
      }
    }
    return { cards: [...available].sort().map(id => choices[id]), swaps };
  });
});

function random(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
}

function value(fighter: Fighter, opponent: Fighter, choice: Choice, profile: Profile) {
  const weights = [profile.correct[choice.tier], profile.wrong[choice.tier],
    1 - profile.correct[choice.tier] - profile.wrong[choice.tier]];
  const likelyShield = (opponent.chemist === 'lavoisier' && opponent.uses < 2) ||
    (opponent.chemist === 'curie' && opponent.uses === 0 && opponent.hp <= 50);
  let result = 0;
  for (const [index, weight] of weights.entries()) {
    if (weight <= 0) continue;
    const attack = duelAttack(fighter, choice.moves[index], true, rebalanced);
    result += weight * (attack.damage + attack.healing + attack.shield * .95 + (likelyShield ? attack.pierce * .75 : 0));
  }
  return result;
}

function decide(fighter: Fighter, opponent: Fighter, round: Round, number: number, profile: Profile, seed: number) {
  const rng = random(seed);
  let best = round.cards[0];
  let bestValue = -Infinity;
  const recognized = round.cards.filter(() => rng() < profile.recognition);
  for (const choice of recognized.length ? recognized : [round.cards[Math.floor(rng() * round.cards.length)]]) {
    const score = value(fighter, opponent, choice, profile) + (rng() - .5) * profile.noise;
    if (score > bestValue) { best = choice; bestValue = score; }
  }
  let chosenFighter = fighter;
  // A swap is used only when the new reaction is worth giving up the resource.
  if (canDuelSwap(fighter, rebalanced)) {
    let swapValue = bestValue + (number < 3 ? 1.5 : .3);
    for (const [id, swap] of round.swaps) {
      if (rng() >= profile.recognition) continue;
      const choice = choices[id];
      const updated = applyDuelSwap(fighter, swap.added, rebalanced);
      const score = value(updated, opponent, choice, profile) + (rng() - .5) * profile.noise;
      if (score > swapValue) {
        best = choice;
        chosenFighter = updated;
        swapValue = score;
      }
    }
  }
  // The accuracy draw is independent of the number of choices and character-specific effects.
  const accuracy = random(seed ^ 0x4e2f1b9d)();
  const outcome = accuracy < profile.correct[best.tier] ? 0 : accuracy < profile.correct[best.tier] + profile.wrong[best.tier] ? 1 : 2;
  return { fighter: chosenFighter, move: best.moves[outcome], base: best.base[outcome], swapped: chosenFighter !== fighter };
}

interface Stats { games: number; wins: number; draws: number; rounds: number; used: number; uses: number; benefit: number }
const blank = (): Stats => ({ games: 0, wins: 0, draws: 0, rounds: 0, used: 0, uses: 0, benefit: 0 });
const newFighter = (chemist: ChemistId): Fighter => ({ chemist, hp: MAX_HP, uses: 0, seen: {} });
const score = (stats: Stats) => (stats.wins + stats.draws / 2) / stats.games * 100;
const percent = (n: number) => n.toFixed(1);

let simulations = 0;
const overall = Object.fromEntries(CHEMIST_IDS.map(id => [id, blank()])) as Record<ChemistId, Stats>;
for (const profile of profiles) {
  const totals = Object.fromEntries(CHEMIST_IDS.map(id => [id, blank()])) as Record<ChemistId, Stats>;
  const pairs = Object.fromEntries(CHEMIST_IDS.map(id => [id,
    Object.fromEntries(CHEMIST_IDS.map(opponent => [opponent, blank()]))])) as Record<ChemistId, Record<ChemistId, Stats>>;
  for (let i = 0; i < CHEMIST_IDS.length; i++) {
    for (let j = i + 1; j < CHEMIST_IDS.length; j++) {
      for (const [deckIndex, plan] of plans.entries()) {
        for (const mirror of [false, true]) {
          const ids: [ChemistId, ChemistId] = mirror ? [CHEMIST_IDS[j], CHEMIST_IDS[i]] : [CHEMIST_IDS[i], CHEMIST_IDS[j]];
          let fighters: [Fighter, Fighter] = [newFighter(ids[0]), newFighter(ids[1])];
          const benefit = [0, 0];
          let winner: 0 | 1 | 'draw' | null = null;
          let round = 0;
          for (; round < MAX_ROUNDS && winner === null; round++) {
            const seed = Math.imul(deckIndex + 1, 0x9e3779b1) ^ Math.imul(round + 1, 0x85ebca6b) ^ seedSalt;
            const a = decide(fighters[0], fighters[1], plan[round], round + 1, profile, seed ^ 0x632be59b);
            const b = decide(fighters[1], fighters[0], plan[round], round + 1, profile, seed ^ 0x9514f3ad);
            const result = settleDuel([a.fighter, b.fighter], [a.move, b.move], round + 1, true, rebalanced);
            for (const seat of [0, 1] as const) {
              const own = result.attacks[seat];
              const incoming = result.attacks[seat === 0 ? 1 : 0];
              const base = seat === 0 ? a.base : b.base;
              benefit[seat] += own.damage - base + own.healing + attackImpact(incoming, own).blocked
                + Math.min(own.pierce, incoming.shield, own.damage);
            }
            fighters = result.fighters;
            winner = result.winner;
          }
          assert.notEqual(winner, null);
          simulations++;
          for (const seat of [0, 1] as const) {
            const id = ids[seat], other = ids[seat === 0 ? 1 : 0];
            for (const stats of [totals[id], pairs[id][other], overall[id]]) {
              stats.games++;
              stats.wins += Number(winner === seat);
              stats.draws += Number(winner === 'draw');
              stats.rounds += round;
              stats.used += Number(fighters[seat].uses > 0);
              stats.uses += fighters[seat].uses;
              stats.benefit += benefit[seat];
            }
          }
        }
      }
    }
  }
  console.log(`\n${profile.name}：${Object.values(totals).reduce((sum, s) => sum + s.games, 0) / 2} 局`);
  for (const id of CHEMIST_IDS) {
    const s = totals[id];
    const rates = CHEMIST_IDS.filter(other => other !== id).map(other => score(pairs[id][other]));
    if (rebalanced && process.argv.includes('--assert')) {
      assert(score(s) >= 42 && score(s) <= 58, `${profile.name} ${id} 整体得分率超出范围`);
      assert(rates.every(rate => rate >= 33 && rate <= 67), `${profile.name} ${id} 存在明显失衡的对阵`);
      assert(s.used / s.games >= .9, `${profile.name} ${id} 祝福触发率不足`);
    }
    console.log(`${CHEMISTS[id].name.padEnd(5)} 得分率 ${percent(score(s))}% 触发 ${percent(s.used / s.games * 100)}% 次数 ${(s.uses / s.games).toFixed(2)} 收益 ${(s.benefit / s.games).toFixed(1)}  对阵 ${percent(Math.min(...rates))}–${percent(Math.max(...rates))}%`);
  }
  console.log('对阵得分率（同角色略）：');
  console.log('角色\t' + CHEMIST_IDS.map(id => CHEMISTS[id].name).join('\t'));
  for (const id of CHEMIST_IDS) console.log(CHEMISTS[id].name + '\t' + CHEMIST_IDS.map(other => other === id ? '—' : percent(score(pairs[id][other]))).join('\t'));
}
console.log('\n综合得分率：' + CHEMIST_IDS.map(id => `${CHEMISTS[id].name} ${percent(score(overall[id]))}%`).join(' · '));
console.log(`\n完成 ${simulations} 局等水平、镜像换边测试。得分率 = 胜率 + 0.5 × 平局率。收益为实际伤害增量、格挡、回复及穿透（换牌策略收益另见触发率与得分率）。`);
