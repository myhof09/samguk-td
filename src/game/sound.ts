// Which sound for which sim event, and which music for which round. Called by the scene (it knows when an arrow
// lands). Players and spectators alike, from the watched sim (a spectator plays a buffer behind the room on purpose:
// that is live, not fast-forward). While catching up (a late join, a reconnect): no sounds, and the music stays as it
// is (no track restarts for every round flown past); the right track starts once caught up.

import { GENERALS, type Category } from '../../config/balance';
import { getDef, isBossRound, type SimEvent } from '../sim';
import sfxIndex from '../assets/audio/sfx.json';
import { audio, type SfxName } from './audio';
import { augSfx } from './aug-sfx';
import type { Client } from './client';
import { music } from './music';
import { musicFor, poolAhead, upcoming } from './musicplan';

const ATTACK: Record<Category, SfxName> = { sword: 'atk_sword_a', spear: 'atk_spear', cavalry: 'atk_cavalry', bow: 'atk_bow', strategist: 'atk_magic' };
const GENERAL_CAT = new Map(Object.values(GENERALS).flatMap((list) => list.map((g) => [g.id, g.category] as const)));
export class SoundDirector {
  private phase = '';

  constructor(private client: Client) {}

  private get quiet() {
    return this.client.catchingUp;
  }

  /** 증강 개인: its own sounds (aug-sfx.ts) for the general's shots, hits, kills and the mode's events. */
  private get aug() {
    return this.client.sim.ag;
  }

  /** A unit attacked (at the moment of the shot). */
  shot(e: Extract<SimEvent, { e: 'shot' }>) {
    if (this.quiet) return;
    if (this.aug) return augSfx.shot(this.aug.gen);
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
    if (this.aug && (e.e === 'dmg' || e.e === 'kill' || e.e.startsWith('aug'))) return augSfx.event(e, this.aug.gen);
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
      case 'duelOpen':
        audio.play('duel'); // 일기토: the banner's war drums
        return;
      case 'duelFight':
        audio.play('duel', 0.75); // 일기토: the fight begins - a drum hit
        return;
      case 'conquer': // 무한도전: round 110 cleared
        void music.stinger('final_win');
        return;
      case 'mythSkill': // 광개토대왕릉비: a warning as it is called, war drums and a heavy thud as it lands, a thud as it crumbles
        if (e.id === 'sejong' && e.n === -1) audio.play('sk_zhugeliang', 0.8); // 훈민정음: the letters' call
        if (e.id === 'gwanggaeto' && e.r) {
          if (e.n === 1) audio.play('warn', 0.6);
          else if (e.n === 2) (audio.play('castle_hit', 1), audio.play('duel', 0.7));
          else if (e.n === 3) audio.play('castle_hit', 0.5);
        }
        return;
      case 'mythic': // 신화 강림
        audio.play('tierup_ancient');
        audio.play('rev_ancient');
        return;
      case 'duelEnd':
        if (!e.declined) audio.play(e.won ? 'tierup' : 'merge');
        return;
      case 'round':
        audio.play(e.round === 60 || e.round === 70 ? 'boss_final' : isBossRound(e.round) || e.round === 61 ? 'boss' : 'round');
        if (e.round > 1 && isBossRound(e.round - 1)) void music.stinger('victory'); // a boss beaten
        return;
    }
  }

  /** Every frame: music for the watched round, win / lose stingers. */
  update(inLobby: boolean) {
    const s = this.client.sim;
    if (s.ag) (augSfx.ensure(), augSfx.update());
    const phase = inLobby ? 'lobby' : s.phase;
    if (phase !== this.phase) {
      if (!this.quiet && this.phase && (phase === 'won' || phase === 'lost')) void music.stinger(phase === 'won' ? 'final_win' : 'defeat');
      this.phase = phase;
    }
    if (this.quiet && !inLobby) return; // catching up: the music waits (no restarts), no fetching ahead
    music.setScene(musicFor(s, inLobby));
    const next = upcoming(s, inLobby);
    if (next) music.preload(music.peekNext(next));
    const pool = poolAhead(s, inLobby);
    if (pool) music.prefetchList(pool);
  }
}
