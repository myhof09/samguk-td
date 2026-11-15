# Generals: traits, skills and VFX (v1)

Every general has ONE unique skill and a UNIQUE visual effect. No two generals share an effect.
Skill types: passive (always on), proc (chance / every Nth hit), active (auto-cast on cooldown).
Skill numbers and both skill columns are generated from config/balance.ts + config/generalText.ts (`npx tsx scripts/gen-generals-doc.ts`); edit those, not the tables.

VFX rule: each skill gets 1-3 effect illustrations made with FLUX (512x512, black background, "2D game skill effect, glowing, no text, no character"), background removed by luminance (black -> transparent), used with additive blending and animated in code (scale, rotate, fade, move) plus particles. Keep the colors of each general's effect distinct.

## Boss resistance (applies to ALL current and future skills and effects)

<!-- generated: boss -->
- Bosses take only **30%** of any stop / freeze / stun / slow — both the duration and the strength (`BALANCE.boss.controlFactor = 0.3`). In the sim every control effect must go through `applyControl()`; it applies the factor and emits a `resist` event, shown as a small "보스 저항" text.
- Bosses are **immune to execute** effects (instant kill below an HP threshold, "처형"): check `canExecute(enemy)` first.
- Counters are **2x as strong** against a boss: the counter bonus or penalty of `BALANCE.counter` is multiplied by 2 (+60% -> +120%, -40% -> -80%), never below 10% damage (`BALANCE.boss.counterScale`, `counterFloor`).
- Examples: 제갈량's 팔진도 freezes a boss for 0.75 s instead of 2.5 s; 장비's roar stuns a boss for 0.45 s; slows on a boss are 30% as strong and last 30% as long.
<!-- /generated -->

<!-- generated: tables -->
## Ancient (purple-red ring)

| id | General | Cat | Skill | 설명 (툴팁) | Effect (what you see) |
|---|---|---|---|---|---|
| caocao | 조조 | sword | 간웅의 호령 (active 12s): all allied units in his zone +37% attack speed for 5s | 간웅의 호령 (12초마다): 같은 구역의 아군 전원 공격 속도 +37%, 5초 | a black-and-gold dragon war banner unfurls above him, golden ripple rings spread across the zone |
| guanyu | 관우 | spear | 청룡언월도 (proc: every 3 hits): crescent sweep hits all enemies in a cone (range +0.5), x1.6 damage | 청룡언월도 (3번째 공격마다): 앞쪽 부채꼴 범위의 적 전부에게 1.6배 피해 | a green crescent slash shaped like a flying dragon, green sparks |
| lubu | 여포 | cavalry | 천하무쌍 (passive + active 10s): normal hits strike 3 targets; active = charge along the road (3.5 tiles) for x6 damage | 천하무쌍 (상시 + 10초마다): 일반 공격이 적 3명을 동시에 공격, 발동 시 길을 따라 돌진해 6배 피해 | red horse afterimages along the charge line, crimson shockwave on impact |
| xiangyu | 항우 | spear | 역발산기개세 (passive): every hit sweeps ALL enemies in his range in a 90-degree cone; 파부침주 (passive): the lower the castle HP, the harder he hits (up to +40% at 0) | 역발산기개세 (상시): 공격마다 사거리 안 앞쪽 부채꼴의 적 전부를 벱니다 · 파부침주 (상시): 성 체력이 낮을수록 피해 증가 (성이 비면 +40%) | a wide crescent sweep of steel and red wind in front of him on every hit |
| zhouyu | 주유 | bow | 적벽 화공 (active 15s): 3 volleys of fire arrows along the road (x2.3 damage), burning ground for 4s (50% of his attack per second) | 적벽 화공 (15초마다): 길 한 구간에 불화살 일제 사격 (2.3배 피해), 4초 동안 불타는 땅 | arc of flaming arrows, the road catches fire (flame tiles) |
| zhugeliang | 제갈량 | strategist | 팔진도 (active 12s): freezes all enemies in a large area (radius 2.5) for 2.5s | 팔진도 (12초마다): 넓은 범위의 적 전부를 2.5초 동안 얼림 | a glowing blue octagonal bagua diagram on the ground, rotating, enemies tinted blue |
| yisunsin | 이순신 | bow | 천자총통 · 거북선 돌격 (active 4s): an iron cannonball on the densest group in range (x2.1 damage, radius 0.9); every 3th shot the turtle ship also rams down the road (3 tiles, x3 damage, pushes enemies back 0.4 tiles) | 천자총통 · 거북선 돌격 (4초마다): 적이 가장 몰린 곳에 쇠 포탄 (2.1배 범위 피해), 3번째마다 거북선이 길을 따라 돌격해 3배 피해 + 뒤로 밀침 | a dark iron cannonball arcs from the ship and lands with a boom, smoke and dirt; the ship charge leaves a wake of spray and dust |
| nobunaga | 오다 노부나가 | bow | 철포 3단 사격 (active 6s): 8 strongest enemies in range each take: piercing line 6 tiles x1.48 | 철포 3단 사격 (6초마다): 사거리 안 가장 강한 적 8명에게 각각: 일직선 6칸 관통 1.48배 피해 | three matchlock volleys in a row, white gun smoke and long tracer lines |
| kenshin | 우에스기 겐신 | sword | 비사문천의 낙뢰 (active 8s): 3 strikes on the strongest enemies in range, each: chain 2 jumps x1.32 | 비사문천의 낙뢰 (8초마다): 사거리 안 가장 강한 적 3명에게 각각 낙뢰: 2번 튀는 연쇄 1.32배 피해 | three bolts from the sky, each jumping on to two more enemies |
| dengai | 등애 | spear | 음평 강하 (active 9s): marks a circle (radius 1.4); 1s later 4 barrages of x0.6 | 음평 강하 (9초마다): 반경 1.4칸을 표시하고 1초 뒤 4연속 화살비 (매번 0.6배) | a marked circle on the road, then soldiers drop from the cliffs in waves |
| lukang | 육항 | bow | 서릉 방진 (active 8s): 3 strikes on the strongest enemies in range, each: blast radius 1 x0.6, slow 25% 1.5s | 서릉 방진 (8초마다): 사거리 안 가장 강한 적 3명에게 각각 낙뢰: 반경 1칸 0.6배 범위 피해, 25% 감속 1.5초 | three heavy crossbow bolts from the walls, each bursting in a ring |
| gwanggaeto | 광개토대왕 | cavalry | 개마무사 돌격 (active 7s): piercing line 5 tiles x3.43, knockback 0.4, +15% damage taken 3s on the densest group in range | 개마무사 돌격 (7초마다): 일직선 5칸 관통 3.43배 피해, 0.4칸 밀어냄, 받는 피해 증가 +15% (3초) | armored horsemen thunder down the road, a wide golden streak |

## Legend (gold ring)

| id | General | Cat | Skill | 설명 (툴팁) | Effect (what you see) |
|---|---|---|---|---|---|
| liubei | 유비 | sword | 인덕 (passive): adjacent allies +15% damage | 인덕 (상시): 주변 아군 피해량 +15% | soft gold-green aura with drifting peach-blossom petals around him and buffed allies |
| zhangliao | 장료 | sword | 소요진 돌격 (passive): first 5s of each round damage x1.5, hits slow enemies 30% for 1.5s | 소요진 돌격 (상시): 라운드 시작 후 5초 동안 피해 1.5배, 공격한 적을 느리게 함 | storm of blue slashes, faint phantom horsemen silhouettes |
| zhangfei | 장비 | spear | 장판교 일갈 (active 12s): roar stuns enemies in range for 1.5s | 장판교 일갈 (12초마다): 범위 안의 적을 1.5초 기절 | expanding dark shockwave rings, screen shake, dust |
| sunce | 손책 | bow | 소패왕 (proc 45%): critical arrow x3.5 (crit-chance bonuses add to this chance) | 소패왕 (45% 확률): 치명타 화살, 3.5배 피해 (치명타 확률 보너스도 이 확률에 더해짐) | golden-red arrow trail and a burst on impact |
| zhaoyun | 조운 | cavalry | 단기돌파 (passive): attacks pierce through all enemies within 0.45 tiles of the line | 단기돌파 (상시): 공격이 일직선의 적 전부를 관통 | silver spear dash line with white light streak |
| machao | 마초 | cavalry | 서량 철기 (passive): x9 damage to elite, legend and boss enemies | 서량 철기 (상시): 정예·전설·보스 적에게 피해 9배 | a roaring lion-head phantom on each hit |
| simayi | 사마의 | strategist | 응시낭고 (active 10s): marks enemies in area (radius 1.8); marked take +25% damage from everyone for 6s | 응시낭고 (10초마다): 범위의 적에게 표식, 표식 대상은 6초 동안 받는 피해 증가 +25% | purple wolf-eye glyph floating above marked enemies |
| luxun | 육손 | strategist | 이릉 화계 (proc 25%): sets the target burning (40% of his attack per second, 3s), spreading to nearby enemies (chain up to 4) | 이릉 화계 (25% 확률): 화상이 주변 적에게 옮겨 붙음 (최대 4명 연쇄) | fire jumping between enemies like a chain |
| jiangwei | 강유 | spear | 일기당천 (active 6s): a spear thrust along a line (3.5 tiles) for x8 damage, +20% damage taken for 3s | 일기당천 (6초마다): 창으로 한 줄(3.5칸)을 꿰뚫어 8배 피해, 3초 동안 받는 피해 증가 +20% | a long blue spear streak through the line, cracked armor marks |
| sunquan | 손권 | bow | 강동의 주인 (passive): every bow ally in his zone (him too) +15% damage; his own hits x1.7 | 강동의 주인 (상시): 같은 구역의 궁병·궁 장수 전원 피해 +15% (본인 포함), 본인 피해 1.7배 | purple-gold arrows |
| jiaxu | 가후 | strategist | 독계 (active 10s): a poison cloud on the thickest group (radius 1.8): they take +25% damage and lose 50% of his attack per second for 5s | 독계 (10초마다): 적이 가장 몰린 곳에 독안개 (반경 1.8): 5초 동안 받는 피해 증가 +25%, 초당 공격력의 50% 독 피해 | a sickly green cloud, skull wisps |
| yiseonggye | 이성계 | bow | 대우전 관통 (active 7s): piercing line 6 tiles x5, +15% damage taken 3s on the densest group in range | 대우전 관통 (7초마다): 일직선 6칸 관통 5배 피해, 받는 피해 증가 +15% (3초) | one huge arrow shot in a straight line through the whole road, a white streak |
| gwonyul | 권율 | sword | 행주 독전 (active 10s): blast radius 1.3 x1.5, zone allies attack speed +15% 4s on the densest group in range | 행주 독전 (10초마다): 반경 1.3칸 1.5배 범위 피해, 같은 구역 아군 공격 속도 +15% (4초) | a war-drum shockwave, allies glow with a faint red banner |
| gwakjaeu | 곽재우 | strategist | 홍의 기만 (active 11s): a decoy: enemies within 1.3 stop for 1.5s (bosses 30%) and take +15% damage for 4s | 홍의 기만 (11초마다): 미끼를 세움: 반경 1.3칸 적이 1.5초 멈춤 (보스는 30%) + 받는 피해 증가 +15% (4초) | a red-robed decoy appears on the road, enemies around it stop |
| shingen | 다케다 신겐 | cavalry | 풍림화산 (active 5s): each cast the next of four: 風 zone allies attack speed +15% 4s / 林 zone allies attack +15% 4s / 火 blast radius 1.2 x1.2, burn 3s / 山 slow 50% 1.5s | 풍림화산 (5초마다): 쏠 때마다 네 가지가 차례로: 風 같은 구역 아군 공격 속도 +15% (4초) / 林 같은 구역 아군 공격력 +15% (4초) / 火 반경 1.2칸 1.2배 범위 피해, 3초 화상 / 山 50% 감속 1.5초 | a banner of four colors: wind, forest, fire, mountain, one after the other |
| tadakatsu | 혼다 다다카쓰 | spear | 톤보키리 일섬 (active 7s): piercing line 3.5 tiles x4.5, execute below 10% (not bosses) on the densest group in range | 톤보키리 일섬 (7초마다): 일직선 3.5칸 관통 4.5배 피해, 체력 10% 이하 처치 (보스 제외) | one clean spear flash, a thin white line |
| yukimura | 사나다 유키무라 | spear | 십문자 돌파 (proc: every 4 hits): blast radius 1.3 x0.7, piercing line 4 tiles x1.3 on the densest group in range | 십문자 돌파 (4번째 공격마다): 반경 1.3칸 0.7배 범위 피해, 일직선 4칸 관통 1.3배 피해 | a cross-shaped thrust, red sparks |
| motonari | 모리 모토나리 | strategist | 삼시의 가르침 (active 9s): 3 strikes on the strongest enemies in range, each: 1 hit(s) x1.6, +12% damage taken 4s | 삼시의 가르침 (9초마다): 사거리 안 가장 강한 적 3명에게 각각 낙뢰: 1번 1.6배 타격, 받는 피해 증가 +12% (4초) | three arrows fly together and none breaks |
| ieyasu | 도쿠가와 이에야스 | strategist | 인내의 맹주 (active 12s): slow 25% 3s, zone allies attack +15% 6s on the densest group in range | 인내의 맹주 (12초마다): 25% 감속 3초, 같은 구역 아군 공격력 +15% (6초) | a gold fan banner, a heavy calm ring that slows the field |
| zhonghui | 종회 | sword | 검각 우회 (active 9s): 4 strongest enemies in range each take: 1 hit(s) x1.5 | 검각 우회 (9초마다): 사거리 안 가장 강한 적 4명에게 각각: 1번 1.5배 타격 | four sword strikes leap from enemy to enemy along the pass |
| caopi | 조비 | cavalry | 기사 연사 (proc: every 4 hits): 3 hit(s) x0.5, slow 20% 1.5s on the densest group in range | 기사 연사 (4번째 공격마다): 3번 0.5배 타격, 20% 감속 1.5초 | three quick arrows from horseback |
| yuejin | 악진 | cavalry | 선등 돌격 (active 7s): piercing line 4 tiles x2.5, knockback 0.4 on the densest group in range | 선등 돌격 (7초마다): 일직선 4칸 관통 2.5배 피해, 0.4칸 밀어냄 | a vanguard charge, dust and a short knockback |
| dingfeng | 정봉 | sword | 설중 단병 (proc: every 4 hits): 2 hit(s) x0.7, execute below 10% (not bosses) on the densest group in range | 설중 단병 (4번째 공격마다): 2번 0.7배 타격, 체력 10% 이하 처치 (보스 제외) | two short-blade slashes in a flurry of snow |
| xusheng | 서성 | spear | 의성 위장 (active 11s): a decoy: enemies within 1.3 stop for 1.5s (bosses 30%) and take +15% damage for 4s | 의성 위장 (11초마다): 미끼를 세움: 반경 1.3칸 적이 1.5초 멈춤 (보스는 30%) + 받는 피해 증가 +15% (4초) | a fake wall rises on the road, enemies stop in front of it |
| yuanshu | 원술 | sword | 옥새의 위세 (active 10s): blast radius 1.3 x1.2, zone allies attack +12% 4s on the densest group in range | 옥새의 위세 (10초마다): 반경 1.3칸 1.2배 범위 피해, 같은 구역 아군 공격력 +12% (4초) | the imperial seal glows gold, a ring of light over the field |
| diaochan | 초선 | sword | 폐월 (active 10s): smoke bomb (radius 1.1): stun 0.8s (bosses 30%), +20% damage taken 3s | 폐월 (10초마다): 연막탄 (반경 1.1칸): 0.8초 기절 (보스는 30%) + 받는 피해 증가 +20% (3초) | a veil of moonlit petals, the enemies inside stand still |
| liubiao | 유표 | cavalry | 단기입형주 (active 8s): piercing line 4 tiles x2.2, +12% damage taken 3s on the densest group in range | 단기입형주 (8초마다): 일직선 4칸 관통 2.2배 피해, 받는 피해 증가 +12% (3초) | a lone rider charges, a pale blue streak |
| huatuo | 화타 | strategist | 마비산 (active 9s): a lingering cloud on the densest group (radius 1.3) for 4s: 35% of his attack per second and slow 30% | 마비산 (9초마다): 적이 몰린 길에 독 안개가 4초 남음 (반경 1.3칸): 초당 공격력의 35% 피해 + 30% 감속 | a herbal haze settles on the road, enemies inside slow and sway |
| euljimundeok | 을지문덕 | strategist | 살수 수공 (active 10s): blast radius 1.6 x1.4, slow 40% 2s on the densest group in range | 살수 수공 (10초마다): 반경 1.6칸 1.4배 범위 피해, 40% 감속 2초 | a flood bursts over the road, a wide blue wave |
| gangamchan | 강감찬 | cavalry | 귀주 협공 (active 8s): 3 strikes on the strongest enemies in range, each: piercing line 3 tiles x1.4 | 귀주 협공 (8초마다): 사거리 안 가장 강한 적 3명에게 각각 낙뢰: 일직선 3칸 관통 1.4배 피해 | three cavalry strikes from both sides, crossing streaks |

## Rare (purple ring)

| id | General | Cat | Skill | 설명 (툴팁) | Effect (what you see) |
|---|---|---|---|---|---|
| xiahoudun | 하후돈 | sword | 발시담목 (passive): enemies below 9% HP are executed (not bosses) | 발시담목 (상시): 체력 9% 미만의 적을 즉시 처치 (보스 제외) | big red X slash |
| xuchu | 허저 | sword | 호치 (passive): 2x slower attacks that hit x2.5, small knockback (0.3 tiles) | 호치 (상시): 공격은 2배 느리지만 한 방이 2.5배, 적을 조금 밀쳐냄 | heavy ground crack under the target |
| weiyan | 위연 | sword | 자오곡 기습 (passive): targets the highest-HP enemy, +80% vs rare and above | 자오곡 기습 (상시): 체력이 가장 많은 적을 노림, 희귀 이상 적에게 피해 +80% | dark red diagonal slash with smoke |
| ganning | 감녕 | sword | 금범적 (proc 10%): stun 0.5s | 금범적 (10% 확률): 적을 0.5초 기절 | golden bell ripple ring |
| dianwei | 전위 | spear | 쌍극 (passive): every attack hits 2 times; the second hit deals 40% | 쌍극 (상시): 모든 공격이 2번 적중 (두 번째는 40% 피해) | two crossing halberd slashes (X), orange |
| zhanghe | 장합 | spear | 교병 (passive): +40% damage per consecutive hit on the same target (max 3) | 교병 (상시): 같은 적을 연속 공격할 때마다 피해 +40% (최대 3번) | stacking green spear marks on the target |
| xuhuang | 서황 | spear | 장구직입 (proc 80%): target takes +20% damage for 4s | 장구직입 (80% 확률): 대상이 4초 동안 받는 피해 증가 +20% | axe crack with flying shards |
| xiahouyuan | 하후연 | bow | 신속 (passive): +120% attack speed | 신속 (상시): 공격 속도 +120% | rapid thin blue arrow streaks |
| huangzhong | 황충 | bow | 백보천양 (passive + proc 85%): range +2, sniper crit x3 (crit-chance bonuses add to this chance) | 백보천양 (85% 확률): 사거리 +2, 먼 거리 저격 치명타 3배 피해 (치명타 확률 보너스도 이 확률에 더해짐) | golden piercing arrow with a bright flash |
| taishici | 태사자 | bow | 신궁 (passive): each arrow splits to 2 extra targets (85% damage) | 신궁 (상시): 화살이 갈라져 적 2명을 추가로 맞힘 (85% 피해) | arrow splitting into three |
| yanliang | 안량 | cavalry | 하북 맹장 (passive): first hit on each enemy x6 | 하북 맹장 (상시): 각 적에게 주는 첫 공격 피해 6배 | orange dust burst |
| gongsunzan | 공손찬 | cavalry | 백마의종 (active 7s): phantom white horsemen gallop along the road (4 tiles), x5 damage | 백마의종 (7초마다): 백마 기병 환영이 길을 따라 달려 적에게 5배 피해 | white horse silhouettes galloping in a line |
| sunjian | 손견 | cavalry | 강동의 맹호 (passive): +1 coin per enemy he kills (a clump shares it), at most +3 a round for the team (more 손견 do not add) | 강동의 맹호 (상시): 적을 처치하면 팀 코인 +1 (무리는 나눠서), 라운드당 팀 전체 최대 +3 (손견이 여럿이어도 중복 안 됨) | tiger claw marks + a small coin pop |
| lumeng | 여몽 | strategist | 괄목상대 (passive): +6% damage per round survived (max +180%) | 괄목상대 (상시): 살아남은 라운드마다 피해 +6% (최대 +180%) | a glowing book page that brightens each round |
| lusu | 노숙 | strategist | 군량 지원 (passive): at round end the team gets +1 coins | 군량 지원 (상시): 라운드가 끝날 때 팀에 코인 +1 | grain sacks and a coin shower |
| guojia | 곽가 | strategist | 십승십패 (aura): enemies in range move 25% slower; next wave preview shows exact enemy counts | 십승십패 (오라): 범위 안 적의 이동 속도 -25%, 다음 웨이브의 정확한 적 수를 미리 보여 줌 | ghostly green wind swirling from a folding fan |
| pangde | 방덕 | cavalry | 결사 (passive): +180% damage, up to +50% more as the castle loses HP | 결사 (상시): 피해 +180%, 성 체력이 줄수록 최대 +50% 더 | white-hot cavalry streaks |
| caoren | 조인 | spear | 철벽 (passive): every hit slows 30% for 1s; hits x1.4 | 철벽 (상시): 맞힌 적 전부 1초 동안 30% 감속, 피해 1.4배 | grey shield ripple on the target |
| xunyu | 순욱 | strategist | 왕좌지재 (passive): allies in his 8 neighbours attack 12% faster; his hits x3.6 | 왕좌지재 (상시): 주변 8칸의 아군 공격 속도 +12%, 본인 피해 3.6배 | soft gold glow on the neighbours |
| pangtong | 방통 | strategist | 연환계 (passive): each hit runs along a chain to 3 more enemies nearby (50% damage); his hits x1.5 | 연환계 (상시): 공격이 사슬로 이어져 가까운 적 3명에게 50% 피해, 평소 피해 1.5배 | iron chain links between the enemies |
| madai | 마대 | cavalry | 기습 (passive): the first hit on each enemy stuns it 0.5s; hits x2.8 | 기습 (상시): 적마다 첫 공격에 0.5초 기절, 피해 2.8배 | a quick cut and a stun star |
| yanyan | 엄안 | bow | 노익장 (passive): range +1.5; hits x1.4 | 노익장 (상시): 사거리 +1.5, 피해 1.4배 | long arrows |
| fazheng | 법정 | strategist | 정군산 계책 (active 8s): a burst on the nearest enemy's spot (radius 1.5) for x4 damage, +30% damage taken for 5s; his hits x1.5 | 정군산 계책 (8초마다): 가장 가까운 적 주변 (반경 1.5)에 4배 피해, 5초 동안 받는 피해 증가 +30%, 평소 피해 1.5배 | a signal-flag flash and a purple burst |
| zhoutai | 주태 | sword | 호위 (passive): enemies he hit deal 50% castle damage when they get through (not bosses); hits x0.8 | 호위 (상시): 그가 맞힌 적은 성에 닿아도 피해 50%만 줌 (보스 제외), 피해 0.8배 | a red guard mark on the enemy |
| huanggai | 황개 | sword | 고육계 화공 (passive): every hit sets the target on fire for 3s (15% of his attack per second); his hits x0.85 | 고육계 화공 (상시): 맞힌 적에 불을 붙임 (3초, 초당 공격력의 15%), 평소 피해 0.85배 | flames on the target |
| lingtong | 능통 | spear | 결사대 (passive): never at a counter disadvantage (weak matchups deal full damage); hits x1.3 | 결사대 (상시): 상성이 불리해도 피해가 줄지 않음, 피해 1.3배 | green spear thrust |
| sunshangxiang | 손상향 | bow | 궁요희 (every 4th shot): 3 more arrows into the nearest other enemies (120% damage) | 궁요희 (4번째 공격마다): 가까운 다른 적 3명에게도 화살 (120% 피해) | a fan of pink arrows |
| huaxiong | 화웅 | sword | 효용 (passive): +3% damage per kill this round (max +30%); his hits x1.05 | 효용 (상시): 이번 라운드에 처치할 때마다 피해 +3% (최대 +30%), 평소 피해 1.05배 | a growing red aura |
| gaoshun | 고순 | spear | 함진영 (passive): his spear goes through 2 more enemies, and every hit: +20% damage taken for 1.5s; hits x1 | 함진영 (상시): 창이 적 2명을 더 꿰뚫고, 맞힌 적은 1.5초 동안 받는 피해 증가 +20%, 피해 1배 | shield-wall spear thrust, cracked armor |
| zhangxiu | 장수 | spear | 북지창왕 (passive): hits x1.4, and x1.6 more to enemies below 60% HP | 북지창왕 (상시): 피해 1.4배, 체력이 60% 아래인 적에게는 1.6배 더 | silver spear flash |
| wenchou | 문추 | cavalry | 맹장 (passive): hits x2.45; a kill bursts around the fallen enemy (radius 1, 80% damage) | 맹장 (상시): 피해 2.45배, 적을 쓰러뜨리면 그 자리에서 충격파 (반경 1, 80% 피해) | a shockwave ring where the enemy fell |
| mateng | 마등 | cavalry | 서량철기 (proc 50%): a second full hit on the target; his hits x1.9 | 서량철기 (50% 확률): 같은 적을 한 번 더 공격, 평소 피해 1.9배 | a double cavalry streak |
| zhangren | 장임 | bow | 낙봉파 매복 (passive): x2.2 damage to strategist enemies; his hits x1.2 | 낙봉파 매복 (상시): 책략 적에게 2.2배 피해, 평소 피해 1.2배 | dark ambush arrows |
| huangzu | 황조 | bow | 현산 매복 (passive): x1.8 damage to cavalry enemies; his hits x1.5 | 현산 매복 (상시): 기병 적에게 1.8배 피해, 평소 피해 1.5배 | arrows from cover |
| chengong | 진궁 | strategist | 지략 (passive): his splash is 60% wider; hits x1.35 | 지략 (상시): 범위 공격 반경 +60%, 피해 1.35배 | a wide purple burst |
| gimsimin | 김시민 | bow | 현자총통 일제 (proc: every 4 hits): piercing line 5 tiles x1.5, knockback 0.3 on the densest group in range | 현자총통 일제 (4번째 공격마다): 일직선 5칸 관통 1.5배 피해, 0.3칸 밀어냄 | a cannon blast down the road, smoke and a short knockback |
| yieokgi | 이억기 | bow | 수군 연환사 (proc: every 5 hits): chain 3 jumps x0.5, slow 20% 1.5s on the densest group in range | 수군 연환사 (5번째 공격마다): 3번 튀는 연쇄 0.5배 피해, 20% 감속 1.5초 | arrows leaping from enemy to enemy |
| byeonijung | 변이중 | bow | 화차 일제사 (active 10s): marks a circle (radius 1.4); 1s later 5 barrages of x0.35 | 화차 일제사 (10초마다): 반경 1.4칸을 표시하고 1초 뒤 5연속 화살비 (매번 0.35배) | a red circle on the ground, then a rain of fire arrows from the 화차 |
| gimdeokryeong | 김덕령 | sword | 비호 철퇴 (proc: every 4 hits): 2 hit(s) x0.6, knockback 0.4 on the densest group in range | 비호 철퇴 (4번째 공격마다): 2번 0.6배 타격, 0.4칸 밀어냄 | two heavy iron-mace blows, the enemy is knocked back |
| jeongun | 정운 | sword | 정충보국 (active 8s): blast radius 1.2 x0.9, +15% damage taken 3s on the densest group in range | 정충보국 (8초마다): 반경 1.2칸 0.9배 범위 피해, 받는 피해 증가 +15% (3초) | a loyal sword sweep, a red ring cracks the enemies guard |
| samyeong | 사명대사 | spear | 선장 호법 (proc: every 5 hits): piercing line 3 tiles x1.1, slow 25% 1.5s on the densest group in range | 선장 호법 (5번째 공격마다): 일직선 3칸 관통 1.1배 피해, 25% 감속 1.5초 | a monk staff thrust, a gold ring slows the enemy |
| jeonggiryong | 정기룡 | cavalry | 상주 돌격 (active 7s): piercing line 4 tiles x3, knockback 0.3 on the densest group in range | 상주 돌격 (7초마다): 일직선 4칸 관통 3배 피해, 0.3칸 밀어냄 | a cavalry charge down the road, dust and sparks |
| ryuseongnyong | 류성룡 | strategist | 징비 책략 (active 10s): +10% damage taken 4s, zone allies attack speed +12% 5s on the densest group in range | 징비 책략 (10초마다): 받는 피해 증가 +10% (4초), 같은 구역 아군 공격 속도 +12% (5초) | a scroll unrolls over the field, a calm blue ring |
| ijangson | 이장손 | strategist | 비격진천뢰 (active 8s): plants a mine ahead of the front enemy (up to 2); it goes off on contact or after 3s: radius 1.2, x2.5 | 비격진천뢰 (8초마다): 맨 앞 적 앞 길에 진천뢰를 묻음 (최대 2개): 닿거나 3초 뒤 폭발, 반경 1.2칸 2.5배 피해 | a round iron bomb sits on the road and bursts into fire and iron shards |
| hanzo | 핫토리 한조 | sword | 닌자 연막 (active 10s): smoke bomb (radius 1): stun 0.8s (bosses 30%), +20% damage taken 3s | 닌자 연막 (10초마다): 연막탄 (반경 1칸): 0.8초 기절 (보스는 30%) + 받는 피해 증가 +20% (3초) | a smoke bomb bursts, shuriken glints inside the cloud |
| masakage | 야마가타 마사카게 | cavalry | 적비 돌격 (active 8s): piercing line 3.5 tiles x2.2 on the densest group in range | 적비 돌격 (8초마다): 일직선 3.5칸 관통 2.2배 피해 | a red-armored cavalry charge, a crimson streak |
| naomasa | 이이 나오마사 | cavalry | 적귀 일섬 (proc: every 4 hits): blast radius 1 x0.9, +12% damage taken 3s on the densest group in range | 적귀 일섬 (4번째 공격마다): 반경 1칸 0.9배 범위 피해, 받는 피해 증가 +12% (3초) | a red demon slash, the guard breaks |
| magoichi | 사이카 마고이치 | bow | 철포대 일제사격 (proc: every 5 hits): piercing line 6 tiles x1.1 on the densest group in range | 철포대 일제사격 (5번째 공격마다): 일직선 6칸 관통 1.1배 피해 | a matchlock volley, thin piercing tracer lines |
| katsuie | 시바타 가쓰이에 | spear | 병할 (proc: every 4 hits): blast radius 1 x0.9, knockback 0.5, +12% damage taken 3s on the densest group in range | 병할 (4번째 공격마다): 반경 1칸 0.9배 범위 피해, 0.5칸 밀어냄, 받는 피해 증가 +12% (3초) | a jar-smashing spear blow, a shock ring |
| kansuke | 야마모토 간스케 | strategist | 안개 독운 (active 9s): a lingering cloud on the densest group (radius 1.3) for 4s: 40% of his attack per second and slow 25% | 안개 독운 (9초마다): 적이 몰린 길에 독 안개가 4초 남음 (반경 1.3칸): 초당 공격력의 40% 피해 + 25% 감속 | a green mist rolls onto the road and lingers, enemies inside stagger |
| xushu | 서서 | strategist | 팔문금쇄 간파 (active 9s): blast radius 1.3 x1, +15% damage taken 3s on the densest group in range | 팔문금쇄 간파 (9초마다): 반경 1.3칸 1배 범위 피해, 받는 피해 증가 +15% (3초) | the eight-gate formation breaks apart, a cracked ring |
| wangping | 왕평 | spear | 무당비군 (proc: every 5 hits): piercing line 3 tiles x1.2, slow 20% 1.5s on the densest group in range | 무당비군 (5번째 공격마다): 일직선 3칸 관통 1.2배 피해, 20% 감속 1.5초 | a disciplined spear line pushes forward |
| huangyueying | 황월영 | bow | 연노 (proc: every 4 hits): 3 hit(s) x0.4 on the densest group in range | 연노 (4번째 공격마다): 3번 0.4배 타격 | a repeating crossbow clatters, three bolts in a row |
| guanping | 관평 | cavalry | 부자 협공 (proc: every 4 hits): blast radius 1 x0.9, knockback 0.4 on the densest group in range | 부자 협공 (4번째 공격마다): 반경 1칸 0.9배 범위 피해, 0.4칸 밀어냄 | a sweeping blade blow beside his father, a green arc |
| chengpu | 정보 | spear | 철척사모 (proc: every 5 hits): piercing line 3.5 tiles x1.1, burn 3s on the densest group in range | 철척사모 (5번째 공격마다): 일직선 3.5칸 관통 1.1배 피해, 3초 화상 | a snake spear thrust trailing fire |
| gyebaek | 계백 | sword | 황산벌 결사 (proc: every 4 hits): 2 hit(s) x0.6, +12% damage taken 3s on the densest group in range | 황산벌 결사 (4번째 공격마다): 2번 0.6배 타격, 받는 피해 증가 +12% (3초) | two desperate sword blows, a red crack |
| toshiie | 마에다 도시이에 | spear | 창의 마타자 (proc: every 4 hits): blast radius 0.9 x0.6, piercing line 3.5 tiles x1.1 on the densest group in range | 창의 마타자 (4번째 공격마다): 반경 0.9칸 0.6배 범위 피해, 일직선 3.5칸 관통 1.1배 피해 | a long spear thrust ending in a burst |
| masamune | 다테 마사무네 | cavalry | 기마 철포 (active 7s): 4 strongest enemies in range each take: piercing line 5 tiles x1.2 | 기마 철포 (7초마다): 사거리 안 가장 강한 적 4명에게 각각: 일직선 5칸 관통 1.2배 피해 | mounted gunners fire on the move, tracer lines |
| musashi | 미야모토 무사시 | sword | 이천일류 (proc: every 3 hits): 2 hit(s) x0.6, execute below 8% (not bosses) on the densest group in range | 이천일류 (3번째 공격마다): 2번 0.6배 타격, 체력 8% 이하 처치 (보스 제외) | two swords cross in one clean flash |
| mitsuhide | 아케치 미쓰히데 | bow | 혼노지 화공 (active 9s): blast radius 1.3 x1, burn 4s on the densest group in range | 혼노지 화공 (9초마다): 반경 1.3칸 1배 범위 피해, 4초 화상 | a temple fire bursts, flames linger |
<!-- /generated -->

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
