// 증강 개인: a few generals' own bow shots (the user's Pixabay sounds, art/audio/build_aug_sfx.py BOW) in the audio
// sprite - only those generals, each clip just the shot (0.2-0.6 s); every other general keeps base + accent.
import { expect, it } from 'vitest';
import { AUG_GENERALS } from '../config/augment';
import index from '../src/assets/audio/augsfx.json';

it('bow shot clips: 6 generals only, each 0.2-0.6 s', () => {
  const idx = index as unknown as Record<string, [number, number]>;
  const bow = Object.entries(idx).filter(([k]) => k.startsWith('bow_'));
  const gens = [...new Set(bow.map(([k]) => AUG_GENERALS[Number(k.split('_')[1])]?.name))].sort();
  expect(gens).toEqual(['로빈 후드', '아라시', '아탈란테', '이성계', '주유', '하후연'].sort());
  for (const [k, [, d]] of bow) expect(d, k).toBeGreaterThanOrEqual(0.2), expect(d, k).toBeLessThanOrEqual(0.6);
  expect(bow.filter(([k]) => k.startsWith(`bow_${AUG_GENERALS.findIndex((g) => g.name === '로빈 후드')}_`)).length).toBe(3); // (variations)
});
