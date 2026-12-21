/**
 * 音效与背景音乐用 Web Audio 实时合成，离线版也无需音频文件。
 *
 * 浏览器要求首次发声必须在用户手势之后，由 startBgm 解锁。
 */

import { BAR_STEPS, createOrchestra, LOOP_STEPS, makeWaves, STEP_SECONDS } from './orchestra';
import type { MusicScene } from './orchestra';
import { COMBAT_SOUNDS, INTERFACE_SOUNDS } from './effects';
import type { NoiseOptions, Phrase, ToneOptions } from './effects';
import { compactDevice } from '../platform';

export type SfxName = keyof typeof INTERFACE_SOUNDS;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let musicBus: GainNode | null = null;
let effectBus: DynamicsCompressorNode | null = null;
let orchestra: ReturnType<typeof createOrchestra> | null = null;
let wave: ReturnType<typeof makeWaves> | null = null;
let noiseBuffer: AudioBuffer | null = null;
const MUTE_KEY = 'reagent-era.muted.v1';
let muted = loadMute();
let scene: MusicScene = 'menu';
let focusing = false;
let bgmTimer: number | null = null;
let bgmStartFrame: number | null = null;
let bgmStartTimer: number | null = null;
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

export function setMusicScene(next: MusicScene): void {
  scene = next;
  orchestra?.mix(scene, focusing);
}

export function setMusicFocus(active: boolean): void {
  focusing = active;
  orchestra?.mix(scene, focusing);
}

function onVisibilityChange(): void {
  if (!ctx) return;
  if (document.hidden) void ctx.suspend().catch(() => undefined);
  else if (!muted) void ctx.resume().catch(() => undefined);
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
    musicBus.gain.value = 0;
    wave = makeWaves(ctx);
    musicBus.connect(master);
    effectBus = ctx.createDynamicsCompressor();
    effectBus.threshold.value = -14;
    effectBus.knee.value = 12;
    effectBus.ratio.value = 5;
    effectBus.attack.value = 0.003;
    effectBus.release.value = 0.09;
    effectBus.connect(master);
  }
  if (ctx.state === 'suspended' && !document.hidden) void ctx.resume().catch(() => undefined);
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
    const length = Math.ceil(c.sampleRate * 4.4);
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
  { freq, to, dur, type, gain, attack = 0.008 }: ToneOptions,
): void {
  const osc = c.createOscillator();
  const env = c.createGain();
  if (type && wave) osc.setPeriodicWave(wave(type));
  osc.frequency.setValueAtTime(freq, start);
  if (to !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), start + dur);
  env.gain.setValueAtTime(0.0001, start);
  env.gain.linearRampToValueAtTime(gain, start + attack);
  if (type === 'horn') env.gain.linearRampToValueAtTime(gain * .76, start + dur * .56);
  env.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  if (type === 'horn') {
    const bell = c.createBiquadFilter();
    bell.type = 'lowpass';
    bell.frequency.setValueAtTime(490, start);
    bell.frequency.linearRampToValueAtTime(1340, start + attack);
    bell.frequency.exponentialRampToValueAtTime(590, start + dur);
    osc.connect(bell).connect(env);
  } else {
    osc.connect(env);
  }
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
  src.start(start, start % 3);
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
  if (look.accent) playPhrase(COMBAT_SOUNDS[look.accent.kind], 0.033, enemy ? 0.68 : 1, 0.63);
}

// 提前把节拍交给音频线程；暂停太久时从最近的小节重新铺底，避免补播一串鼓点。
function scheduler(): void {
  const c = ctx;
  if (!c || !orchestra || c.state !== 'running' || muted || document.hidden) return;
  if (nextNoteTime < c.currentTime) {
    if (c.currentTime - nextNoteTime > STEP_SECONDS) bgmStep -= bgmStep % BAR_STEPS;
    nextNoteTime = c.currentTime + .035;
  }
  while (nextNoteTime < c.currentTime + .21) {
    orchestra.schedule(bgmStep, nextNoteTime, scene, focusing);
    bgmStep = (bgmStep + 1) % LOOP_STEPS;
    nextNoteTime += STEP_SECONDS;
  }
}

export function startBgm(): void {
  if (muted) return;
  const c = ensureContext();
  if (!c || bgmTimer !== null || bgmStartFrame !== null || bgmStartTimer !== null) return;
  const begin = () => {
    if (muted || !master || !musicBus || !effectBus || !wave) return;
    if (!orchestra) {
      orchestra = createOrchestra(c, musicBus, master, noise(c), wave, compactDevice());
      effectBus.connect(orchestra.effectSend);
    }
    document.addEventListener('visibilitychange', onVisibilityChange);
    orchestra.mix(scene, focusing);
    bgmStep = 0;
    nextNoteTime = c.currentTime + 0.1;
    scheduler();
    bgmTimer = window.setInterval(scheduler, 75);
  };
  if (orchestra) { begin(); return; }
  // 用户手势内先解锁音频及短音效；渲染首帧之后再生成交响声部和混响。
  bgmStartFrame = window.requestAnimationFrame(() => {
    bgmStartFrame = null;
    bgmStartTimer = window.setTimeout(() => {
      bgmStartTimer = null;
      begin();
    }, 0);
  });
}

export function stopBgm(): void {
  if (bgmStartFrame !== null) window.cancelAnimationFrame(bgmStartFrame);
  if (bgmStartTimer !== null) window.clearTimeout(bgmStartTimer);
  bgmStartFrame = bgmStartTimer = null;
  if (bgmTimer !== null) {
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.clearInterval(bgmTimer);
    bgmTimer = null;
    if (ctx && musicBus) musicBus.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
  }
}
