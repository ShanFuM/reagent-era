export interface ToneOptions {
  freq: number;
  to?: number;
  dur: number;
  type?: OscillatorType;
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

const bell = (freq: number, delay = 0): ToneOptions => ({
  freq, delay, type: 'triangle', dur: 0.105, gain: 0.063,
});

export const INTERFACE_SOUNDS = {
  tap: { tones: [{ freq: 610, to: 780, dur: 0.065, type: 'triangle', gain: 0.065 }] },
  enter: { tones: [bell(540), bell(810, 0.045)] },
  back: { tones: [bell(660), bell(440, 0.038)] },
  select: { tones: [{ freq: 560, to: 825, dur: 0.064, gain: 0.095 }] },
  deselect: { tones: [{ freq: 555, to: 375, dur: 0.068, gain: 0.085 }] },
  increase: { tones: [{ freq: 750, to: 970, dur: 0.05, gain: 0.07 }] },
  decrease: { tones: [{ freq: 665, to: 485, dur: 0.05, gain: 0.072 }] },
  confirm: { tones: [bell(630)] },
  skip: { tones: [bell(380)] },
  answer: { noise: [{ dur: 0.12, gain: 0.12, freq: 1750, q: 0.75 }], tones: [bell(725, 0.036)] },
  hint: { tones: [bell(730), bell(1095, 0.056)] },
  boostOn: { tones: [{ freq: 200, to: 615, dur: 0.16, type: 'triangle', gain: 0.12 }, bell(930, 0.072)] },
  boostOff: { tones: [{ freq: 430, to: 215, dur: 0.12, gain: 0.10 }] },
  deal: {
    noise: [{ dur: 0.075, gain: 0.065, freq: 2250, q: 0.85 }],
  },
  cast: {
    tones: [{ freq: 540, to: 660, dur: 0.10, gain: 0.09, attack: 0.015 }],
  },
  hit: {
    tones: [{ freq: 340, to: 230, dur: 0.075, gain: 0.095 }],
  },
  crit: {
    tones: [{ freq: 425, to: 280, dur: 0.09, gain: 0.12 }, bell(815, 0.024)],
  },
  hurt: {
    tones: [{ freq: 285, to: 205, dur: 0.085, gain: 0.11 }],
  },
  block: {
    tones: [bell(980), bell(1350, 0.026)],
    noise: [{ dur: 0.085, gain: 0.105, freq: 2200, q: 2.8 }],
  },
  miss: { tones: [{ freq: 455, to: 310, dur: 0.115, gain: 0.085 }] },
  urgent: { tones: [bell(515), bell(515, 0.105)] },
  timeout: { tones: [bell(480), bell(285, 0.078)] },
  perfect: { tones: [bell(660), bell(880, 0.062), bell(1175, 0.124)] },
  win: {
    tones: [523, 659, 784, 1046].map((freq, i) => ({ ...bell(freq, i * 0.1), gain: 0.13, dur: 0.27 })),
  },
  lose: {
    tones: [392, 330, 262, 196].map((freq, i) => ({
      freq, delay: i * 0.12, dur: 0.31, gain: 0.135, attack: 0.025,
    })),
  },
  right: { tones: [bell(820), bell(1095, 0.063)] },
  wrong: { tones: [{ freq: 345, to: 178, dur: 0.18, type: 'triangle', gain: 0.105 }] },
  phase: {
    tones: [{ freq: 116, to: 55, dur: 0.49, gain: 0.16 }, { freq: 420, to: 840, dur: 0.39, type: 'triangle', gain: 0.08 }],
  },
} satisfies Record<string, Phrase>;

export const COMBAT_SOUNDS = {
  bubbles: {
    tones: [570, 850, 650, 1050].map((freq, i) => ({
      freq, to: freq * 0.62, delay: i * 0.038, dur: 0.07, gain: 0.08 - i * 0.012,
    })),
  },
  mist: {
    noise: [{ dur: 0.18, gain: 0.145, freq: 1900, q: 0.85 }],
  },
  precipitate: {
    tones: [1160, 840, 555].map((freq, i) => ({
      ...bell(freq, i * 0.036), to: freq * 0.86, gain: 0.07, dur: 0.059,
    })),
    noise: [{ dur: 0.14, gain: 0.08, freq: 2400, q: 1.2 }],
  },
  sparks: {
    noise: [{ dur: 0.12, gain: 0.145, freq: 1450, q: 1.2 },
      { dur: 0.055, gain: 0.095, freq: 3000, delay: 0.038, q: 0.85 }],
  },
  wave: {
    noise: [{ dur: 0.23, gain: 0.17, freq: 780, q: 0.66 }],
    tones: [{ freq: 250, to: 186, dur: 0.24, gain: 0.10, attack: 0.065 }],
  },
  shards: {
    noise: [{ dur: 0.16, gain: 0.16, freq: 2120, q: 1.3 }],
    tones: [1030, 1520, 720].map((freq, i) => ({ ...bell(freq, i * 0.024), dur: 0.072 })),
  },
  arc: {
    tones: [{ freq: 505, to: 715, dur: 0.065, gain: 0.09, type: 'triangle' },
      { freq: 720, to: 510, dur: 0.075, gain: 0.07, delay: 0.036 }],
    noise: [{ dur: 0.08, gain: 0.11, freq: 2700, q: 1.18 }],
  },
  ring: {
    tones: [bell(465), { freq: 685, to: 560, dur: 0.24, gain: 0.10, delay: 0.025, attack: 0.035 }],
  },
  slash: {
    noise: [{ dur: 0.15, gain: 0.20, freq: 2540, q: 0.86 }],
    tones: [{ freq: 385, to: 158, dur: 0.145, type: 'triangle', gain: 0.095 }],
  },
  impact: INTERFACE_SOUNDS.hit,
} satisfies Record<string, Phrase>;
