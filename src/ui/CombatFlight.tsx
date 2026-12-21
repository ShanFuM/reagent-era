import type { CSSProperties } from 'react';
import { CombatEffect, PLAYER_HIT_EFFECT, SHIELD_EFFECT } from './CombatEffect';
import type { CombatLook } from './CombatEffect';
import { compactDevice } from '../platform';
import './combat-flight.css';

const PARTICLES = [
  [-96, -26], [-70, 35], [-49, -57], [-24, 51], [-10, -66], [5, 62], [24, -54],
  [36, 43], [53, -36], [66, 26], [91, -21], [113, 7], [-66, -10], [53, 10],
];

interface Props {
  look: CombatLook;
  tone?: 'weak' | 'perfect' | 'guard' | 'hurt' | 'normal';
  direction?: 'left' | 'right';
  delay?: number;
  contact?: boolean;
  impactOnly?: boolean;
}

/** 装饰层与命中数据分离，牌面可在粒子播放时继续操作。 */
export function CombatFlight({ look, tone = 'normal', direction = 'right', delay = 0, contact = true, impactOnly = false }: Props) {
  const mark: CombatLook = tone === 'guard' ? SHIELD_EFFECT : tone === 'hurt' ? PLAYER_HIT_EFFECT :
    { kind: 'impact', color: tone === 'weak' || tone === 'perfect' ? '#ffd48a' : look.color };
  const style = { '--flight-color': look.color, '--contact-color': mark.color,
    '--flight-delay': `${delay}ms`, '--impact-time': `${delay + (impactOnly ? 0 : 226)}ms` } as CSSProperties;
  return (
    <div className="combat-flight" data-flight={look.kind} data-tone={tone} data-direction={direction}
      aria-hidden="true" style={style}>
      <div className="flight-track">
        {!impactOnly && <>
          <span className="flight-trail" />
          <span className="flight-glint" />
          <div className="flight-runner"><CombatEffect look={look} className="flight-symbol" /></div>
        </>}
        {contact && <div className="flight-contact">
          <i className="flight-halo" />
          <i className="flight-ring" />
          <i className="flight-ring flight-ring-outer" />
          {tone === 'guard' && <i className="flight-guard" />}
          <CombatEffect look={mark} className="flight-hit" />
          {impactOnly && <CombatEffect look={look} className="flight-phenomenon" />}
          {(compactDevice() ? PARTICLES.filter((_, index) => index % 2 === 0) : PARTICLES).map(([x, y], index) => (
            <i className="flight-particle" key={index} style={{
              '--particle-x': `${x}px`, '--particle-y': `${y}px`,
              '--particle-delay': `${index % 5 * 13}ms`, '--particle-size': `${3 + index % 4 * 2}px`,
            } as CSSProperties} />
          ))}
        </div>}
      </div>
    </div>
  );
}
