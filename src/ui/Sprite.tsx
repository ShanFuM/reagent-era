import { memo, useId } from 'react';
import type { Level } from '../engine/data';
import { enemyPortraits, playerPortrait } from '../assets/portraits/portraits';
import type { Portrait } from '../assets/portraits/portraits';

function PortraitImage({ portrait }: { portrait: Portrait }) {
  const [x, y, width, height] = portrait.frame;
  return (
    <svg className="sprite-svg" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMax meet">
      <svg width={width} height={height} overflow="hidden">
        <image href={portrait.src} x={-x} y={-y} width={portrait.width} height={portrait.height} />
      </svg>
    </svg>
  );
}

export const EnemySprite = memo(function EnemySprite({ level, className = '' }: { level: Level; className?: string }) {
  const portrait = enemyPortraits[level.id];
  return (
    <div className={`sprite ${className}`} aria-hidden="true" data-enemy-portrait={portrait ? level.id : undefined}>
      {portrait ? <PortraitImage portrait={portrait} /> : <span className="sprite-fallback">{level.enemy.art}</span>}
    </div>
  );
});

export function PlayerSprite({ className = '' }: { className?: string }) {
  return (
    <div className={`sprite ${className}`} aria-hidden="true" data-player-portrait="a">
      <PortraitImage portrait={playerPortrait} />
    </div>
  );
}

// 坐标以配方师图集的裁切框为准。手臂与袖口重叠一小段，抬腕时接缝留在袖口内。
const RAISED_HAND = 'M282 70H350V188L335 199Q322 207 305 197L298 189L299 174L276 172Z';
const HAND_WITH_CUFF = 'M282 70H350V190L337 205Q323 216 301 205L296 194L299 174L276 172Z';

export function TitlePlayerSprite() {
  const clipId = useId();
  const [x, y, width, height] = playerPortrait.frame;
  const image = (
    <image href={playerPortrait.src} x={-x} y={-y}
      width={playerPortrait.width} height={playerPortrait.height} />
  );
  return (
    <div className="sprite title-portrait" aria-hidden="true" data-player-portrait="a">
      <svg className="sprite-svg" viewBox={`0 0 ${width} ${height}`}>
        <defs>
          <clipPath id={`${clipId}-body`}>
            <path clipRule="evenodd" d={`M0 0H${width}V${height}H0Z ${RAISED_HAND}`} />
          </clipPath>
          <clipPath id={`${clipId}-hand`}>
            <path d={HAND_WITH_CUFF} />
          </clipPath>
        </defs>
        <g className="title-portrait-body">
          <g clipPath={`url(#${clipId}-body)`}>{image}</g>
          <g className="title-portrait-hand">
            <g clipPath={`url(#${clipId}-hand)`}>{image}</g>
          </g>
        </g>
      </svg>
    </div>
  );
}

/** 手牌上的试剂瓶图标，颜色跟着物质类别走 */
const KIND_COLOR: Record<string, string> = {
  单质: '#cfe0f2',
  氧化物: '#6ba9ff',
  过氧化物: '#ffb648',
  酸: '#ff7a6b',
  碱: '#6ff0a8',
  盐: '#b48cff',
  气体: '#6ff0e0',
  有机物: '#ffd166',
};

export function CardIcon({ kind }: { kind: string }) {
  const c = KIND_COLOR[kind] ?? '#8296aa';
  return (
    <svg className="card-icon" viewBox="0 0 40 48" aria-hidden="true">
      <path
        d="M16 5 h8 v12 l7 18 a6 6 0 0 1 -5 8 H14 a6 6 0 0 1 -5 -8 l7 -18 z"
        fill="rgba(255,255,255,0.04)"
        stroke={c}
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <path d="M11 33 h18 l3 7 a5 5 0 0 1 -4 6 H12 a5 5 0 0 1 -4 -6 z" fill={c} opacity="0.55" />
      <path d="M14 5 h12" stroke={c} strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="18" cy="37" r="2" fill="#fff" opacity="0.65" />
      <circle cx="23" cy="42" r="1.6" fill="#fff" opacity="0.5" />
    </svg>
  );
}
