# 모션·애니메이션 도구 (2026-11-03)

어떤 일에 어떤 도구를 쓰는지 정리한 문서예요. 스킬은 모두 `.claude/skills/`에 있고, 라이선스는 `THIRD_PARTY_NOTICES.md`에 있어요.
그림을 고르는 규칙은 [art-tools.md](art-tools.md)와 `D:\ai-game\_tools\TOOLS.md`를 따라요.

| 하는 일 | 도구 | 위치 |
|---|---|---|
| AI가 그린 모션(GPT 그림, Wan 영상 프레임)을 다듬기 | **Sprite Aligner** | https://myhof09.github.io/sprite-aligner/ (`D:\ai-game\_tools\sprite-aligner`) |
| 코드로 그리는 픽셀 모션(작은 캐릭터, 아이템, 반복 동작) | **claude-pxl** | `tools/claude-pxl`, 스킬 `pxl-pixel-art` |
| 타이밍과 손맛(예비 동작, 정지, 회복) | **animation-principles** | 스킬 `game-development`, `game-designer` (지식만 있고 코드 없음) |
| 픽셀아트 규칙(팔레트, 걷기 주기, 서브픽셀) | **pixel-art-sprites** | 스킬 `pixel-art-sprites` (지식만) |
| 효과 | **pixelfx**, **sa-fx** | `tools/pixelfx` (`npm run fx:render`), sa-fx 레시피는 `scripts/fx-recipes.ts` → `scripts/build-fx.mjs` (Sprite Aligner 렌더러) |
| 캐릭터가 효과를 몸으로 하는 동작(예비·접촉·회복) | **pixelfx act** | `tools/pixelfx/src/fx/moves`, `src/core/poses.js` |

## 예시

**AI 모션 → Sprite Aligner.** 여러 프레임이 이어진 GPT 그림을 PNG로 열어 아래 과정을 거쳐요.
1. 크로마 키로 배경을 빼요.
2. 가짜 픽셀을 바로잡아요(블록 모드).
3. 발 기준으로 자동 정렬해요.
4. 이펙트를 FX 레이어로 옮겨요.
5. 시트 + JSON + GIF로 내보내요.

배치 작업은 `D:\ai-game\_tools\pixel\sprite_strip.py`로 해요.

**코드 픽셀 모션 → claude-pxl.** `art.px.js`에 다음처럼 적어요.
```js
pal({ k: "#1b1630", g: "#8ccf63", w: "#fff6e0" })
anim("hop", { w: 12, h: 12, frames: 6, fps: 10, outline: "k" }, (c) => {
  const y = 7 - Math.round(Math.abs(Math.sin(c.phase * Math.PI)) * 4)
  c.rect(3, y, 6, 4, "g")
})
```
그다음 `node tools/claude-pxl/bin/pxl.js build art.px.js`를 실행하면 `out/anims/hop.png`(가로 줄), `hop.json`(Aseprite 형식, 프레임마다 시간), `hop.gif`가 생겨요.
`out/_preview/hop.png`를 열어 보고 고쳐요. 노드 22.18 이상이 필요하고 설치는 필요 없어요.

**타이밍 → animation-principles.** 공격은 예비(60fps 기준 약공격 3-6f, 강공격 12-20f) → 판정(2-8f) → 회복(8-24f) 순서로 짜요.
맞는 순간에는 2-5f 동안 멈추고(히트스톱) 흔들어요. 우리 게임은 sim이 20tps라서, 연출 시간은 클라이언트(`src/game/vfx.ts`)에서만 맞춰요.

**효과 → pixelfx / sa-fx.**
- `npm run fx:render melee/sword-slash` → `art/fx-pixelfx/sword-slash/`에 시트와 JSON이 생겨요. JSON의 `meta.play`에 맞는 프레임과 blend가 들어 있어요.
- 게임에서는 `vfx.pixelfx(name, x, y, { onImpact })`로 재생해요.
- 우리 스킬 효과는 sa-fx 레시피로 만들어요: `npx tsx scripts/fx-recipes.ts && node scripts/build-fx.mjs` → `art/fx/`.

**캐릭터 동작 → pixelfx act.** 캐릭터가 나오는 효과(근접, `moves/` 등)에는 `export const act = { poses, hits }`가 있어요.
- `poses`: `[시간, 자세, "snap"|"out"|"in"|"line"]`. t < 0은 예비 동작이고, t = 0이 효과의 첫 프레임이에요.
- `hits`: `{ t, stop(정지 초), shake, push }`.
- 자세 필드(손발 위치, crouch, lean, 무기)는 `tools/pixelfx/src/core/poses.js`에 있어요.
- 기본 캐릭터는 3D 뼈대(관절은 손발 위치에서 자동 계산)를 가졌고, 12fps 단계로 움직여요.

명령:
- `cd tools/pixelfx && node tools/act.mjs melee/sword-slash` → 동작을 이어 붙인 한 줄 그림(`--mp4`면 영상, `--sheet`면 캐릭터까지 넣은 시트)
- 공격 하나를 통째로 쓰려면 `src/fx/moves/`(dash-strike, ground-pound...)를 보세요.

우리 장수 그림에 쓸 때는 시트 JSON의 `meta.pixelfx.act`에 있는 `windup`과 `hits[].t/freeze`를 읽어요. 그다음 장수 공격 모션을 `windup`초 먼저 시작하고, 맞는 순간 `freeze`초 동안 멈춰요.
