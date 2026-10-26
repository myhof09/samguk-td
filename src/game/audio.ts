// Sound: SFX from one audio sprite (art/audio/build_sfx.py -> src/assets/audio/sfx.*) and background music with
// crossfades. Web Audio; starts on the first user click (browser autoplay rules). Client-only: never touches the sim.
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

const MUSIC_FADE_S = 2.5;

class Audio {
  ctx: AudioContext | null = null;
  private sfxGain!: GainNode;
  private musicGain!: GainNode;
  private sprite: AudioBuffer | null = null;
  private playing = new Map<SfxName, { until: number }[]>();
  private lastStart = new Map<SfxName, number>();
  // music
  private tracks: Record<string, string> = {}; // track name -> url (empty until tracks are picked)
  private buffers = new Map<string, Promise<AudioBuffer | null>>();
  private current: { name: string; src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private wanted = '';

  /** Create the context on the first user gesture (autoplay rules), then load the SFX sprite. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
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
    void this.decode(this.pick(sfxOgg, sfxMp3)).then((b) => (this.sprite = b));
    if (this.wanted) this.music(this.wanted);
  }

  private pick(ogg: string, mp3: string) {
    const a = document.createElement('audio');
    return a.canPlayType('audio/ogg; codecs=opus') ? ogg : mp3;
  }

  private async decode(url: string): Promise<AudioBuffer | null> {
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
    this.musicGain.gain.setTargetAtTime(prefs.musicMute ? 0 : (prefs.music / 100) ** 2, t, 0.05);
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

  // ---------------------------------------------------------------- music

  /** Register the picked tracks (name -> url). */
  setTracks(t: Record<string, string>) {
    this.tracks = t;
  }

  private load(name: string) {
    const url = this.tracks[name];
    if (!url || !this.ctx) return Promise.resolve(null);
    if (!this.buffers.has(name)) this.buffers.set(name, this.decode(url));
    return this.buffers.get(name)!;
  }

  /** Preload a track (the next block's) without playing it. */
  preload(name: string) {
    void this.load(name);
  }

  /** Crossfade to `name` (looped); '' fades out. Stingers: loop = false. */
  music(name: string, loop = true) {
    this.wanted = name;
    const ctx = this.ctx;
    if (!ctx) return;
    if (this.current?.name === name) return;
    const old = this.current;
    this.current = null;
    if (old) {
      const t = ctx.currentTime;
      old.gain.gain.setValueAtTime(old.gain.gain.value, t);
      old.gain.gain.linearRampToValueAtTime(0, t + MUSIC_FADE_S);
      old.src.stop(t + MUSIC_FADE_S + 0.1);
    }
    if (!name) return;
    void this.load(name).then((buf) => {
      if (!buf || this.wanted !== name || this.current?.name === name) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = loop;
      const gain = ctx.createGain();
      const t = ctx.currentTime;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(1, t + MUSIC_FADE_S);
      src.connect(gain).connect(this.musicGain);
      src.start(t);
      this.current = { name, src, gain };
    });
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
