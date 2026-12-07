// Sound: SFX from one audio sprite (art/audio/build_sfx.py -> src/assets/audio/sfx.*); the music player
// (src/game/music.ts) plays through musicOut. Web Audio; starts on the first user click (browser autoplay rules). Client-only: never touches the sim.
// Dense waves: every sound has a cap on simultaneous instances and a minimum gap, with a little random pitch /
// volume so repeats do not sound mechanical; basic attacks sit well under skills in the mix.

import sfxIndex from '../assets/audio/sfx.json';
import sfxOgg from '../assets/audio/sfx.ogg?url';
import sfxMp3 from '../assets/audio/sfx.mp3?url';
import { prefs } from './prefs';

export type SfxName = keyof typeof sfxIndex;

/** Mix group per sound: volume, max simultaneous instances, min gap between starts (ms). */
const GROUPS = {
  attack: { vol: 0.22, max: 4, gap: 50 },
  hit: { vol: 0.18, max: 4, gap: 50 },
  skill: { vol: 0.75, max: 2, gap: 80 },
  event: { vol: 0.6, max: 2, gap: 60 },
  big: { vol: 0.85, max: 1, gap: 400 },
  ui: { vol: 0.45, max: 2, gap: 40 },
} as const;
type Group = keyof typeof GROUPS;

function groupOf(name: SfxName): Group {
  if (name.startsWith('atk_')) return 'attack';
  if (name.startsWith('hit_') || name === 'coin') return 'hit';
  if (name.startsWith('sk_')) return 'skill';
  if (name === 'click') return 'ui';
  if (['boss', 'boss_final', 'victory', 'defeat', 'tierup_ancient', 'round', 'warn'].includes(name)) return 'big';
  return 'event';
}


class Audio {
  ctx: AudioContext | null = null;
  private sfxGain!: GainNode;
  private musicGain!: GainNode;
  private sprite: AudioBuffer | null = null;
  private playing = new Map<SfxName, { until: number }[]>();
  private lastStart = new Map<SfxName, number>();
  private unlockHooks: (() => void)[] = [];
  private held = false; // the app is in the background (ONE store pause): every sound stops
  private ringerSilent = false; // the device is in silent mode (ONE store): no BGM

  /** Create the context on the first user gesture (autoplay rules), then load the SFX sprite. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !this.held) void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.sfxGain = this.ctx.createGain();
    this.musicGain = this.ctx.createGain();
    this.sfxGain.connect(this.ctx.destination);
    this.musicGain.connect(this.ctx.destination);
    this.applyVolumes();
    if (this.held) void this.ctx.suspend();
    void this.decode(this.pick(sfxOgg, sfxMp3)).then((b) => (this.sprite = b));
    for (const f of this.unlockHooks) f();
  }

  pick(ogg: string, mp3: string) {
    const a = document.createElement('audio');
    return a.canPlayType('audio/ogg; codecs=opus') ? ogg : mp3;
  }

  /** The browser has not let sound start yet (no gesture so far, or the context is still suspended); not while the
   *  app is in the background on purpose. */
  get blocked(): boolean {
    return !this.ctx || (this.ctx.state !== 'running' && !this.held);
  }

  /** Run once the audio context exists (first user gesture). */
  onUnlock(f: () => void) {
    if (this.ctx) f();
    else this.unlockHooks.push(f);
  }

  private augBus?: GainNode;

  /** 증강 개인 effects connect here: a limiter (compressor + soft clip, so a crowd of sounds never clips) in front of
   *  the SFX volume. */
  get augOut(): GainNode | null {
    if (!this.ctx) return null;
    if (!this.augBus) {
      const ctx = this.ctx;
      const bus = ctx.createGain();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 4;
      comp.ratio.value = 14;
      comp.attack.value = 0.002;
      comp.release.value = 0.12;
      const clip = ctx.createWaveShaper();
      const curve = new Float32Array(1024);
      for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh(((i / (curve.length - 1)) * 2 - 1) * 1.2) / Math.tanh(1.2) * 0.95;
      clip.curve = curve;
      bus.connect(comp).connect(clip).connect(this.sfxGain);
      this.augBus = bus;
    }
    return this.augBus;
  }

  /** Where the music player connects (volume / mute applied here). */
  get musicOut(): GainNode {
    return this.musicGain;
  }

  async decode(url: string): Promise<AudioBuffer | null> {
    try {
      const data = await (await fetch(url)).arrayBuffer();
      return await this.ctx!.decodeAudioData(data);
    } catch {
      return null;
    }
  }

  applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.sfxGain.gain.setTargetAtTime(prefs.sfxMute ? 0 : (prefs.sfx / 100) ** 2, t, 0.05);
    this.musicGain.gain.setTargetAtTime(prefs.musicMute || this.ringerSilent ? 0 : (prefs.music / 100) ** 2, t, 0.05);
  }

  /** The app went to the background (true) / came back (false): every sound (BGM and effects) stops / goes on. */
  hold(on: boolean) {
    this.held = on;
    if (this.ctx) void (on ? this.ctx.suspend() : this.ctx.resume()).catch(() => {});
  }

  /** The device's silent mode (the ONE store app tells): the BGM is off while it is on (the effects follow 설정). */
  setRingerSilent(on: boolean) {
    this.ringerSilent = on;
    this.applyVolumes();
  }

  /** Play one sound (subject to its group's limits). vol: extra factor. */
  play(name: SfxName, vol = 1) {
    const ctx = this.ctx;
    if (!ctx || !this.sprite || prefs.sfxMute || ctx.state !== 'running') return;
    const g = GROUPS[groupOf(name)];
    const now = ctx.currentTime;
    if ((now - (this.lastStart.get(name) ?? -1)) * 1000 < g.gap) return; // duplicates within the gap
    const live = (this.playing.get(name) ?? []).filter((p) => p.until > now);
    if (live.length >= g.max) return;
    const [start, dur] = sfxIndex[name];
    const src = ctx.createBufferSource();
    src.buffer = this.sprite;
    src.playbackRate.value = 1 + (Math.random() - 0.5) * 0.1; // +-5% pitch
    const gain = ctx.createGain();
    gain.gain.value = g.vol * vol * (0.88 + Math.random() * 0.24);
    src.connect(gain).connect(this.sfxGain);
    src.start(now, start, dur);
    live.push({ until: now + dur / src.playbackRate.value });
    this.playing.set(name, live);
    this.lastStart.set(name, now);
  }

  /** Sandbox / docs: a stream of everything played here (clips with sound via MediaRecorder). */
  monitor(): MediaStream | null {
    if (!this.ctx) return null;
    const dest = this.ctx.createMediaStreamDestination();
    this.sfxGain.connect(dest);
    this.musicGain.connect(dest);
    return dest.stream;
  }
}

export const audio = new Audio();

// first click / key anywhere unlocks audio; UI buttons click
window.addEventListener('pointerdown', () => audio.unlock(), { capture: true });
window.addEventListener('keydown', () => audio.unlock(), { capture: true });
document.addEventListener(
  'click',
  (e) => {
    const b = (e.target as HTMLElement | null)?.closest?.('button');
    if (b && !b.disabled) audio.play('click');
  },
  { capture: true },
);
