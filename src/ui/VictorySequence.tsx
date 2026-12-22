import { useEffect } from 'react';
import type { CSSProperties } from 'react';
import type { Level } from '../engine/data';
import { sfx } from '../audio/sound';
import { compactDevice } from '../platform';
import { CombatEffect } from './CombatEffect';
import type { CombatLook } from './CombatEffect';
import { EnemySprite, PlayerSprite } from './Sprite';
import SoundButton from './SoundButton';
import './campaign-combat.css';

export const FINISHER_DURATION = 1880;
const FINISHER_IMPACT = 880;

export function VictorySequence({ level, look, enemyColor, burn, onComplete }: {
  level: Level;
  look: CombatLook;
  enemyColor: string;
  burn: boolean;
  onComplete: () => void;
}) {
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      onComplete();
      return;
    }
    sfx('finisherCharge');
    const impact = window.setTimeout(() => sfx('finisherBurst'), FINISHER_IMPACT);
    const end = window.setTimeout(onComplete, FINISHER_DURATION);
    return () => { window.clearTimeout(impact); window.clearTimeout(end); };
  }, [onComplete]);

  const fragments = compactDevice() ? 11 : 24;
  return <div className="overlay victory-overlay" style={{ '--finisher-color': look.color, '--fragment-color': enemyColor } as CSSProperties} role="status" aria-label="决胜演出">
    <div className="victory-scene" aria-hidden="true">
      <div className="victory-vignette"/>
      <div className="victory-terrain"/>
      <div className="victory-ground victory-ground--hero"/>
      <div className="victory-ground victory-ground--enemy"/>
      <div className={`victory-hero${burn ? ' burn-finale' : ''}`}><PlayerSprite/></div>
      {!burn && <div className="victory-charge">
        <span/><span/><span/><i/>
        {Array.from({ length: 8 }, (_, index) => <b key={index} style={{
          '--charge-x': `${Math.cos(index * Math.PI / 4) * 108}px`, '--charge-y': `${Math.sin(index * Math.PI / 4) * 84}px`,
          '--charge-delay': `${index * 22}ms`,
        } as CSSProperties}/>) }
      </div>}
      {!burn && <div className="victory-projectile"><CombatEffect look={look} className="victory-reaction"/><span/></div>}
      <div className="victory-enemy"><EnemySprite level={level}/>
        <svg className="victory-cracks" viewBox="0 0 280 280" fill="none" stroke="#fff5d7" strokeWidth="3" strokeLinecap="round">
          <path d="M140 141 113 87 68 58m45 29 22-47M140 141l51-26 33-61m-33 61 54 12M140 141l-13 62-61 29m61-29 34 52M140 141l56 45 36 21M140 141l-46 6-43-14"/>
          <circle cx="140" cy="141" r="12" fill="#fff9e9"/>
        </svg>
      </div>
      <div className="victory-burst">
        <i className="victory-flare"/><i className="victory-ring"/><i className="victory-ring victory-ring-outer"/>
        {Array.from({ length: fragments }, (_, index) => {
          const angle = index * 2.399963;
          const distance = 150 + index % 5 * 42;
          return <b key={index} style={{ '--fragment-x': `${Math.cos(angle) * distance}px`,
            '--fragment-y': `${Math.sin(angle) * distance * .7}px`, '--fragment-angle': `${index * 71}deg`,
            '--fragment-size': `${12 + index % 5 * 9}px`, '--fragment-delay': `${index % 4 * 14}ms`,
          } as CSSProperties}/>;
        })}
      </div>
    </div>
    <div className="victory-caption"><div>{burn ? '持续灼烧' : '决胜反应'}</div><strong>{level.enemy.name} · 已击破</strong></div>
    <SoundButton className="btn-ghost small victory-skip" onClick={onComplete}>跳过演出</SoundButton>
  </div>;
}
