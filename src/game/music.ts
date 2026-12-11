// Background music: playlists per game state (src/assets/music/music.json, built by art/audio/build_music.py).
// Blocks (and the lobby, when shuffled) start at a random track, shuffle without immediate repeats and play each
// track to its end with a 2.5 s crossfade into the next. Boss rounds and round 60 loop one track seamlessly.
// Stingers (victory, defeat, final win) play once over the ducked music. Lazy: only the current track is
// fetched; the next one ~30 s before it is needed (and the next boss / block track during the round before).
// Client-only; spectators hear the round they watch. Lobby: a small player over every track of the game, by category
// (previous / next / pick / shuffle within the chosen category; the choice per viewer in localStorage). A boss list
// with several tracks (징기스칸, 진시황) rotates them; a single boss track loops; LOOP_ONE lists (손오공) pick one track
// at random and loop it. The random picks use Math.random (client-only, never the sim's RNG). The late pools (산해경
// 91-99, 치우천왕 100) are fetched whole (compressed bytes) a few rounds ahead: src/game/musicplan.ts poolAhead.
const LOOP_ONE = new Set(['wukong_boss']);

import meta from '../assets/music/music.json';
import { audio } from './audio';
import { MUSIC_CATEGORIES } from './musicplan';
import { prefs, savePrefs } from './prefs';

export { MUSIC_CATEGORIES };

import { MUSIC_URL } from 'virtual:music'; // (one mp3 per track, never in the JS bundle: vite.config.ts musicFiles)
const FADE = 2.5; // s, every change
const PRELOAD_BEFORE = 30; // s before a track ends: fetch the next one

export interface TrackInfo {
  title: string;
  author: string;
  license: string;
  source: string;
  dur: number;
  loop: boolean;
}
const TRACKS = meta.tracks as Record<string, TrackInfo>;
const LISTS = meta.playlists as Record<string, string[]>;

const catTracks = (key: string) => [...new Set((MUSIC_CATEGORIES.find((c) => c.key === key) ?? MUSIC_CATEGORIES[0]).lists.flatMap((l) => LISTS[l] ?? []))];
/** The category a track belongs to ('' = none). */
export const categoryOf = (id: string) => MUSIC_CATEGORIES.find((c) => catTracks(c.key).includes(id))?.key ?? '';

/** A track's file (2026-12-11: mp3 only - every browser, iOS too; streamed from the site when played, the HTTP cache
 *  keeps it; the 앱인토스 build fetches it from the web site: vite.config.ts musicFiles). */
function url(id: string): string {
  return MUSIC_URL[id] ?? '';
}

interface Playing {
  id: string;
  scene: string;
  src: AudioBufferSourceNode;
  gain: GainNode;
  timers: ReturnType<typeof setTimeout>[];
}

class Music {
  private buffers = new Map<string, Promise<AudioBuffer | null>>();
  private bytes = new Map<string, Promise<ArrayBuffer | null>>(); // fetched ahead, not decoded yet
  private scene = ''; // playlist wanted now ('' = silence)
  private current: Playing | null = null;
  private order = new Map<string, { last: string; next: string }>(); // per playlist: last played, chosen next
  private stingUntil = 0; // ctx time: a stinger plays, new scenes wait
  private duck: GainNode | null = null;
  private listeners: (() => void)[] = [];

  constructor() {
    audio.onUnlock(() => {
      this.duck = audio.ctx!.createGain();
      this.duck.connect(audio.musicOut);
      const s = this.scene;
      this.scene = '';
      if (s) this.setScene(s);
    });
  }

  onChange(f: () => void) {
    this.listeners.push(f);
  }

  private changed() {
    for (const f of this.listeners) f();
  }

  get nowPlaying(): (TrackInfo & { id: string }) | null {
    return this.current ? { id: this.current.id, ...TRACKS[this.current.id] } : null;
  }

  /** A playlist's tracks; 'lobby' = the start-screen player's chosen category. */
  playlist(name: string): string[] {
    return name === 'lobby' ? catTracks(prefs.lobbyCat) : (LISTS[name] ?? []);
  }

  /** The tracks of a start-screen player category (src/game/musicbox.ts). */
  categoryTracks(key: string): string[] {
    return catTracks(key);
  }

  info(id: string): TrackInfo | undefined {
    return TRACKS[id];
  }

  private load(id: string) {
    if (!audio.ctx || !TRACKS[id]) return Promise.resolve(null);
    if (!this.buffers.has(id)) {
      const ahead = this.bytes.get(id);
      this.bytes.delete(id);
      this.buffers.set(id, ahead ? ahead.then((d) => (d ? audio.ctx!.decodeAudioData(d).catch(() => null) : audio.decode(url(id)))) : audio.decode(url(id)));
    }
    return this.buffers.get(id)!;
  }

  /** Fetch every track of a playlist ahead (compressed bytes only: decoded when it plays). */
  prefetchList(name: string) {
    if (!audio.ctx) return;
    for (const id of this.playlist(name)) {
      if (this.buffers.has(id) || this.bytes.has(id) || !TRACKS[id]) continue;
      this.bytes.set(id, fetch(url(id)).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null));
    }
  }

  /** Fetch a track before it is needed (no-op before the first user gesture). */
  preload(id: string) {
    if (id) void this.load(id);
  }

  /** The next track of a playlist: shuffled without an immediate repeat (lobby: in order unless shuffle is on). */
  peekNext(scene: string): string {
    const list = this.playlist(scene);
    const o = this.order.get(scene) ?? { last: '', next: '' };
    // the player: the track picked last time first (per viewer)
    if (scene === 'lobby' && !o.last && !o.next && list.includes(prefs.lobbyTrack)) o.next = prefs.lobbyTrack;
    if (!o.next) {
      const shuffle = scene !== 'lobby' || prefs.lobbyShuffle;
      if (list.length <= 1) o.next = list[0] ?? '';
      else if (shuffle) {
        const pool = list.filter((id) => id !== o.last);
        o.next = pool[Math.floor(Math.random() * pool.length)];
      } else o.next = list[(list.indexOf(o.last) + 1) % list.length];
    }
    this.order.set(scene, o);
    return o.next;
  }

  /** The playlist for the current game state ('' = silence). Same scene: nothing changes. */
  setScene(scene: string) {
    if (scene === this.scene) return;
    this.scene = scene;
    if (!audio.ctx) return;
    if (!scene) return this.fadeOut();
    void this.start(this.peekNext(scene), scene);
  }

  private fadeOut() {
    const ctx = audio.ctx!;
    const old = this.current;
    this.current = null;
    if (!old) return;
    old.timers.forEach(clearTimeout);
    const t = ctx.currentTime;
    old.gain.gain.cancelScheduledValues(t);
    old.gain.gain.setValueAtTime(old.gain.gain.value, t);
    old.gain.gain.linearRampToValueAtTime(0, t + FADE);
    old.src.stop(t + FADE + 0.1);
    this.changed();
  }

  /** Crossfade to a track of `scene`. */
  private async start(id: string, scene: string) {
    const o = this.order.get(scene);
    if (o) {
      o.last = id;
      o.next = '';
    }
    const buf = await this.load(id);
    if (!buf || this.scene !== scene || !this.duck) return;
    const ctx = audio.ctx!;
    this.fadeOut();
    const info = TRACKS[id];
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const loop = info.loop && (this.playlist(scene).length <= 1 || LOOP_ONE.has(scene)); // a lone boss track loops; a list rotates (손오공: one random, looped)
    src.loop = loop;
    const gain = ctx.createGain();
    // a stinger plays: the new music starts when it is over
    const t = Math.max(ctx.currentTime, this.stingUntil);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(1, t + FADE);
    src.connect(gain).connect(this.duck);
    src.start(t);
    const p: Playing = { id, scene, src, gain, timers: [] };
    this.current = p;
    if (!loop) {
      const left = buf.duration + (t - ctx.currentTime);
      const next = this.peekNext(scene);
      p.timers.push(setTimeout(() => this.preload(next), Math.max(0, left - PRELOAD_BEFORE) * 1000));
      p.timers.push(
        setTimeout(() => {
          if (this.current === p && this.scene === scene) void this.start(this.peekNext(scene), scene);
        }, Math.max(0, left - FADE) * 1000),
      );
    }
    this.changed();
  }

  /** Victory / defeat / final win: once, over the ducked music; a scene change waits until it ends. */
  async stinger(id: string) {
    const buf = await this.load(id);
    if (!buf || !this.duck) return;
    const ctx = audio.ctx!;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(audio.musicOut);
    src.start(t);
    this.stingUntil = t + buf.duration;
    this.duck.gain.cancelScheduledValues(t);
    this.duck.gain.setValueAtTime(this.duck.gain.value, t);
    this.duck.gain.linearRampToValueAtTime(0.15, t + 0.3);
    this.duck.gain.setValueAtTime(0.15, t + buf.duration - 0.3);
    this.duck.gain.linearRampToValueAtTime(1, t + buf.duration + 1);
  }

  // ---------------------------------------------------------------- lobby player (per viewer)

  lobbyNext() {
    if (this.scene !== 'lobby') return;
    void this.start(this.peekNext('lobby'), 'lobby');
  }

  lobbyPrev() {
    if (this.scene !== 'lobby') return;
    const list = this.playlist('lobby');
    const cur = this.current?.id ?? list[0];
    void this.start(list[(list.indexOf(cur) - 1 + list.length) % list.length], 'lobby');
  }

  /** The player: play this track; its category becomes the one prev / next / shuffle go through (remembered). */
  lobbyPick(id: string) {
    const cat = categoryOf(id);
    if (this.scene !== 'lobby' || !cat) return;
    prefs.lobbyCat = cat;
    prefs.lobbyTrack = id;
    savePrefs();
    this.order.delete('lobby');
    void this.start(id, 'lobby');
  }

  setLobbyShuffle(on: boolean) {
    prefs.lobbyShuffle = on;
    savePrefs();
    const o = this.order.get('lobby');
    if (o) o.next = '';
    this.changed();
  }
}

export const music = new Music();
