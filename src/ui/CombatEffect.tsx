import { forwardRef, memo } from 'react';
import type { ReactNode } from 'react';
import type { Reaction } from '../engine/data';

type EffectKind = 'bubbles' | 'mist' | 'precipitate' | 'sparks' | 'wave' | 'shards' | 'arc' | 'ring' | 'slash' | 'impact';

interface EffectStyle {
  kind: EffectKind;
  color: string;
}

export interface CombatLook extends EffectStyle {
  accent?: EffectStyle;
}

export const CHARGE_EFFECT: CombatLook = { kind: 'ring', color: '#9eebcf' };
export const PLAYER_HIT_EFFECT: CombatLook = { kind: 'impact', color: '#ff988d' };
export const SHIELD_EFFECT: CombatLook = { kind: 'ring', color: '#9bcfff' };

const PRODUCT_COLORS: Partial<Record<string, string>> = {
  NO2: '#ed925f', Cl2: '#cbeb76', Br2: '#e79a62', I2: '#be91ed',
  'Fe(OH)3': '#e39960', 'Fe(OH)2': '#b4cfa2', 'Cu(OH)2': '#60c5ff',
  'Cu2(OH)2CO3': '#78dbad', AgI: '#f1d984', AgBr: '#f2e1af',
  Ag2CO3: '#eddb84', Ag2O: '#b48c83', Ag2S: '#9589a7', CuS: '#a891ac',
  FeS: '#9f9db5', MnO2: '#b19b8c', S: '#f4d26c', Cu: '#ee9c70',
};

export function reactionCombatLook(reaction: Reaction): CombatLook {
  const color = (products: string[], fallback: string) => products.map((id) => PRODUCT_COLORS[id]).find(Boolean) ?? fallback;
  const gas = reaction.gas ?? [];
  const precipitate = reaction.precipitate ?? [];
  const colloid = reaction.colloid ?? [];
  const phenomenon = reaction.phenomenon;
  const coloredGas = gas.some((id) => PRODUCT_COLORS[id]);
  const gasEffect = { kind: coloredGas ? 'mist' : 'bubbles', color: color(gas, '#b9eff3') } as const;
  const electric = { kind: 'arc', color: '#93ccff' } as const;

  if (colloid.length) return { kind: 'mist', color: color(colloid, '#e7b2a0') };
  if (reaction.type === '燃烧' || /火星|火焰|燃烧|耀眼白光/.test(phenomenon)) {
    return { kind: 'sparks', color: /白光|白色火焰/.test(phenomenon) ? '#fff2bc' : '#ffba65' };
  }
  const dissolves = /沉淀.*溶解|沉淀.*消失|浑浊.*消失/.test(phenomenon);
  if (precipitate.length || (!dissolves && /沉淀|浑浊/.test(phenomenon))) {
    return { kind: 'precipitate', color: color(precipitate, '#e8f0f5'), accent: gas.length ? gasEffect : undefined };
  }
  if (reaction.condition === '通电') return gas.length ? { ...gasEffect, accent: electric } : electric;
  if (gas.length || reaction.type === '产气' || /气泡|放出.*气体/.test(phenomenon)) return gasEffect;
  if (/析出|结晶|固体/.test(phenomenon)) {
    return { kind: 'shards', color: color(reaction.products.map(([id]) => id), '#dce7f5') };
  }
  if (/褪色|变色|变浅|变深|显[紫红黄蓝绿]|[紫红黄蓝绿]色/.test(phenomenon)) {
    const tint = /紫/.test(phenomenon) ? '#c2a1f2' : /黄|棕|红/.test(phenomenon) ? '#ebae81' : '#80c4e5';
    return { kind: 'wave', color: tint };
  }
  if (/溶液|溶解|吸收|水解/.test(phenomenon)) return { kind: 'wave', color: '#85dccc' };
  return CHARGE_EFFECT;
}

const ENEMY_LOOKS: Readonly<Partial<Record<number, CombatLook>>> = {
  1: { kind: 'shards', color: '#c39980' },
  2: { kind: 'bubbles', color: '#a9e65c' },
  3: { kind: 'shards', color: '#efdbba' },
  4: { kind: 'ring', color: '#eadcc1' },
  5: { kind: 'mist', color: '#d1e780' },
  6: { kind: 'sparks', color: '#ffd86b' },
  7: { kind: 'slash', color: '#e99773' },
  8: { kind: 'arc', color: '#cb9bff' },
  9: { kind: 'ring', color: '#efcc84' },
  10: { kind: 'wave', color: '#6fdaff' },
  11: { kind: 'arc', color: '#9ce496' },
  12: { kind: 'shards', color: '#8dece0' },
  101: { kind: 'mist', color: '#cdd6ae' },
  102: { kind: 'sparks', color: '#f7a66b' },
  103: { kind: 'shards', color: '#9bb7e7' },
  104: { kind: 'ring', color: '#b4afff' },
  105: { kind: 'precipitate', color: '#d1e5a2' },
  106: { kind: 'slash', color: '#dfc397' },
  107: { kind: 'arc', color: '#afd7e7' },
  108: { kind: 'shards', color: '#ddd2ff' },
  201: { kind: 'shards', color: '#a9cdeb' },
  202: { kind: 'mist', color: '#f2d978' },
  203: { kind: 'wave', color: '#91c5ff' },
  204: { kind: 'sparks', color: '#ff995f' },
  301: { kind: 'ring', color: '#ffb077' },
  302: { kind: 'slash', color: '#bce986' },
  303: { kind: 'wave', color: '#c1a8ff' },
  304: { kind: 'arc', color: '#75efde' },
};

const RIFT_PHASE_LOOKS: readonly CombatLook[] = [
  { kind: 'shards', color: '#8dece0' },
  { kind: 'mist', color: '#efa971' },
  { kind: 'arc', color: '#cdaaff' },
];

export function enemyCombatLook(levelId: number, phase: number): CombatLook {
  return (levelId === 12 ? RIFT_PHASE_LOOKS[phase] : ENEMY_LOOKS[levelId]) ?? CHARGE_EFFECT;
}

const SHAPES: Record<EffectKind, ReactNode> = {
  bubbles: (
    <g>
      <circle cx="42" cy="54" r="11" /><circle cx="68" cy="26" r="8" />
      <circle cx="84" cy="48" r="13" /><circle cx="33" cy="25" r="5" /><circle cx="63" cy="62" r="5" />
      <path opacity=".65" d="M37 52q1-4 5-4m37-3q1-4 5-4m-19-18 2-2" />
    </g>
  ),
  mist: (
    <g>
      <path fill="currentColor" fillOpacity=".22" d="M17 57c-10-13 11-20 26-17-4-15 17-25 32-19 6 2 10 7 9 13 19-1 31 7 28 17-4 13-29 8-37 12-14 7-49 4-58-6Z" />
      <path d="M19 44c12-11 25 10 43 4m-10-20c9-6 18 2 27 0M16 61c14 5 34 7 44-1 14-10 25-3 44-6" />
      <path opacity=".48" d="M65 12c11-4 16-3 22 2m-64 20 8-3" />
    </g>
  ),
  precipitate: (
    <g>
      <path opacity=".7" d="M20 64q40 9 80 0M30 73q31 8 61 0M43 14l4 10m14-15v13m17-6-4 9" />
      <path fill="currentColor" fillOpacity=".65" d="m35 35 4-3 4 3-4 4Zm13 18 6-5 6 5-6 6Zm19-20 5-5 5 5-5 5Zm13 20 7-6 6 5-6 6Zm-14 8 3-4 4 3-3 4Z" />
      <circle cx="29" cy="49" r="3" /><circle cx="94" cy="35" r="3" />
    </g>
  ),
  sparks: (
    <g>
      <path fill="currentColor" fillOpacity=".25" d="M55 71C31 64 35 49 46 40c-1 7 4 12 8 13-4-15 8-25 15-36-1 13 12 18 16 32 4 13-7 22-18 22Z" />
      <path d="m33 21 7 10m-17 9 13 3m52-21-5 9m19 8-10 5m-70 17 13-3m58 4 11 4M55 19l4-9" />
      <path fill="currentColor" stroke="none" d="m24 21 4-3 3 5-4 3Zm78 32 5-2 2 5-5 2Zm-20 20 5-2 2 4-5 2Z" />
    </g>
  ),
  wave: (
    <g>
      <path fill="currentColor" fillOpacity=".17" d="M12 57c16 4 26-28 46-29 16-1 19 23 48 16-7 24-37 4-51 15-14 9-29 10-43-2Z" />
      <path d="M10 42c17 6 28-21 48-22 16 0 27 24 53 13M17 65c15 6 25-1 37-8m8-6c18-6 31 10 46 4" />
      <circle cx="38" cy="24" r="3" /><circle cx="90" cy="25" r="4" />
    </g>
  ),
  shards: (
    <g>
      <path fill="currentColor" fillOpacity=".3" d="m46 26 22-11-8 25Zm-9 19-15-8 4 18 13 5Zm34 2 24-10-12 27Zm-20 4 14 6-18 15Zm51-29 5-6 3 11-7 4Z" />
      <path opacity=".65" d="m19 27 16 3m26-18 4-5m25 20 13-5m-78 45 9-3m62 2 10-2" />
    </g>
  ),
  arc: (
    <g>
      <path strokeWidth="4" d="M110 26 85 39l-9-13-18 26-10-14-36 21" />
      <path opacity=".65" d="m87 40-9 15 15 7m-41-21-12-18-20 4m39 23 2 15-10 7M18 47l9-3m67-17 8-6" />
    </g>
  ),
  ring: (
    <g>
      <ellipse cx="60" cy="42" rx="42" ry="22" /><ellipse cx="60" cy="42" rx="31" ry="14" opacity=".55" />
      <path d="M12 41h16m64 1h16M60 12v12m0 35v12" />
      <path fill="currentColor" fillOpacity=".18" d="m60 30 11 12-11 12-11-12Z" />
    </g>
  ),
  slash: (
    <g>
      <path fill="currentColor" fillOpacity=".25" d="M17 61c33 3 71-14 91-39C80 44 37 48 17 61Z" />
      <path d="M20 72c27-6 54-17 68-31M31 48l31-16m17-9 12-8" />
    </g>
  ),
  impact: (
    <g>
      <path fill="currentColor" fillOpacity=".26" d="m60 9 8 22 21-10-10 19 21 8-22 4 9 17-19-8-8 14-8-14-19 8 8-17-22-4 22-8-10-19 20 9Z" />
      <path d="m60 3 1 10m1 57 1 10M9 48l12-1m79 0h11M23 18l9 8m56 37 9 7" />
    </g>
  ),
};

interface Props {
  look: CombatLook;
  className: string;
}

export const CombatEffect = memo(forwardRef<SVGSVGElement, Props>(function CombatEffect({ look, className }, ref) {
  return (
    <svg
      ref={ref}
      className={`combat-effect ${className}`}
      data-effect={look.kind}
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 120 84"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ color: look.color }}
    >
      {look.accent && (
        <g opacity=".62" transform="translate(23 -3) scale(.76)" style={{ color: look.accent.color }} data-accent={look.accent.kind}>
          {SHAPES[look.accent.kind]}
        </g>
      )}
      {SHAPES[look.kind]}
    </svg>
  );
}));
