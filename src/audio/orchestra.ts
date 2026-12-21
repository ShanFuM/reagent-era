/** 《雾下回声》用 12/8 拍的四个大拍贯穿选关与战斗。每小节十二个八分音符。 */
export type MusicScene = 'menu' | 'battle' | 'boss' | 'result';

export const BAR_STEPS = 12;
export const STEP_SECONDS = 60 / 66 / 3;
const BAR_SECONDS = BAR_STEPS * STEP_SECONDS;
const midi = (note: number) => 440 * 2 ** ((note - 69) / 12);

interface Bar {
  root: number;
  strings: [number, number, number];
  horn: [step: number, note: number, length: number][];
}

// D 小调。先听到空五度，降二级在裂谷深处出现，最后由属音回到开头。
const score: Bar[] = [
  { root: 38, strings: [50, 57, 64], horn: [[3, 57, 6], [9, 62, 3]] },
  { root: 34, strings: [50, 53, 57], horn: [[0, 65, 8], [9, 64, 3]] },
  { root: 31, strings: [50, 55, 58], horn: [[0, 62, 6], [6, 57, 3], [9, 58, 3]] },
  { root: 38, strings: [45, 53, 57], horn: [[0, 57, 8]] },
  { root: 34, strings: [46, 53, 62], horn: [[3, 53, 3], [6, 60, 6]] },
  { root: 36, strings: [48, 55, 64], horn: [[0, 62, 5], [6, 60, 3], [9, 55, 3]] },
  { root: 33, strings: [45, 52, 62], horn: [[0, 57, 8], [9, 64, 3]] },
  { root: 33, strings: [45, 52, 61], horn: [[0, 61, 6]] },

  { root: 38, strings: [50, 53, 60], horn: [[0, 62, 5], [6, 57, 2], [8, 60, 4]] },
  { root: 39, strings: [46, 55, 63], horn: [[0, 58, 6], [6, 55, 5]] },
  { root: 34, strings: [46, 53, 62], horn: [[3, 53, 3], [6, 58, 3], [9, 62, 3]] },
  { root: 36, strings: [48, 55, 60], horn: [[0, 67, 7], [8, 64, 4]] },
  { root: 31, strings: [46, 55, 62], horn: [[0, 65, 5], [6, 62, 6]] },
  { root: 34, strings: [48, 53, 62], horn: [[0, 60, 3], [3, 58, 6], [9, 53, 3]] },
  { root: 33, strings: [45, 52, 62], horn: [[0, 57, 9], [9, 58, 3]] },
  { root: 33, strings: [45, 52, 61], horn: [[0, 57, 5], [6, 64, 3], [9, 61, 3]] },

  { root: 38, strings: [50, 57, 65], horn: [[0, 62, 6], [6, 69, 6]] },
  { root: 34, strings: [46, 53, 65], horn: [[0, 70, 5], [6, 69, 3], [9, 65, 3]] },
  { root: 41, strings: [48, 57, 65], horn: [[0, 60, 3], [3, 65, 6], [9, 69, 3]] },
  { root: 36, strings: [48, 55, 64], horn: [[0, 67, 6], [6, 64, 3], [9, 60, 3]] },
  { root: 31, strings: [50, 58, 65], horn: [[0, 62, 8], [9, 58, 3]] },
  { root: 39, strings: [46, 55, 63], horn: [[0, 55, 6], [6, 58, 4]] },
  { root: 38, strings: [50, 53, 57], horn: [[0, 57, 9]] },
  { root: 33, strings: [45, 52, 62], horn: [] },
];
export const LOOP_STEPS = score.length * BAR_STEPS;

// 各组的基频和泛音比例。合唱强调元音共振峰，弓弦保留高次泛音给弓头。
export const spectra = {
  organ: [1, .48, .13, .16, .03, .04, .01, .025],
  strings: [.8, 1, .68, .38, .46, .22, .17, .21, .07, .12, .08, .045, .065, .03, .02],
  horn: [.72, 1, .75, .52, .28, .19, .1, .07, .035, .018],
  choir: [.76, .52, 1, .34, .12, .06, .15, .19, .05, .025],
  wood: [1, .16, .045, .29, .036, .08],
  pluck: [1, .52, .17, .25, .11, .045, .02],
};
type Timbre = keyof typeof spectra;

export function makeWaves(c: AudioContext) {
  const waves = new Map<Timbre, PeriodicWave>();
  return (name: Timbre) => {
    let wave = waves.get(name);
    if (!wave) {
      const partials = Float32Array.of(0, ...spectra[name]);
      wave = c.createPeriodicWave(new Float32Array(partials.length), partials);
      waves.set(name, wave);
    }
    return wave;
  };
}

/** 双声道混响，左右声道的早期反射与尾音独立，低频留在干声中。 */
function hall(c: AudioContext, destination: AudioNode, noise: AudioBuffer, compact: boolean) {
  const impulse = c.createBuffer(2, Math.floor(c.sampleRate * (compact ? 1.2 : 2.2)), c.sampleRate);
  const samples = noise.getChannelData(0);
  const step = Math.exp(-(compact ? 4.2 : 2.55) / c.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    let amplitude = 2.12 / Math.sqrt(c.sampleRate);
    const offset = channel * data.length;
    for (let i = Math.floor(c.sampleRate * .034); i < data.length; i++) {
      data[i] = samples[i + offset] * amplitude;
      amplitude *= step;
    }
    data[Math.floor(c.sampleRate * (.022 + channel * .009))] = .16;
    data[Math.floor(c.sampleRate * (.058 - channel * .013))] = -.09;
  }
  const convolver = c.createConvolver();
  convolver.normalize = false;
  convolver.buffer = impulse;
  const send = c.createBiquadFilter();
  send.type = 'highpass';
  send.frequency.value = 180;
  send.connect(convolver).connect(destination);
  return send;
}

export function createOrchestra(
  c: AudioContext, stage: GainNode, master: GainNode, noise: AudioBuffer, wave: ReturnType<typeof makeWaves>,
  compact = false,
) {
  const room = hall(c, master, noise, compact);
  stage.connect(room);
  const effectSend = c.createGain();
  effectSend.gain.value = .56;
  effectSend.connect(room);
  const rhythm = c.createGain();
  rhythm.connect(stage);
  const seats = [-.6, -.23, .19, .58].map(pan => {
    const seat = c.createStereoPanner();
    seat.pan.value = pan;
    seat.connect(stage);
    return seat;
  });

  // 弓毛、鼓槌和悬镲共享一段噪声，频段、起音和衰减各自独立。
  function texture(bus: AudioNode, time: number, frequency: number, peak: number, attack: number, decay: number) {
    const source = c.createBufferSource();
    source.buffer = noise;
    const band = c.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = frequency;
    band.Q.value = .82;
    const env = c.createGain();
    env.gain.setValueAtTime(0, time);
    env.gain.linearRampToValueAtTime(peak, time + attack);
    env.gain.exponentialRampToValueAtTime(.0001, time + attack + decay);
    source.connect(band).connect(env).connect(bus);
    source.onended = () => { source.disconnect(); band.disconnect(); env.disconnect(); };
    source.start(time, time % 1.6, attack + decay);
  }

  function section(
    name: 'strings' | 'horn' | 'organ' | 'choir', note: number, time: number,
    duration: number, level: number, short = false,
  ) {
    const bass = name === 'organ';
    const brass = name === 'horn';
    const players = bass ? [0] : compact ? short ? [0] : [-5, 5] : short ? [-3, 4] : [-7, 1, 6];
    if (compact && !bass) level *= short ? 1.4 : 1.2;
    const attack = short ? .023 : Math.min(duration * .46, brass ? .24 : .64);
    const release = short ? .18 : brass ? .46 : .87;
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = -.8;
    const bright = brass ? 1850 : short ? 3100 : 2650;
    filter.frequency.setValueAtTime(bright * .33, time);
    filter.frequency.exponentialRampToValueAtTime(bright, time + attack);
    filter.frequency.exponentialRampToValueAtTime(bright * .38, time + duration + release);
    const env = c.createGain();
    env.gain.setValueAtTime(0, time);
    env.gain.linearRampToValueAtTime(level, time + attack);
    if (!short && duration > 2) {
      env.gain.linearRampToValueAtTime(level * .78, time + duration * .52);
      env.gain.linearRampToValueAtTime(level * 1.07, time + duration * .81);
    }
    env.gain.linearRampToValueAtTime(level * (short ? .14 : .83), time + duration);
    env.gain.setTargetAtTime(0, time + duration, release / 5);
    const seat = brass ? 2 : name === 'choir' ? 3 : note > 59 ? 0 : 1;
    filter.connect(env).connect(short ? rhythm : bass ? stage : seats[seat]);
    if (short) texture(rhythm, time, 1900, level * .26, .014, .16);
    else if (name === 'strings' && note >= 60) texture(seats[seat], time, 3650, level * .093, .18, 1.2);
    let active = players.length;
    players.forEach((cents, i) => {
      const osc = c.createOscillator();
      osc.setPeriodicWave(wave(name));
      osc.frequency.value = midi(note);
      const start = time + i * (short ? .006 : .018);
      const end = time + duration + release;
      // 每位演奏者有独立的起弓时间、揉弦速率与力度，管风琴保持稳定。
      if (short || bass) osc.detune.value = cents;
      else {
        const bend = new Float32Array(compact ? 48 : 96);
        for (let j = 0; j < bend.length; j++) {
          const t = j / (bend.length - 1) * (end - start);
          const vibrato = Math.sin(t * (28 + i * 1.9) + note + i);
          bend[j] = cents + vibrato * (brass ? 3 : 7) * Math.min(1, t * 3) - 11 * Math.exp(-24 * t);
        }
        osc.detune.setValueCurveAtTime(bend, start, end - start);
      }
      osc.connect(filter);
      osc.onended = () => {
        osc.disconnect();
        if (--active === 0) { filter.disconnect(); env.disconnect(); }
      };
      osc.start(start);
      osc.stop(end);
    });
  }

  function drum(time: number, note: number, strength: number) {
    // 定音鼓的鼓皮泛音与软槌的噪声分开衰减，避开持续的低频滑音。
    const pitch = midi(note);
    for (const [ratio, weight, duration] of [[1, 1, 1.32], [1.49, .58, .84], [2.03, .34, .46], [2.48, .2, .31]]) {
      const osc = c.createOscillator();
      osc.frequency.setValueAtTime(pitch * ratio * 1.027, time);
      osc.frequency.exponentialRampToValueAtTime(pitch * ratio, time + .085);
      const env = c.createGain();
      env.gain.setValueAtTime(0, time);
      env.gain.linearRampToValueAtTime(strength * weight, time + .014);
      env.gain.exponentialRampToValueAtTime(.0001, time + duration);
      osc.connect(env).connect(rhythm);
      osc.onended = () => { osc.disconnect(); env.disconnect(); };
      osc.start(time);
      osc.stop(time + duration);
    }
    texture(rhythm, time, 390, strength * 1.6, .008, .31);
    texture(rhythm, time, 1500, strength * .34, .004, .11);
  }

  function schedule(step: number, time: number, scene: MusicScene, focus: boolean) {
    const index = Math.floor(step / BAR_STEPS);
    const beat = step % BAR_STEPS;
    const bar = score[index];
    const boss = scene === 'boss';
    const battle = boss || scene === 'battle';
    const intensity = index >= 22 ? .68 : [.8, .96, 1.15][Math.floor(index / 8)];
    if (beat === 0) {
      section('organ', bar.root, time, BAR_SECONDS, .165 * intensity);
      bar.strings.forEach((note, i) =>
        section('strings', note, time + i * .037, BAR_SECONDS - .08, .061 * intensity));
      if (boss || (index >= 16 && index < 22)) {
        section('choir', bar.strings[1], time + .12, BAR_SECONDS - .16, .06);
      }
      if (index >= 16 && index < 22) {
        section('strings', bar.strings[2] + 12, time + .08, BAR_SECONDS - .24, .037);
      }
    }
    const line = bar.horn.find(([entry]) => entry === beat);
    if (line) {
      const [, note, length] = line;
      section('horn', note, time, length * STEP_SECONDS - .055, .098 * intensity);
      if (boss) section('horn', note - 12, time + .027, length * STEP_SECONDS - .078, .076);
    }
    if (!battle || focus) return;
    // 四小节一组，弱拍换弓和句末留白让定音鼓有呼吸。
    if (index % 8 === 7 && beat === 9) {
      texture(rhythm, time, 5400, .063, STEP_SECONDS * 3, 1.56);
    }
    if (index === 23 && beat > 0) return;
    const pulse = beat === 0 || beat === 6;
    const offbeat = beat === 5 || (boss && (beat === 8 || beat === 11));
    if (pulse || offbeat || beat === 3 || (beat === 9 && index % 4 !== 3)) {
      const note = offbeat ? bar.root + 7 : beat === 9 ? bar.strings[1] : bar.root + 12;
      section('strings', note, time, pulse ? .37 : .16, pulse ? .105 : .066, true);
    }
    const accents = boss ? [0, 3, 6, 8, 10] : [0, 6];
    if (accents.includes(beat) || (index % 4 === 3 && beat === 11)) {
      const force = beat === 0 ? .35 : beat === 6 ? .25 : .135;
      const pitch = beat === 0 ? bar.root : bar.root + 7;
      drum(time, pitch < 35 ? pitch + 12 : pitch, force * intensity);
    }
  }

  function mix(scene: MusicScene, focus: boolean) {
    const level = focus ? .23 : scene === 'result' ? .12 : scene === 'boss' ? .51 : .54;
    stage.gain.setTargetAtTime(level, c.currentTime, focus ? .11 : .28);
    rhythm.gain.setTargetAtTime(!focus && (scene === 'battle' || scene === 'boss') ? 1 : 0, c.currentTime, .065);
  }
  return { schedule, mix, effectSend };
}
