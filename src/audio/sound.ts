/**
 * 音效与背景音乐用 Web Audio 实时合成，离线版也无需音频文件。
 *
 * 浏览器要求首次发声必须在用户手势之后，由 startBgm 解锁。
 */

import { COMBAT_SOUNDS, INTERFACE_SOUNDS } from './effects';
import type { NoiseOptions, Phrase, ToneOptions } from './effects';

export type SfxName = keyof typeof INTERFACE_SOUNDS;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let musicBus: GainNode | null = null;
let effectBus: DynamicsCompressorNode | null = null;
let warmWave: PeriodicWave | null = null;
let noiseBuffer: AudioBuffer | null = null;
const MUTE_KEY = 'reagent-era.muted.v1';
let muted = loadMute();
let inBattle = false;
let focusing = false;
let bgmTimer: number | null = null;
let bgmStep = 0;
let nextNoteTime = 0;

const MASTER_VOLUME = 0.74;
const MAX_EFFECT_VOICES = 36;
const activeEffects = new Set<AudioScheduledSourceNode>();
const previousCue = new Map<SfxName, number>();
const rapidCues = new Set<SfxName>(['increase', 'decrease', 'select', 'deselect', 'deal']);

function loadMute(): boolean {
  try {
    return window.localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

function musicVolume(): number {
  return focusing ? 0.12 : inBattle ? 0.24 : 0.29;
}

function updateMusicVolume(): void {
  if (ctx && musicBus) musicBus.gain.setTargetAtTime(musicVolume(), ctx.currentTime, 0.26);
}

export function setMusicBattle(active: boolean): void {
  inBattle = active;
  updateMusicVolume();
}

export function setMusicFocus(active: boolean): void {
  focusing = active;
  updateMusicVolume();
}

function ensureContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      ctx = new Ctor();
    } catch {
      return null;
    }
    master = ctx.createGain();
    master.gain.value = muted ? 0 : MASTER_VOLUME;
    master.connect(ctx.destination);
    musicBus = ctx.createGain();
    musicBus.gain.value = musicVolume();
    musicBus.connect(master);
    effectBus = ctx.createDynamicsCompressor();
    effectBus.threshold.value = -14;
    effectBus.knee.value = 12;
    effectBus.ratio.value = 5;
    effectBus.attack.value = 0.003;
    effectBus.release.value = 0.09;
    effectBus.connect(master);
  }
  if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
  return ctx;
}

export function isMuted(): boolean {
  return muted;
}

export function setMuted(next: boolean): void {
  muted = next;
  try {
    window.localStorage.setItem(MUTE_KEY, next ? '1' : '0');
  } catch {
    // 禁用浏览器储存时仍可在本次会话静音。
  }
  if (master && ctx) {
    master.gain.setTargetAtTime(next ? 0 : MASTER_VOLUME, ctx.currentTime, next ? 0.007 : 0.025);
    if (next) {
      for (const source of activeEffects) source.stop(ctx.currentTime + 0.04);
      previousCue.clear();
    }
  }
}

function noise(c: AudioContext): AudioBuffer {
  if (!noiseBuffer) {
    const length = Math.floor(c.sampleRate * 0.6);
    noiseBuffer = c.createBuffer(1, length, c.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    // 独立生成噪声，播放音效时不会消耗用于发牌的随机数。
    let seed = 0x26ac43df;
    for (let i = 0; i < length; i += 1) {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      data[i] = (seed >>> 0) / 0x80000000 - 1;
    }
  }
  return noiseBuffer;
}

function trackEffect(source: AudioScheduledSourceNode, tail: GainNode): void {
  activeEffects.add(source);
  source.onended = () => {
    activeEffects.delete(source);
    source.disconnect();
    tail.disconnect();
  };
}

function scheduleTone(
  c: AudioContext, destination: AudioNode, start: number,
  { freq, to, dur, type = 'sine', gain, attack = 0.008 }: ToneOptions,
): void {
  const osc = c.createOscillator();
  const env = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (to !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), start + dur);
  env.gain.setValueAtTime(0.0001, start);
  env.gain.exponentialRampToValueAtTime(gain, start + attack);
  env.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.connect(env);
  env.connect(destination);
  osc.start(start);
  osc.stop(start + dur + 0.02);
  trackEffect(osc, env);
}

function scheduleNoise(
  c: AudioContext, destination: AudioNode, start: number,
  { dur, freq, gain, q = 1.2 }: NoiseOptions,
): void {
  const src = c.createBufferSource();
  src.buffer = noise(c);
  const filter = c.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  filter.Q.value = q;
  const env = c.createGain();
  env.gain.setValueAtTime(0.0001, start);
  env.gain.exponentialRampToValueAtTime(gain, start + 0.006);
  env.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  src.connect(filter);
  filter.connect(env);
  env.connect(destination);
  src.start(start);
  src.stop(start + dur + 0.02);
  trackEffect(src, env);
}

function playPhrase(phrase: Phrase, delay: number, pitch = 1, level = 1): void {
  const c = ctx;
  const bus = effectBus;
  if (!c || !bus || muted || document.hidden) return;
  const voices = (phrase.tones?.length ?? 0) + (phrase.noise?.length ?? 0);
  if (activeEffects.size + voices > MAX_EFFECT_VOICES) return;
  const start = c.currentTime + delay;
  for (const tone of phrase.tones ?? []) {
    scheduleTone(c, bus, start + (tone.delay ?? 0), {
      ...tone, freq: tone.freq * pitch, to: tone.to === undefined ? undefined : tone.to * pitch,
      gain: tone.gain * level,
    });
  }
  for (const hit of phrase.noise ?? []) {
    scheduleNoise(c, bus, start + (hit.delay ?? 0), {
      ...hit, freq: hit.freq * pitch, gain: hit.gain * level,
    });
  }
}

export function sfx(name: SfxName, delay = 0): void {
  if (!ctx || muted || document.hidden) return;
  if (rapidCues.has(name)) {
    const now = ctx.currentTime;
    if (now - (previousCue.get(name) ?? -1) < 0.032) return;
    previousCue.set(name, now);
  }
  playPhrase(INTERFACE_SOUNDS[name], delay);
}

type CombatSound = keyof typeof COMBAT_SOUNDS;

export function playAttackSound(look: { kind: CombatSound; accent?: { kind: CombatSound } }, enemy = false): void {
  playPhrase(COMBAT_SOUNDS[look.kind], 0, enemy ? 0.68 : 1);
  if (look.accent) playPhrase(COMBAT_SOUNDS[look.accent.kind], 0.033, 1, 0.63);
}

/* ---------------- 背景音乐 ---------------- */

// 旋律写作 [起拍，MIDI 音高，时值]，以八分音符为单位。
const SCORE = [
  { bass: 45, pad: [57, 60, 64, 67], lead: [[0, 76, 4], [4, 72, 2], [6, 71, 2]] },
  { bass: 41, pad: [57, 60, 64, 65], lead: [[0, 69, 4], [4, 72, 6]] },
  { bass: 48, pad: [55, 60, 64, 67], lead: [[2, 76, 3], [5, 79, 3]] },
  { bass: 43, pad: [55, 59, 62, 69], lead: [[0, 74, 4], [4, 71, 3]] },
  { bass: 45, pad: [57, 60, 64, 67], lead: [[0, 69, 2], [2, 76, 4], [6, 79, 2]] },
  { bass: 41, pad: [53, 57, 60, 67], lead: [[0, 77, 4], [4, 76, 2], [6, 72, 2]] },
  { bass: 50, pad: [57, 60, 62, 65], lead: [[0, 74, 4], [4, 72, 4]] },
  { bass: 40, pad: [56, 59, 62, 64], lead: [[0, 71, 4], [4, 68, 4]] },
] as const;

const STEPS_PER_BAR = 8;
const STEP_SECONDS = 60 / 82 / 2;
const BAR_SECONDS = STEPS_PER_BAR * STEP_SECONDS;
const LOOKAHEAD = 0.19;
const midi = (note: number) => 440 * 2 ** ((note - 69) / 12);

interface MusicVoice {
  note: number;
  gain: number;
  attack: number;
  hold: number;
  release: number;
  wave?: PeriodicWave;
}

function scheduleVoice(c: AudioContext, bus: AudioNode, when: number, voice: MusicVoice): void {
  const { note, gain, attack, hold, release, wave } = voice;
  const end = when + hold + release;
  const osc = c.createOscillator();
  const env = c.createGain();
  if (wave) osc.setPeriodicWave(wave);
  osc.frequency.value = midi(note);
  env.gain.setValueAtTime(0, when);
  env.gain.linearRampToValueAtTime(gain, when + attack);
  env.gain.linearRampToValueAtTime(gain * 0.8, when + hold);
  env.gain.linearRampToValueAtTime(0, end);
  osc.connect(env);
  env.connect(bus);
  osc.start(when);
  osc.stop(end + 0.02);
}

function scheduleStep(step: number, when: number): void {
  const c = ctx;
  const bus = musicBus;
  if (!c || !bus) return;
  const bar = SCORE[Math.floor(step / STEPS_PER_BAR)];
  const inBar = step % STEPS_PER_BAR;
  if (inBar === 0) {
    warmWave ??= c.createPeriodicWave(
      new Float32Array(5),
      new Float32Array([0, 1, 0.18, 0.07, 0.022]),
    );
    for (const note of bar.pad) {
      scheduleVoice(c, bus, when, {
        note, gain: 0.045, attack: 0.63, hold: BAR_SECONDS - 0.2, release: 1.0, wave: warmWave,
      });
    }
    scheduleVoice(c, bus, when, {
      note: bar.bass, gain: inBattle ? 0.17 : 0.11, attack: 0.38, hold: BAR_SECONDS - 0.2, release: 0.62,
    });
  }
  const melody = bar.lead.find(([entry]) => entry === inBar);
  if (melody) {
    const [, note, length] = melody;
    scheduleVoice(c, bus, when, {
      note, gain: 0.086, attack: 0.19, hold: length * STEP_SECONDS - 0.10, release: 0.36,
    });
  }
}

function scheduler(): void {
  const c = ctx;
  if (!c || c.state !== 'running' || muted || document.hidden) return;
  if (nextNoteTime < c.currentTime) {
    if (c.currentTime - nextNoteTime > BAR_SECONDS) {
      bgmStep = Math.ceil(bgmStep / STEPS_PER_BAR) * STEPS_PER_BAR % (SCORE.length * STEPS_PER_BAR);
    }
    nextNoteTime = c.currentTime + 0.035;
  }
  while (nextNoteTime < c.currentTime + LOOKAHEAD) {
    scheduleStep(bgmStep, nextNoteTime);
    bgmStep = (bgmStep + 1) % (SCORE.length * STEPS_PER_BAR);
    nextNoteTime += STEP_SECONDS;
  }
}

export function startBgm(): void {
  if (muted) return;
  const c = ensureContext();
  if (!c || bgmTimer !== null) return;
  updateMusicVolume();
  bgmStep = 0;
  nextNoteTime = c.currentTime + 0.1;
  scheduler();
  bgmTimer = window.setInterval(scheduler, 75);
}

export function stopBgm(): void {
  if (bgmTimer !== null) {
    window.clearInterval(bgmTimer);
    bgmTimer = null;
    if (ctx && musicBus) musicBus.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
  }
}
