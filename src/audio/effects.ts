import type { spectra } from './orchestra';

export interface ToneOptions {
  freq: number;
  to?: number;
  dur: number;
  type?: keyof typeof spectra;
  gain: number;
  delay?: number;
  attack?: number;
}

export interface NoiseOptions {
  dur: number;
  gain: number;
  delay?: number;
  freq: number;
  q?: number;
}

export interface Phrase {
  tones?: readonly ToneOptions[];
  noise?: readonly NoiseOptions[];
}

// 试管有短促的敲击声和较长的非整数倍泛音。系数键选用短木音，连点时不盖住读数。
const glass = (freq: number, delay = 0, gain = .076): ToneOptions[] => [
  { freq, gain, delay, dur: .42, attack: .003 },
  { freq: freq * 2.68, gain: gain * .22, delay, dur: .125, attack: .003 },
];

const wood = (freq: number, delay = 0): ToneOptions => ({
  freq, delay, type: 'wood', dur: .145, gain: .082, attack: .003,
});

const pluck = (freq: number, delay = 0, dur = .41): ToneOptions => ({
  freq, delay, type: 'pluck', dur, gain: .105, attack: .007,
});

const brass = (freq: number, delay: number, dur: number): ToneOptions => ({
  freq, delay, type: 'horn', dur, gain: .079, attack: .14,
});

const brush = (freq: number, dur: number, gain = .12, delay = 0): NoiseOptions => ({
  freq, delay, dur, gain, q: .82,
});

const strike = (freq: number, gain: number): ToneOptions[] => [
  { freq, dur: .26, gain, attack: .005 },
  { freq: freq * 1.51, dur: .16, gain: gain * .54, attack: .004 },
];

export const INTERFACE_SOUNDS = {
  tap: { tones: [wood(440)] },
  enter: { tones: [pluck(293.66), ...glass(587.33, .07)] },
  level: { tones: [pluck(220), pluck(330, .052)], noise: [brush(1350, .17, .078)] },
  restart: { tones: [wood(392), pluck(294, .065)] },
  next: { tones: [pluck(294), pluck(440, .07), ...glass(587, .13)] },
  back: { tones: [pluck(330), wood(220, .062)] },
  select: { tones: glass(880) },
  deselect: { tones: glass(587, 0, .066) },
  increase: { tones: [wood(740)] },
  decrease: { tones: [wood(494)] },
  confirm: { tones: [wood(587)] },
  skip: { tones: [wood(330)], noise: [brush(1300, .095, .08)] },
  answer: { noise: [brush(1820, .19), brush(1220, .105, .09, .064)] },
  hint: { tones: [pluck(440), ...glass(880, .084)] },
  quiz: { tones: [pluck(330), ...glass(660, .1)] },
  boostOn: { tones: [pluck(220), pluck(330, .045), ...glass(660, .093)] },
  boostOff: { tones: [pluck(330), pluck(220, .063)] },
  deal: { noise: [brush(2050, .095, .085), brush(1640, .08, .076, .041)] },
  cast: { tones: [pluck(294), ...glass(587, .054)], noise: [brush(1150, .21, .086)] },
  hit: { tones: strike(196, .108), noise: [brush(820, .12)] },
  crit: { tones: [...strike(147, .151), wood(440, .026)], noise: [brush(1200, .22, .19)] },
  hurt: { tones: strike(165, .135), noise: [brush(570, .195, .18)] },
  block: { tones: [...glass(740), ...glass(1109, .02, .047)], noise: [brush(2410, .135)] },
  miss: { tones: [wood(294), wood(196, .066)], noise: [brush(850, .16)] },
  urgent: { tones: [wood(523), wood(523, .16)] },
  timeout: { tones: [pluck(349), pluck(220, .1)] },
  perfect: { tones: [pluck(440), ...glass(587, .067), ...glass(880, .15)] },
  finisherCharge: { tones: [brass(147, 0, .62), brass(220, .16, .56), ...glass(659, .43, .06)], noise: [brush(980, .44, .09, .12)] },
  finisherBurst: { tones: [...strike(110, .16), ...glass(784, .13, .057)], noise: [brush(540, .56, .19), brush(2300, .34, .10, .045)] },
  win: {
    tones: [brass(147, 0, 2.3), brass(220, .06, 2), brass(294, .23, 2.2),
      brass(440, .47, 2.1), ...glass(880, .51)],
    noise: [brush(3800, 1.55, .105, .47)],
  },
  lose: { tones: [brass(147, 0, 2.1), brass(233, .04, 1.25), brass(220, .51, 2.3)] },
  right: { tones: [pluck(440), ...glass(659, .078)] },
  wrong: { tones: [pluck(294), pluck(233, .088)] },
  phase: {
    tones: [brass(147, 0, 1.5), brass(220, .083, 1.3), brass(294, .29, 1.7)],
    noise: [brush(810, .85, .18), brush(3050, 1, .096, .18)],
  },
  chain: { tones: [pluck(587), ...glass(1175, .079, .056)] },
  offChain: { tones: [wood(330), wood(247, .087)] },
  shield: { tones: glass(1175, 0, .049) },
  corrode: { noise: [brush(2550, .23, .081), brush(1420, .16, .075, .042)] },
  choke: { noise: [brush(710, .35, .135)] },
  ember: { noise: [brush(1020, .185, .095), brush(3510, .075, .07, .04)] },
} satisfies Record<string, Phrase>;

export const COMBAT_SOUNDS = {
  bubbles: {
    tones: [490, 720, 590, 910].map((freq, i) => ({
      freq, to: freq * 1.29, delay: i * .041, dur: .1, gain: .074 - i * .01,
    })),
  },
  mist: { noise: [brush(1900, .31, .16), brush(2800, .23, .103, .055)] },
  precipitate: {
    tones: [wood(880), wood(659, .049), wood(440, .092)],
    noise: [brush(2400, .15, .078)],
  },
  sparks: { noise: [brush(710, .26, .21), brush(3030, .064, .142, .037), brush(1940, .088, .126, .09)] },
  wave: { noise: [brush(610, .35, .21), brush(1460, .23, .136, .074)], tones: [pluck(294, .045)] },
  shards: { noise: [brush(2120, .17, .139)], tones: [...glass(1047), ...glass(784, .043, .068)] },
  arc: { tones: [wood(988), wood(659, .039)], noise: [brush(2630, .075, .15), brush(3350, .09, .13, .052)] },
  ring: { tones: [...glass(587), ...glass(880, .056, .058)] },
  slash: { noise: [brush(1540, .17, .195), brush(3060, .14, .135, .045)] },
  impact: INTERFACE_SOUNDS.hit,
} satisfies Record<string, Phrase>;
