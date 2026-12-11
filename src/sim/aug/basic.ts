// 증강 개인: the plain blocks (stats are read by the engine itself): conditionals, the basic shapes (split, pierce,
// bounce, boomerang, homing, fan), the simple quests (백발백중, 만인적, 칠종칠금, crit / no-leak quests), dice and 홀짝.

import { DICE_LO, DICE_SPAN } from '../../../config/augment';
import { BALANCE } from '../../../config/balance';
import { enemySpeed, TPS } from '../sim';
import { AUG_API as A, augHook, nv, sv } from './registry';

/** The most a stack of cards gives: shape counts, and 만인적's attack from kills (+2 = +200%). */
export const SHAPE_CAP = { pierce: 8, bounce: 8, split: 6, manin: 2 };

// ---- conditionals: one multiplier per hit
augHook('mult', (s, ag, h) => {
  const e = h.e;
  let k = 1;
  if (e.tier === 'boss') k *= (1 + sv(ag, 'boss')) * ((ag.q.sevenDone ?? 0) > 0 ? 2 : 1);
  if (e.tier === 'elite' || e.tier === 'legend') k *= 1 + sv(ag, 'elite');
  const sw = sv(ag, 'swift'); // (아탈란테) faster than the base pace: cavalry, the faster late rounds
  if (sw > 0 && enemySpeed(e) * TPS > BALANCE.enemies.speed.normal + 1e-9) k *= 1 + sw;
  const ex = sv(ag, 'execute');
  if (ex > 0 && e.hp < e.maxHp * 0.1) {
    k *= e.tier === 'boss' ? 1 + ex : 1e9; // (normal: dies)
    if (e.tier !== 'boss') h.ex = 1; // (an execution: no hit size for 업적)
  }
  if (e.hp < e.maxHp * 0.5) k *= 1 + sv(ag, 'wound'); // (처형 synergy)
  const low = sv(ag, 'lowcastle');
  if (low > 0) k *= 1 + low * Math.max(0, 1 - s.castleHp / BALANCE.castle.hp);
  const crowd = sv(ag, 'crowd');
  if (crowd > 0) k *= 1 + crowd * Math.min(50, s.enemies.length);
  if (ag.q.lastClean) k *= 1 + sv(ag, 'clean');
  if (s.roundTick < 5 * 20) k *= 1 + sv(ag, 'opener');
  const fc = sv(ag, 'firstcrit');
  if (fc > 0 && ag.rd.first <= 3 && h.src === 'arrow') ((h.crit = true), (k *= 1 + fc));
  const last = sv(ag, 'lastx3');
  if (last > 0 && s.waveSpawned >= s.wave.length && s.enemies.length <= 2 && s.enemies.filter((x) => x.hp > 0).length === 1) k *= 2 + last;
  const foc = sv(ag, 'focus');
  if (foc > 0 && h.src === 'arrow') {
    if (ag.rd.focus === e.id) ag.rd.focusN = Math.min(10, ag.rd.focusN + 1);
    else ((ag.rd.focus = e.id), (ag.rd.focusN = 0));
    k *= 1 + foc * ag.rd.focusN;
  }
  if (sv(ag, 'dice') > 0) k *= ag.rd.dice;
  const oe = sv(ag, 'oddeven');
  if (oe > 0 && s.round % 2 === 0) k *= 1 + oe;
  return k;
});

// ---- dice: each round's damage rolls x0.5 .. x(1.5 + v) (2026-12-06: was x3 + v, about x1.9 on average)
augHook('round', (s, ag) => {
  const d = sv(ag, 'dice');
  if (d > 0) ag.rd.dice = DICE_LO + A.rand(s) * (DICE_SPAN + d); // x0.5 .. x(1.5 + v): about x1 on average plus the card's edge
});
// ---- 홀짝: odd rounds attack speed
augHook('speed', (s, ag) => (s.round % 2 === 1 ? 1 + sv(ag, 'oddeven') : 1) * (1 + Math.min(10, Math.floor(s.roundTick / 100)) * sv(ag, 'momentum')));

// ---- shapes on every arrow
augHook('shot', (_s, ag, sh) => {
  if (sh.k !== 'arrow' && sh.k !== 'twin' && sh.k !== 'shadow') return;
  if (sh.hit || sh.nf) return; // (a pierce / bounce / split child: it carries its own counts - never the full set again)
  // (the counts stack up to a cap: past it one arrow would hit the whole wave - SHAPE_CAP)
  const p = Math.min(SHAPE_CAP.pierce, Math.floor(sv(ag, 'pierce')));
  const b = Math.min(SHAPE_CAP.bounce, Math.floor(sv(ag, 'bounce')));
  const sp = Math.min(SHAPE_CAP.split, Math.floor(sv(ag, 'split')));
  const bm = sv(ag, 'boomerang');
  if (p) sh.pr = p;
  if (b) sh.bo = b;
  if (sp) sh.sp = sp;
  if (bm > 0) sh.bm = bm;
  if (sv(ag, 'homing') > 0) sh.hm = 1;
});

augHook('land', (s, ag, sh, e, ev) => {
  if (!e) return;
  const from = { x: e.x, y: e.y };
  const skip = new Set(sh.hit ?? []);
  // pierce: on through the next enemy beyond (x0.8 each)
  if (sh.pr && sh.pr > 0) {
    const next = A.near(s, e.x, e.y, 2.5).find((x) => !skip.has(x.id));
    if (next) A.shoot(s, from, next, { m: sh.m * 0.8, k: sh.k, pr: sh.pr - 1, hit: [...skip], nf: sh.nf }, ev);
  }
  // bounce: to another enemy (x0.7 each)
  if (sh.bo && sh.bo > 0) {
    const next = A.near(s, e.x, e.y, 4).find((x) => !skip.has(x.id));
    if (next) A.shoot(s, from, next, { m: sh.m * 0.7, k: 'bounce', bo: sh.bo - 1, hit: [...skip], nf: sh.nf }, ev);
  }
  // split: arrows fan out from the target (x0.5 each, x(1 + fan))
  if (sh.sp && sh.sp > 0) {
    const m = sh.m * 0.5 * (1 + sv(ag, 'fan'));
    const near = A.near(s, e.x, e.y, 3).filter((x) => x.id !== e.id).slice(0, sh.sp);
    for (const x of near) A.shoot(s, from, x, { m, k: 'split', nf: 1 }, ev);
  }
  // boomerang: back to the general, hitting again on the way (x bm)
  if (sh.bm && sh.bm > 0 && sh.k !== 'back') A.shoot(s, from, e, { m: sh.m * sh.bm, k: 'back', hit: [], nf: 1 }, ev);
});

// ---- quests
augHook('hit', (_s, ag) => {
  // 백발백중: +1 arrow once per card held (not again and again: arrows -> hits -> arrows would run away)
  const need = nv(ag, 'hundred', 0);
  if (need > 0 && (ag.q.hundredDone ?? 0) < sv(ag, 'hundred') && (ag.q.hits ?? 0) >= need * ((ag.q.hundredDone ?? 0) + 1)) {
    ag.q.hundredDone = (ag.q.hundredDone ?? 0) + 1;
    ag.q.extraArrows = (ag.q.extraArrows ?? 0) + 1;
  }
  const cq = nv(ag, 'critquest', 0);
  if (cq > 0 && !ag.q.critQuestDone && (ag.q.crits ?? 0) >= cq) {
    ag.q.critQuestDone = 1;
    ag.st.critdmg = (ag.st.critdmg ?? 0) + sv(ag, 'critquest');
  }
});
augHook('kill', (_s, ag, e) => {
  const m = sv(ag, 'manin');
  if (m > 0) ag.q.atkBonus = Math.min(SHAPE_CAP.manin, (ag.q.atkBonus ?? 0) + m); // (kills -> attack -> kills: capped)
  if (e.tier === 'boss' && nv(ag, 'seven', 0) > 0 && (ag.q.bossKills ?? 0) + 1 >= 7) ag.q.sevenDone = 1;
});
augHook('round', (s, ag) => {
  const need = nv(ag, 'roundquest', 0);
  if (need > 0 && s.round > 1) {
    ag.q.cleanRounds = ag.q.lastClean ? (ag.q.cleanRounds ?? 0) + 1 : (ag.q.cleanRounds ?? 0);
    if (!ag.q.roundQuestDone && (ag.q.cleanRounds ?? 0) >= need) {
      ag.q.roundQuestDone = 1;
      ag.st.atk = (ag.st.atk ?? 0) + sv(ag, 'roundquest');
    }
  }
});
