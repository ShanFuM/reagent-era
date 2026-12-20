import type { ReactNode } from 'react';
import type { ChemistId } from '../pvp/chemists';
import { CAST_IMPACT_MS, CAST_RELEASE_MS } from './duelTiming';

const seconds = (milliseconds: number) => `${milliseconds / 1000}s`;

/** 单个离散物体沿曲线路径运动，没有贯穿战场的发光连线。 */
function MovingMotif({ path, delay, duration, children }: {
  path: string; delay: number; duration: number; children: ReactNode;
}) {
  return <g opacity="0">
    <animate attributeName="opacity" begin={seconds(delay)} dur={seconds(duration)}
      values="0;1;1;0" keyTimes="0;.12;.86;1" fill="freeze" />
    <animateMotion path={path} begin={seconds(delay)} dur={seconds(duration)}
      calcMode="spline" keyTimes="0;1" keySplines=".32 .12 .68 .88" fill="freeze" />
    {children}
  </g>;
}

function TargetMotif({ delay, children }: { delay: number; children: ReactNode }) {
  return <g transform="translate(740 146)"><g opacity="0">
    <animate attributeName="opacity" begin={seconds(delay)} dur=".78s" values="0;1;.65;0"
      keyTimes="0;.16;.61;1" fill="freeze" />
    <animateTransform attributeName="transform" type="scale" begin={seconds(delay)} dur=".78s"
      values=".6;1.05;1.28" keyTimes="0;.34;1" fill="freeze" />
    {children}
  </g></g>;
}

function Weight() {
  return <g fill="#b58b4c" stroke="#ffe3a1" strokeWidth="1.8" strokeLinejoin="round">
    <path d="M-6-17h12v6h-12zM-12-11h24l9 28q-20 9-42 0Z" />
    <path d="M-15 9h30M-8-7h8" stroke="#faf0c3" fill="none" opacity=".65" />
  </g>;
}

function PressureRing({ delay, duration }: { delay: number; duration: number }) {
  return <g fill="none" stroke="#b3dafa" strokeWidth="3">
    <animateTransform attributeName="transform" type="scale" begin={seconds(delay)} dur={seconds(duration)}
      values=".38;1;1.4" keyTimes="0;.46;1" fill="freeze" />
    <ellipse rx="22" ry="34" fill="#83b6d518" />
    <ellipse rx="31" ry="44" strokeOpacity=".5" strokeDasharray="10 5" />
    <path d="M-8-24q18 24 0 48M13-18q14 18 0 36" strokeWidth="1.6" strokeOpacity=".68" />
  </g>;
}

function MoleculeCluster() {
  return <g stroke="#e0cafa" strokeWidth="2" fill="#b9a2ed">
    <path d="M-14-10 14-10 14 10-14 10zM-14-10 14 10" fill="none" opacity=".66" />
    <circle cx="-14" cy="-10" r="8" /><circle cx="14" cy="-10" r="8" />
    <circle cx="-14" cy="10" r="8" /><circle cx="14" cy="10" r="8" />
    <ellipse rx="31" ry="24" fill="none" strokeDasharray="4 6" opacity=".52" />
  </g>;
}

function Ion({ positive }: { positive: boolean }) {
  const color = positive ? '#f3a781' : '#93dfff';
  return <g fill={color} stroke={color} strokeWidth="2.6" strokeLinecap="round">
    <circle r="16" fillOpacity=".32" /><circle r="23" fill="none" strokeDasharray="3 5" opacity=".58" />
    <path d={positive ? 'M-7 0h14M0-7v14' : 'M-7 0h14'} stroke="#fff3dc" />
  </g>;
}

function Droplet({ color }: { color: string }) {
  return <g fill={color} stroke="#eff8dc" strokeWidth="1.5">
    <path d="M0-22Q-15-4-15 7a15 15 0 0 0 30 0Q15-4 0-22Z" fillOpacity=".85" />
    <path d="M-6-4q-4 5-3 10" fill="none" stroke="#fff9e5" strokeWidth="2" />
  </g>;
}

/** 八个研究主题有各自的物体、路径和节拍；真实化学现象另外在落点播放。 */
export function DuelAttackEffect({ id, own, delay }: { id: ChemistId; own: boolean; delay: number }) {
  const start = delay + CAST_RELEASE_MS;
  const end = delay + CAST_IMPACT_MS;
  const animate = (path: string, child: ReactNode, offset = 0) =>
    <MovingMotif key={offset} path={path} delay={start + offset} duration={end - start - offset}>{child}</MovingMotif>;
  let attack: ReactNode;
  switch (id) {
    case 'lavoisier':
      attack = <>
        {animate('M260 122 Q430 192 553 171 T740 146', <Weight />)}
        {animate('M260 143 Q443 258 575 178 T740 146', <Weight />, 100)}
        <TargetMotif delay={end}><g fill="none" stroke="#f9ce8d" strokeWidth="2.6">
          <path d="M-42 20H42M0-41V19M-30-31H30M-30-31l-14 30h28L-30-31m60 0L16-1h28L30-31" />
          <circle r="51" strokeDasharray="8 6" />
        </g></TargetMotif>
      </>;
      break;
    case 'boyle':
      attack = <>{[0, 125, 250].map((offset, index) => animate(
        `M260 ${125 + index * 7} Q495 ${195 + index * 15} 740 146`,
        <PressureRing delay={start + offset} duration={end - start - offset} />, offset))}
      </>;
      break;
    case 'mendeleev':
      attack = <>{[0, 70, 140, 210, 280].map((offset, index) => animate(
        `M260 126 Q${415 + index * 27} ${180 + index * 18} 740 146`,
        <g transform={`rotate(${index % 2 ? 16 : -12})`} stroke="#ffe1a2" strokeWidth="1.9">
          <rect x="-15" y="-15" width="30" height="30" rx="3" fill={['#af8261', '#7ea09b', '#a7a58a', '#96769b', '#cf9c5e'][index]} />
          <path d="M-9-6h18M-9 1h13M-9 8h17" opacity=".67" />
        </g>, offset))}
        <TargetMotif delay={end}><g fill="#d8b27a" fillOpacity=".16" stroke="#e9c99c" strokeWidth="2">
          {[-32, 0, 32].map(x => [-29, 3, 35].map(y => <rect key={`${x}-${y}`} x={x-12} y={y-12} width="24" height="24" rx="2" />))}
        </g></TargetMotif>
      </>;
      break;
    case 'avogadro':
      attack = <>
        {animate('M260 113 C425 235 530 161 740 146', <MoleculeCluster />)}
        {animate('M260 145 C430 167 530 260 740 146', <MoleculeCluster />, 70)}
      </>;
      break;
    case 'faraday':
      attack = <>{[0, 110, 230].map((offset, index) => animate(
        `M260 125 Q500 ${174 + index * 25} 740 146`,
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M-38 4-17-22-4 3 16-15 31 10 48-4" stroke="#7edfcf" strokeWidth="8" opacity=".28" />
          <path d="M-38 4-17-22-4 3 16-15 31 10 48-4M-17-22l-3-10m36 17 5-12M31 10l4 14" stroke="#e8fffc" strokeWidth="2.7" />
        </g>, offset))}
        <TargetMotif delay={end}><g fill="none" stroke="#b9fbec" strokeWidth="3"><path d="M-38-18-14-5-25 12-3 27 7 4 30 11 41-19M-14-5-6-32m13 36 23-35" /></g></TargetMotif>
      </>;
      break;
    case 'arrhenius':
      attack = <>{[0, 80, 160, 240].map((offset, index) => animate(
        `M260 126 C420 ${index % 2 ? 255 : 159} 555 ${index % 2 ? 159 : 255} 740 146`,
        <Ion positive={index % 2 === 0} />, offset))}
      </>;
      break;
    case 'sorensen':
      attack = <>{['#ddae65', '#89d997', '#83c9d6'].map((color, index) => animate(
        `M260 125 Q${485 + 38 * index} ${182 + 29 * index} 740 146`, <Droplet color={color} />, index * 110))}
        <TargetMotif delay={end}><g fill="none" strokeWidth="5" strokeLinecap="round">
          {['#d9a65d', '#dcca81', '#bade93', '#82bd9a', '#7dbdcd'].map((color, index) =>
            <path key={color} d="M0-43A43 43 0 0 1 40-15" stroke={color} transform={`rotate(${index * 72})`} />)}
        </g></TargetMotif>
      </>;
      break;
    case 'curie':
      attack = <>
        {animate('M260 110 Q484 205 740 146', <g fill="#bed8ec" fillOpacity=".13" stroke="#e5ecfa" strokeWidth="1.9">
          <rect x="-29" y="-38" width="58" height="76" rx="4" /><path d="M-19-20h38M-19-8h38M-19 4h38M-19 16h38" strokeOpacity=".48" />
          <path d="M-31 0h62" stroke="#fff0e9" strokeWidth="3" />
        </g>)}
        <TargetMotif delay={end - 90}><g fill="none" stroke="#e3e5ff" strokeWidth="2.5">
          <path d="M-39-48h20m38 0h20v20m0 62v20H19m-38 0h-20V34m0-62v-20" />
          <path d="M-45-39h90"><animateTransform attributeName="transform" type="translate" begin={seconds(end - 90)} dur=".64s" from="0 0" to="0 89" fill="freeze" /></path>
          <rect x="-33" y="-40" width="66" height="80" rx="4" opacity=".4" />
        </g></TargetMotif>
      </>;
      break;
  }
  return <svg className="duel-attack-motif" data-attack-motif={id} data-direction={own ? 'right' : 'left'}
    viewBox="0 0 1000 320" aria-hidden="true" focusable="false">
    <g transform={own ? undefined : 'translate(1000 0) scale(-1 1)'}>{attack}</g>
  </svg>;
}
