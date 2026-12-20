import type { CSSProperties, ReactNode } from 'react';
import { CHEMISTS } from '../pvp/chemists';
import type { ChemistId } from '../pvp/chemists';
import { InstrumentRig } from './DuelInstrumentRig';

export function InheritorSprite({ id, action, delay = 0 }: { id: ChemistId; action?: string; delay?: number }) {
  return <div className={`inheritor-frame portrait-${id}`} data-inheritor={id} aria-hidden="true">
    <div className="inheritor-art">{action && <InstrumentRig key={action} id={id} delay={delay} />}</div>
  </div>;
}

const researchGraphics: Record<ChemistId, ReactNode> = {
  lavoisier: <g>
    <path d="M70 19v69M51 88h38M35 31h70M35 31l-17 35h34L35 31m70 0L88 66h34l-17-35" />
    <circle cx="70" cy="31" r="5" fill="currentColor" />
    <path d="M18 66q17 15 34 0m36 0q17 15 34 0" fill="currentColor" fillOpacity=".28" />
    <circle className="research-orbit" cx="70" cy="54" r="47" strokeDasharray="5 9" opacity=".65" />
  </g>,
  boyle: <g>
    <path d="M42 17h31M58 17v20M35 37h46v54H35zm-2 20h48M47 64h22M47 74h22" />
    <ellipse cx="58" cy="49" rx="17" ry="8" fill="currentColor" fillOpacity=".24" />
    <g className="research-pulse" opacity=".86"><path d="M88 33q38 21 0 42m8-53q52 32 0 64m10-73q66 42 0 84" /></g>
    <path d="M16 54h13m-7-6 7 6-7 6" />
  </g>,
  mendeleev: <g>
    {Array.from({ length: 12 }, (_, index) => <rect key={index} x={14 + index % 4 * 28}
      y={16 + Math.floor(index / 4) * 28} width="23" height="23" rx="2"
      className={index === 7 ? 'research-cell' : undefined}
      strokeDasharray={index === 7 ? '3 3' : undefined} fill="currentColor" fillOpacity={index === 7 ? '.72' : '.1'} />)}
    <path d="m102 53 10 10m0-10-10 10" stroke="#fff4d9" />
  </g>,
  avogadro: <g>
    <rect x="19" y="18" width="42" height="78" rx="8" fill="currentColor" fillOpacity=".09" />
    <rect x="79" y="18" width="42" height="78" rx="8" fill="currentColor" fillOpacity=".09" />
    <path d="M23 37h34m26 0h34M65 52h10m-10 10h10" />
    <g className="research-pulse" fill="currentColor" fillOpacity=".7">
      {[0, 60].map((offset) => <g key={offset}>
        <circle cx={33 + offset} cy="49" r="4" /><circle cx={47 + offset} cy="62" r="4" />
        <circle cx={33 + offset} cy="76" r="4" /><circle cx={48 + offset} cy="84" r="4" />
      </g>)}
    </g>
  </g>,
  faraday: <g>
    <path d="M28 43V17h38m8 0h38v26M28 43v45h84V43zM30 58h80" />
    <rect x="43" y="31" width="12" height="43" rx="2" fill="currentColor" fillOpacity=".35" />
    <rect x="85" y="31" width="12" height="43" rx="2" fill="currentColor" fillOpacity=".35" />
    <g className="research-pulse"><path d="m56 48 14-13-4 21h18L69 78l5-21H56Z" stroke="#e7ffff" fill="currentColor" fillOpacity=".45" /></g>
    <circle cx="48" cy="82" r="3" /><circle cx="91" cy="82" r="3" />
  </g>,
  arrhenius: <g>
    <path d="M22 17h96M32 17v68q0 10 10 10h56q10 0 10-10V17M33 42h74" fill="currentColor" fillOpacity=".08" />
    <g className="research-ion-left" stroke="#ffaf8b"><circle cx="52" cy="60" r="13" /><path d="M45 60h14m-7-7v14" /></g>
    <g className="research-ion-right" stroke="#94dbff"><circle cx="87" cy="76" r="13" /><path d="M80 76h14" /></g>
    <path d="M60 27v14m20-14v14" />
  </g>,
  sorensen: <g>
    <rect x="9" y="33" width="122" height="41" rx="5" fill="currentColor" fillOpacity=".08" />
    {['#e6a477', '#e5bc73', '#e3d088', '#bfe093', '#85cf9b', '#84c8d2', '#90a8db'].map((color, index) =>
      <rect key={color} x={15 + index * 16} y="39" width="14" height="29" rx="1" fill={color} stroke="none" />)}
    <path className="research-cell" d="m70 21-7-11h14Zm-7 65h14l-7 11Z" fill="currentColor" />
    <path d="M64 16v15m12-15v15M64 75v10m12-10v10" opacity=".72" />
  </g>,
  curie: <g>
    <rect x="30" y="13" width="80" height="86" rx="6" fill="currentColor" fillOpacity=".1" />
    <path d="M40 29V23h14m32 0h14v6M40 82v7h14m32 0h14v-7M70 26v57M54 40l16-6 16 6M50 52l20-6 20 6M50 64l20-6 20 6M54 76l16-6 16 6" />
    <g className="research-scan"><path d="M18 18h104" strokeWidth="3.5" stroke="#e8fcff" /><path d="M18 23h104" opacity=".5" /></g>
  </g>,
};

function ResearchGlyph({ id }: { id: ChemistId }) {
  return <svg className="research-glyph" data-research={id} viewBox="0 0 140 112" fill="none" stroke="currentColor"
    strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
    style={{ color: CHEMISTS[id].tint }}>{researchGraphics[id]}</svg>;
}

export function ResearchCast({ id, shield }: { id: ChemistId; shield?: boolean }) {
  const style = { '--research-color': CHEMISTS[id].tint } as CSSProperties;
  return <div className="duel-research-cast" data-research-cast={id} data-empowered="true"
    data-shield={Boolean(shield)} style={style} aria-hidden="true">
    <div className="research-aura" />
    <ResearchGlyph id={id} />
    <span>{CHEMISTS[id].title}</span>
  </div>;
}
