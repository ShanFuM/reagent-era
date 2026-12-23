import { useEffect, useRef, useState } from 'react';
import type { Reaction } from '../engine/data';
import { formatFormula } from '../engine/formula.js';
import { equationOperator, productMark } from '../engine/equation';
import ReactionConditions, { ReactionConditionLabel, ReactionTypeLabel } from './ReactionConditions';
import { PlayerSprite } from './Sprite';
import { CHARGE_EFFECT, CombatEffect } from './CombatEffect';
import { sfx } from '../audio/sound';
import SoundButton from './SoundButton';

interface Props {
  reaction: Reaction;
  timeLimit: number;
  combo: number;
  implicitWater?: boolean;
  onConfirm: (coefficients: number[], perfect: boolean) => void;
  onSkip: (timedOut?: boolean) => void;
}

function BalanceCountdown({ deadline, duration }: { deadline: number; duration: number }) {
  const [remaining, setRemaining] = useState(duration);
  useEffect(() => {
    let warned = false;
    const update = () => {
      const next = Math.max(0, deadline - performance.now());
      setRemaining(next);
      if (!warned && !document.hidden && next > 0 && next <= duration * 0.35) {
        warned = true;
        sfx('urgent');
      }
    };
    const timer = window.setInterval(update, 100);
    return () => window.clearInterval(timer);
  }, [deadline, duration]);

  const ratio = remaining / duration;
  return (
    <div className={`pad-timer ${ratio < 0.35 ? 'urgent' : ''}`}>
      <div className="pad-timer-bar">
        <div style={{ transform: `scaleX(${ratio})` }} />
      </div>
      <span>
        {ratio > 0.5 && '完美时段 · '}
        {(Math.ceil(remaining / 100) / 10).toFixed(1)}s
      </span>
    </div>
  );
}

export default function BalancePad({ reaction, timeLimit, combo, implicitWater, onConfirm, onSkip }: Props) {
  const total = reaction.reactants.length + reaction.products.length;
  const [coeffs, setCoeffs] = useState<number[]>(() => Array.from({ length: total }, () => 1));
  const duration = Math.max(100, timeLimit * 1000);
  const [deadline] = useState(() => performance.now() + duration);
  const submitted = useRef(false);
  const skipRef = useRef(onSkip);
  skipRef.current = onSkip;

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      if (submitted.current) return;
      submitted.current = true;
      skipRef.current(true);
    }, Math.max(0, Math.ceil(deadline - performance.now())));
    return () => window.clearTimeout(timeout);
  }, [deadline]);

  const bump = (i: number, d: number) => {
    setCoeffs((prev) => {
      const next = prev.slice();
      next[i] = Math.max(1, Math.min(30, next[i] + d));
      return next;
    });
  };

  const confirm = () => {
    if (submitted.current) return;
    submitted.current = true;
    const remaining = deadline - performance.now();
    if (remaining <= 0) onSkip(true);
    else onConfirm(coeffs, remaining > duration / 2);
  };
  const skip = () => {
    if (submitted.current) return;
    submitted.current = true;
    onSkip(performance.now() >= deadline);
  };

  return (
    <div className="overlay">
      <div className="pad">
        <div className="pad-head">
          <div className="pad-context">
            <div className="combat-cue-slot">
              <PlayerSprite className="combat-cue cast-cue" />
              <CombatEffect look={CHARGE_EFFECT} className="reaction-charge-fx" />
            </div>
            <div>
              <div className="pad-title">配平</div>
              <div className="pad-sub">
                将系数调整为最简整数比
              </div>
            </div>
          </div>
          <BalanceCountdown deadline={deadline} duration={duration} />
        </div>

        <ReactionConditionLabel reaction={reaction} />
        <div className="equation">
          {reaction.reactants.map(([id], i) => (
            <span className="eq-term" key={`l${id}`}>
              <span className="coef">
                <SoundButton sound="decrease" onClick={() => bump(i, -1)} aria-label={`减少反应物 ${formatFormula(id)} 的系数`} disabled={coeffs[i] === 1}>
                  −
                </SoundButton>
                <b>{coeffs[i]}</b>
                <SoundButton sound="increase" onClick={() => bump(i, 1)} aria-label={`增加反应物 ${formatFormula(id)} 的系数`} disabled={coeffs[i] === 30}>
                  +
                </SoundButton>
              </span>
              <span className="eq-formula">{formatFormula(id)}</span>
              {i < reaction.reactants.length - 1 && <span className="eq-op">+</span>}
            </span>
          ))}
          <span className="eq-eq">{equationOperator(reaction)}</span>
          {reaction.products.map(([id], i) => {
            const idx = reaction.reactants.length + i;
            return (
              <span className="eq-term" key={`r${id}`}>
                <span className="coef">
                  <SoundButton sound="decrease" onClick={() => bump(idx, -1)} aria-label={`减少生成物 ${formatFormula(id)} 的系数`} disabled={coeffs[idx] === 1}>
                    −
                  </SoundButton>
                  <b>{coeffs[idx]}</b>
                  <SoundButton sound="increase" onClick={() => bump(idx, 1)} aria-label={`增加生成物 ${formatFormula(id)} 的系数`} disabled={coeffs[idx] === 30}>
                    +
                  </SoundButton>
                </span>
                <span className="eq-formula">{formatFormula(id)}</span>
                <span className="eq-mark">{productMark(reaction, id)}</span>
                {i < reaction.products.length - 1 && <span className="eq-op">+</span>}
              </span>
            );
          })}
        </div>

        <div className="pad-note">
          <ReactionTypeLabel reaction={reaction} />
          {implicitWater && <div className="pad-sub">水溶液中的 H₂O 参与反应，需要计入配平。</div>}
          <div className="pad-phenomenon">现象 · {reaction.phenomenon}</div>
          <ReactionConditions reaction={reaction} />
          {reaction.trap && <div className="pad-trap">⚠ {reaction.trap}</div>}
          {combo > 0 && <span className="pad-combo">连锁 ×{combo}</span>}
        </div>

        <div className="pad-actions">
          <SoundButton sound="skip" className="btn-ghost" onClick={skip}>
            跳过配平（伤害 ×1.0）
          </SoundButton>
          <SoundButton sound="confirm" className="btn-primary" onClick={confirm}>
            确认配平
          </SoundButton>
        </div>
      </div>
    </div>
  );
}
