/**
 * 反应判定回归测试。
 *
 * 这里列的是「一个学过化学的人会怎么判」——正向是必须反应，负向是必须不反应。
 * 任何一条挂了，说明规则引擎的化学常识出错，比数值问题严重得多。
 *
 * 构建：vite build --ssr scripts/chem-check.ts --outDir .sim
 * 运行：node .sim/chem-check.js
 */
import { LEVELS, lookupReaction, playableReactions, REACTIONS, SUBSTANCES } from '../src/engine/data';
import { conditionText, equationText, productMark } from '../src/engine/equation';
import { checkBalance, formatFormula, gcdAll } from '../src/engine/formula.js';

interface Case {
  pair: [string, string];
  expect: boolean;
  note?: string;
  products?: string[];
  gas?: string[];
  precipitate?: string[];
  condition?: string;
  alternateProducts?: string[];
}

const CASES: Case[] = [
  // —— 金属 + 酸 ——
  { pair: ['Zn', 'HCl'], expect: true },
  { pair: ['Fe', 'HCl'], expect: true },
  { pair: ['Mg', 'HCl'], expect: true },
  { pair: ['Al', 'HCl'], expect: true },
  { pair: ['Zn', 'H2SO4'], expect: true },
  { pair: ['Cu', 'HCl'], expect: false, note: '铜在氢后面' },
  { pair: ['Ag', 'H2SO4'], expect: false },
  { pair: ['Cu', 'H2SO4'], expect: true, note: '表里的是浓硫酸加热版（高考重点），界面会显示加热条件' },

  // —— 金属 + 盐 ——
  { pair: ['Zn', 'CuSO4'], expect: true, note: '用户报的缺失项' },
  { pair: ['Fe', 'CuSO4'], expect: true },
  { pair: ['Mg', 'CuSO4'], expect: true },
  { pair: ['Al', 'CuSO4'], expect: true },
  { pair: ['Cu', 'AgNO3'], expect: true },
  { pair: ['Fe', 'AgNO3'], expect: true },
  { pair: ['Zn', 'CuCl2'], expect: true },
  { pair: ['Cu', 'FeSO4'], expect: false, note: '铜不如铁活泼' },
  { pair: ['Fe', 'ZnSO4'], expect: false, note: '铁不如锌活泼' },
  { pair: ['Zn', 'NaCl'], expect: false, note: '钠比锌活泼，置换不了' },

  // —— 中和 ——
  { pair: ['HCl', 'NaOH'], expect: true },
  { pair: ['H2SO4', 'NaOH'], expect: true },
  { pair: ['HCl', 'Ca(OH)2'], expect: true },
  { pair: ['H2SO4', 'Ba(OH)2'], expect: true },
  { pair: ['HCl', 'Cu(OH)2'], expect: true, note: '难溶碱也能中和' },
  { pair: ['CH3COOH', 'KOH'], expect: true, products: ['CH3COOK', 'H2O'], gas: [] },
  { pair: ['H2SO4', 'Ba(OH)2'], expect: true, precipitate: ['BaSO4'] },

  // —— 酸 + 碳酸盐 ——
  { pair: ['HCl', 'CaCO3'], expect: true },
  { pair: ['HCl', 'Na2CO3'], expect: true },
  { pair: ['HCl', 'NaHCO3'], expect: true },
  { pair: ['H2SO4', 'CaCO3'], expect: true },

  // —— 复分解：沉淀 ——
  { pair: ['AgNO3', 'NaCl'], expect: true },
  { pair: ['AgNO3', 'HCl'], expect: true },
  { pair: ['BaCl2', 'Na2SO4'], expect: true },
  { pair: ['BaCl2', 'H2SO4'], expect: true },
  { pair: ['CuSO4', 'NaOH'], expect: true },
  { pair: ['FeCl3', 'NaOH'], expect: true },
  { pair: ['Na2CO3', 'Ca(OH)2'], expect: true },
  { pair: ['BaCl2', 'Na2CO3'], expect: true },
  { pair: ['CaCl2', 'Na2CO3'], expect: true },
  { pair: ['NaCl', 'Na2SO4'], expect: false, note: '两个都可溶，没有沉淀' },
  { pair: ['Na2SO4', 'KCl'], expect: false },
  { pair: ['H2SO4', 'NaNO3'], expect: false },
  { pair: ['AgNO3', 'KBr'], expect: true, products: ['AgBr', 'KNO3'], precipitate: ['AgBr'] },
  { pair: ['AgNO3', 'KI'], expect: true, products: ['AgI', 'KNO3'], precipitate: ['AgI'] },
  { pair: ['CuCl2', 'KI'], expect: false, note: '必须另写涉及 CuI 和碘的氧化还原反应，不能生成 CuI₂' },
  { pair: ['AlCl3', 'Na2CO3'], expect: true, products: ['Al(OH)3', 'CO2', 'NaCl'], precipitate: ['Al(OH)3'], gas: ['CO2'], alternateProducts: ['[Al(OH)₄]⁻'] },
  { pair: ['AlCl3', 'Na2S'], expect: true, products: ['Al(OH)3', 'H2S', 'NaCl'], precipitate: ['Al(OH)3'], gas: ['H2S'] },
  { pair: ['FeCl3', 'Na2S'], expect: true, products: ['FeCl2', 'S', 'NaCl'], precipitate: ['S'], alternateProducts: ['FeS'] },
  { pair: ['FeCl3', 'Na2SO3'], expect: true, products: ['FeCl2', 'Na2SO4', 'HCl'] },
  { pair: ['AgCl', 'KI'], expect: true, products: ['AgI', 'KCl'], precipitate: ['AgI'], alternateProducts: ['Ag₂S'] },
  { pair: ['AgCl', 'Na2S'], expect: true, products: ['Ag2S', 'NaCl'], precipitate: ['Ag2S'] },
  { pair: ['AgNO3', 'NaOH'], expect: true, products: ['Ag2O', 'NaNO3', 'H2O'], precipitate: ['Ag2O'] },
  { pair: ['CuSO4', 'Na2CO3'], expect: true, products: ['Cu2(OH)2CO3', 'Na2SO4', 'CO2'], precipitate: ['Cu2(OH)2CO3'] },
  { pair: ['Na', 'CuSO4'], expect: true, products: ['Cu(OH)2', 'Na2SO4', 'H2'], gas: ['H2'], precipitate: ['Cu(OH)2'] },

  // —— 碱性氧化物 + 酸 ——
  { pair: ['Fe2O3', 'HCl'], expect: true },
  { pair: ['CuO', 'H2SO4'], expect: true },
  { pair: ['MgO', 'HCl'], expect: true },

  // —— 酸 + 盐（强酸制弱酸 / 沉淀）——
  { pair: ['HCl', 'Na2S'], expect: true, note: '生成硫化氢' },
  { pair: ['HCl', 'FeS'], expect: true, products: ['FeCl2', 'H2S'], gas: ['H2S'] },
  { pair: ['HCl', 'Na2SO3'], expect: true, products: ['NaCl', 'SO2', 'H2O'], gas: ['SO2'] },
  { pair: ['HCl', 'CH3COONa'], expect: true, products: ['CH3COOH', 'NaCl'], gas: [] },
  { pair: ['HNO3', 'Na2SO3'], expect: true, products: ['Na2SO4', 'NO', 'H2O'], gas: ['NO'], note: '稀硝酸氧化亚硫酸根，不能按非氧化性酸的产气反应处理' },
  { pair: ['H2SO4', 'BaCl2'], expect: true },

  // —— 氧化还原特例 ——
  { pair: ['KMnO4', 'H2S'], expect: true, note: '用户报的缺失项' },
  { pair: ['HNO3', 'SO2'], expect: true, products: ['H2SO4', 'NO2'], gas: ['NO2'], condition: '常温（浓硝酸）', alternateProducts: ['NO↑'] },
  { pair: ['KMnO4', 'SO2'], expect: true, products: ['K2SO4', 'MnSO4', 'H2SO4'], alternateProducts: ['MnO₂'] },
  { pair: ['KMnO4', 'Na2SO3'], expect: true, products: ['MnO2', 'Na2SO4', 'KOH'], alternateProducts: ['Mn²⁺'] },
  { pair: ['Cl2', 'SO2'], expect: true, products: ['H2SO4', 'HCl'] },
  { pair: ['Cl2', 'NaBr'], expect: true },
  { pair: ['Cl2', 'KI'], expect: true },

  // —— 非金属还原金属氧化物 ——
  { pair: ['C', 'CuO'], expect: true, note: '碳还原氧化铜，初中重点' },
  { pair: ['C', 'Fe2O3'], expect: true },
  { pair: ['H2', 'CuO'], expect: true },
  { pair: ['H2', 'Fe2O3'], expect: true },
  { pair: ['Al', 'Fe2O3'], expect: true, note: '铝热反应' },

  // —— 酸性氧化物 + 碱 ——
  { pair: ['CO2', 'NaOH'], expect: true },
  { pair: ['SO2', 'NaOH'], expect: true },
  { pair: ['CO2', 'Ca(OH)2'], expect: true },

  // —— 金属 + 非金属 ——
  { pair: ['Fe', 'O2'], expect: true, products: ['Fe3O4'], condition: '点燃（铁丝在氧气中燃烧）', alternateProducts: ['Fe₂O₃', '水合铁氧化物'] },
  { pair: ['Zn', 'O2'], expect: true },
  { pair: ['K', 'O2'], expect: false, note: '无明确条件时不能把 K₂O 当作通用产物' },
  { pair: ['Na', 'Cl2'], expect: true },
  { pair: ['Fe', 'S'], expect: true },
  { pair: ['Ag', 'O2'], expect: false, note: '银不与氧气反应' },

  // —— 铵盐 + 碱 ——
  { pair: ['NH4Cl', 'NaOH'], expect: true, note: '生成氨气' },

  // —— 必须判为不反应 ——
  { pair: ['C', 'HCl'], expect: false },
  { pair: ['CuO', 'H2O'], expect: false, note: '氧化铜不与水反应' },
  { pair: ['CO2', 'HCl'], expect: false },
  { pair: ['Fe', 'CuO'], expect: false, note: '两个固体不发生置换' },
  { pair: ['HCl', 'H2O'], expect: false, note: '水不是碱性氧化物，曾经推出 HCl + H₂O = HCl + H₂O' },
  { pair: ['NaOH', 'H2O'], expect: false, note: '碱溶于水不是化学反应' },
  { pair: ['H2O2', 'HCl'], expect: false, note: '过氧化氢同样不能被当成碱性氧化物' },
  { pair: ['NO', 'O2'], expect: true, products: ['NO2'], gas: [] },
  { pair: ['Cu', 'H2SO4'], expect: true, condition: '加热（浓硫酸）' },
  { pair: ['NaCl', 'H2O'], expect: true, condition: '通电（饱和食盐水）', gas: ['Cl2', 'H2'] },
  { pair: ['Cu', 'HNO3'], expect: true, products: ['Cu(NO3)2', 'NO', 'H2O'], alternateProducts: ['NO₂'] },
  { pair: ['Cl2', 'NaOH'], expect: true, alternateProducts: ['NaClO₃'] },
  { pair: ['AlCl3', 'NaOH'], expect: true, alternateProducts: ['Al(OH)₃'] },
  { pair: ['ZnCl2', 'KOH'], expect: true, products: ['Zn(OH)2', 'KCl'], alternateProducts: ['[Zn(OH)₄]²⁻'] },
  { pair: ['CO2', 'KOH'], expect: true, products: ['K2CO3', 'H2O'], alternateProducts: ['碳酸氢盐'] },

  // —— 必须有解的关卡 ——
  { pair: ['Zn', 'CuSO4'], expect: true },
];

let failed = 0;
const lines: string[] = [];

// 教材会用相同化学式表示两种不同状态，显示时仍须区分胶体与沉淀。
const textbookCases = [
  { ids: ['H2O', 'FeCl3'], equation: 'FeCl₃ + 3H₂O = Fe(OH)₃（胶体） + 3HCl' },
  { ids: ['FeCl3', 'NaOH'], equation: 'FeCl₃ + 3NaOH = Fe(OH)₃↓ + 3NaCl' },
  { ids: ['SO2', 'H2O'], equation: 'SO₂ + H₂O ⇌ H₂SO₃' },
  { ids: ['HNO3', 'SO2'], equation: 'SO₂ + 2HNO₃ = H₂SO₄ + 2NO₂↑' },
  { ids: ['H2O', 'HNO3', 'SO2'], equation: '3SO₂ + 2HNO₃ + 2H₂O = 3H₂SO₄ + 2NO↑' },
  { ids: ['NH3', 'H2O'], equation: 'NH₃ + H₂O ⇌ NH₃·H₂O' },
  { ids: ['NH4Cl'], equation: 'NH₄Cl = NH₃↑ + HCl↑' },
  { ids: ['Mg', 'H2O'], equation: 'Mg + 2H₂O = Mg(OH)₂ + H₂↑' },
  { ids: ['Cu', 'S'], equation: '2Cu + S = Cu₂S' },
  { ids: ['O2', 'FeCl2', 'HCl'], equation: '4FeCl₂ + O₂ + 4HCl = 4FeCl₃ + 2H₂O' },
  { ids: ['KMnO4', 'FeSO4', 'H2SO4'], equation: '2KMnO₄ + 10FeSO₄ + 8H₂SO₄ = 2MnSO₄ + 5Fe₂(SO₄)₃ + K₂SO₄ + 8H₂O' },
  { ids: ['H2O2', 'MnO2'], equation: '2H₂O₂ = 2H₂O + O₂↑' },
  { ids: ['MnO2', 'KClO3'], equation: '2KClO₃ = 2KCl + 3O₂↑' },
  { ids: ['Na2CO3', 'H2O'], equation: 'Na₂CO₃ + H₂O ⇌ NaHCO₃ + NaOH' },
  { ids: ['Br2', 'H2O'], equation: 'Br₂ + H₂O ⇌ HBr + HBrO' },
  { ids: ['NO2', 'O2', 'H2O'], equation: '4NO₂ + O₂ + 2H₂O = 4HNO₃' },
  { ids: ['Al', 'NaOH'], equation: '2Al + 2NaOH + 6H₂O = 2Na[Al(OH)₄] + 3H₂↑' },
  { ids: ['Na2S', 'O2'], equation: 'Na₂S + 2O₂ = Na₂SO₄' },
  { ids: ['Na2S', 'O2', 'H2O'], equation: 'Na₂S + 2O₂ = Na₂SO₄' },
  { ids: ['FeCl2', 'O2'], equation: '12FeCl₂ + 3O₂ + 6H₂O = 8FeCl₃ + 4Fe(OH)₃↓' },
  { ids: ['O2', 'FeCl2', 'H2O'], equation: '12FeCl₂ + 3O₂ + 6H₂O = 8FeCl₃ + 4Fe(OH)₃↓' },
];
for (const { ids, equation } of textbookCases) {
  const hit = lookupReaction(ids);
  if (hit && equationText(hit.reaction) === equation) {
    lines.push(`✓ 教材反应 ${equation}`);
  } else {
    failed += 1;
    lines.push(`✗ 教材反应 ${ids.join(' + ')} 应显示 ${equation}，实际为 ${hit ? equationText(hit.reaction) : '未收录'}`);
  }
}

// 每条允许加选催化剂或省选溶剂的判定都必须回到原方程式。
for (const [id, reaction] of Object.entries(REACTIONS)) {
  for (const alias of reaction.cardAliases ?? []) {
    if (lookupReaction(alias)?.id !== id || lookupReaction([...alias].reverse())?.id !== id) {
      failed += 1;
      lines.push(`✗ ${alias.join(' + ')} 找不到原方程式 ${id}`);
    }
  }
}
const level10 = LEVELS.find(({ id }) => id === 10);
if (!level10 || !playableReactions(level10).some(([id]) => id === 'r175')) {
  failed += 1;
  lines.push('✗ 第 10 关必须能用氯化铝与碳酸钠两张牌打出水解，水计入配平。');
}

for (const testCase of CASES) {
  const [a, b] = testCase.pair;
  const sa = SUBSTANCES[a];
  const sb = SUBSTANCES[b];
  if (!sa || !sb) {
    lines.push(`✗ ${a} + ${b} —— 物质表里没有 ${!sa ? a : b}`);
    failed += 1;
    continue;
  }
  const hit = lookupReaction([a, b]);
  const got = hit !== null;
  if (got !== testCase.expect) {
    failed += 1;
    lines.push(
      `✗ ${a} + ${b} 期望${testCase.expect ? '反应' : '不反应'}，实际${got ? '反应' : '不反应'}${
        testCase.note ? `（${testCase.note}）` : ''
      }`,
    );
    continue;
  }
  if (hit) {
    const sameSet = (actual: string[], expected?: string[]) =>
      !expected || JSON.stringify(actual.sort()) === JSON.stringify([...expected].sort());
    const products = hit.reaction.products.map(([id]) => id);
    const notes = hit.reaction.otherConditions?.map(({ outcome }) => outcome).join(' ') ?? '';
    if (
      !sameSet([...products], testCase.products) ||
      !sameSet(products.filter((id) => productMark(hit.reaction, id) === '↑'), testCase.gas) ||
      !sameSet(products.filter((id) => productMark(hit.reaction, id) === '↓'), testCase.precipitate) ||
      (testCase.condition && conditionText(hit.reaction) !== testCase.condition) ||
      testCase.alternateProducts?.some((product) => !notes.includes(product))
    ) {
      failed += 1;
      lines.push(`✗ ${a} + ${b} 的生成物、标记或条件与预期不符`);
      continue;
    }
    const eq = [
      ...hit.reaction.reactants.map(([id, n]) => `${n > 1 ? n : ''}${formatFormula(id)}`),
    ].join(' + ');
    const rhs = hit.reaction.products
      .map(([id, n]) => `${n > 1 ? n : ''}${formatFormula(id)}`)
      .join(' + ');
    lines.push(`✓ ${a} + ${b} → ${eq} = ${rhs}`);
  } else {
    lines.push(`✓ ${a} + ${b} → 不反应`);
  }
}

// 多反应物方程式（3 个及以上）必须能查出来——手牌选择已经不设上限了
const MULTI: string[][] = [
  ['Al2O3', 'NaOH', 'H2O'],
  ['Fe', 'O2', 'H2O'],
  ['Na2CO3', 'CO2', 'H2O'],
];
for (const ids of MULTI) {
  const hit = lookupReaction(ids);
  if (!hit) {
    failed += 1;
    lines.push(`✗ ${ids.join(' + ')} 应该能反应，但判定为不反应`);
    continue;
  }
  const eq = hit.reaction.reactants
    .map(([id, n]) => `${n > 1 ? n : ''}${formatFormula(id)}`)
    .join(' + ');
  const rhs = hit.reaction.products
    .map(([id, n]) => `${n > 1 ? n : ''}${formatFormula(id)}`)
    .join(' + ');
  lines.push(`✓ ${ids.join(' + ')} → ${eq} = ${rhs}`);
}

// 每一关的试剂架里，必须存在至少一条「可打出且能打弱点」的反应
for (const level of LEVELS) {
  const shelf = level.shelf;
  let playable = 0;
  let hitting = 0;
  for (let i = 0; i < shelf.length; i += 1) {
    for (let j = i + 1; j < shelf.length; j += 1) {
      const hit = lookupReaction([shelf[i], shelf[j]]);
      if (!hit) continue;
      playable += 1;
      if (level.enemy.weakness.includes(hit.reaction.type as never)) hitting += 1;
    }
  }
  if (playable < 8) {
    failed += 1;
    lines.push(
      `✗ 第 ${level.id} 关只有 ${playable} 条可打出的反应，多样性机制下至少要 8 条（否则玩家会被迫重复同一个反应）`,
    );
  }
  if (hitting < 2) {
    failed += 1;
    lines.push(`✗ 第 ${level.id} 关只有 ${hitting} 条能命中弱点，至少要 2 条`);
  }
  lines.push(`· 第 ${level.id} 关：可打出 ${playable} 条，其中命中弱点 ${hitting} 条`);
}

// 反应库规模：所有物质两两组合里有多少组能反应（衡量「自由多样」的指标）
const names = Object.keys(SUBSTANCES);
let reactingPairs = 0;
let totalPairs = 0;
for (let i = 0; i < names.length; i += 1) {
  for (let j = i + 1; j < names.length; j += 1) {
    totalPairs += 1;
    const hit = lookupReaction([names[i], names[j]]);
    const reversed = lookupReaction([names[j], names[i]]);
    if (JSON.stringify(hit) !== JSON.stringify(reversed)) {
      failed += 1;
      lines.push(`✗ ${names[i]} + ${names[j]} 调换选牌顺序后判定不一致`);
    }
    if (!hit) continue;
    reactingPairs += 1;
    const { reactants, products } = hit.reaction;
    const terms = (side: [string, number][]) => side.map(([formula, n]) => ({ formula, n }));
    const coefficients = [...reactants, ...products].map(([, n]) => n);
    if (
      !checkBalance(terms(reactants), terms(products)).balanced ||
      !coefficients.every((n) => Number.isInteger(n) && n > 0 && n <= 30) ||
      gcdAll(coefficients) !== 1
    ) {
      failed += 1;
      lines.push(`✗ ${hit.id} 的系数不守恒、不可输入或未约成最简`);
    }
  }
}
const percent = ((reactingPairs / totalPairs) * 100).toFixed(1);
lines.push(`· 反应库规模：${reactingPairs} / ${totalPairs} 组物质组合可以反应（${percent}%）`);

console.log(lines.join('\n'));
console.log(failed === 0 ? '\n✓ 反应判定全部通过' : `\n✗ ${failed} 项未通过`);
if (failed > 0) process.exit(1);
