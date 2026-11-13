// 장수 도감: every general, event and 조합 has what the codex shows (shipped with the build), and the texts come
// from the live config.
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BALANCE, GENERALS } from '../config/balance';
import { GENERAL_TEXT } from '../config/generalText';

const all = Object.values(GENERALS).flat();

describe('장수 도감 data', () => {
  it('every general has a skill text, a portrait and a full-body sprite', () => {
    expect(all).toHaveLength(102);
    for (const g of all) {
      expect(GENERAL_TEXT[g.id]?.ko, g.name).toBeTruthy();
      expect(existsSync(`src/assets/portraits/${g.id}.webp`), `portrait ${g.name}`).toBe(true);
      expect(existsSync(`art/sprites/generals/${g.id}.png`), `sprite ${g.name}`).toBe(true);
    }
  });

  it('every event and 조합 has its art; the kingdoms have 17 generals each', () => {
    for (const f of ['도원결의.webp', '악래호치.webp', '강동의호랑이.webp', '오호대장군.webp']) expect(existsSync(`art/events/${f}`), f).toBe(true);
    for (const id of Object.keys(BALANCE.combos)) expect(existsSync(`art/events/combo_${id}.png`), id).toBe(true);
    for (const k of BALANCE.realm.kingdoms) expect(all.filter((g) => g.faction === k).length, k).toBe(17);
  });

  it('skill texts follow the numbers', () => {
    expect(GENERAL_TEXT.machao.ko).toContain(String(BALANCE.skills.machao.mult));
    expect(GENERAL_TEXT.zhugeliang.ko).toContain(String(BALANCE.skills.zhugeliang.cooldown));
  });
});
