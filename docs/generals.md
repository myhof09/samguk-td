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

| id | General | Cat | Skill | Effect (what you see) |
|---|---|---|---|---|
| caocao | 조조 | sword | 간웅의 호령 (active 12s): all allied units in his zone +30% attack speed for 5s | a black-and-gold dragon war banner unfurls above him, golden ripple rings spread across the zone |
| guanyu | 관우 | spear | 청룡언월도 (proc every 3rd hit): crescent sweep hits all enemies in a cone, x2.5 damage | a green crescent slash shaped like a flying dragon, green sparks |
| lubu | 여포 | cavalry | 천하무쌍 (passive + active 10s): normal hits strike 3 targets; active = charge along the road dealing heavy damage | red horse afterimages along the charge line, crimson shockwave on impact |
| zhouyu | 주유 | bow | 적벽 화공 (active 15s): volley of fire arrows on a road segment, burning ground for 4s | arc of flaming arrows, the road catches fire (flame tiles) |
| zhugeliang | 제갈량 | strategist | 팔진도 (active 14s): freezes all enemies in a large area for 2.5s | a glowing blue octagonal bagua diagram on the ground, rotating, enemies tinted blue |

## Legend (gold ring)

| id | General | Cat | Skill | Effect |
|---|---|---|---|---|
| liubei | 유비 | sword | 인덕 (passive): adjacent allies +20% damage | soft gold-green aura with drifting peach-blossom petals around him and buffed allies |
| zhangliao | 장료 | sword | 소요진 돌격 (passive): first 5s of each round damage x2 and hits slow enemies | storm of blue slashes, faint phantom horsemen silhouettes |
| zhangfei | 장비 | spear | 장판교 일갈 (active 12s): roar stuns enemies in range for 1.5s | expanding dark shockwave rings, screen shake, dust |
| sunce | 손책 | bow | 소패왕 (proc 25%): critical arrow x3 | golden-red arrow trail and a burst on impact |
| zhaoyun | 조운 | cavalry | 단기돌파 (passive): attacks pierce through all enemies in a line | silver spear dash line with white light streak |
| machao | 마초 | cavalry | 서량 철기 (passive): +50% damage to elite, legend and boss enemies | a roaring lion-head phantom on each hit |
| simayi | 사마의 | strategist | 응시낭고 (active 10s): marks enemies in area; marked take +25% damage from everyone for 6s | purple wolf-eye glyph floating above marked enemies |
| luxun | 육손 | strategist | 이릉 화계 (proc): burning spreads to nearby enemies (chain up to 4) | fire jumping between enemies like a chain |

## Rare (purple ring)

| id | General | Cat | Skill | Effect |
|---|---|---|---|---|
| xiahoudun | 하후돈 | sword | 발시담목 (passive): enemies below 15% HP are executed | big red X slash |
| xuchu | 허저 | sword | 호치 (passive): slow but huge single hits, small knockback | heavy ground crack under the target |
| weiyan | 위연 | sword | 자오곡 기습 (passive): targets the highest-HP enemy, +30% vs rare and above | dark red diagonal slash with smoke |
| ganning | 감녕 | sword | 금범적 (proc 15%): stun 0.5s | golden bell ripple ring |
| dianwei | 전위 | spear | 쌍극 (passive): every attack hits twice | two crossing halberd slashes (X), orange |
| zhanghe | 장합 | spear | 교병 (passive): +8% damage per consecutive hit on the same target (max 5) | stacking green spear marks on the target |
| xuhuang | 서황 | spear | 장구직입 (proc): armor break, target takes +15% damage for 4s | axe crack with flying shards |
| xiahouyuan | 하후연 | bow | 신속 (passive): very fast attack speed | rapid thin blue arrow streaks |
| huangzhong | 황충 | bow | 백보천양 (proc 30%): long-range sniper crit x3 | golden piercing arrow with a bright flash |
| taishici | 태사자 | bow | 신궁 (passive): each arrow splits to 2 extra targets | arrow splitting into three |
| yanliang | 안량 | cavalry | 하북 맹장 (passive): first hit on each enemy x2 | orange dust burst |
| gongsunzan | 공손찬 | cavalry | 백마의종 (active 15s): phantom white horsemen gallop along the road, damaging enemies | white horse silhouettes galloping in a line |
| sunjian | 손견 | cavalry | 강동의 호랑이 (passive): each kill gives +1 coin to the team | tiger claw marks + a small coin pop |
| lumeng | 여몽 | strategist | 괄목상대 (passive): +2% damage per round survived (max +60%) | a glowing book page that brightens each round |
| lusu | 노숙 | strategist | 군량 지원 (passive): at round end the team gets bonus coins | grain sacks and a coin shower |
| guojia | 곽가 | strategist | 십승십패 (aura): enemies in range move 15% slower; next wave preview shows exact enemy counts | ghostly green wind swirling from a folding fan |

## Soldiers (basic attacks, by category)
sword = short orange slash arc; spear = green thrust line; cavalry = red dash streak; bow = blue arrow; strategist = small purple magic burst. Higher tiers use the same effect, larger and brighter.

## Effect quality rules
- Every effect readable at game zoom, max ~0.8 s, never hides enemies for long.
- Cap simultaneous effects; a "효과 줄이기" setting halves particles and disables screen shake.
- Effects are client-only visuals; the sim decides damage. No network messages for effects.
