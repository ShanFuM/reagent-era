import type { CSSProperties, ReactNode } from 'react';
import type { Level } from '../engine/data';
import { compactDevice } from '../platform';
import { CombatEffect, enemyCombatLook, PLAYER_HIT_EFFECT, SHIELD_EFFECT } from './CombatEffect';
import type { CombatLook } from './CombatEffect';
import { EnemySprite } from './Sprite';
import './campaign-combat.css';

export const COUNTER_DURATION = 880;
export const COUNTER_IMPACT = 360;

type Delivery = 'melee' | 'throw' | 'spray' | 'cloud' | 'ground' | 'wave' | 'orbit' | 'drop' | 'electric' | 'portal';
type Motion = 'punch' | 'claw' | 'shield' | 'roll' | 'leap' | 'slam' | 'swell' | 'tilt' | 'recoil' | 'spin' | 'hover';
type Motif = 'metal' | 'claw' | 'shield' | 'acid' | 'smoke' | 'sulfur' | 'flame' | 'heat' | 'crystal' | 'orb' | 'weight' | 'water' | 'sludge' | 'salt-wave' | 'spore' | 'rock' | 'eye' | 'plate' | 'lattice' | 'shell' | 'column' | 'gate' | 'slag' | 'gear' | 'spark';

interface AttackDesign {
  technique: string;
  delivery: Delivery;
  motion: Motion;
  motif: Motif;
  color?: string;
}

const ATTACKS: Record<number, AttackDesign> = {
  1: { technique: 'rust-punch', delivery: 'melee', motion: 'punch', motif: 'metal', color: '#bb886c' },
  2: { technique: 'acid-splash', delivery: 'spray', motion: 'swell', motif: 'acid', color: '#a8d96c' },
  3: { technique: 'crab-pincer', delivery: 'melee', motion: 'claw', motif: 'claw', color: '#e2cfaa' },
  4: { technique: 'limestone-stomp', delivery: 'ground', motion: 'slam', motif: 'rock', color: '#d7c8b1' },
  5: { technique: 'chlorine-cloud', delivery: 'cloud', motion: 'hover', motif: 'smoke', color: '#c8d66e' },
  6: { technique: 'sodium-flare', delivery: 'throw', motion: 'swell', motif: 'flame', color: '#ffd56c' },
  7: { technique: 'shield-bash', delivery: 'melee', motion: 'shield', motif: 'shield', color: '#cfac8d' },
  8: { technique: 'electron-vortex', delivery: 'orbit', motion: 'spin', motif: 'orb', color: '#ceadff' },
  9: { technique: 'balance-weights', delivery: 'drop', motion: 'tilt', motif: 'weight', color: '#dfbf80' },
  10: { technique: 'electrolyte-wave', delivery: 'wave', motion: 'swell', motif: 'water', color: '#72d4f0' },
  11: { technique: 'battery-discharge', delivery: 'electric', motion: 'recoil', motif: 'spark', color: '#b9e47d' },
  12: { technique: 'rift-crystal', delivery: 'throw', motion: 'hover', motif: 'crystal', color: '#9de7d6' },
  101: { technique: 'spore-burst', delivery: 'spray', motion: 'swell', motif: 'spore', color: '#bfcc9a' },
  102: { technique: 'ember-eruption', delivery: 'ground', motion: 'slam', motif: 'slag', color: '#ff9c65' },
  103: { technique: 'ore-charge', delivery: 'melee', motion: 'leap', motif: 'crystal', color: '#a5cde4' },
  104: { technique: 'scales-eye', delivery: 'portal', motion: 'tilt', motif: 'eye', color: '#b9b0e8' },
  105: { technique: 'swamp-deposit', delivery: 'wave', motion: 'swell', motif: 'sludge', color: '#bed28a' },
  106: { technique: 'metal-plates', delivery: 'throw', motion: 'tilt', motif: 'plate', color: '#dabf8a' },
  107: { technique: 'ion-lattice', delivery: 'portal', motion: 'spin', motif: 'lattice', color: '#acceda' },
  108: { technique: 'cocoon-shell', delivery: 'throw', motion: 'recoil', motif: 'shell', color: '#d7c0bf' },
  201: { technique: 'periodic-wall', delivery: 'ground', motion: 'slam', motif: 'column', color: '#d1c99d' },
  202: { technique: 'sulfur-smoke', delivery: 'cloud', motion: 'spin', motif: 'sulfur', color: '#ebca77' },
  203: { technique: 'nitrogen-gates', delivery: 'portal', motion: 'hover', motif: 'gate', color: '#91d4f6' },
  204: { technique: 'furnace-slags', delivery: 'throw', motion: 'recoil', motif: 'slag', color: '#f5a068' },
  301: { technique: 'reactor-heat', delivery: 'cloud', motion: 'recoil', motif: 'heat', color: '#ffb275' },
  302: { technique: 'wheel-roll', delivery: 'melee', motion: 'roll', motif: 'gear', color: '#bdca90' },
  303: { technique: 'violet-tide', delivery: 'wave', motion: 'swell', motif: 'salt-wave', color: '#c8a6f0' },
  304: { technique: 'core-coil', delivery: 'electric', motion: 'spin', motif: 'orb', color: '#86e7d0' },
};

const RIFT_ATTACKS: readonly AttackDesign[] = [ATTACKS[12],
  { technique: 'rift-furnace', delivery: 'cloud', motion: 'recoil', motif: 'flame', color: '#efa971' },
  { technique: 'rift-collapse', delivery: 'orbit', motion: 'spin', motif: 'shell', color: '#cdaaff' },
];

export interface EnemyAttackProfile extends AttackDesign {
  sound: CombatLook;
}

export function enemyAttackProfile(levelId: number, phase: number): EnemyAttackProfile {
  const design = (levelId === 12 ? RIFT_ATTACKS[phase] : ATTACKS[levelId]) ?? ATTACKS[1];
  const look = enemyCombatLook(levelId, phase);
  return { ...design, sound: design.delivery === 'melee' ? { kind: 'impact', color: design.color ?? look.color } : look };
}

// Each glyph represents a material or instrument already visible in the enemy portrait.
const MOTIFS: Record<Motif, ReactNode> = {
  metal: <g><path fill="#544941" stroke="#c59575" d="M-40-15-10-37 30-23 39 10 11 34-34 23Z"/><path fill="#a17c65" d="m-40-15 30-22 9 27-25 24Z"/><path d="m-2-10 31-13 10 33-28 24Z"/><circle fill="#23262a" cx="-18" cy="-4" r="5"/></g>,
  claw: <g fill="currentColor"><path fillOpacity=".75" d="M-41 26Q-45-22-13-40L-5-13-20 3-3 16-10 34Z"/><path fillOpacity=".55" d="M41 26Q45-22 13-40L5-13 20 3 3 16 10 34Z"/><path stroke="#fff2dc" strokeWidth="3" d="m-31-12 14-14m48 14-14-14"/></g>,
  shield: <g><path fill="#64544b" stroke="#d2b9a0" strokeWidth="4" d="m-26-35 34-8 26 13-5 46L3 42-28 19Z"/><path fill="#a18b72" d="m-20-10 49-20-2 12-46 22Z"/><path stroke="#f0dfbc" d="m-23-29 25-7 24 11M-23 17 3 36"/><circle fill="#d4b38e" cx="-12" cy="-19" r="4"/><circle fill="#d4b38e" cx="13" cy="20" r="3"/></g>,
  acid: <g><path fill="currentColor" fillOpacity=".44" stroke="#d5eea1" d="M0-40Q11-19 29-2 42 21 13 32-17 42-31 17-37 3-13-19Z"/><path stroke="#efffb7" strokeWidth="3" d="M-18 0q-7 16 5 20"/><circle fill="currentColor" cx="25" cy="-26" r="8"/><circle fill="currentColor" cx="-38" cy="26" r="5"/></g>,
  smoke: <g fill="currentColor" stroke="none"><ellipse cx="-20" cy="6" rx="30" ry="21" opacity=".35"/><ellipse cx="19" cy="1" rx="31" ry="26" opacity=".35"/><ellipse cx="-3" cy="-15" rx="25" ry="30" opacity=".6"/><ellipse cx="26" cy="23" rx="27" ry="17" opacity=".18"/></g>,
  sulfur: <g><path fill="currentColor" fillOpacity=".28" d="M-48 23Q-24-5-29-19-17-46 22-33 49-26 33-7 24 4 1-7 1 15 32 10 50 16 35 34-13 49-48 23Z"/><path stroke="currentColor" strokeWidth="8" opacity=".7" d="M-42 22Q0-2-16-21 0-39 23-24 35-12 15-7"/><path fill="#e8c66f" stroke="#f8df99" d="m-18 24 10-9 12 7-4 13Zm34 4 7-4 9 6-4 7Z"/></g>,
  flame: <g><path fill="currentColor" fillOpacity=".64" stroke="#ffe3aa" d="M-33 24Q-44-2-21-15-21-1-10 4-15-17 12-43 7-21 23-10 47 21 12 39-16 45-33 24Z"/><path fill="#fff2b3" stroke="none" d="M-11 22Q-18 12-2-2 0 11 8 12L14 2Q33 34 4 38Z"/></g>,
  heat: <g strokeWidth="4" strokeLinecap="round"><path opacity=".85" d="M-32 29q-20-22 2-40t2-30M0 35q-23-24 2-43t1-35M30 29q-20-22 2-40t2-30"/><path fill="currentColor" opacity=".44" stroke="none" d="m-43 18 10-8 7 11Zm51-38 8-9 8 10Zm20 41 9-12 8 9Z"/></g>,
  crystal: <g><path fill="currentColor" fillOpacity=".62" stroke="currentColor" d="m-31-18 24-25 35 23 10 33-23 29-42-19Z"/><path fill="#dfedf2" fillOpacity=".55" d="m-7-43 9 43-33-18Zm9 43 26-20 10 33-23 29Z"/><path d="M-7-43 2 0-27 23M2 0 38 13"/></g>,
  orb: <g><circle r="21" fill="currentColor" fillOpacity=".42"/><circle r="8" fill="#eaf4ff" stroke="none"/><ellipse rx="45" ry="13" transform="rotate(-30)"/><ellipse rx="39" ry="18" transform="rotate(65)" opacity=".75"/><circle cx="33" cy="-18" r="5" fill="currentColor"/></g>,
  weight: <g><path fill="#816440" stroke="#d9be87" strokeWidth="3" d="m-21-21 42 0 14 52-70 0Z"/><circle cy="-29" r="12" stroke="#d9be87" strokeWidth="5"/><path d="M-16-14h32M-22 21h44" stroke="#f4ddad"/></g>,
  water: <g><path fill="currentColor" fillOpacity=".5" d="M-49 30Q-31 19-26-4-15-39 11-33 37-29 43-8 17-16 12 5 3 23 49 23L49 36-49 36Z"/><path stroke="#e6f5ff" strokeWidth="3" d="M-49 29Q-31 16-26-4-19-28 5-32 30-32 43-8 26-17 14-1M-37 36h68"/><circle cx="-14" cy="6" r="5"/><circle cx="32" cy="16" r="7"/></g>,
  sludge: <g><path fill="currentColor" fillOpacity=".55" stroke="#e0e7c0" d="M-48 30Q-24 4-12-6 17-33 37-10 52 0 27 15 46 18 49 31L36 42-45 42Z"/><path fill="#d1d1c5" d="m-37 16 12-22 16 12-4 20Zm30 13 15-18 13 15-3 12Zm33-16 9-17 11 11-4 15Z"/><path stroke="#f4f3cc" d="M-40 32-25 25M-7 38l18-5"/></g>,
  'salt-wave': <g><path fill="currentColor" fillOpacity=".6" d="M-49 32Q-31 18-27-4-17-39 12-35 38-30 45-6 17-17 11 4 1 23 49 23v15h-98Z"/><path stroke="#f4e1ff" strokeWidth="3" d="M-49 30Q-30 16-27-4-17-40 12-35 38-30 45-6"/>{[-35,-13,8,27].map((x,i)=><path key={x} fill="#efe6f8" stroke="#b0a0c8" d={`m${x} 33 8-${12+i%2*5} 9 8-5 14-12-3Z`}/>)}</g>,
  spore: <g fill="currentColor"><ellipse rx="19" ry="14" fillOpacity=".53"/><path fillOpacity=".25" d="M-11 5h22l-6 30h-11Z"/><circle cx="-32" cy="-20" r="8" fillOpacity=".6"/><circle cx="25" cy="-23" r="6" fillOpacity=".5"/><circle cx="31" cy="19" r="5"/><circle cx="-26" cy="25" r="7" fillOpacity=".7"/></g>,
  rock: <g><path fill="#5d5c5a" stroke="#c9bda7" d="m-38 30 9-39 17-28 25 8 23 28 7 31Z"/><path fill="#9b9387" d="m-29-9 17-28 11 41-37 26Zm28 13 14-33 23 28-15 31Z"/><path stroke="#e0d2ba" d="m-12-37 11 41 22 26"/></g>,
  eye: <g><circle r="39" fill="#3a3549" stroke="currentColor" strokeWidth="4"/><path stroke="#e6d5f8" d="M-27 0Q0-27 27 0 0 27-27 0Z"/><circle r="10" fill="currentColor"/><path d="M0-47v14M0 33v14M-47 0h14M33 0h14"/></g>,
  plate: <g><path fill="currentColor" fillOpacity=".5" stroke="#f5dec2" strokeWidth="3" d="m-32-27 61-8 8 58-60 9Z"/><path fill="#fff4dc" fillOpacity=".25" d="m-32-27 61-8-13 17-45 4Z"/>{[[-24,-19],[23,-24],[-17,24],[29,17]].map(([x,y])=><circle key={`${x}`} cx={x} cy={y} r="4" fill="#e5cba6"/>)}</g>,
  lattice: <g><path strokeWidth="3" d="m0-40 34 20v39L0 39l-34-20v-39Zm0 0v79M-34-20 34 19M34-20-34 19"/>{[[0,-40],[34,-20],[34,19],[0,39],[-34,19],[-34,-20],[0,0]].map(([x,y])=><circle key={`${x}-${y}`} cx={x} cy={y} r="7" fill="currentColor"/>)}</g>,
  shell: <g><path fill="currentColor" fillOpacity=".6" d="M-38-10-7-38 34-21 42 14 9 2-8 27-33 17Z"/><path stroke="#f1e5de" d="M-7-38-4-4 34-21M-4-4 9 2-8 27" strokeWidth="2"/></g>,
  column: <g>{[-31,-11,9,29].map((x,i)=><g key={x}><path fill={['#81b9be','#d3bd7b','#ca9278','#b3a0d9'][i]} stroke="#a9a29a" d={`M${x-9} 37v-${49+i*5}l9-8 9 8v${49+i*5}Z`}/><path stroke="#f4e5c9" d={`M${x} -${20+i*5}v54`}/></g>)}</g>,
  gate: <g><path stroke="currentColor" strokeWidth="6" d="M-36 37V-6L0-41 36-6v43"/><path stroke="#e5faff" strokeWidth="2" d="M-23 34V-1L0-23 23-1v35"/><path fill="currentColor" fillOpacity=".45" d="m0-13 9 13-9 13L-9 0Z"/></g>,
  slag: <g><path fill="#55403a" stroke="#faaf76" strokeWidth="2" d="m-29-14 18-22 35 10 15 33-29 28-40-14Z"/><path stroke="#ff9d59" strokeWidth="5" d="m-11-36-2 23 28 9 9-22M15-4-8 12l-2 23"/><path stroke="#ffe7b8" d="m-38-25-8-15m78 61 13 6"/></g>,
  gear: <g><circle r="36" fill="#514c42" stroke="#c6cd9b" strokeWidth="7" strokeDasharray="13 8"/><circle r="26" stroke="currentColor" strokeWidth="3"/>{[0,60,120,180,240,300].map(angle=><path key={angle} transform={`rotate(${angle})`} fill="#b9a478" d="m-7-29 7-8 7 8-7 18Z"/>)}<circle r="10" fill="currentColor"/></g>,
  spark: <g><path fill="currentColor" stroke="#effff0" d="M9-40-28 7-5 7-17 40 30-9 5-9Z"/><path d="m-32-23-10-9m73 52 11 12M-35 29-9 9"/></g>,
};

export interface CounterBox { x: number; y: number; width: number; height: number }
export interface EnemyCounterEvent {
  key: number;
  profile: EnemyAttackProfile;
  guarded: boolean;
  source: CounterBox;
  target: CounterBox;
}

export function counterBox(field: HTMLElement, actor: HTMLElement): CounterBox {
  const frame = field.getBoundingClientRect();
  const bounds = actor.getBoundingClientRect();
  const stage = field.closest('.stage');
  const transform = new DOMMatrixReadOnly(stage ? getComputedStyle(stage).transform : undefined);
  const inverse = new DOMMatrix([transform.a, transform.b, transform.c, transform.d, 0, 0]).inverse();
  const center = inverse.transformPoint(new DOMPoint(
    bounds.left + bounds.width / 2 - frame.left - frame.width / 2,
    bounds.top + bounds.height / 2 - frame.top - frame.height / 2,
  ));
  return { x: field.offsetWidth / 2 + center.x, y: field.offsetHeight / 2 + center.y,
    width: actor.offsetWidth, height: actor.offsetHeight };
}

const COUNTS: Record<Delivery, number> = { melee: 1, throw: 4, spray: 7, cloud: 4, ground: 5, wave: 2, orbit: 4, drop: 3, electric: 3, portal: 4 };

function MotifGraphic({ motif }: { motif: Motif }) {
  return <svg viewBox="-50 -50 100 100" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">{MOTIFS[motif]}</svg>;
}

function Electricity({ source, target, color }: { source: CounterBox; target: CounterBox; color: string }) {
  const dx = target.x - source.x, dy = target.y - source.y;
  const length = Math.hypot(dx, dy) || 1;
  const points = Array.from({ length: 11 }, (_, index) => {
    const step = index / 10;
    const offset = index === 0 || index === 10 ? 0 : (index % 2 ? 1 : -1) * (12 + index % 3 * 12);
    return `${source.x + dx * step - dy / length * offset},${source.y + dy * step + dx / length * offset}`;
  }).join(' ');
  return <svg className="counter-electric" aria-hidden="true"><polyline points={points} stroke={color} strokeWidth="12" opacity=".3"/><polyline points={points} stroke={color} strokeWidth="5"/><polyline points={points} stroke="#f5ffeb" strokeWidth="2"/></svg>;
}

export function EnemyCounter({ event, level }: { event: EnemyCounterEvent; level: Level }) {
  const { profile, source, target, guarded } = event;
  const { delivery, motif, motion } = profile;
  const color = profile.color ?? profile.sound.color;
  const dx = target.x - source.x, dy = target.y - source.y;
  const style = { '--counter-color': color } as CSSProperties;
  const count = compactDevice() ? Math.max(1, Math.ceil(COUNTS[delivery] * .6)) : COUNTS[delivery];
  const pointStyle = { left: target.x, top: target.y };
  const mark = guarded ? SHIELD_EFFECT : PLAYER_HIT_EFFECT;
  return <div className="enemy-counter" style={style} aria-hidden="true" data-technique={profile.technique} data-delivery={delivery}>
    {delivery === 'melee' && <div className={`counter-double counter-double--${motion}`} style={{
      left: source.x - source.width / 2, top: source.y - source.height / 2,
      '--rush-x': `${dx + 72}px`, '--rush-y': `${dy}px`,
    } as CSSProperties}><EnemySprite level={level} className="enemy-art"/></div>}
    {delivery === 'electric' && <Electricity source={{ ...source, y: source.y - source.height * .3 }} target={target} color={color}/>}
    {Array.from({ length: count }, (_, index) => {
      const offset = index - (count - 1) / 2;
      let x = source.x, y = source.y, moveX = dx, moveY = dy + offset * 19;
      if (delivery === 'melee') { x = target.x + 8; y = target.y + 18; moveX = 0; moveY = 0; }
      if (delivery === 'drop') { x = target.x + offset * 34; y = target.y - 132; moveX = 0; moveY = 144; }
      if (delivery === 'ground' || delivery === 'portal' || delivery === 'electric') {
        const step = (index + 1) / (count + 1);
        x = source.x + dx * step; y = source.y + dy * step;
        if (delivery === 'ground') y += (source.height * (1 - step) + target.height * step) / 2 - 10;
        moveX = 0; moveY = 0;
      }
      if (delivery === 'orbit') { x = target.x + offset * 14; y = target.y + offset * 24; moveX = -dx; moveY = -dy; }
      const size = delivery === 'wave' ? 160 : delivery === 'cloud' ? 138 : delivery === 'ground' ? 102 : delivery === 'melee' ? 105 : delivery === 'portal' ? 88 : 58 + (index % 3) * 10;
      return <div className="counter-piece" key={index} style={{ left: x, top: y, width: size, height: size,
        '--piece-x': `${moveX}px`, '--piece-y': `${moveY}px`, '--piece-delay': `${index * 32}ms`,
        '--piece-rise': `${-62 - (index % 3) * 22}px`, '--piece-spin': `${(index % 2 ? -1 : 1) * (40 + index * 17)}deg`,
      } as CSSProperties}><MotifGraphic motif={motif}/></div>;
    })}
    <div className={`counter-contact${guarded ? ' guarded' : ''}`} style={pointStyle}>
      <CombatEffect look={mark} className="counter-contact-mark"/>
      {guarded && <span className="counter-guard"/>}
      {Array.from({ length: compactDevice() ? 5 : 9 }, (_, index) => <i key={index} style={{
        '--debris-x': `${Math.cos(index * 2.4) * (32 + index * 6)}px`, '--debris-y': `${Math.sin(index * 2.4) * (22 + index * 5)}px`,
        '--debris-rotate': `${index * 45}deg`,
      } as CSSProperties}/>)}
    </div>
  </div>;
}
