import { REACTIONS, availableReactionCards, lookupReaction, playableReactions, reactionCardOptions, substance } from './data';
import type { BossPhase, Level, Reaction, ReactionType } from './data';
import { checkBalance, gcdAll } from './formula.js';

export type Accuracy = 'none' | 'perfect' | 'correct' | 'wrong' | 'skip';
export type Phase = 'select' | 'balance' | 'resolving' | 'misfire' | 'win' | 'lose';
export type LogKind = 'info' | 'hit' | 'enemy' | 'effect' | 'warn' | 'phase' | 'win';

export interface LogEntry {
  id: number;
  turn: number;
  kind: LogKind;
  text: string;
}

export interface TurnResult {
  reactionKey: string;
  reaction: Reaction;
  damage: number;
  weak: boolean;
  resist: boolean;
  accuracy: Accuracy;
  balanceFeedback?: string;
  effects: string[];
  comboBonus: number;
  boosted: boolean;
  /** 处于工序阶段却打了非当前步骤的反应：伤害减半 */
  offChain: boolean;
}

export interface BattleState {
  level: Level;
  playerHp: number;
  playerMaxHp: number;
  enemyHp: number;
  enemyMaxHp: number;
  shield: number;
  hand: string[];
  deck: string[];
  discard: string[];
  energy: number;
  boost: boolean;
  turn: number;
  maxTurns: number;
  enemyArmor: number;
  choke: number;
  burn: number;
  bind: number;
  combo: number;
  selected: number[];
  phase: Phase;
  /** 多阶段 Boss 的当前阶段下标（0 起）；普通关卡恒为 0 */
  bossIndex: number;
  /** 当前阶段「工序」推进到第几步；没有工序的阶段恒为 0 */
  chainStep: number;
  /** 刚切过阶段：用于战斗内的阶段切换提示，进入下一回合时清除 */
  phaseSwitch: boolean;
  pendingKey: string | null;
  pending: Reaction | null;
  coefficients: number[];
  lastResult: TurnResult | null;
  /** 选错组合时记录的「不反应」信息，界面据此弹提示 */
  misfire: { names: string[]; suggestion: string } | null;
  /** 提示功能：本关剩余次数 */
  hintsLeft: number;
  /** 当前高亮的手牌下标 */
  hint: number[];
  /** 本关每种反应分别用了几次，用来做「换着打」的奖励/衰减 */
  reactionCounts: Record<string, number>;
  log: LogEntry[];
  logSeq: number;
  stats: {
    dealt: number;
    taken: number;
    perfect: number;
    turns: number;
    /** 本局用了几次「强化」 */
    boostUsed: number;
    /** 最后一击被技能门槛弹开的次数（只用于日志去重） */
    gateBlocked: number;
  };
}

/**
 * 关卡技能门槛：第 7 关之后（`requireSkill`）必须至少有一次
 * 「完美配平」或一次「强化」，否则最后一击不结算胜利。
 */
export function skillGate(s: BattleState): { required: boolean; satisfied: boolean } {
  const required = Boolean(s.level.requireSkill);
  const satisfied = s.stats.perfect > 0 || s.stats.boostUsed > 0;
  return { required, satisfied: !required || satisfied };
}

/** 工序链上的一环：状态由引擎算好，界面只负责上色 */
export interface ChainNode {
  id: string;
  name: string;
  status: 'done' | 'current' | 'pending';
}

export interface ChainView {
  title: string;
  done: number;
  total: number;
  nodes: ChainNode[];
}

export const BASE_DAMAGE = 18;
export const PLAYER_MAX_HP = 150;
/** 手牌上限：多了会把牌堆挤爆，也会让界面溢出 */
export const HAND_LIMIT = 8;
/** 多阶段 Boss：每次切阶段回复的血量（不超过上限） */
export const BOSS_PHASE_HEAL = 30;
/** 多阶段 Boss：每多一个阶段，回合上限额外给几回合 */
export const BOSS_PHASE_EXTRA_TURNS = 4;
/** 工序阶段里，打非当前步骤的反应只结算一半伤害 */
export const OFF_CHAIN_DAMAGE = 0.5;
/** 每关可以点几次提示 */
export const HINTS_PER_LEVEL = 3;
const SHIELD_GAIN = 12;
const BURN_DAMAGE = 6;
const BURN_TURNS = 3;
const CHOKE_TURNS = 2;

const TYPE_PROFILE: Record<ReactionType, { base: number; effect: string }> = {
  置换: { base: 1.2, effect: 'corrode' },
  中和: { base: 1.0, effect: 'cleanse' },
  沉淀: { base: 1.1, effect: 'shield' },
  产气: { base: 1.3, effect: 'choke' },
  分解: { base: 1.2, effect: 'draw' },
  化合: { base: 1.5, effect: 'none' },
  燃烧: { base: 2.0, effect: 'burn' },
  氧化还原: { base: 1.6, effect: 'burn' },
  水解: { base: 1.1, effect: 'shield' },
  取代: { base: 1.1, effect: 'shield' },
  复分解: { base: 1.1, effect: 'shield' },
};

const COND_COEF: Record<string, number> = {
  常温: 1.0,
  点燃: 1.3,
  加热: 1.25,
  高温: 1.4,
  催化: 1.15,
  通电: 1.3,
};

const ACC_COEF: Record<Accuracy, number> = {
  none: 1.0,
  skip: 1.0,
  correct: 1.15,
  perfect: 1.3,
  wrong: 0.4,
};

export const EFFECT_TEXT: Record<string, string> = {
  corrode: '敌方护甲 −1',
  shield: `护盾 +${SHIELD_GAIN}`,
  choke: `敌方接下来 ${CHOKE_TURNS} 次反击伤害降低 30%`,
  draw: '下回合额外获得 1 张试剂牌',
  burn: `灼烧 ${BURN_TURNS} 回合，每回合 ${BURN_DAMAGE} 点伤害`,
};

const shuffle = <T,>(arr: T[]): T[] => {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

function bossPhases(level: Level): BossPhase[] {
  return level.phases ?? [];
}

/** 当前阶段的配置；普通关卡返回 null。 */
export function bossPhaseOf(s: BattleState): BossPhase | null {
  return bossPhases(s.level)[s.bossIndex] ?? null;
}

/** 当前阶段的弱点/抗性；普通关卡退回关卡本身的配置。 */
export function enemyWeaknessOf(s: BattleState): ReactionType[] {
  return bossPhaseOf(s)?.weakness ?? s.level.enemy.weakness;
}

export function enemyResistOf(s: BattleState): ReactionType[] {
  return bossPhaseOf(s)?.resist ?? s.level.enemy.resist;
}

function totalEnemyHp(level: Level): number {
  const phases = bossPhases(level);
  return phases.length > 0 ? phases.reduce((sum, p) => sum + p.hp, 0) : level.enemy.hp;
}

function requiredSteps(s: BattleState): string[] {
  return bossPhaseOf(s)?.required ?? [];
}

function isOnChainStep(s: BattleState, key: string): boolean {
  const steps = requiredSteps(s);
  return s.chainStep < steps.length && steps[s.chainStep] === key;
}

function isOffChainStep(s: BattleState, key: string): boolean {
  const steps = requiredSteps(s);
  return steps.length > 0 && s.chainStep < steps.length && steps[s.chainStep] !== key;
}

/**
 * 工序的产物优先取下一步所需的原料，最后一步取手写数据中的首个产物。
 */
function chainProductOf(reaction: Reaction, following?: Reaction): string | null {
  const main = reaction.products.find(([id]) => following?.reactants.some(([input]) => input === id));
  return (main ?? reaction.products[0])?.[0] ?? null;
}

function addCardToHand(s: BattleState, id: string): BattleState {
  if (s.hand.includes(id)) return s;
  const hand = [...s.hand, id];
  const inDeck = s.deck.indexOf(id);
  if (inDeck >= 0) return { ...s, hand, deck: s.deck.filter((_, index) => index !== inDeck) };
  const inDiscard = s.discard.indexOf(id);
  return { ...s, hand, discard: s.discard.filter((_, index) => index !== inDiscard) };
}

/** 阶段 2 的 NH₃ → NO → NO₂ → HNO₃ 这类链条，统一由这里生成节点与状态。 */
export function chainView(s: BattleState): ChainView | null {
  const phase = bossPhaseOf(s);
  const steps = phase?.required ?? [];
  if (!phase || steps.length === 0) return null;

  const nodes: ChainNode[] = [];
  const startId = REACTIONS[steps[0]]?.reactants[0]?.[0];
  if (startId) {
    // 起点物质是链条的输入，视为「已完成」
    nodes.push({ id: startId, name: substance(startId).name, status: 'done' });
  }
  steps.forEach((reactionId, index) => {
    const reaction = REACTIONS[reactionId];
    const productId = reaction && chainProductOf(reaction, REACTIONS[steps[index + 1]]);
    if (!productId) return;
    const status = index < s.chainStep ? 'done' : index === s.chainStep ? 'current' : 'pending';
    nodes.push({ id: productId, name: substance(productId).name, status });
  });

  return { title: phase.name, done: s.chainStep, total: steps.length, nodes };
}

export function canReact(ids: string[]): boolean {
  return ids.length > 0 && lookupReaction(ids) !== null;
}

export function handHasMove(hand: string[]): boolean {
  if (hand.some((id) => canReact([id]))) return true;
  for (let i = 0; i < hand.length; i += 1) {
    for (let j = i + 1; j < hand.length; j += 1) {
      if (canReact([hand[i], hand[j]])) return true;
    }
  }
  // 三反应物的方程式（工业流程、铁的吸氧腐蚀等）也要算进来
  for (let i = 0; i < hand.length; i += 1) {
    for (let j = i + 1; j < hand.length; j += 1) {
      for (let k = j + 1; k < hand.length; k += 1) {
        if (canReact([hand[i], hand[j], hand[k]])) return true;
      }
    }
  }
  return false;
}

function pushLog(s: BattleState, kind: LogKind, text: string): BattleState {
  const id = s.logSeq + 1;
  return {
    ...s,
    logSeq: id,
    log: [...s.log, { id, turn: s.turn, kind, text }],
  };
}

/** 找一组可出的牌，先比较方程式使用次数，再比较弱点和张数。 */
function findCombo(
  hand: string[],
  { counts = {}, weakness = [], preferFewest = true }: {
    counts?: BattleState['reactionCounts'];
    weakness?: ReactionType[];
    preferFewest?: boolean;
  } = {},
): number[] | null {
  const found: { idx: number[]; used: number; weak: boolean }[] = [];
  const add = (idx: number[]) => {
    const match = lookupReaction(idx.map((i) => hand[i]));
    if (match) found.push({ idx, used: counts[match.id] ?? 0, weak: weakness.includes(match.reaction.type) });
  };

  for (let i = 0; i < hand.length; i += 1) {
    add([i]);
    for (let j = i + 1; j < hand.length; j += 1) {
      add([i, j]);
      for (let k = j + 1; k < hand.length; k += 1) {
        add([i, j, k]);
      }
    }
  }

  if (found.length === 0) return null;
  found.sort((a, b) => {
    if (a.used !== b.used) return a.used - b.used;
    if (a.weak !== b.weak) return a.weak ? -1 : 1;
    return preferFewest ? a.idx.length - b.idx.length : b.idx.length - a.idx.length;
  });
  return found[0].idx;
}

/**
 * 死手保底：手牌一张都打不出去时，把整副牌（手牌 + 牌堆 + 弃牌）重排，
 * 并且**保证**新手牌里一定含有一组能反应的组合，而不是听天由命重抽。
 */
function ensurePlayable(s: BattleState): BattleState {
  if (handHasMove(s.hand)) return s;

  const pool = shuffle([...s.deck, ...s.hand, ...s.discard]);
  const combo = findCombo(pool, { counts: s.reactionCounts });
  const target = Math.min(s.level.handSize, HAND_LIMIT);

  if (!combo) {
    // 整副牌都凑不出反应——理论上不该发生（数据校验会拦），兜底原样返回
    return pushLog(s, 'warn', '当前试剂库没有可用反应。');
  }

  const picked = combo.map((i) => pool[i]);
  const rest = pool.filter((_, i) => !combo.includes(i));
  const hand = [...picked];
  while (hand.length < target && rest.length > 0) {
    const card = rest.shift();
    if (card) hand.push(card);
  }

  return pushLog(
    { ...s, hand, deck: rest, discard: [], hint: [] },
    'info',
    '当前手牌无可用反应，已重新发牌。',
  );
}

/** 工序优先，其次是本关尚未出过的预设反应。最后在牌池里挑使用次数最少的组合。 */
function chooseDealCards(s: BattleState, available: ReadonlySet<string>): string[] | null {
  const stepId = requiredSteps(s)[s.chainStep];
  const step = REACTIONS[stepId];
  const required = step && availableReactionCards(step, available);
  if (required) return required;

  const fresh = playableReactions(s.level).flatMap(([id, reaction]) => {
    if (s.reactionCounts[id]) return [];
    const cards = availableReactionCards(reaction, available);
    return cards ? [cards] : [];
  });
  if (fresh.length) return fresh[Math.floor(Math.random() * fresh.length)];

  const pool = shuffle([...available]);
  const combo = findCombo(pool, { counts: s.reactionCounts, weakness: enemyWeaknessOf(s) });
  return combo && combo.map((i) => pool[i]);
}

/** 补一张最少新凑出旧方程式的牌。同等情况下优先从牌堆拿。 */
function chooseFiller(hand: string[], deck: string[], discard: string[], played: string[][][]): string {
  const pool = [...deck, ...discard];
  let bestScore = Infinity;
  const choices: string[] = [];
  for (const [index, card] of pool.entries()) {
    const repeats = played.filter((options) => options.some((cards) =>
      cards.includes(card) && cards.every((id) => id === card || hand.includes(id)),
    )).length;
    // 弃牌只在重复反应更少时胜出。
    const score = repeats * 2 + Number(index >= deck.length);
    if (score < bestScore) {
      bestScore = score;
      choices.length = 0;
    }
    if (score === bestScore) choices.push(card);
  }
  return choices[Math.floor(Math.random() * choices.length)];
}

/**
 * 发一手「必定能打出至少一种反应」的牌：
 * 某条反应所需物质各一张 + 2 张干扰牌。
 * 牌堆里没有就先翻弃牌堆，保证凑得齐。
 */
function dealHand(s: BattleState, extraCards = 0): BattleState {
  const cards = chooseDealCards(s, new Set([...s.deck, ...s.discard]));
  if (!cards) return s;

  let deck = s.deck.slice();
  let discard = s.discard.slice();
  const hand: string[] = [];

  const take = (id: string) => {
    let idx = deck.indexOf(id);
    if (idx < 0) {
      deck = shuffle([...deck, ...discard]);
      discard = [];
      idx = deck.indexOf(id);
      if (idx < 0) return;
    }
    hand.push(deck[idx]);
    deck.splice(idx, 1);
  };

  for (const id of cards) take(id);
  const played = Object.keys(s.reactionCounts).filter((id) => s.reactionCounts[id] > 0).map(reactionCardOptions);
  for (let i = 0; i < 3 + extraCards && hand.length < HAND_LIMIT && deck.length + discard.length > 0; i += 1) {
    take(chooseFiller(hand, deck, discard, played));
  }

  return { ...s, hand, deck, discard };
}

export function createBattle(level: Level): BattleState {
  const deck = shuffle(level.shelf);
  const hand: string[] = [];
  const phases = bossPhases(level);
  const firstPhase = phases[0];
  const base: BattleState = {
    level,
    playerHp: PLAYER_MAX_HP,
    playerMaxHp: PLAYER_MAX_HP,
    enemyHp: firstPhase?.hp ?? level.enemy.hp,
    enemyMaxHp: firstPhase?.hp ?? level.enemy.hp,
    shield: 0,
    hand,
    deck,
    discard: [],
    energy: level.energy,
    boost: false,
    turn: 1,
    maxTurns:
      16 +
      Math.round(totalEnemyHp(level) / 120) +
      Math.max(0, phases.length - 1) * BOSS_PHASE_EXTRA_TURNS,
    enemyArmor: firstPhase?.armor ?? level.enemy.armor,
    choke: 0,
    burn: 0,
    bind: 0,
    combo: 0,
    selected: [],
    phase: 'select',
    bossIndex: 0,
    chainStep: 0,
    phaseSwitch: false,
    pendingKey: null,
    pending: null,
    coefficients: [],
    lastResult: null,
    misfire: null,
    hintsLeft: HINTS_PER_LEVEL,
    hint: [],
    reactionCounts: {},
    log: [],
    logSeq: 0,
    stats: { dealt: 0, taken: 0, perfect: 0, turns: 0, boostUsed: 0, gateBlocked: 0 },
  };
  let opening = pushLog(base, 'info', `遭遇「${level.enemy.name}」：${level.enemy.intro}`);
  if (firstPhase) {
    opening = pushLog(
      opening,
      'phase',
      `第 1 / ${phases.length} 阶段 · ${firstPhase.name}：${firstPhase.intro}`,
    );
  }
  return ensurePlayable(dealHand(opening));
}

export function toggleCard(s: BattleState, index: number): BattleState {
  if (s.phase !== 'select') return s;
  if (index < 0 || index >= s.hand.length) return s;
  // 不限制选几张：有些方程式就是三四个反应物（如 4Fe + 3O2 + 6H2O），
  // 限制成 2 张会把它们全部堵死。查表逻辑本身支持任意数量。
  const selected = s.selected.includes(index)
    ? s.selected.filter((i) => i !== index)
    : [...s.selected, index];
  return { ...s, selected };
}

/** 消耗一次提示机会，优先提示当前工序或尚未用过的方程式。 */
export function useHint(s: BattleState): BattleState {
  if (s.phase !== 'select' || s.hintsLeft <= 0) return s;

  // 有工序/链条的阶段：提示必须指向「当前这一步」，而不是随便找一组能反应的
  const stepId = bossPhaseOf(s)?.required?.[s.chainStep];
  if (stepId) {
    const step = REACTIONS[stepId];
    if (step) {
      const cards = availableReactionCards(step, new Set(s.hand));
      if (cards) {
        const combo = cards.map((id) => s.hand.indexOf(id));
        return pushLog(
          { ...s, hintsLeft: s.hintsLeft - 1, hint: combo, selected: [] },
          'info',
          `工序提示：选择 ${cards.map((id) => substance(id).name).join(' + ')}。剩余提示 ${s.hintsLeft - 1} 次。`,
        );
      }
    }
  }

  const combo = findCombo(s.hand, { counts: s.reactionCounts, weakness: enemyWeaknessOf(s) });
  if (!combo) {
    return pushLog(s, 'warn', '当前手牌暂时没有可用反应。');
  }
  return pushLog(
    { ...s, hintsLeft: s.hintsLeft - 1, hint: combo, selected: [] },
    'info',
    `${combo.length === 1 ? '高亮试剂可单独发生反应，选择后即可出招。' : `选择高亮的 ${combo.length} 种试剂即可出招。`}剩余提示 ${s.hintsLeft - 1} 次。`,
  );
}

export function toggleBoost(s: BattleState): BattleState {
  if (s.phase !== 'select') return s;
  return { ...s, boost: !s.boost };
}

export function submitSelection(s: BattleState): BattleState {
  if (s.phase !== 'select' || s.selected.length === 0) return s;
  const ids = s.selected.map((i) => s.hand[i]);
  const hit = lookupReaction(ids);
  if (!hit) {
    const names = ids.map((id) => substance(id).name);
    const selected = new Set(ids);
    const nearby = selected.size === 2 && ids.length === 2
      ? playableReactions(s.level).find(([, reaction]) =>
          reaction.reactants.length === 3 && reaction.reactants.filter(([id]) => selected.has(id)).length === 2,
        )?.[1]
      : undefined;
    const missing = nearby?.reactants.find(([id]) => !selected.has(id))?.[0];
    const combo = findCombo(ids, { preferFewest: false });
    const suggestion = missing
      ? `可以再选「${substance(missing).name}」完成这条反应${nearby?.conditionDetail ? `（${nearby.conditionDetail}）` : ''}。`
      : combo
        ? `可尝试选择 ${combo.map((index) => names[index]).join(' + ')}。每种反应物只需选择一张试剂牌。`
        : '请检查反应物、所需条件以及是否缺少其他参与反应的物质。';
    // 不立刻结算敌方回合：先让界面把「不反应」讲清楚，玩家关掉弹窗再推进
    const next = pushLog(
      s,
      'warn',
      `${names.join(' + ')} 暂未匹配到已收录的反应，本回合出招失败。`,
    );
    return { ...next, selected: [], hint: [], boost: false, phase: 'misfire', misfire: { names, suggestion } };
  }
  const coeffCount = hit.reaction.reactants.length + hit.reaction.products.length;
  if (s.level.requireBalance) {
    return {
      ...s,
      pendingKey: hit.id,
      pending: hit.reaction,
      coefficients: Array.from({ length: coeffCount }, () => 1),
      phase: 'balance',
    };
  }
  return settle(s, hit.id, hit.reaction, 'none', false);
}

/**
 * 「换着打」的伤害系数：本关第一次用某个反应有加成，反复用同一个反应会衰减。
 * 目的：让玩家在 8 张手牌里找不同组合，而不是一套连招打到死。
 */
export function varietyMultiplier(usedTimes: number): number {
  if (usedTimes <= 0) return 1.1; // 首次使用，小幅加成
  if (usedTimes === 1) return 0.95;
  if (usedTimes === 2) return 0.75;
  return 0.55;
}

export function previewDamage(
  s: BattleState,
  reaction: Reaction,
  accuracy: Accuracy,
  perfectBonus = false,
  reactionKey: string | null = null,
  variety = 1,
): number {
  const profile = TYPE_PROFILE[reaction.type];
  const cond = COND_COEF[reaction.condition] ?? 1;
  const acc = ACC_COEF[accuracy] * (perfectBonus && accuracy === 'perfect' ? 1.1 : 1);
  const weak = enemyWeaknessOf(s).includes(reaction.type);
  const resist = enemyResistOf(s).includes(reaction.type);
  const weakMult = weak ? 2 : resist ? 0.5 : 1;
  const comboBonus = Math.min(s.combo, 5) * 0.1;
  const boostMult = s.boost && s.energy > 0 ? 1.25 : 1;
  const armorMult = Math.max(0.4, 1 - s.enemyArmor * 0.12);
  const chainMult =
    reactionKey !== null && isOffChainStep(s, reactionKey) ? OFF_CHAIN_DAMAGE : 1;
  const raw =
    BASE_DAMAGE *
    profile.base *
    cond *
    acc *
    weakMult *
    (1 + comboBonus) *
    boostMult *
    armorMult *
    chainMult *
    variety;
  return Math.max(1, Math.round(raw));
}

/** 工序推进一步：记录进度，并把主要产物塞进手牌（不写死任何物质）。 */
function advanceChain(s: BattleState, reaction: Reaction, total: number): BattleState {
  const step = s.chainStep + 1;
  const productId = chainProductOf(reaction, REACTIONS[requiredSteps(s)[step]]);
  let next: BattleState = { ...s, chainStep: step };
  if (productId) next = addCardToHand(next, productId);
  next = pushLog(
    next,
    'effect',
    productId
      ? `工序 ${step}/${total} 完成：${substance(productId).name} 已加入手牌。`
      : `工序 ${step}/${total} 完成。`,
  );
  if (step >= total) {
    next = pushLog(next, 'phase', '当前阶段全部工序已完成，后续反应伤害恢复正常。');
  }
  return next;
}

/** 血量归零：还有下一阶段就切换，否则判胜。 */
function resolveEnemyDefeat(s: BattleState, text: string): BattleState {
  if (s.enemyHp > 0) return s;
  const phases = bossPhases(s.level);
  const hasNextPhase = phases.length > 0 && s.bossIndex + 1 < phases.length;

  // 技能门槛只挡「最终结算」，不挡阶段切换
  if (!hasNextPhase && !skillGate(s).satisfied) {
    const first = s.stats.gateBlocked === 0;
    let blocked: BattleState = {
      ...s,
      enemyHp: 1,
      stats: { ...s.stats, gateBlocked: s.stats.gateBlocked + 1 },
    };
    if (first) {
      blocked = pushLog(
        blocked,
        'warn',
        '通关限定条件尚未满足，敌方保留 1 点生命。请完成一次完美配平或使用一次强化出招。',
      );
    }
    return blocked;
  }

  if (hasNextPhase) {
    return enterNextBossPhase(s, text);
  }
  const winText =
    phases.length > 0
      ? `已击败 ${s.level.enemy.name} 的全部 ${phases.length} 个阶段，挑战成功。`
      : `已击败 ${s.level.enemy.name}，挑战成功。`;
  const next: BattleState = { ...s, phase: 'win' };
  return pushLog(next, 'win', winText);
}

function enterNextBossPhase(s: BattleState, brokenText: string): BattleState {
  const phases = bossPhases(s.level);
  const nextIndex = s.bossIndex + 1;
  const phase = phases[nextIndex];
  if (!phase) return s;
  const previous = phases[s.bossIndex];
  const healed = Math.min(s.playerMaxHp, s.playerHp + BOSS_PHASE_HEAL);
  let next: BattleState = {
    ...s,
    bossIndex: nextIndex,
    enemyHp: phase.hp,
    enemyMaxHp: phase.hp,
    enemyArmor: phase.armor,
    playerHp: healed,
    energy: s.level.energy,
    shield: 0,
    chainStep: 0,
    combo: 0,
    burn: 0,
    choke: 0,
    phaseSwitch: true,
    phase: 'resolving',
  };
  next = pushLog(next, 'phase', `「${previous?.name ?? '外壳'}」${brokenText}。`);
  next = pushLog(
    next,
    'phase',
    `进入第 ${nextIndex + 1} / ${phases.length} 阶段 · ${phase.name}：${phase.intro}`,
  );
  next = pushLog(
    next,
    'effect',
    `回复 ${healed - s.playerHp} 点生命，能量已重置，护盾清零，开始新阶段工序。`,
  );
  return next;
}

function settle(
  s: BattleState,
  key: string,
  reaction: Reaction,
  accuracy: Accuracy,
  perfect: boolean,
  balanceFeedback?: string,
): BattleState {
  const boosted = s.boost && s.energy > 0;
  const onChain = isOnChainStep(s, key);
  const offChain = isOffChainStep(s, key);
  const usedTimes = s.reactionCounts[key] ?? 0;
  const variety = varietyMultiplier(usedTimes);
  const damage = previewDamage(s, reaction, accuracy, perfect, key, variety);
  const weak = enemyWeaknessOf(s).includes(reaction.type);
  const resist = enemyResistOf(s).includes(reaction.type);
  const profile = TYPE_PROFILE[reaction.type];
  const comboBonus = Math.min(s.combo, 5) * 0.1;

  const usedIds = s.selected.map((i) => s.hand[i]);
  const hand = s.hand.filter((_id, i) => !s.selected.includes(i));
  const discard = [...s.discard, ...usedIds];

  let next: BattleState = {
    ...s,
    hand,
    discard,
    energy: boosted ? s.energy - 1 : s.energy,
    boost: false,
    selected: [],
    hint: [],
    reactionCounts: { ...s.reactionCounts, [key]: usedTimes + 1 },
    enemyHp: Math.max(0, s.enemyHp - damage),
    combo: weak ? s.combo + 1 : 0,
    stats: {
      ...s.stats,
      dealt: s.stats.dealt + damage,
      perfect: s.stats.perfect + (perfect ? 1 : 0),
      turns: s.stats.turns + 1,
      boostUsed: s.stats.boostUsed + (boosted ? 1 : 0),
    },
    lastResult: {
      reactionKey: key,
      reaction,
      damage,
      weak,
      resist,
      accuracy,
      balanceFeedback,
      effects: [],
      comboBonus,
      boosted,
      offChain,
    },
    phase: 'resolving',
    pendingKey: null,
    pending: null,
    coefficients: [],
  };

  const accText =
    accuracy === 'perfect'
      ? '，完美配平'
      : accuracy === 'correct'
        ? '，配平正确'
        : accuracy === 'wrong'
          ? '，配平有误'
        : accuracy === 'skip'
          ? '，跳过配平'
          : '';
  next = pushLog(
    next,
    'hit',
    `${reaction.type}反应${accText}，造成 ${damage} 点伤害${weak ? '（命中弱点 ×2）' : resist ? '（抗性减伤）' : ''}。`,
  );
  if (reaction.phenomenon) next = pushLog(next, 'effect', reaction.phenomenon);

  if (offChain) {
    const steps = requiredSteps(s);
    const nextStep = REACTIONS[steps[s.chainStep]];
    const nextName = nextStep && chainProductOf(nextStep, REACTIONS[steps[s.chainStep + 1]]);
    next = pushLog(
      next,
      'warn',
      `偏离当前工序${nextName ? `（下一步：${substance(nextName).name}）` : ''}，伤害减半。`,
    );
  }
  if (onChain) next = advanceChain(next, reaction, requiredSteps(s).length);

  if (usedTimes === 0) {
    next = pushLog(next, 'effect', '首次使用该反应，伤害提高 10%。');
  } else if (usedTimes >= 1) {
    next = pushLog(next, 'warn', `第 ${usedTimes + 1} 次使用该反应，伤害倍率降至 ×${variety}。`);
  }

  // 附加效果
  const effects: string[] = [];
  switch (profile.effect) {
    case 'burn':
      next = { ...next, burn: BURN_TURNS };
      next = pushLog(next, 'effect', `敌方受到灼烧，持续 ${BURN_TURNS} 回合，每回合损失 ${BURN_DAMAGE} 点生命。`);
      effects.push('burn');
      break;
    case 'choke':
      next = { ...next, choke: CHOKE_TURNS };
      next = pushLog(next, 'effect', `敌方接下来 ${CHOKE_TURNS} 次反击伤害降低 30%。`);
      effects.push('choke');
      break;
    case 'shield':
      next = { ...next, shield: next.shield + SHIELD_GAIN };
      next = pushLog(next, 'effect', `获得 ${SHIELD_GAIN} 点护盾。`);
      effects.push('shield');
      break;
    case 'corrode':
      if (next.enemyArmor > 0) {
        next = { ...next, enemyArmor: next.enemyArmor - 1 };
        next = pushLog(next, 'effect', '敌方护甲降低 1 点。');
        effects.push('corrode');
      }
      break;
    case 'draw':
      next = pushLog(next, 'effect', '下回合额外获得 1 张试剂牌。');
      effects.push('draw');
      break;
    default:
      break;
  }

  return { ...next, lastResult: { ...next.lastResult!, effects } };
}

export function confirmBalance(s: BattleState, coefficients: number[], perfect: boolean): BattleState {
  if (s.phase !== 'balance' || !s.pending || !s.pendingKey) return s;
  const feedback = balanceFeedback(s.pending, coefficients);
  const correct = feedback === undefined;
  return settle(
    s,
    s.pendingKey,
    s.pending,
    correct ? (perfect ? 'perfect' : 'correct') : 'wrong',
    correct && perfect,
    feedback,
  );
}

function balanceFeedback(reaction: Reaction, coefficients: number[]): string | undefined {
  const offset = reaction.reactants.length;
  if (
    coefficients.length !== offset + reaction.products.length ||
    !Array.from(coefficients).every((n) => Number.isSafeInteger(n) && n > 0)
  ) {
    return '请为每个物质填写一个正整数系数。';
  }
  const left = reaction.reactants.map(([formula], i) => ({ formula, n: coefficients[i] }));
  const right = reaction.products.map(([formula], i) => ({ formula, n: coefficients[offset + i] }));
  const { atomDiff, chargeDiff } = checkBalance(left, right);
  const elements = Object.keys(atomDiff);
  if (elements.length > 0) return `等号两侧 ${elements.join('、')} 的原子数不相等，请重新调整系数。`;
  if (chargeDiff !== 0) return '等号两边总电荷还不相等。';
  const divisor = gcdAll(coefficients);
  if (divisor > 1) return `原子数和电荷已守恒，所有系数再同时除以 ${divisor}，就得到最简整数比。`;
}

export function skipBalance(s: BattleState, timedOut = false): BattleState {
  if (s.phase !== 'balance' || !s.pending || !s.pendingKey) return s;
  return settle(s, s.pendingKey, s.pending, 'skip', false, timedOut ? '配平时间已用尽，本次按基础伤害结算。' : undefined);
}

export function enemyTurn(s: BattleState): BattleState {
  let next = s;
  if (next.enemyHp <= 0) return next;

  if (next.bind > 0) {
    next = { ...next, bind: next.bind - 1 };
    return pushLog(next, 'enemy', '敌方被束缚，无法行动。');
  }

  const phase = bossPhaseOf(next);
  const atk = phase?.atk ?? next.level.enemy.atk;
  const title = phase ? `${next.level.enemy.name}·${phase.name}` : next.level.enemy.name;
  const raw = atk * (next.choke > 0 ? 0.7 : 1);
  const dmg = Math.max(1, Math.round(raw));
  const absorbed = Math.min(next.shield, dmg);
  const through = dmg - absorbed;
  next = {
    ...next,
    shield: Math.max(0, next.shield - absorbed),
    playerHp: Math.max(0, next.playerHp - through),
    choke: Math.max(0, next.choke - 1),
    stats: { ...next.stats, taken: next.stats.taken + through },
  };
  next = pushLog(
    next,
    'enemy',
    `${title} 反击，造成 ${through} 点伤害${absorbed > 0 ? `（护盾抵挡 ${absorbed}）` : ''}。`,
  );
  if (next.playerHp <= 0) {
    next = { ...next, phase: 'lose' };
    next = pushLog(next, 'warn', '生命值耗尽，挑战失败。');
  }
  return next;
}

export function endTurn(s: BattleState): BattleState {
  let next = s;
  if (next.phase === 'win' || next.phase === 'lose') return next;

  // 最后一击也先让玩家看完方程式，再判断胜负或切换 Boss 形态。
  if (next.enemyHp === 0 && next.phase === 'resolving') {
    next = resolveEnemyDefeat(next, '被彻底分解');
    if (next.phase === 'win' || next.phaseSwitch) return next;
  }

  if (next.burn > 0) {
    const burnDmg = BURN_DAMAGE;
    next = {
      ...next,
      enemyHp: Math.max(0, next.enemyHp - burnDmg),
      burn: next.burn - 1,
      stats: { ...next.stats, dealt: next.stats.dealt + burnDmg },
    };
    next = pushLog(next, 'effect', `灼烧持续伤害 ${burnDmg} 点。`);
    if (next.enemyHp <= 0) {
      next = resolveEnemyDefeat(next, '被烧尽了');
      if (next.phase === 'win') return next;
      // 灼烧烧掉一个阶段：保留 resolving，让阶段切换提示完整播完
      if (next.phaseSwitch) return next;
    }
  }

  next = enemyTurn(next);
  if (next.phase === 'lose') return next;

  // 回合结束：整手弃掉，重新发一手「必定有反应」的牌
  const extraCards = next.phase === 'resolving' && next.lastResult?.effects.includes('draw') ? 1 : 0;
  next = dealHand({
    ...next,
    hand: [],
    discard: [...next.discard, ...next.hand],
    selected: [],
  }, extraCards);
  next = {
    ...next,
    turn: next.turn + 1,
    selected: [],
    hint: [],
    phase: 'select',
    phaseSwitch: false,
  };
  if (next.turn > next.maxTurns) {
    next = { ...next, phase: 'lose' };
    next = pushLog(next, 'warn', '已达到回合上限，挑战失败。');
  }
  return ensurePlayable(next);
}

export function advance(s: BattleState): BattleState {
  if (s.phase !== 'resolving') return s;
  return endTurn(s);
}

/** 玩家看完「这两种物质不反应」的提示后继续；这一回合照常被浪费 */
export function resolveMisfire(s: BattleState): BattleState {
  if (s.phase !== 'misfire') return s;
  return endTurn({ ...s, misfire: null, stats: { ...s.stats, turns: s.stats.turns + 1 } });
}

/** 平衡关的选择题：答对给 1 点能量，答错不给 */
export function applyQuizResult(s: BattleState, correct: boolean): BattleState {
  if (!correct) {
    return pushLog(s, 'warn', '平衡移动判断有误，未获得额外能量。');
  }
  return pushLog({ ...s, energy: s.energy + 1 }, 'effect', '判断正确，获得 1 点能量。');
}
