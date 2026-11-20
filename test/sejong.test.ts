// 세종대왕 (config/mythic.ts MYTH_ONLY / MYTH.sejong): a mythic-only general - in no draw / merge pool, the 90 / 100
// round boss's reward at MYTH.sejong.reward.chance (arriving mythic, counted as made), and 훈민정음 firing its letters.
import { describe, expect, it } from 'vitest';
import { MYTH, MYTH_IDS } from '../config/mythic';
import { BALANCE } from '../config/balance';
import { bossReward, canStandOn, createSim, geoOf, getDef, GENERALS_BY_TIER, rollBossReward, step, TPS } from '../src/sim';

describe('세종대왕', () => {
  it('is a mythic-only ancient: known, in no tier pool, listed among the mythics', () => {
    const d = getDef('g:세종대왕');
    expect(d.tier).toBe(5);
    expect(d.skill).toBe('sejong');
    expect(GENERALS_BY_TIER.flat().some((x) => x.key === d.key)).toBe(false);
    expect((MYTH_IDS as readonly string[]).includes('sejong')).toBe(true);
    for (let i = 0; i < 2000; i++) expect(rollBossReward({ rng: i + 1 }, 90)).not.toBe(d.key); // (the plain roll never gives him)
  });

  it('comes from the 90 / 100 boss only, at about MYTH.sejong.reward.chance, and arrives mythic', () => {
    const N = 20000;
    const hits: Record<number, number> = { 80: 0, 90: 0, 100: 0, 110: 0 };
    for (let i = 1; i <= N; i++) for (const r of [80, 90, 100, 110]) if (bossReward({ m2: 1 }, { rng: i * 7919 + r }, r)?.sejong) hits[r]++;
    expect(hits[80] + hits[110]).toBe(0);
    for (const r of [90, 100]) {
      expect(hits[r] / N).toBeGreaterThan(MYTH.sejong.reward.chance * 0.7);
      expect(hits[r] / N).toBeLessThan(MYTH.sejong.reward.chance * 1.3);
    }
    expect(bossReward({}, { rng: 1 }, 90)?.sejong).toBe(false); // (an older build's rules: never)
    // he arrives mythic and counted as made (the reward path: giveUnit)
    const s = createSim(1, 'solo');
    (s.teams[0].rewards ??= []).push('g:세종대왕');
    step(s, []);
    const u = s.units.find((x) => x.def === 'g:세종대왕');
    expect(u?.myth).toBe(1);
    expect(s.my?.ids[0]).toContain('sejong');
  });

  it('훈민정음: a volley of MYTH.sejong.letters letters on his road', () => {
    const s = createSim(5, 'solo');
    s.round = 30;
    s.nextWave = [];
    s.teams[0].upgrades = [BALANCE.upgrades.maxLevel, BALANCE.upgrades.maxLevel, BALANCE.upgrades.maxLevel];
    const geo = geoOf(s);
    const def = getDef('g:세종대왕');
    const cell = [...Array(geo.cellCount).keys()].find((c) => canStandOn(def, c, geo))!;
    s.units.push({ id: s.nextId++, team: 0, def: def.key, cell, slot: -1, cooldown: 0, born: 0, myth: 1 });
    let casts = 0, letters = 0;
    for (let i = 0; i < 90 * TPS && s.phase !== 'won'; i++) {
      for (const e of step(s, [])) if (e.e === 'mythSkill' && e.id === 'sejong') e.n === -1 ? casts++ : letters++;
      s.castleHp = BALANCE.castle.hp;
      if ((s.phase as string) === 'lost') s.phase = 'running';
    }
    expect(casts).toBeGreaterThan(0);
    expect(letters).toBeGreaterThan(MYTH.sejong.letters / 2);
  });
});
