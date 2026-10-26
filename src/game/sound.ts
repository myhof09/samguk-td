// Which sound for which sim event, and which music for which round. Called by the scene (it knows when an arrow
// lands); silent while a spectator fast-forwards (catch-up).

import { GENERALS, type Category } from '../../config/balance';
import { getDef, isBossRound, type SimEvent } from '../sim';
import sfxIndex from '../assets/audio/sfx.json';
import { audio, type SfxName } from './audio';
import type { Client } from './client';
import { musicFor } from './musicplan';

const ATTACK: Record<Category, SfxName> = { sword: 'atk_sword_a', spear: 'atk_spear', cavalry: 'atk_cavalry', bow: 'atk_bow', strategist: 'atk_magic' };
const GENERAL_CAT = new Map(Object.values(GENERALS).flatMap((list) => list.map((g) => [g.id, g.category] as const)));
const QUIET_BEHIND = 20; // ticks behind: fast-forwarding, no sounds

export class SoundDirector {
  private phase = '';

  constructor(private client: Client) {}

  private get quiet() {
    return this.client.behind > QUIET_BEHIND;
  }

  /** A unit attacked (at the moment of the shot). */
  shot(e: Extract<SimEvent, { e: 'shot' }>) {
    if (this.quiet) return;
    const u = this.client.sim.units.find((x) => x.id === e.unit);
    const tier = u ? getDef(u.def).tier : 0;
    if (e.category === 'bow') audio.play(tier >= 2 ? 'atk_xbow' : 'atk_bow');
    else if (e.category === 'sword') audio.play(Math.random() < 0.5 ? 'atk_sword_a' : 'atk_sword_b');
    else audio.play(ATTACK[e.category]);
  }

  /** An event as the scene applies it (arrow hits: when the arrow lands). */
  event(e: SimEvent) {
    if (this.quiet) return;
    const mine = this.client.team;
    switch (e.e) {
      case 'dmg':
        if (e.category === 'bow') audio.play('hit_arrow');
        return;
      case 'skill': {
        const own = `sk_${e.id}`;
        if (own in sfxIndex) audio.play(own as SfxName);
        else {
          const cat = GENERAL_CAT.get(e.id);
          if (cat) audio.play(`sk_rare_${cat}` as SfxName);
        }
        return;
      }
      case 'kill':
        if (e.coins > 0 && e.team === mine) audio.play('coin', 0.7);
        return;
      case 'bonus':
        if (e.team === mine) audio.play('coin');
        return;
      case 'leak':
        audio.play('castle_hit');
        return;
      case 'draw':
        if (e.team !== mine) return;
        audio.play('draw');
        if (getDef(e.def).tier >= 4) audio.play(getDef(e.def).tier >= 5 ? 'tierup_ancient' : 'tierup');
        return;
      case 'merge': {
        if (e.team !== mine) return;
        const t = getDef(e.to).tier;
        audio.play(t >= 5 ? 'tierup_ancient' : t >= 3 ? 'tierup' : 'merge');
        return;
      }
      case 'round':
        audio.play(e.round === 60 ? 'boss_final' : isBossRound(e.round) ? 'boss' : 'round');
        return;
    }
  }

  /** Every frame: music for the watched round, win / lose stingers. */
  update(inLobby: boolean) {
    const s = this.client.sim;
    const phase = inLobby ? 'lobby' : s.phase;
    if (phase !== this.phase) {
      if (!this.quiet && this.phase && (phase === 'won' || phase === 'lost')) audio.play(phase === 'won' ? 'victory' : 'defeat');
      this.phase = phase;
    }
    const track = musicFor(s, inLobby);
    audio.music(track, track !== 'victory' && track !== 'defeat');
    const m = track.match(/^block(\d)$/);
    if (m) {
      audio.preload(`block${Math.min(6, Number(m[1]) + 1)}`);
      audio.preload('boss');
    }
  }
}
