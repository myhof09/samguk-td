// 무한도전 (2026-11-19, rule v4): round 110 cleared (완전 정복, the records as before) and the game goes on. From round 111
// every round is one of rounds 1-110 at random (its enemies, faction, kinds; a boss round's number brings one of the
// boss rounds 10, 20 ... 110), every enemy at round 110's HP x hpStep^(round - 110): x1.1 a round, compounding. The game
// ends when the castle falls (or at round max). Every mode. Old logs (lv < 4) end at 110 (s.ir unset).
export const INF = {
  max: 999, // the last round there can be
  hpStep: 1.1, // enemy HP per round past 110 (compounding)
} as const;
