import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  advance,
  applyQuizResult,
  bossPhaseOf,
  chainView,
  confirmBalance,
  createBattle,
  EFFECT_TEXT,
  enemyResistOf,
  enemyWeaknessOf,
  resolveMisfire,
  skillGate,
  skipBalance,
  submitSelection,
  toggleBoost,
  toggleCard,
  useHint,
} from '../engine/battle';
import type { BattleState } from '../engine/battle';
import { isBossLevel, nextLevelInLine, solutionReactions, substance } from '../engine/data';
import type { GradeLine, Level } from '../engine/data';
import { formatFormula } from '../engine/formula.js';
import { equationText } from '../engine/equation';
import { playAttackSound, setMusicFocus, setMusicScene, sfx } from '../audio/sound';
import BalancePad from './BalancePad';
import BattleLog from './BattleLog';
import ReactionConditions, { ReactionConditionLabel, ReactionTypeLabel } from './ReactionConditions';
import { EnemySprite, PlayerSprite, CardIcon } from './Sprite';
import { CombatEffect, reactionCombatLook, PLAYER_HIT_EFFECT } from './CombatEffect';
import { CombatFlight } from './CombatFlight';
import { COUNTER_DURATION, COUNTER_IMPACT, counterBox, EnemyCounter, enemyAttackProfile } from './EnemyCounter';
import type { EnemyCounterEvent } from './EnemyCounter';
import { VictorySequence } from './VictorySequence';
import SoundButton from './SoundButton';

const KIND_CLASS: Record<string, string> = {
  单质: 'element',
  氧化物: 'oxide',
  过氧化物: 'peroxide',
  酸: 'acid',
  碱: 'base',
  盐: 'salt',
  气体: 'gas',
  有机物: 'organic',
};

const verdictText = (accuracy: string): string =>
  accuracy === 'none'
    ? '反应成立'
    : accuracy === 'perfect'
    ? '完美配平'
    : accuracy === 'correct'
      ? '配平正确'
      : accuracy === 'wrong'
        ? '配平有误'
        : '跳过配平';

const verdictClass = (accuracy: string): string =>
  accuracy === 'none' || accuracy === 'perfect' || accuracy === 'correct'
    ? 'ok'
    : accuracy === 'wrong' ? 'no' : 'skip';

function cancelMotion(...elements: (Element | null)[]): void {
  for (const element of elements) element?.getAnimations().forEach((animation) => animation.cancel());
}

interface Props {
  level: Level;
  /** 当前年级线：决定「下一关」走哪条线 */
  line: GradeLine;
  onExit: () => void;
  onCleared: (id: number) => void;
  onNext: (id: number) => void;
  audioControl?: ReactNode;
}

export default function BattleScreen({ level, line, onExit, onCleared, onNext, audioControl }: Props) {
  const [state, setState] = useState<BattleState>(() => createBattle(level));
  const [hintOpen, setHintOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const previousBattle = useRef(state);
  const fieldRef = useRef<HTMLDivElement>(null);
  const playerMotion = useRef<HTMLDivElement>(null);
  const enemyMotion = useRef<HTMLDivElement>(null);
  const [chainTip, setChainTip] = useState(false);
  const tipShown = useRef(false);
  const [dealing, setDealing] = useState(true);
  const [counter, setCounter] = useState<EnemyCounterEvent | null>(null);
  const [finisherPlayed, setFinisherPlayed] = useState(false);
  const finishPresentation = useCallback(() => setFinisherPlayed(true), []);
  /** 平衡关：方程卡之后追加一道「平衡向哪移动」的选择题 */
  const [quizOpen, setQuizOpen] = useState(false);
  const [quizPicked, setQuizPicked] = useState<number | null>(null);
  const balancing = state.phase === 'balance';
  const gate = skillGate(state);
  const phaseTotal = level.phases?.length ?? 0;
  const decisive = state.phase === 'resolving' && !state.phaseSwitch && state.enemyHp === 0 && gate.satisfied &&
    (!phaseTotal || state.bossIndex === phaseTotal - 1);
  const finalStrike = decisive || state.phase === 'win';
  const showFinisher = finalStrike && !finisherPlayed;
  const reading = balancing || hintOpen || quizOpen || showFinisher;
  const finished = state.phase === 'win' || state.phase === 'lose';

  useEffect(() => {
    setMusicScene(finished && !showFinisher ? 'result' : isBossLevel(level) ? 'boss' : 'battle');
    return () => setMusicScene('menu');
  }, [level, finished, showFinisher]);

  useEffect(() => {
    setMusicFocus(reading);
    return () => setMusicFocus(false);
  }, [reading]);

  useEffect(() => {
    if (balancing) sfx('cast');
  }, [balancing]);

  useEffect(() => {
    setDealing(true);
    if (state.turn > 1) sfx('deal', 0.16);
    const timer = window.setTimeout(() => setDealing(false), 500);
    return () => window.clearTimeout(timer);
  }, [state.turn]);

  useEffect(() => {
    const previous = previousBattle.current;
    previousBattle.current = state;
    if (state.logSeq < previous.logSeq) return;
    if (state.chainStep > previous.chainStep) sfx('chain', .32);
    if (state.shield > previous.shield) sfx('shield', .29);
    if (state.enemyArmor < previous.enemyArmor && state.bossIndex === previous.bossIndex) sfx('corrode', .29);
    if (state.choke > previous.choke) sfx('choke', .29);
    if (state.lastResult !== previous.lastResult && state.lastResult?.effects.includes('draw')) sfx('deal', .29);
    if (state.burn < previous.burn && state.bossIndex === previous.bossIndex) sfx('ember');
    const hitPlayer = state.stats.taken > previous.stats.taken;
    // 护盾全挡也会看到反击。切换 Boss 阶段时清空护盾不属于反击。
    const shieldBlocked = state.shield < previous.shield && state.bossIndex === previous.bossIndex;
    if (!hitPlayer && !shieldBlocked) return;
    const profile = enemyAttackProfile(state.level.id, previous.bossIndex);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const impactDelay = reduced ? 0 : COUNTER_IMPACT / 1000;
    playAttackSound(profile.sound, true);
    if (shieldBlocked) sfx('block', impactDelay);
    if (hitPlayer) sfx('hurt', impactDelay + (shieldBlocked ? .04 : 0));
    if (reduced || !fieldRef.current || !enemyMotion.current || !playerMotion.current) return;
    cancelMotion(playerMotion.current);
    setCounter({ key: state.logSeq, profile, guarded: shieldBlocked,
      source: counterBox(fieldRef.current, enemyMotion.current), target: counterBox(fieldRef.current, playerMotion.current) });
    if (hitPlayer) {
      playerMotion.current?.animate([
        { transform: 'none' },
        { transform: 'translateX(-9px) rotate(-6deg)', offset: 0.25 },
        { transform: 'translateX(2px) rotate(2deg)', offset: 0.55 },
        { transform: 'none' },
      ], { duration: 230, delay: COUNTER_IMPACT, easing: 'ease-out' });
    }
  }, [state]);

  useEffect(() => {
    if (!counter) return;
    const timer = window.setTimeout(() => setCounter(null), COUNTER_DURATION);
    return () => window.clearTimeout(timer);
  }, [counter]);

  useEffect(() => {
    if (state.phase === 'balance' || state.phase === 'resolving' || state.phase === 'misfire' || state.phase === 'win') {
      setCounter(null);
      cancelMotion(playerMotion.current);
    }
  }, [state.phase]);

  useEffect(() => {
    if (!state.phaseSwitch) return;
    const timer = window.setTimeout(() => setState((s) => advance(s)), 1600);
    return () => window.clearTimeout(timer);
  }, [state.phaseSwitch]);

  useEffect(() => {
    if (state.phase === 'win') onCleared(level.id);
  }, [state.phase, level.id, onCleared]);

  useEffect(() => {
    if (!state.lastResult?.offChain || tipShown.current) return;
    tipShown.current = true;
    setChainTip(true);
  }, [state.lastResult]);

  useEffect(() => {
    if (!chainTip) return;
    const timer = window.setTimeout(() => setChainTip(false), 4600);
    return () => window.clearTimeout(timer);
  }, [chainTip]);

  useEffect(() => {
    const result = state.lastResult;
    if (!result) return;
    if (!decisive) playAttackSound(reactionCombatLook(result.reaction));
    if (result.offChain) sfx('offChain', .32);
    if (result.damage > 0 && !decisive) sfx(result.weak ? 'crit' : 'hit', 0.055);
    if (result.accuracy === 'perfect') sfx('perfect', 0.135);
    else if (result.accuracy === 'correct') sfx('right', 0.135);
    else if (result.accuracy === 'wrong') sfx('wrong', 0.135);
  }, [state.lastResult]);

  useEffect(() => {
    if (state.phase === 'misfire') sfx('miss');
  }, [state.logSeq, state.phase]);

  useEffect(() => {
    if (state.phase === 'win' && finisherPlayed) sfx('win');
    else if (state.phase === 'lose') sfx('lose', 0.21);
  }, [state.phase, finisherPlayed]);

  // Boss 换形态
  useEffect(() => {
    if (state.bossIndex > 0) sfx('phase');
  }, [state.bossIndex]);

  const restart = () => {
    tipShown.current = false;
    setChainTip(false);
    setLogOpen(false);
    setQuizOpen(false);
    setQuizPicked(null);
    setCounter(null);
    setFinisherPlayed(false);
    cancelMotion(playerMotion.current, enemyMotion.current);
    setState(createBattle(level));
  };

  const submitBalance = (coeffs: number[], perfect: boolean) => {
    setState((s) => confirmBalance(s, coeffs, perfect));
  };

  const skip = (timedOut = false) => {
    if (timedOut) sfx('timeout');
    setState((s) => skipBalance(s, timedOut));
  };

  const dismissAnswer = () => {
    sfx('back');
    setHintOpen(false);
  };

  /** 平衡移动是选必1 内容，只有高二、高三线的学生才出这道题 */
  const quizEnabled = line === '高二' || line === '高三';

  /** 关闭方程校对卡：有平衡题就先答题，没有就直接继续 */
  const closeSolution = () => {
    if (quizEnabled && state.lastResult?.reaction.quiz) {
      setQuizPicked(null);
      setQuizOpen(true);
      return;
    }
    setState((s) => advance(s));
  };

  const pickQuizOption = (index: number) => {
    if (quizPicked !== null) return;
    const quiz = state.lastResult?.reaction.quiz;
    if (!quiz) return;
    setQuizPicked(index);
    sfx(index === quiz.answer ? 'right' : 'wrong');
    setState((s) => applyQuizResult(s, index === quiz.answer));
  };

  const closeQuiz = () => {
    setQuizOpen(false);
    setQuizPicked(null);
    setState((s) => advance(s));
  };
  const nextLevel = nextLevelInLine(line, level);
  const solutions = useMemo(() => solutionReactions(level), [level]);
  const hpRatio = state.playerHp / state.playerMaxHp;
  const enemyRatio = state.enemyHp / state.enemyMaxHp;
  const bossPhase = bossPhaseOf(state);
  const chain = chainView(state);
  const nextNode = chain?.nodes.find((n) => n.status === 'current') ?? null;
  const weaknessTags = enemyWeaknessOf(state);
  const resistTags = enemyResistOf(state);
  const readingReaction = state.phase === 'balance' || (state.phase === 'resolving' && !state.phaseSwitch);
  const showSolution = state.phase === 'resolving' && !state.phaseSwitch && !quizOpen && !showFinisher;
  const resultLook = showSolution && state.lastResult ? reactionCombatLook(state.lastResult.reaction) : null;

  return (
    <div className={`battle${readingReaction ? ' reading-reaction' : ''}`}>
      <header className="topbar">
        <SoundButton sound="back" className="btn-ghost small" onClick={onExit}>
          ← 关卡
        </SoundButton>
        <div className="topbar-title">
          <span className="lv-no">第 {String(level.order).padStart(2, '0')} 关</span>
          <span className="lv-name">{level.name}</span>
          <span className="lv-stage">
            {line}线 · {level.stage}
          </span>
        </div>
        <div className="topbar-right">
          {bossPhase && (
            <span className="phase-pill">
              阶段 {state.bossIndex + 1}/{phaseTotal} · {bossPhase.name}
            </span>
          )}
          {gate.required && (
            <span className={`gate-pill ${gate.satisfied ? 'ok' : 'todo'}`} title="本关至少完成一次完美配平或使用一次强化出招，方可通关。">
              {gate.satisfied ? '✓ 通关限定条件已满足' : '通关限定条件：完美配平或强化 ×1'}
            </span>
          )}
          <span className="turn-pill">
            回合 {state.turn} / {state.maxTurns}
          </span>
          {audioControl}
          <SoundButton sound="answer" className="btn-ghost small" onClick={() => setHintOpen(true)}>
            📖 答案
          </SoundButton>
          <SoundButton sound="restart" className="btn-ghost small" onClick={restart}>
            重开
          </SoundButton>
        </div>
      </header>

      <div className="field" ref={fieldRef}>
        {counter && <EnemyCounter key={counter.key} event={counter} level={level}/>}
        <aside className="side left">
          <div className="panel player-panel">
            <div className="player-head">
              <div ref={playerMotion} className="player-motion">
                <PlayerSprite className="player-avatar" />
              </div>
              <div>
                <div className="panel-label">配方师</div>
                <div className="player-sub">第 {state.turn} 回合</div>
              </div>
            </div>
            <div className="bar">
              <div className={`bar-fill ${hpRatio < 0.3 ? 'low' : ''}`} style={{ transform: `scaleX(${hpRatio})` }} />
              <span className="bar-text">
                {state.playerHp} / {state.playerMaxHp}
              </span>
            </div>
            <div className="chips">
              {state.shield > 0 && <span className="chip shield">🛡 护盾 {state.shield}</span>}
              {state.combo > 0 && <span className="chip combo">连锁 ×{state.combo}</span>}
              <span className="chip variety">
                已用反应 {Object.keys(state.reactionCounts).length} 种
              </span>
            </div>
            <SoundButton
              sound={state.boost ? 'boostOff' : 'boostOn'}
              className={`energy-btn ${state.boost ? 'on' : ''}`}
              disabled={state.energy <= 0 || state.phase !== 'select'}
              onClick={() => setState((s) => toggleBoost(s))}
            >
              <span className="energy-dot" />
              强化 ×1.25
              <span className="energy-count">能量 {state.energy}</span>
            </SoundButton>
          </div>

          <BattleLog entries={state.log} onToggle={() => setLogOpen(true)} />
        </aside>

        <main className="arena">
          <div className="arena-frame" aria-hidden="true" />
          <div className="enemy">
            <div className="enemy-platform" aria-hidden="true" />
            <div ref={enemyMotion} className={`enemy-motion${counter?.profile.delivery === 'melee' ? ' is-counter-double' : ''}${finalStrike && finisherPlayed ? ' defeated' : ''}`}
              data-counter-motion={counter?.profile.motion}>
              <EnemySprite level={state.level} className="enemy-art" />
            </div>
            <div className="enemy-name">
              {state.level.enemy.name}
              {bossPhase && <span className="enemy-phase-name"> · {bossPhase.name}</span>}
            </div>
            <div className="bar enemy-bar">
              <div className="bar-fill enemy-fill" style={{ transform: `scaleX(${enemyRatio})` }} />
              <span className="bar-ticks" />
              <span className="bar-text">
                {state.enemyHp} / {state.enemyMaxHp}
              </span>
            </div>
            <div className="enemy-tags">
              {weaknessTags.map((t) => (
                <span key={t} className="tag weak">
                  弱点 · {t} ×2
                </span>
              ))}
              {resistTags.map((t) => (
                <span key={t} className="tag resist">
                  抗性 · {t} ×0.5
                </span>
              ))}
              {state.enemyArmor > 0 && (
                <span className="tag armor">
                  护甲 {state.enemyArmor} · 减伤 {state.enemyArmor * 12}%
                </span>
              )}
            </div>
            {chain && (
              <div className="chain-panel">
                <div className="chain-head">
                  <span className="chain-title">
                    {chain.title} · 工序 {chain.done}/{chain.total}
                  </span>
                  <span className="chain-sub">
                    {chain.done >= chain.total
                      ? '✓ 工序完成'
                      : `下一步：${chain.nodes.find((n) => n.status === 'current')?.name ?? '—'}`}
                  </span>
                </div>
                <div className="chain-track">
                  {chain.nodes.map((node, index) => (
                    <span className="chain-item" key={`${node.id}-${index}`}>
                      {index > 0 && <span className="chain-arrow">→</span>}
                      <span
                        className={`chain-node chain-node--${node.status}`}
                      >
                        <span className="chain-formula">{formatFormula(node.id)}</span>
                        <span className="chain-name">{node.name}</span>
                      </span>
                    </span>
                  ))}
                </div>
                {chainTip && (
                  <div className="chain-tip" role="status">
                    工序顺序未满足，伤害减半。
                    {nextNode ? ` 下一步：${nextNode.name}。` : ''}
                  </div>
                )}
              </div>
            )}
          </div>
          {state.phaseSwitch && bossPhase && (
            <div className="phase-shift" role="status">
              <div className="phase-shift-kicker">阶段切换</div>
              <div className="phase-shift-title">
                第 {state.bossIndex + 1} / {phaseTotal} 阶段 · {bossPhase.name}
              </div>
              <div className="phase-shift-sub">最多回复 30 点生命 · 能量回满 · 护盾清零 · 工序重置</div>
            </div>
          )}
        </main>

        <aside className="side right">
          <div className="panel guide-panel">
            <div className="guide-heading"><span aria-hidden="true" />战术提示</div>
            {weaknessTags.length > 0 && (
              <div className="guide-priority"><span>优先使用 · 伤害 ×2</span><strong>{weaknessTags.join('、')}</strong></div>
            )}
            {resistTags.length > 0 && (
              <div className="guide-resist"><span>谨慎使用 · 伤害 ×0.5</span><strong>{resistTags.join('、')}</strong></div>
            )}
            <p className="guide-text">{bossPhase?.intro ?? level.guide}</p>
          </div>
          <div className="panel book-panel">
            <div className="panel-label">教材出处</div>
            <p className="book-text">{level.textbook}</p>
          </div>
          <div className="panel deck-panel">
            <div className="deck-row">
              <span>牌堆 {state.deck.length}</span>
              <span>弃牌 {state.discard.length}</span>
            </div>
          </div>
        </aside>
      </div>

      <div className="handbar">
        <div className="hand">
          {state.hand.map((id, index) => {
            const sub = substance(id);
            const selected = state.selected.includes(index);
            const label = formatFormula(sub.formula);
            // 长化学式（四羟基合铝酸钠之类）按长度缩字号，否则会撑出卡片
            const size = label.length > 9 ? ' compact' : label.length > 6 ? ' medium' : '';
            return (
              <SoundButton
                sound={selected ? 'deselect' : 'select'}
                key={`${id}-${index}`}
                className={`card k-${KIND_CLASS[sub.kind] ?? 'element'} ${selected ? 'sel' : ''} ${
                  state.hint.includes(index) ? 'hint' : ''
                } ${dealing ? 'deal-in' : ''}`}
                style={{ animationDelay: `${Math.min(index, 6) * 22}ms` }}
                onClick={() => setState((s) => toggleCard(s, index))}
                disabled={state.phase !== 'select'}
              >
                <CardIcon kind={sub.kind} />
                <span className={`card-formula${size}`}>
                  {label}
                </span>
                <span className="card-name">{sub.name}</span>
                <span className="card-kind">{sub.kind}</span>
              </SoundButton>
            );
          })}
        </div>
        <div className="action-panel">
          <div className="action-hint">
            {state.selected.length === 0
              ? '选择参与反应的试剂，每种只需选择一张。'
              : state.selected.length === 1
                ? '已选 1 种试剂，可添加其他反应物或直接出招。'
                : `已选 ${state.selected.length} 种试剂，请确认组合后出招。`}
          </div>
          <SoundButton
            sound="hint"
            className="btn-hint"
            disabled={state.hintsLeft <= 0 || state.phase !== 'select'}
            onClick={() => setState((s) => useHint(s))}
          >
            提示 · 剩 {state.hintsLeft} 次
          </SoundButton>
          <SoundButton
            sound={false}
            className="btn-summon"
            disabled={state.selected.length === 0 || state.phase !== 'select'}
            onClick={() => setState((s) => submitSelection(s))}
          >
            出招
          </SoundButton>
        </div>
      </div>

      {state.phase === 'balance' && state.pending && (
        <BalancePad
          reaction={state.pending}
          implicitWater={state.pending.reactants.some(([id]) => id === 'H2O') &&
            !state.selected.some((index) => state.hand[index] === 'H2O')}
          timeLimit={level.balanceTime}
          combo={state.combo}
          onConfirm={submitBalance}
          onSkip={skip}
        />
      )}

      {hintOpen && (
        <div className="overlay" onClick={dismissAnswer}>
          <div className="hint-card" onClick={(e) => e.stopPropagation()}>
            <div className="hint-head">
              <div>
                <div className="hint-title">反应参考 · {level.name}</div>
                <div className="hint-sub">
                  弱点：{level.enemy.weakness.join(' / ')}　|　{level.textbook}
                </div>
              </div>
              <SoundButton sound={false} className="btn-ghost small" onClick={dismissAnswer}>
                关闭
              </SoundButton>
            </div>
            <div className="hint-list">
              {solutions.length === 0 && (
                <div className="hint-empty">请根据当前敌方弱点选择反应类型。</div>
              )}
              {solutions.map(({ id, reaction }) => (
                <div className="hint-item" key={id}>
                  <ReactionConditionLabel reaction={reaction} />
                  <div className="hint-eq">{equationText(reaction)}</div>
                  <div className="hint-meta">
                    <ReactionTypeLabel reaction={reaction} /> {reaction.phenomenon}
                  </div>
                  {reaction.textbook && <div className="hint-meta">教材 · {reaction.textbook}</div>}
                  <ReactionConditions reaction={reaction} />
                </div>
              ))}
            </div>
            <div className="hint-foot">本关收录的典型反应可供参考，其他有效组合也能出招。</div>
          </div>
        </div>
      )}

      {showSolution && state.lastResult && resultLook && (
        <div className="overlay">
          <div className="solution">
            {!decisive && <div className="reaction-preview" aria-hidden="true">
              <PlayerSprite className="combat-cue cast-cue" />
              <EnemySprite level={level} className={state.lastResult.damage > 0 ? 'combat-cue hit-cue' : 'combat-cue'} />
              <CombatFlight look={resultLook} tone={state.lastResult.weak ? 'weak' : 'normal'}
                contact={state.lastResult.damage > 0} />
            </div>}
            <div className="solution-head">
              <span className="solution-title">正确方程式</span>
              <span className={`solution-verdict ${verdictClass(state.lastResult.accuracy)}`}>
                {verdictText(state.lastResult.accuracy)}
              </span>
              {state.lastResult.damage > 0 && (
                <span className={`solution-impact${state.lastResult.weak ? ' weak' : ''}`}>
                  <span className="impact-mark" aria-hidden="true">✦</span>
                  <b>−{state.lastResult.damage}</b>
                  {state.lastResult.weak ? '弱点伤害' : '伤害'}
                </span>
              )}
            </div>
            {(state.lastResult.effects.length > 0 || state.lastResult.boosted || state.lastResult.comboBonus > 0) && (
              <div className="solution-effects" role="status">
                <span className="solution-effects-label">附加效果</span>
                {state.lastResult.effects.map((effect) => (
                  <span className={`solution-effect effect-${effect}`} key={effect}>
                    <span aria-hidden="true">✦</span>{EFFECT_TEXT[effect]}
                  </span>
                ))}
                {state.lastResult.boosted && <span className="solution-effect">强化伤害 +25%</span>}
                {state.lastResult.comboBonus > 0 && <span className="solution-effect">连锁伤害 +{Math.round(state.lastResult.comboBonus * 100)}%</span>}
              </div>
            )}
            <ReactionConditionLabel reaction={state.lastResult.reaction} />
            <div className="solution-eq">{equationText(state.lastResult.reaction)}</div>
            <ReactionTypeLabel reaction={state.lastResult.reaction} />
            <div className="solution-phen">
              现象 · {state.lastResult.reaction.phenomenon}
            </div>
            {state.lastResult.reaction.textbook && (
              <div className="solution-source">教材 · {state.lastResult.reaction.textbook}</div>
            )}
            <ReactionConditions reaction={state.lastResult.reaction} />
            {state.lastResult.balanceFeedback && (
              <div className="solution-trap">{state.lastResult.balanceFeedback}</div>
            )}
            {state.lastResult.offChain && <div className="solution-trap">偏离工序 · 伤害减半</div>}
            {state.lastResult.reaction.trap && (
              <div className="solution-trap">⚠ {state.lastResult.reaction.trap}</div>
            )}
            <SoundButton
              sound={quizEnabled && state.lastResult?.reaction.quiz ? 'quiz' : 'tap'}
              className="btn-primary"
              onClick={closeSolution}
            >
              继续
            </SoundButton>
          </div>
        </div>
      )}

      {quizOpen && quizEnabled && state.phase === 'resolving' && state.lastResult?.reaction.quiz && (
        <div className="overlay">
          <div className="quiz">
            <div className="quiz-title">平衡移动</div>
            <ReactionConditionLabel reaction={state.lastResult.reaction} />
            <div className="quiz-eq">{equationText(state.lastResult.reaction)}</div>
            <div className="quiz-question">{state.lastResult.reaction.quiz.question}</div>
            <div className="quiz-options">
              {state.lastResult.reaction.quiz.options.map((option, index) => {
                const quiz = state.lastResult?.reaction.quiz;
                const answered = quizPicked !== null;
                const isAnswer = quiz ? index === quiz.answer : false;
                const picked = quizPicked === index;
                const cls = !answered ? '' : isAnswer ? 'right' : picked ? 'wrong' : 'dim';
                return (
                  <SoundButton
                    sound={false}
                    key={option}
                    className={`quiz-option ${cls}`}
                    onClick={() => pickQuizOption(index)}
                    disabled={answered}
                  >
                    {option}
                  </SoundButton>
                );
              })}
            </div>
            {quizPicked !== null && (
              <>
                <div
                  className={`quiz-result ${quizPicked === state.lastResult.reaction.quiz.answer ? 'ok' : 'no'}`}
                >
                  {quizPicked === state.lastResult.reaction.quiz.answer
                    ? '判断正确 · 获得 1 点能量'
                    : `判断有误 · 正确答案是「${state.lastResult.reaction.quiz.options[state.lastResult.reaction.quiz.answer]}」`}
                </div>
                <div className="quiz-explain">{state.lastResult.reaction.quiz.explain}</div>
                <SoundButton className="btn-primary" onClick={closeQuiz}>
                  继续
                </SoundButton>
              </>
            )}
          </div>
        </div>
      )}

      {state.phase === 'misfire' && state.misfire && (
        <div className="overlay">
          <div className="misfire">
            <div className="misfire-head">
              <PlayerSprite className="combat-cue cast-cue" />
              <div className="misfire-title">出招失败</div>
            </div>
            <div className="misfire-pair">{state.misfire.names.join(' + ')}</div>
            <p className="misfire-text">
              当前试剂组合未匹配到已收录的反应，本回合无法造成伤害。
            </p>
            <p className="misfire-hint">
              {state.misfire.suggestion}
            </p>
            <SoundButton className="btn-primary" onClick={() => setState((s) => resolveMisfire(s))}>
              继续
            </SoundButton>
          </div>
        </div>
      )}

      {showFinisher && <VictorySequence level={level} burn={!decisive}
        look={decisive && state.lastResult ? reactionCombatLook(state.lastResult.reaction) : { kind: 'sparks', color: '#ffb76d' }}
        enemyColor={enemyAttackProfile(level.id, state.bossIndex).color ?? '#c2a78a'}
        onComplete={finishPresentation}/>}

      {((state.phase === 'win' && finisherPlayed) || state.phase === 'lose') && (
        <div className="overlay">
          <div className={`result ${state.phase === 'win' ? 'win' : 'lose'}`}>
            <div className="result-heading">
              {state.phase === 'lose' && state.playerHp <= 0 && (
                <div className="combat-cue-slot">
                  <PlayerSprite className="combat-cue hit-cue" />
                  <CombatEffect look={PLAYER_HIT_EFFECT} className="reaction-hit-fx" />
                </div>
              )}
              <div className="result-title">{state.phase === 'win' ? '通关成功' : '挑战失败'}</div>
            </div>
            <div className="result-sub">
              {state.phase === 'win'
                ? state.level.phases
                  ? `已击败 ${state.level.enemy.name} 的全部阶段。`
                  : `已击败 ${state.level.enemy.name}。`
                : state.playerHp <= 0
                  ? '生命值耗尽，可以调整策略后再次挑战。'
                  : '已达到回合上限，可以调整策略后再次挑战。'}
            </div>
            <div className="result-stats">
              <div>
                <span>造成伤害</span>
                <b>{state.stats.dealt}</b>
              </div>
              <div>
                <span>受到伤害</span>
                <b>{state.stats.taken}</b>
              </div>
              <div>
                <span>完美配平</span>
                <b>{state.stats.perfect}</b>
              </div>
              <div>
                <span>回合数</span>
                <b>{state.stats.turns}</b>
              </div>
            </div>
            <div className="result-actions">
              <SoundButton sound="restart" className="btn-ghost" onClick={restart}>
                再来一次
              </SoundButton>
              {state.phase === 'win' && nextLevel && (
                <SoundButton sound="next" className="btn-primary" onClick={() => onNext(nextLevel.id)}>
                  下一关 · {nextLevel.name}
                </SoundButton>
              )}
              <SoundButton sound="back" className="btn-ghost" onClick={onExit}>
                返回关卡
              </SoundButton>
              <SoundButton className="btn-ghost" onClick={() => setLogOpen(true)}>实验记录</SoundButton>
            </div>
          </div>
        </div>
      )}
      {logOpen && (
        <div className="overlay log-overlay" onClick={() => setLogOpen(false)}>
          <div className="log-dialog" role="dialog" aria-label="完整实验记录" aria-modal="true" onClick={(event) => event.stopPropagation()}>
            <BattleLog entries={state.log} expanded onToggle={() => setLogOpen(false)} />
          </div>
        </div>
      )}
    </div>
  );
}
