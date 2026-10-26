# Generals: traits, skills and VFX (v1)

Every general has ONE unique skill and a UNIQUE visual effect. No two generals share an effect.
Skill types: passive (always on), proc (chance / every Nth hit), active (auto-cast on cooldown).
Numbers are starting values; balance them later in config/balance.ts.

VFX rule: each skill gets 1-3 effect illustrations made with FLUX (512x512, black background, "2D game skill effect, glowing, no text, no character"), background removed by luminance (black -> transparent), used with additive blending and animated in code (scale, rotate, fade, move) plus particles. Keep the colors of each general's effect distinct.

## Boss resistance (applies to ALL current and future skills and effects)

- Bosses take only **30%** of any stop / freeze / stun / slow — both the duration and the strength (`BALANCE.boss.controlFactor = 0.3`). In the sim every control effect must go through `applyControl()`; it applies the factor and emits a `resist` event, shown as a small "보스 저항" text.
- Bosses are **immune to execute** effects (instant kill below an HP threshold, "처형"): check `canExecute(enemy)` first.
- Examples: 제갈량's 팔진도 freezes a boss for 0.75 s instead of 2.5 s; 장비's roar stuns a boss for 0.45 s; slows on a boss are 30% as strong and last 30% as long.

## Ancient (purple-red ring)

| id | General | Cat | Skill | 설명 (툴팁) | Effect (what you see) |
|---|---|---|---|---|---|
| caocao | 조조 | sword | 간웅의 호령 (active 12s): all allied units in his zone +30% attack speed for 5s | 간웅의 호령 (12초마다): 같은 구역의 아군 전원 공격 속도 +30%, 5초 | a black-and-gold dragon war banner unfurls above him, golden ripple rings spread across the zone |
| guanyu | 관우 | spear | 청룡언월도 (proc every 3rd hit): crescent sweep hits all enemies in a cone, x2.5 damage | 청룡언월도 (3번째 공격마다): 앞쪽 부채꼴 범위의 적 전부에게 2.5배 피해 | a green crescent slash shaped like a flying dragon, green sparks |
| lubu | 여포 | cavalry | 천하무쌍 (passive + active 10s): normal hits strike 3 targets; active = charge along the road dealing heavy damage | 천하무쌍 (상시 + 10초마다): 일반 공격이 적 3명을 동시에 공격, 발동 시 길을 따라 돌진해 큰 피해 | red horse afterimages along the charge line, crimson shockwave on impact |
| zhouyu | 주유 | bow | 적벽 화공 (active 15s): volley of fire arrows on a road segment, burning ground for 4s | 적벽 화공 (15초마다): 길 한 구간에 불화살 일제 사격, 4초 동안 불타는 땅 | arc of flaming arrows, the road catches fire (flame tiles) |
| zhugeliang | 제갈량 | strategist | 팔진도 (active 14s): freezes all enemies in a large area for 2.5s | 팔진도 (14초마다): 넓은 범위의 적 전부를 2.5초 동안 얼림 | a glowing blue octagonal bagua diagram on the ground, rotating, enemies tinted blue |

## Legend (gold ring)

| id | General | Cat | Skill | 설명 (툴팁) | Effect |
|---|---|---|---|---|---|
| liubei | 유비 | sword | 인덕 (passive): adjacent allies +20% damage | 인덕 (상시): 주변 아군 피해량 +20% | soft gold-green aura with drifting peach-blossom petals around him and buffed allies |
| zhangliao | 장료 | sword | 소요진 돌격 (passive): first 5s of each round damage x2 and hits slow enemies | 소요진 돌격 (상시): 라운드 시작 후 5초 동안 피해 2배, 공격한 적을 느리게 함 | storm of blue slashes, faint phantom horsemen silhouettes |
| zhangfei | 장비 | spear | 장판교 일갈 (active 12s): roar stuns enemies in range for 1.5s | 장판교 일갈 (12초마다): 범위 안의 적을 1.5초 기절 | expanding dark shockwave rings, screen shake, dust |
| sunce | 손책 | bow | 소패왕 (proc 25%): critical arrow x3 | 소패왕 (25% 확률): 치명타 화살, 3배 피해 | golden-red arrow trail and a burst on impact |
| zhaoyun | 조운 | cavalry | 단기돌파 (passive): attacks pierce through all enemies in a line | 단기돌파 (상시): 공격이 일직선의 적 전부를 관통 | silver spear dash line with white light streak |
| machao | 마초 | cavalry | 서량 철기 (passive): +50% damage to elite, legend and boss enemies | 서량 철기 (상시): 정예·전설·보스 적에게 피해 +50% | a roaring lion-head phantom on each hit |
| simayi | 사마의 | strategist | 응시낭고 (active 10s): marks enemies in area; marked take +25% damage from everyone for 6s | 응시낭고 (10초마다): 범위의 적에게 표식, 표식 대상은 6초 동안 모든 피해 +25% | purple wolf-eye glyph floating above marked enemies |
| luxun | 육손 | strategist | 이릉 화계 (proc): burning spreads to nearby enemies (chain up to 4) | 이릉 화계 (확률 발동): 화상이 주변 적에게 옮겨 붙음 (최대 4명 연쇄) | fire jumping between enemies like a chain |

## Rare (purple ring)

| id | General | Cat | Skill | 설명 (툴팁) | Effect |
|---|---|---|---|---|---|
| xiahoudun | 하후돈 | sword | 발시담목 (passive): enemies below 15% HP are executed | 발시담목 (상시): 체력 15% 미만의 적을 즉시 처치 | big red X slash |
| xuchu | 허저 | sword | 호치 (passive): slow but huge single hits, small knockback | 호치 (상시): 공격은 느리지만 한 방이 매우 강하고, 적을 조금 밀쳐냄 | heavy ground crack under the target |
| weiyan | 위연 | sword | 자오곡 기습 (passive): targets the highest-HP enemy, +30% vs rare and above | 자오곡 기습 (상시): 체력이 가장 많은 적을 노림, 희귀 이상 적에게 피해 +30% | dark red diagonal slash with smoke |
| ganning | 감녕 | sword | 금범적 (proc 15%): stun 0.5s | 금범적 (15% 확률): 적을 0.5초 기절 | golden bell ripple ring |
| dianwei | 전위 | spear | 쌍극 (passive): every attack hits twice | 쌍극 (상시): 모든 공격이 2번 적중 | two crossing halberd slashes (X), orange |
| zhanghe | 장합 | spear | 교병 (passive): +8% damage per consecutive hit on the same target (max 5) | 교병 (상시): 같은 적을 연속 공격할 때마다 피해 +8% (최대 5번) | stacking green spear marks on the target |
| xuhuang | 서황 | spear | 장구직입 (proc): armor break, target takes +15% damage for 4s | 장구직입 (확률 발동): 방어 파괴, 대상이 4초 동안 받는 피해 +15% | axe crack with flying shards |
| xiahouyuan | 하후연 | bow | 신속 (passive): very fast attack speed | 신속 (상시): 매우 빠른 공격 속도 | rapid thin blue arrow streaks |
| huangzhong | 황충 | bow | 백보천양 (proc 30%): long-range sniper crit x3 | 백보천양 (30% 확률): 먼 거리 저격 치명타, 3배 피해 | golden piercing arrow with a bright flash |
| taishici | 태사자 | bow | 신궁 (passive): each arrow splits to 2 extra targets | 신궁 (상시): 화살이 갈라져 적 2명을 추가로 맞힘 | arrow splitting into three |
| yanliang | 안량 | cavalry | 하북 맹장 (passive): first hit on each enemy x2 | 하북 맹장 (상시): 각 적에게 주는 첫 공격 피해 2배 | orange dust burst |
| gongsunzan | 공손찬 | cavalry | 백마의종 (active 15s): phantom white horsemen gallop along the road, damaging enemies | 백마의종 (15초마다): 백마 기병 환영이 길을 따라 달려 적에게 피해 | white horse silhouettes galloping in a line |
| sunjian | 손견 | cavalry | 강동의 호랑이 (passive): each kill gives +1 coin to the team | 강동의 호랑이 (상시): 적을 처치할 때마다 팀 코인 +1 | tiger claw marks + a small coin pop |
| lumeng | 여몽 | strategist | 괄목상대 (passive): +2% damage per round survived (max +60%) | 괄목상대 (상시): 살아남은 라운드마다 피해 +2% (최대 +60%) | a glowing book page that brightens each round |
| lusu | 노숙 | strategist | 군량 지원 (passive): at round end the team gets bonus coins | 군량 지원 (상시): 라운드가 끝날 때 팀에 보너스 코인 | grain sacks and a coin shower |
| guojia | 곽가 | strategist | 십승십패 (aura): enemies in range move 15% slower; next wave preview shows exact enemy counts | 십승십패 (오라): 범위 안 적의 이동 속도 -15%, 다음 웨이브의 정확한 적 수를 미리 보여 줌 | ghostly green wind swirling from a folding fan |

## Soldiers (basic attacks, by category)
sword = short orange slash arc; spear = green thrust line; cavalry = red dash streak; bow = blue arrow; strategist = small purple magic burst. Higher tiers use the same effect, larger and brighter.

## Effect quality rules
- Every effect readable at game zoom, max ~0.8 s, never hides enemies for long.
- Cap simultaneous effects; a "효과 줄이기" setting halves particles and disables screen shake.
- Effects are client-only visuals; the sim decides damage. No network messages for effects.

## Implementation notes (sim, v1)
- All 29 skills live in `src/sim/sim.ts` (combat section); numbers in `BALANCE.skills` (config/balance.ts), not tuned yet.
- Deterministic: integer ticks, the seeded RNG for every proc (one roll per attack, fixed order), fixed target order (nearest, then spawn order), no trigonometry (cones / lines use dot and cross products). Full-game check: `npx tsx scripts/hashgame.ts 12345` (Node) and the "결정성 검사" button on `?sandbox=1` (browser) give the same hash.
- Control: stun / freeze use their own timer (`stunTicks`); a boss gets 30% of the duration (still a full stop) and 30% of slows (strength and duration), plus a "보스 저항" event. 허저's knockback counts as control (boss 30%). Execute (하후돈) never hits a boss.
- Zone rule: every skill uses only enemies in the caster's area (own loop, or the corridor for center units); the bridge is never targeted. 조조's 호령 buffs allies of his own kind of cell (zone or center).
- Not in the doc, chosen as starting values: 장료 slow 30% for 1.5 s; 육손 25% chance, burn 3 s at 40% attack/s, jumps up to 1.5 tiles; 허저 cooldown x2, damage x2.5, knockback 0.3 tiles; 서황 25% chance; 하후연 +80% attack speed; 황충 +1.5 range; 태사자 split arrows 60% damage; 공손찬 x3 damage within 4 tiles; 노숙 +4 coins per round; 여포 charge x4 within 3.5 tiles; 주유 volley x1.5 at 3 points 1 tile apart, burning ground 50% attack/s; 관우 cone 90 degrees, range +0.5; 사마의 mark radius 1.8; 제갈량 freeze radius 2.5.
- 곽가: the next wave is built one round ahead (`nextWave`), so the preview shows the real composition; it appears in his team's panel while he is on the field.
- 여몽 counts rounds since the unit was drawn or last merged (`born`).
