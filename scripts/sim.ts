/**
 * 无头对战模拟：用随机策略把所有关卡各打若干遍，检查
 * 1) 战斗循环不会卡死；2) 不会抛出异常；3) 胜负分布合理。
 *
 * 构建：vite build --ssr scripts/sim.ts --outDir .sim
 * 运行：node .sim/sim.js
 */
import { LEVELS, lookupReaction } from '../src/engine/data';
import assert from 'node:assert/strict';
import {
  advance,
  chainView,
  confirmBalance,
  createBattle,
  resolveMisfire,
  skipBalance,
  submitSelection,
  toggleBoost,
  toggleCard,
  useHint,
} from '../src/engine/battle';
import type { BattleState } from '../src/engine/battle';

// 走玩家实际出招入口，覆盖「能配平但未约分」和最后一击的校对卡。
const testLevel = LEVELS.find((level) => level.id === 3)!;
const testHand = ['Fe', 'HCl'];
const ferrousBattle = submitSelection({ ...createBattle(LEVELS.find(level => level.id === 7)!), hand: ['O2', 'FeCl2'], selected: [0, 1] });
assert.equal(ferrousBattle.phase, 'balance');
assert.equal(ferrousBattle.pendingKey, 'r543');
assert.equal(confirmBalance(ferrousBattle, [12, 3, 6, 8, 4], true).lastResult?.accuracy, 'perfect');
const testBattle = { ...createBattle(testLevel), hand: testHand, enemyHp: 1 };
const selected = testHand.reduce((state, _, i) => toggleCard(state, i), testBattle);
const balance = submitSelection(selected);
assert.equal(balance.phase, 'balance');
assert.match(confirmBalance(balance, [1, 1, 1, 1], true).lastResult?.balanceFeedback ?? '', /H、Cl|Cl、H/);
const multiple = confirmBalance(balance, [2, 4, 2, 2], true);
assert.equal(multiple.lastResult?.accuracy, 'wrong');
assert.match(multiple.lastResult?.balanceFeedback ?? '', /同时除以 2/);
assert.equal(confirmBalance(balance, [1, 2, 1, 0.5], true).lastResult?.accuracy, 'wrong');
assert.match(skipBalance(balance, true).lastResult?.balanceFeedback ?? '', /时间已用尽/);
const finish = confirmBalance(balance, [1, 2, 1, 1], true);
assert.equal(finish.lastResult?.accuracy, 'perfect');
assert.equal(finish.phase, 'resolving');
const won = advance(finish);
assert.equal(won.phase, 'win');
assert.equal(won.stats.turns, 1);
const misfire = submitSelection({ ...testBattle, hand: [...testHand, 'H2O'], selected: [0, 1, 2] });
assert.match(misfire.misfire?.suggestion ?? '', /铁.*盐酸/);
assert.equal(resolveMisfire(misfire).stats.turns, 1);
// 附加效果以实际结算为准，记录可完整保存至关卡结束。
const shieldInput = { ...createBattle(testLevel), hand: ['AgNO3', 'HCl'], selected: [0, 1] };
const shieldResult = skipBalance(submitSelection(shieldInput));
assert.equal(shieldResult.shield, 12);
assert.deepEqual(shieldResult.lastResult?.effects, ['shield']);
assert(shieldResult.log.some((entry) => entry.text.includes('获得 12 点护盾')));
let history = createBattle(testLevel);
for (let i = 0; i < 60; i++) {
  history = { ...history, hintsLeft: 1 };
  history = useHint(history);
}
assert(history.log.length > 60);
assert.equal(history.log[0].id, 1);
assert(history.log.every((entry) => entry.turn === 1));
const decompositionInput = { ...createBattle(testLevel), hand: ['H2O2'], selected: [0], enemyHp: 500 };
const singleHint = useHint(decompositionInput);
assert.deepEqual(singleHint.hint, [0]);
assert.match(singleHint.log[singleHint.log.length - 1].text, /高亮试剂可单独发生反应/);
const decomposition = skipBalance(submitSelection(decompositionInput));
assert(decomposition.lastResult?.effects.includes('draw'));
const afterDecomposition = advance(decomposition);
assert(afterDecomposition.hand.length >= 5, '分解增益需要在下一回合实际增加手牌');
const bossLevel = LEVELS.find((level) => level.id === 12)!;
const bossOpening = createBattle(bossLevel);
const firstStep = bossLevel.phases?.[0].required?.[0];
assert(firstStep);
const hintedStep = useHint({ ...bossOpening, reactionCounts: { [firstStep]: 1 } });
assert.equal(lookupReaction(hintedStep.hint.map((i) => hintedStep.hand[i]))?.id, firstStep);
const chainInput: BattleState = {
  ...bossOpening,
  chainStep: 1,
  hand: ['Na[Al(OH)4]', 'CO2'],
  deck: ['HCl', 'Al(OH)3'],
  discard: [],
  selected: [0, 1],
};
assert.equal(chainView(chainInput)?.nodes[2].id, 'Al(OH)3');
const chainResult = confirmBalance(submitSelection(chainInput), [1, 1, 1, 1], true);
assert.deepEqual(chainResult.hand, ['Al(OH)3']);
assert.deepEqual(chainResult.deck, ['HCl']);

const colloidLevel = LEVELS.find((level) => level.id === 7)!;
const colloidBattle = submitSelection({
  ...createBattle(colloidLevel),
  hand: ['H2O', 'FeCl3'],
  selected: [0, 1],
});
assert.equal(colloidBattle.phase, 'balance');
assert.deepEqual(colloidBattle.pending?.colloid, ['Fe(OH)3']);
assert.equal(confirmBalance(colloidBattle, [1, 3, 1, 3], true).lastResult?.accuracy, 'perfect');

// 发牌和提示以方程式为准，隐式用水和显式选水算同一条。
const aliasHand = ['AlCl3', 'Na2CO3', 'H2O', 'HCl'];
const aliasKey = lookupReaction(aliasHand.slice(0, 2))?.id;
assert(aliasKey);
assert.equal(lookupReaction(aliasHand.slice(0, 3))?.id, aliasKey);
const newHint = useHint({ ...testBattle, hand: aliasHand, reactionCounts: { [aliasKey]: 1 } });
assert(newHint.hint.length > 0);
assert.notEqual(lookupReaction(newHint.hint.map((i) => aliasHand[i]))?.id, aliasKey);

const iron = lookupReaction(['Fe', 'HCl'])?.id;
const neutral = lookupReaction(['NaOH', 'HCl'])?.id;
assert(iron && neutral);
const smallLevel = { ...testLevel, shelf: ['Fe', 'HCl', 'NaOH'], requireBalance: false };
const smallBattle = { ...createBattle(smallLevel), phase: 'resolving' as const };
const fresh = advance({ ...smallBattle, reactionCounts: { [neutral]: 1 } });
assert.equal(lookupReaction(fresh.hand.slice(0, 2))?.id, iron);
const fallback = advance({ ...smallBattle, reactionCounts: { [neutral]: 3, [iron]: 1 } });
assert.equal(lookupReaction(fallback.hand.slice(0, 2))?.id, iron);
const repeat = submitSelection({ ...fallback, selected: [0, 1] });
assert.equal(repeat.reactionCounts[iron], 2);
assert.equal(repeat.lastResult?.reactionKey, iron);

const generated = lookupReaction(['Mg', 'CuCl2'])?.id;
const magnesiumAcid = lookupReaction(['Mg', 'HCl'])?.id;
assert(generated?.startsWith('gen:') && magnesiumAcid);
const generatedBattle = createBattle({ ...smallLevel, shelf: ['Mg', 'CuCl2', 'HCl'] });
const generatedFallback = advance({ ...generatedBattle, phase: 'resolving', reactionCounts: { [magnesiumAcid]: 1 } });
assert.equal(lookupReaction(generatedFallback.hand.slice(0, 2))?.id, generated);

function pickMove(s: BattleState): number[] {
  const idx = s.hand.map((_, i) => i);
  const opts: number[][] = idx.map((i) => [i]);
  for (let i = 0; i < idx.length; i += 1) {
    for (let j = i + 1; j < idx.length; j += 1) {
      opts.push([i, j]);
      for (let k = j + 1; k < idx.length; k += 1) opts.push([i, j, k]);
    }
  }
  const valid = opts.filter((p) => lookupReaction(p.map((i) => s.hand[i])));
  const pool = valid.length > 0 ? valid : opts;
  return pool[Math.floor(Math.random() * pool.length)];
}

interface Outcome {
  levelId: number;
  result: 'win' | 'lose' | 'stuck';
  turns: number;
  hp: number;
  /** 这一局用到了几种不同的反应 */
  variety: number;
}

function runOne(levelId: number, correctRate: number): Outcome {
  const level = LEVELS.find((l) => l.id === levelId);
  if (!level) throw new Error(`关卡 ${levelId} 不存在`);
  let s = createBattle(level);
  let guard = 0;

  while (s.phase !== 'win' && s.phase !== 'lose' && guard < 600) {
    guard += 1;
    if (s.phase === 'select') {
      let next = s;
      // 偶尔用一次强化：既模拟真人打法，也覆盖「收尾门槛」的强化路径
      if (Math.random() < 0.3 && next.energy > 0) next = toggleBoost(next);
      for (const i of pickMove(s)) next = toggleCard(next, i);
      s = submitSelection(next);
    } else if (s.phase === 'balance') {
      const r = s.pending;
      if (!r) throw new Error('配平阶段缺少反应数据');
      const coeffs = [...r.reactants.map(([, n]) => n), ...r.products.map(([, n]) => n)];
      s =
        Math.random() < correctRate
          ? confirmBalance(s, coeffs, Math.random() < 0.5)
          : skipBalance(s);
    } else if (s.phase === 'resolving') {
      s = advance(s);
    } else if (s.phase === 'misfire') {
      // 真人玩家要先关掉提示卡，模拟器直接略过
      s = resolveMisfire(s);
    } else {
      break;
    }
  }

  return {
    levelId,
    result: s.phase === 'win' ? 'win' : s.phase === 'lose' ? 'lose' : 'stuck',
    turns: s.stats.turns,
    hp: s.playerHp,
    variety: Object.keys(s.reactionCounts).length,
  };
}

const ROUNDS = 60;
const rows: string[] = [];
let stuck = 0;
let wins = 0;
let total = 0;

for (const level of LEVELS) {
  const outcomes: Outcome[] = [];
  for (let i = 0; i < ROUNDS; i += 1) outcomes.push(runOne(level.id, 0.75));
  const w = outcomes.filter((o) => o.result === 'win').length;
  const l = outcomes.filter((o) => o.result === 'lose').length;
  const st = outcomes.filter((o) => o.result === 'stuck').length;
  stuck += st;
  wins += w;
  total += ROUNDS;
  const avgTurns = (outcomes.reduce((a, o) => a + o.turns, 0) / ROUNDS).toFixed(1);
  const avgVariety = (outcomes.reduce((a, o) => a + o.variety, 0) / ROUNDS).toFixed(1);
  rows.push(
    `第 ${String(level.id).padStart(2)} 关 ${level.name.padEnd(6, '　')} 胜 ${String(w).padStart(2)} / 负 ${String(l).padStart(2)} / 卡死 ${st}  平均 ${avgTurns} 回合 · 用到 ${avgVariety} 种不同反应`,
  );
}

console.log(rows.join('\n'));
console.log(`\n合计：${wins}/${total} 胜，卡死 ${stuck} 局`);
if (stuck > 0) {
  console.error('✗ 存在卡死的对局，需要检查战斗循环');
  process.exit(1);
}
console.log(`✓ ${LEVELS.length} 关战斗循环全部可正常结束`);
