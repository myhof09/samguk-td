// Music plan: blocks of 10 rounds, one track per boss round, the final boss at 60, preloading the next one.
import { describe, expect, it } from 'vitest';
import { createSim } from '../src/sim';
import { musicFor, poolAhead, upcoming } from '../src/game/musicplan';
import meta from '../src/assets/music/music.json';

const st = (round: number, phase: 'prep' | 'running' | 'won' | 'lost' = 'running') => {
  const s = createSim(1);
  s.round = round;
  s.phase = phase;
  return s;
};
const at = (round: number, phase?: 'prep' | 'running' | 'won' | 'lost') => musicFor(st(round, phase), false);

describe('music plan', () => {
  it('lobby, blocks, one track per boss, the final boss', () => {
    expect(musicFor(createSim(1), true)).toBe('lobby');
    expect(at(0, 'prep')).toBe('block1');
    expect(at(1)).toBe('block1');
    expect(at(9)).toBe('block1');
    expect(at(10)).toBe('boss10');
    expect(at(11)).toBe('block2');
    expect(at(30)).toBe('boss30');
    expect(at(35)).toBe('block4');
    expect(at(50)).toBe('boss50');
    expect(at(59)).toBe('block6');
    expect(at(60)).toBe('final');
    expect(at(80, 'won')).toBe('');
    expect(at(23, 'lost')).toBe('');
  });

  it('late game: 몽고군 61-69, 징기스칸 70, 병마용 71-79, 진시황 80; after a boss round the next list', () => {
    expect(at(60, 'prep')).toBe('mongol'); // 추악 beaten, waiting for 61
    expect(at(61)).toBe('mongol');
    expect(at(69)).toBe('mongol');
    expect(at(70)).toBe('genghis');
    expect(at(70, 'prep')).toBe('terracotta');
    expect(at(71)).toBe('terracotta');
    expect(at(79)).toBe('terracotta');
    expect(at(80)).toBe('qinshihuang');
    expect(upcoming(st(60), false)).toBe('mongol');
    expect(upcoming(st(68), false)).toBe('genghis');
    expect(upcoming(st(70), false)).toBe('terracotta');
    expect(upcoming(st(78), false)).toBe('qinshihuang');
    expect(upcoming(st(80), false)).toBe('wukong'); // 진시황 beaten: the 제천대성 rounds (81-89) come next (first fetched now)
    expect(upcoming(st(90), false)).toBe('shanhai'); // 손오공 beaten: 91-99 (산해경)
    expect(upcoming(st(100), false)).toBe('shanhai'); // 치우천왕 beaten: 101-109 (백귀야행, on the 산해경 list for now)
    expect(upcoming(st(110), false)).toBe('final_win'); // the last round: the clear music is fetched ahead
  });

  it('제천대성: 81-89 the wukong list, 90 손오공 (wukong_boss); fetched ahead only from round 80 / 88', () => {
    expect(at(81)).toBe('wukong');
    expect(at(89)).toBe('wukong');
    expect(at(80, 'prep')).toBe('wukong'); // 진시황 beaten, waiting for 81
    expect(at(90)).toBe('wukong_boss');
    expect(upcoming(st(88), false)).toBe('wukong_boss');
    for (let r = 1; r < 80; r++) {
      expect(at(r)).not.toMatch(/^wukong/);
      expect(upcoming(st(r), false)).not.toMatch(/^wukong/);
    }
    const lists = meta.playlists as Record<string, string[]>;
    expect(lists.wukong.length).toBe(6);
    expect(lists.shanhai.length).toBe(5);
    expect(lists.chiyou.length).toBe(7);
    expect(lists.wukong_boss.length).toBe(6);
  });

  it('산해경 91-99 (shanhai), 치우천왕 100 (chiyou); their pools fetched whole only in 85-89 / 95-99', () => {
    expect(at(91)).toBe('shanhai');
    expect(at(99)).toBe('shanhai');
    expect(at(90, 'prep')).toBe('shanhai');
    expect(at(100)).toBe('chiyou');
    expect(upcoming(st(98), false)).toBe('chiyou');
    for (let r = 1; r <= 100; r++) {
      const p = poolAhead(st(r), false);
      expect(p).toBe(r >= 85 && r <= 89 ? 'shanhai' : r >= 95 && r <= 99 ? 'chiyou' : '');
      if (r < 85) expect(upcoming(st(r), false)).not.toMatch(/shanhai|chiyou/);
    }
    expect(poolAhead(st(87), true)).toBe('');
    expect(poolAhead(st(87, 'lost'), false)).toBe('');
  });

  it('the start-screen player lists every track of the game, each in one category', async () => {
    const { MUSIC_CATEGORIES } = await import('../src/game/musicplan');
    const lists = meta.playlists as Record<string, string[]>;
    const used = MUSIC_CATEGORIES.flatMap((c) => c.lists);
    expect(new Set(used)).toEqual(new Set(Object.keys(lists)));
    expect(MUSIC_CATEGORIES[0].key).toBe('lobby');
  });

  it('fetch ahead: the boss in the last two rounds of a block, the next block during a boss round', () => {
    expect(upcoming(st(7), false)).toBe('');
    expect(upcoming(st(8), false)).toBe('boss10');
    expect(upcoming(st(19), false)).toBe('boss20');
    expect(upcoming(st(10), false)).toBe('block2');
    expect(upcoming(st(58), false)).toBe('final');
  });

  it('every playlist the plan names exists, and no playlist lists a song twice', () => {
    const names = ['lobby', 'block1', 'block2', 'block3', 'block4', 'block5', 'block6', 'boss10', 'boss20', 'boss30', 'boss40', 'boss50', 'final', 'mongol', 'genghis', 'terracotta', 'qinshihuang', 'wukong', 'wukong_boss', 'victory', 'defeat', 'final_win'];
    const lists = meta.playlists as Record<string, string[]>;
    for (const n of names) {
      expect(lists[n]?.length, n).toBeGreaterThan(0);
      expect(new Set(lists[n]).size, n).toBe(lists[n].length);
      for (const id of lists[n]) expect((meta.tracks as Record<string, unknown>)[id], id).toBeTruthy();
    }
    const all = Object.values(lists).flat();
    expect(new Set(all).size).toBe(all.length); // each song in one playlist only
  });
});
