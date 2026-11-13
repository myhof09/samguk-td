// Boss generals by round (names only; boss stats are in balance.ts). Shared by the renderer and the records.

export const BOSS_NAME: Record<number, string> = { 10: '장각', 20: '화웅', 30: '동탁', 40: '원소', 50: '맹획', 60: '추악', 70: '징기스칸', 80: '진시황', 90: '손오공', 100: '치우천왕', 110: '염라대왕' };
export const BOSS_ROUNDS = Object.keys(BOSS_NAME).map(Number);
