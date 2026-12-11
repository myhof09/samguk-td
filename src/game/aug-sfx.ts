// 증강 개인 sound effects (this mode only; the other modes keep sound.ts / audio.ts as they are). One audio sprite
// (src/assets/audio/augsfx.*, built by art/audio/build_aug_sfx.py from CC0 packs), loaded the first time an 증강 game
// starts. Every shot = a shared base (twang + whoosh + deep thump) + the general's own accent; hit / crit by family with
// the general's pitch. Client-only: reads sim events, never touches the sim.
// Anti-spam: VoiceLimiter per sound type (voice cap + min gap), random pitch / volume, a rapid-fire loop instead of
// single shots past a high attack speed, voice gain nodes pooled (only the one-shot buffer sources are made per sound),
// everything through audio.augOut (limiter). 이펙트 줄이기 (prefs.reduceFx) halves the density.
import { AUG_GENERALS } from '../../config/augment';
import sfxIndex from '../assets/audio/augsfx.json';
import sfxOgg from '../assets/audio/augsfx.ogg?url';
import sfxMp3 from '../assets/audio/augsfx.mp3?url';
import { AUG_CARD } from '../sim/aug';
import type { SimEvent } from '../sim';
import { audio } from './audio';
import { prefs } from './prefs';
import { VoiceLimiter, type VoiceRule } from './aug-voices';

const INDEX = sfxIndex as unknown as Record<string, [number, number]>;
type Family = 'iron' | 'wood' | 'fire' | 'gun' | 'bell' | 'dark';
/** Per general (AUG_GENERALS order): the hit / crit family and its pitch (the shot accent sa_<i> is its own clip). */
const VOICE: Record<string, [Family, number]> = {
  황충: ['iron', 0.85], 하후연: ['wood', 1.3], 태사자: ['iron', 1.1], 엄안: ['wood', 0.8], 손상향: ['bell', 1.2], 장임: ['iron', 1.2],
  황조: ['wood', 1.0], 김시민: ['wood', 0.9], 이억기: ['iron', 1.0], 변이중: ['gun', 0.85], '사이카 마고이치': ['gun', 1.0], 황월영: ['wood', 1.1],
  '아케치 미쓰히데': ['dark', 1.0], 손책: ['iron', 1.1], 손권: ['bell', 0.9], 이성계: ['iron', 0.75], 주유: ['fire', 1.0], 이순신: ['gun', 0.8],
  '오다 노부나가': ['gun', 1.15], 육항: ['dark', 0.8],
  // the Western legends (2026-12-08): pitches no one above uses in their family
  '로빈 후드': ['wood', 1.2], '빌헬름 텔': ['iron', 1.35], 오디세우스: ['iron', 0.95], 테우크로스: ['wood', 1.45], 파리스: ['bell', 1.05],
  필록테테스: ['dark', 1.15], 아탈란테: ['bell', 1.35], 펜테실레이아: ['iron', 0.65], 아라시: ['fire', 1.25], 에길: ['dark', 0.65],
};

const RULES: Record<string, VoiceRule> = {
  shot: { max: 4, gap: 0.05 }, hit: { max: 3, gap: 0.045 }, crit: { max: 2, gap: 0.1 }, kill: { max: 3, gap: 0.06 }, ui: { max: 2, gap: 0.05 },
  meteor_hit: { max: 2, gap: 0.15 }, explosion: { max: 2, gap: 0.15 }, lightning: { max: 2, gap: 0.12 }, orbs: { max: 1, gap: 1.5 },
  chakram: { max: 1, gap: 0.3 }, tornado: { max: 1, gap: 0.8 }, blackhole: { max: 1, gap: 0.6 }, dragon: { max: 1, gap: 0.8 }, phoenix: { max: 1, gap: 0.8 },
  quake: { max: 1, gap: 0.5 }, trap_snap: { max: 3, gap: 0.06 }, meteor_warn: { max: 1, gap: 0.4 }, thunder: { max: 3, gap: 0.07 }, thunder_big: { max: 1, gap: 0.9 },
};
const BIG: Record<string, [string, number]> = {
  railgunCharge: ['railgun_charge', 0.8], railgun: ['railgun_crack', 0.9], meteorWarn: ['meteor_warn', 0.6], moonWarn: ['meteor_warn', 0.6], meteor: ['meteor_hit', 0.85],
  moon: ['meteor_hit', 0.85], dragon: ['dragon', 0.85], phoenix: ['phoenix', 0.8], tornado: ['tornado', 0.7], blackhole: ['blackhole', 0.8], gravity: ['blackhole', 0.6],
  pillar: ['thunder', 0.7], sky: ['thunder', 0.55], skyBig: ['thunder', 0.6], storm: ['thunder_big', 0.85], chain: ['lightning', 0.55], critbolt: ['lightning', 0.65], lasernet: ['fx_misc', 0.5], quake: ['quake', 0.8], titan: ['quake', 0.7],
  chakram: ['chakram', 0.55], orbs: ['orbs', 0.5], corpse: ['explosion', 0.45], overkill: ['explosion', 0.55],
  lubuHit: ['c_iron', 0.32],
  trap: ['trap_snap', 0.55], // (팔진도's snap: its own voices, RULES.trap_snap - many traps at once: a few) // (인중여포's halberd cut: the iron crit clip, one voice / 0.25 s)
};
const SHOT_DUR = 0.34;
/** A few generals' own bow shots (2026-12-11, the user's Pixabay sounds: build_aug_sfx.py BOW): bow_<i>_<k> in the
 *  sprite, k = variations. Their shot is one of these INSTEAD of base + accent, at the loudness of an ordinary shot. */
const BOW: Record<number, string[]> = {};
for (const k of Object.keys(INDEX)) {
  const m = /^bow_(\d+)_\d+$/.exec(k);
  if (m) (BOW[Number(m[1])] ??= []).push(k);
}
const RAPID_GAP = 0.14; // s between volleys that counts as rapid fire
const RAPID_AT = 4; // volleys in a row before the loop takes over
const HOLD = 0.7; // s a loop goes on after its last trigger

/** A looping sound whose source starts / stops with the trigger (the gain node stays). */
class Loop {
  private src: AudioBufferSourceNode | null = null;
  private gain: GainNode | null = null;
  private until = 0;
  constructor(private name: string, private vol: number) {}
  get on() {
    return !!this.src;
  }
  keep(buf: AudioBuffer, now: number) {
    this.until = now + HOLD;
    const ctx = audio.ctx;
    if (this.src || !ctx) return;
    if (!this.gain) (this.gain = ctx.createGain()).connect(audio.augOut!);
    const [st, d] = INDEX[this.name];
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    s.loopStart = st;
    s.loopEnd = st + d;
    s.connect(this.gain);
    this.gain.gain.cancelScheduledValues(now);
    this.gain.gain.setValueAtTime(0, now);
    this.gain.gain.setTargetAtTime(this.vol, now, 0.04);
    s.start(now, st);
    this.src = s;
  }
  tick(now: number) {
    if (!this.src || now < this.until) return;
    this.gain!.gain.setTargetAtTime(0, now, 0.07);
    this.src.stop(now + 0.4);
    this.src = null;
  }
  stop() {
    this.until = 0;
    if (audio.ctx) this.tick(audio.ctx.currentTime + 1);
  }
}

class AugSfx {
  private buf: AudioBuffer | null = null;
  private loadP?: Promise<void>;
  private lim = new VoiceLimiter(RULES, { max: 1, gap: 0.25 });
  private gains = new Map<string, GainNode[]>();
  private lastShot = -1;
  private streak = 0;
  private pending = false; // an offer is open (the next offer is a reroll)
  private rapid = new Loop('rapid_loop', 0.3);
  private hum = new Loop('beam_hum', 0.32);

  /** Start loading the sprite (once the audio context exists). */
  ensure(): Promise<void> {
    return (this.loadP ??= new Promise((done) => audio.onUnlock(() => void audio.decode(audio.pick(sfxOgg, sfxMp3)).then((b) => ((this.buf = b), done())))));
  }

  private get density() {
    return prefs.reduceFx ? 0.5 : 1;
  }

  private ready(): AudioContext | null {
    const ctx = audio.ctx;
    return ctx && this.buf && !prefs.sfxMute && ctx.state === 'running' ? ctx : null;
  }

  private voice(type: string, slot: number): GainNode {
    let list = this.gains.get(type);
    if (!list) this.gains.set(type, (list = []));
    if (!list[slot]) (list[slot] = audio.ctx!.createGain()).connect(audio.augOut!);
    return list[slot];
  }

  /** One clip on a free voice of `type` (false: dropped by the limiter). */
  private play(type: string, name: string, vol: number, rate = 1, dur = 0) {
    const ctx = this.ready();
    if (!ctx) return false;
    const now = ctx.currentTime;
    const slot = this.lim.take(type, now, (dur || INDEX[name][1]) / rate, this.density);
    if (slot < 0) return false;
    this.layer(ctx, type, slot, name, vol, rate, now);
    return true;
  }

  private layer(ctx: AudioContext, type: string, slot: number, name: string, vol: number, rate: number, now: number) {
    const [st, d] = INDEX[name];
    const g = this.voice(type, slot);
    g.gain.value = vol * (0.88 + Math.random() * 0.24);
    const s = ctx.createBufferSource();
    s.buffer = this.buf;
    s.playbackRate.value = rate;
    s.connect(g);
    s.start(now, st, d);
  }

  private rnd(spread = 0.12) {
    return 1 - spread / 2 + Math.random() * spread;
  }

  /** The general fired (one volley). */
  shot(gen: string, force = false) {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const gap = now - this.lastShot;
    if (gap > 0.02 || force) {
      this.streak = gap < RAPID_GAP ? this.streak + 1 : 0;
      this.lastShot = now;
    }
    if (!force && this.streak >= RAPID_AT) {
      this.rapid.keep(this.buf!, now); // fast fire: a loop, and every 4th volley a real shot on top
      if (this.streak % 4) return;
    }
    const i = AUG_GENERALS.findIndex((g) => g.name === gen);
    const bow = BOW[i];
    if (bow) {
      // its own bow: one clip (a random variation), pitch ±5%, through the same shot voices (overlap cap)
      const name = bow[Math.floor(Math.random() * bow.length)];
      const rate = 0.95 + Math.random() * 0.1;
      const slot = this.lim.take('shot', now, INDEX[name][1] / rate, this.density);
      if (slot >= 0) this.layer(ctx, 'shot', slot, name, 1, rate, now);
      return;
    }
    const slot = this.lim.take('shot', now, SHOT_DUR, this.density);
    if (slot < 0) return;
    const r = this.rnd();
    this.layer(ctx, 'shot', slot, Math.random() < 0.5 ? 'shot_a' : 'shot_b', 0.4, r, now);
    this.layer(ctx, 'shot', slot, `sa_${i < 0 ? 0 : i}`, 0.3, r * (0.97 + Math.random() * 0.06), now);
  }

  hit(gen: string, crit: boolean) {
    const [fam, pitch] = VOICE[gen] ?? VOICE.황충;
    if (crit) this.play('crit', `c_${fam}`, 0.55, pitch * this.rnd(0.08));
    else this.play('hit', `h_${fam}`, 0.22, pitch * this.rnd());
  }

  /** A sim event of the mode (and dmg / kill while it is on). */
  event(e: SimEvent, gen: string) {
    switch (e.e) {
      case 'dmg':
        return this.hit(gen, e.crit);
      case 'kill':
        this.play('kill', 'kill', 0.16, this.rnd(0.3));
        return;
      case 'augFx': {
        const ctx = this.ready();
        if (e.k === 'beam') {
          if (ctx && !this.hum.on) this.play('beam_start', 'beam_start', 0.6);
          if (ctx) this.hum.keep(this.buf!, ctx.currentTime);
          return;
        }
        const b = BIG[e.k];
        if (b) this.play(b[0], b[0], b[1], this.rnd(b[0].startsWith('thunder') ? 0.2 : b[0] === 'trap_snap' ? 0.1 : 0.08)); // (thunder: a wider random pitch; the snap ±5%)
        return;
      }
      case 'augOffer':
        this.play('ui', this.pending ? 'reroll' : 'offer', 0.6);
        this.pending = true;
        return;
      case 'augPick':
        this.pending = false;
        if (e.card) this.play('ui', AUG_CARD[e.card]?.r === 'prism' ? 'prism' : 'pick', 0.6);
        return;
      case 'augSyn':
        this.play('ui', 'syn', 0.65, 1 + 0.12 * (e.tier - 1));
        return;
      case 'augCombo':
        this.play('ui', 'combo', 0.7);
        return;
    }
  }

  /** Every frame: stops the loops that were not fed. */
  update() {
    const ctx = audio.ctx;
    if (!ctx) return;
    this.rapid.tick(ctx.currentTime);
    this.hum.tick(ctx.currentTime);
  }

  /** The pick screen's play button: the general's shot, a hit and a crit. */
  preview(gen: string) {
    audio.unlock();
    void this.ensure().then(() => {
      for (const [at, f] of [[0, () => this.shot(gen, true)], [0.35, () => this.hit(gen, false)], [0.65, () => this.hit(gen, true)]] as const) setTimeout(f, at * 1000);
    });
  }
}

export const augSfx = new AugSfx();
