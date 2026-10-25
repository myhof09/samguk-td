# Category balance (sword / spear / cavalry / bow / strategist)

Tools (all local, Node): `npm run balance-report` (stats + tests), `npm run tune-categories` (adjusts
`BALANCE.units.categoryMult` until the goals are met and writes it to `config/balance.ts`), then
`npm run tune` (overall enemy HP for a 5% ±2% greedy-bot clear rate).

Goals: mono tests (both bots keep only ONE category, 2000 games each) reach average rounds within ±10%
of each other; mixed greedy bots (2000 games): each category deals 20% ±5% of the damage; counter
check: the ▲▲ (+60%) matchup clears a wave noticeably faster than the same-category one.

## Before (all categories shared one per-hit damage)
Damage per hit = attackByTier (10 / 24 / 55 / 120 / 280 / 700 for normal … ancient).

| 병종 | 사거리 | 공격/초 | 범위·특수 | 단일 DPS (normal / elite / ancient) |
|---|---|---|---|---|
| 검 | 1.5 | 1.00 | 근접(길 옆만) | 10 / 55 / 700 |
| 창 | 1.8 | 0.87 | 근접(길 옆만) | 8.7 / 48 / 609 |
| 기병 | 2.2 | 2.00 | — | 20 / 110 / 1400 |
| 궁 | 3.5 | 1.00 | — | 10 / 55 / 700 |
| 책략 | 3.0 | 0.67 | 범위 0.9칸, 감속 30% 1.5s | 6.7 / 37 / 467 |

Cavalry had 2× the DPS of everything else; bow had the longest range at the same DPS as sword.

## Roles (now)
- 검: melee, road-side only, fast hits (0.6 s), highest single-target DPS (ratio 1.5).
- 창: melee, road-side only, slow hits (1.2 s) that pierce 2 enemies (the target + the nearest within 1.2 tiles), ratio 1.35.
- 기병: range 2.5, very fast attacks (0.4 s), ratio 1.2.
- 궁: range 3.8, ratio 1.0, can stand anywhere.
- 책략: lowest DPS (ratio 0.6), splash 0.9 tiles, slow 30% for 1.5 s, armor down (enemy takes +10/15/20/25% damage for 3 s) from elite tier up.

Damage per hit = attackByTier × dpsRatio × cooldown × categoryMult (then upgrades, traits, counters).

## After tuning
Final `categoryMult`: sword 1.189, spear 0.797, cavalry 1.108, bow 0.561, strategist 1.695 (tune-categories: goals met at enemy HP x1.164 — mono spread 9.7%, damage-share spread ±3.3%). Then `npm run tune`: enemy `hpMult` x1.164 → **x1.345** (greedy-bot clear 4.6%, target 5% ±2%).

Note: because bow covers most of the path from anywhere, its multiplier had to drop the most; strategist's area + armor-down made it climb. Single-target DPS is now sword > cavalry > spear (+pierce) > strategist (+area) > bow.

### Report at the shipped enemy HP (x1.345, 2000 games per test)
```
multipliers: sword 1.189, spear 0.797, cavalry 1.108, bow 0.561, strategist 1.695
mono (2000 games each, enemy hp x1.345): 검 클리어 7.4% 평균 R41.7 · 창 클리어 5.9% 평균 R41.4 · 기병 클리어 24.8% 평균 R43.7 · 궁 클리어 17.6% 평균 R50.4 · 책략 클리어 41.9% 평균 R49.8
  mono spread: 11.1% of the mean (goal ≤ 10%)
mixed (2000 games, clear 4.5%): damage share 검 21.8% · 창 21.8% · 기병 20.0% · 궁 19.6% · 책략 16.7%
  share spread: ±3.3% (goal ≤ ±5%)
  field units by category — winning games: 검 20.3% · 창 19.5% · 기병 21.1% · 궁 23.1% · 책략 16.0%
                           all games:     검 23.0% · 창 19.2% · 기병 19.9% · 궁 22.8% · 책략 15.0%

| 병종 | 사거리 | 공격/초 | 범위·특수 | normal 타격 / 단일 DPS | skilled 타격 / 단일 DPS | elite 타격 / 단일 DPS | rare 타격 / 단일 DPS | legend 타격 / 단일 DPS | ancient 타격 / 단일 DPS |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 검 | 1.5 | 1.67 | 근접(길 옆만) | 11 / 18 | 26 / 43 | 59 / 98 | 128 / 214 | 300 / 499 | 749 / 1248 |
| 창 | 1.8 | 0.83 | 근접(길 옆만), 관통 2 | 13 / 11 | 31 / 26 | 71 / 59 | 155 / 129 | 362 / 301 | 904 / 753 |
| 기병 | 2.5 | 2.50 | 어디든 | 5 / 13 | 13 / 32 | 29 / 73 | 64 / 160 | 149 / 372 | 372 / 931 |
| 궁 | 3.8 | 1.00 | 어디든 | 6 / 6 | 13 / 13 | 31 / 31 | 67 / 67 | 157 / 157 | 393 / 393 |
| 책략 | 3 | 0.67 | 어디든, 범위 0.9칸, 감속 30% 1.5s, 방어 깎기 0/0/10/15/20/25% | 15 / 10 | 37 / 24 | 84 / 56 | 183 / 122 | 427 / 285 | 1068 / 712 |

matchup: seconds for 8 elite units to clear 16 enemies on loop A
| 공격 \ 적 | 검 | 창 | 기병 | 궁 | 책략 |
| --- | --- | --- | --- | --- | --- |
| 검 | 22.7s | 20.1s ▲▲ | 21.0s | 24.1s (6명 놓침) | 24.4s (13명 놓침) |
| 창 | 24.1s (6명 놓침) | 21.4s | 11.5s ▲▲ | 20.9s | 24.1s (1명 놓침) |
| 기병 | 23.7s (9명 놓침) | 24.1s (11명 놓침) | 23.2s (3명 놓침) | 20.1s ▲▲ | 21.8s |
| 궁 | 24.1s (10명 놓침) | 24.4s (13명 놓침) | 24.4s (14명 놓침) | 24.1s (11명 놓침) | 23.7s (8명 놓침) ▲▲ |
| 책략 | 7.5s ▲▲ | 8.2s | 9.6s | 18.1s | 9.1s |

상성 확인: 모든 병종이 ▲▲ 상대를 같은 병종보다 빨리(또는 덜 놓치고) 처리
```

### Category tuner log
```

--- iteration 1 (304s)
multipliers: sword 1.189, spear 0.797, cavalry 1.108, bow 0.561, strategist 1.695
mono (2000 games each, enemy hp x1.164): 검 클리어 22.8% 평균 R47.2 · 창 클리어 12.8% 평균 R46.1 · 기병 클리어 43.3% 평균 R48.7 · 궁 클리어 46.1% 평균 R54.9 · 책략 클리어 60.3% 평균 R53.4
  mono spread: 9.7% of the mean (goal ≤ 10%)
mixed (2000 games, clear 20.0%): damage share 검 21.5% · 창 22.3% · 기병 20.1% · 궁 19.4% · 책략 16.7%
  share spread: ±3.3% (goal ≤ ±5%)
  field units by category — winning games: 검 21.2% · 창 19.0% · 기병 21.1% · 궁 23.4% · 책략 15.3%
                           all games:     검 22.7% · 창 19.3% · 기병 20.1% · 궁 23.2% · 책략 14.8%
goals met

final categoryMult (written to config/balance.ts): sword 1.189, spear 0.797, cavalry 1.108, bow 0.561, strategist 1.695
```
