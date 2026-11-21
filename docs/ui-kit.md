# UI kit: the shared controls

Every button, toggle, tab, segmented control, small pill toggle, dropdown and slider in every build uses one of these.
The look comes from the "THE UI KIT" block and the "ON / pressed, everywhere" block at the end of `src/style.css`.
The game's kit art (`btn_normal` / `btn_primary`, `src/game/hudkit.ts`) is used where it exists; otherwise a CSS
imitation of it.

| Component | Markup | Use it for |
|---|---|---|
| Ornate button | `<button class="wbtn">` | actions, tabs, segmented controls (a row of `.wbtn` in a group, one `.on`), in-place toggles such as 2배속 |
| Small button / pill toggle | `.wbtn.sm` | damage meter tabs, chat, 총 피해량 / 필드 DPS, 창고 +n, dev strips |
| Main action | `.wbtn.primary` (red) · `.hero` (the big call to action: 시작, 방 만들기, 오늘의 도전, 출진, 다시하기) | the one main action of a screen |
| Toggle | `toggleBtn()` in `src/game/controls.ts` → `.wbtn.tgl` showing 켜짐 / 꺼짐 | every on / off setting |
| Tile | `.tile` | icon docks (title, lobby), codex cards, the chat header |
| Icon button | `.icon` | ✕, ▴ |
| Link | `.linkbtn` | text links |
| Dropdown | `<select class="uisel">` | every dropdown |
| Slider | `rangeInput()` in `controls.ts` → `input.uirange` | every slider |

States, the same for all components:
- **hover:** a little brighter.
- **pressed:** a brief darker press.
- **selected / ON (`.on`):** the same art, warmer and brighter, with a soft gold glow. For example, 2배속 lights its ×2 badge.
- **disabled:** greyed out.

Selected and normal never differ in shape or size. They are never a flat light-gold box, a plain rounded pill or a
browser-default control.

## Sizes (phone, in a game)

On a landscape phone (`html.phonecam`) every in-game button has one of exactly three sizes, in one compact flat
style: a dark face with a thin gold line (뽑기 red), no ornate kit frame. The look follows
`docs/mockups/ingame_phone_mockup.png`, a reference image that is not shipped.

The variables are defined once, at the end of `src/style.css` ("BUTTON SIZES"). They are in css px outside the stage
(the duel prompt, the result screen) and in stage px inside `#hud`. The desktop is not affected.

Each button's box is its touch target. Its visible face is the box minus a transparent margin of `--btn-hit` (6 px)
on every side.

| Size | Variable | Box (touch) | Visible | Text | Used for |
|---|---|---|---|---|---|
| L (primary) | `--btn-l` | 48 px | 36 px | 16 px | 뽑기 only |
| M (standard) | `--btn-m` | 44 px | 32 px | 14 px | 합성, 강화, 2배속, 메뉴, 일기토 시작 / 거절, the unit card's 합성 / 잠금 / 판매 / 병영으로, menu and pop-up items, settings controls, result buttons |
| S (icon) | `--btn-s` | 44 px square | 32 px square | 16 px | ✕, the fit icon, ↩, small toggles |

- Buttons sit edge to edge, so their touch margins make the visible gap (12 px). `--btn-gap` (6 px) is the spacing
  outside a stack.
- Buttons in one row or column share their width: the left panel's 뽑기 / 합성 / 강화, the menu's two columns, 2배속
  and 메뉴, the unit card's 2x2 actions, 확인 / 취소, and 시작 / 거절.
- Layout (phones are portrait only; target `docs/mockups/ingame_portrait_mockup.png`, a layout reference whose map
  art is redrawn - the game keeps its own map). From top to bottom:
  - The top bar, solid dark, with full-brightness text, from the status bar down (its padding is the top safe
    area). Line 1: round · time · castle · enemies, then 2배속 and ☰ at the right. Line 2: 다음 웨이브, centred.
  - The map, full-bleed. My whole zone (field, both side roads, the top road and lanes, the barracks and the whole
    castle with its HP bar) fits exactly - the zoom crops only forest / river margins, never the grid, a lane or the
    castle. The map sits in the vertical middle between the bars; on a taller screen the forest filler is split above
    and below it (2026-11-22: about 12% + 12% at 360x640, 22% + 22% at 360x800 and 412x915).
  - The bottom bar, one row from the screen's bottom edge up: gold (pop and flash on change), 뽑기 · 5원 (L, grey
    when short), 합성 (and 성벽 in 축성), 강화. Its content sits above the home indicator.
  - Pop-ups open above the bottom bar or below the top bar.
- Touch targets are at least 44 px and labels at least 14 px.
- A new in-game button joins the selector lists in that block. `node scripts/ui-audit.cjs` fails on any visible
  in-game button of another size. `PHONE_ONLY=1` runs the portrait presets 360x740, 393x852 and 430x932 with
  simulated safe areas.

## Desktop in a game (flat)

On the desktop, the in-game HUD uses the same flat look as the phone: dark faces, a thin gold line and no ornate
frames. The rules live in the "DESKTOP in game, group A" block of `src/style.css`, under `html:not(.phonecam)`.

- **Button sizes (stage px):** L 44 (뽑기, red), M 30 (every other button), S 30 square (icon buttons: zoom, ↩).
  The variables are `--dbtn-l`, `--dbtn-m` and `--dbtn-s`.
- **Top bar:** it runs the stage's width. Chips show an icon and a value; their labels are hover tooltips. The whole
  next wave sits in the centre. 2배속, 다음 웨이브 and ☰ 메뉴 are M buttons.
- **My bar** stays bottom left (gold, 뽑기, 합성, the 3 강화 lines with ↩). The unit card opens above it, and the
  damage meter sits bottom right.
- **Icons** are SVG masks (the chips, zoom, ↩).
- **Unchanged:** hover tooltips, hotkeys, wheel zoom and mouse drag-merge.

## Desktop screens outside the game (flat)

The title, the lobby, 방 만들기 and the room screen use the portrait screens' look, laid out for a wide screen. The
rules are in the "DESKTOP group B" block of `src/style.css`.

- **Title:** the art and the logo stay. The main button is flat red, the other two are flat dark, and the dock is a
  bottom nav bar (icon and label).
- **Lobby:**
  - a header with the flag and 대기실, and the nickname and profile chip at the right;
  - the mode tabs as one underlined row;
  - the list head with its filters inline, and the list over the faint camp picture;
  - 4 equal action tiles (방 만들기 · 오늘의 도전 · 빠른 참가 in red · 혼자 연습);
  - a slim music line and the bottom nav.
- **방 만들기:** the phone's sheet (`#mkpick.mksheet`, one shared set of rules), shown as a centred dialog over the
  dimmed lobby.
- **Room screen:** a header with the flag and the room's title, the host's mode and difficulty as underlined rows,
  flat team cards with a team-coloured top line, a red 출진하기 with 나가기, and the chat.

## Windows (desktop and phone)

Every window (`.win.hanji` with its `.winhead`) has:
- a flat dark header with a thin gold line, the title in the title font, and a flat square ✕;
- a flat paper body, where the content keeps its ink colours;
- its tabs (`.rectabs`, `.cxtabs`, `.mtabs`) as one underlined row;
- flat buttons: a dark face with a thin gold line, the main action (`.hero` / `.primary`) in red, and small chips
  28 px high.

The desktop rules are in the "DESKTOP group C" block of `src/style.css`, and the phone rules in "PORTRAIT step 7".

## Grade colours

One set everywhere a grade shows (the merge pop-up and its pick strip, the unit card, codex, tooltips, rewards, the
summary): CSS variables at the end of `src/style.css` ("GRADE COLOURS"), with the classes `.tier-N` / `.mt-N`.

| Grade | Colour | Variable (dark face) | On light paper |
|---|---|---|---|
| 일반 | neutral white | `--tier-0` | `--tier-ink-0` |
| 숙련 | green | `--tier-1` | `--tier-ink-1` |
| 정예 | blue | `--tier-2` | `--tier-ink-2` |
| 희귀 | purple | `--tier-3` | `--tier-ink-3` |
| 전설 | gold | `--tier-4` | `--tier-ink-4` |
| 고대 | red | `--tier-5` | `--tier-ink-5` |
| 신화 | rainbow | `.tier-6` (`--rainbow`) | |

## Title badges (칭호)

One component everywhere a title shows next to a nickname (the room list and room screen, rankings, the 기록지, the
in-game player lines, spectating, game details, the achievements list): `titleBadge(text, tone)` /
`titleTag(id)` in `src/game/titles.ts` -> `<span class="ptitle pt…">` (CSS: "업적 · 칭호" in `src/style.css`).

- One material: the same shape, height, padding, 1 px border, flat fill and font for every title; no gradient, gloss
  or glow.
- Only the text and its colour (text and border) differ: achievement tiers `pt0`-`pt4`, a season's first place
  `ptgold`, 오늘의 패자 `ptred`.
- On light paper (`.hanji`) the fill is the dark chip, so the colours stay readable.

## Lobby typeface

The lobby, its sheets and every window (`body > .modal`) use Samguk Sans for all text, titles included (bold); the
brush title font stays only on the title screen and the in-game banners. Samguk Sans is Pretendard (SIL OFL 1.1),
subset and renamed by `art/fonts/subset_ui.py` (Latin `ui-latin.woff2`, preloaded; Hangul `ui-hangul.woff2`, by
unicode-range). zh / ja: the CJK font for the characters it lacks. Sizes stay on the kit's scale.

## Pop-ups on a phone

- A pop-up opens right above the button that opened it. Example: 합성 → a pop-up at most 1.6 times the button's
  width, with 골라서 합성, then a small "한 번에 합성" header and one 36 px row per grade ("일반 ×1").
- While a pop-up, sheet or card is open, the floating 내 진영 button hides (`body.popopen`). 내 진영 shows only
  when the view has moved away from the default fit.
- `node scripts/castle-check.cjs` checks, at 360, 393 and 430 px and in each mode, that my castle (its picture and
  HP bar) is wholly on the screen at the default view.

## Portrait screens outside the game (phones)

The title, the lobby and the room screen share one look, based on `docs/mockups/lobby_portrait_mockup.png` (not
shipped). The style is flat and dark, with thin gold lines and no ornate frames. Each screen has:

- a header: a flag emblem and the screen's title on the left, and the profile chip on the right in the lobby;
- the mode tabs (and the host's mode chips) as one underlined text row;
- the content in one column, with the list taking the rest of the height;
- the actions (in the lobby, four equal tiles with an icon and a label: 방 만들기 · 오늘의 도전 · 빠른 참가 in red ·
  혼자 연습);
- a bottom nav with an icon and a label, above the home indicator, with its background running to the screen's edge.

The art below is in (Codex, 2026-11-21; `art/ui/lobby_art/build_lobby_art.py` -> `src/assets/ui/gpt/`, credits in `docs/credits.md`). `lobby.ts` `lobbyArt()` hands it to CSS as variables (`--img-emblem`, `--img-act-*`, `--img-mode-*`, `--img-cflag`, `--lcamp`). The CSS line icons and the flag stay only as the fallback when a file is missing. When the room server cannot be reached, the
lobby shows a message and 다시 시도 instead of loading forever.

**Art (done 2026-11-21; two Codex item sheets plus one background):**

| Asset | Size (px, 2x) | Background |
|---|---|---|
| Camp background (tents, banners, spears at dusk; dim, low contrast, for behind the room list) | 786x900 | opaque |
| Flag emblem (a red war banner on a pole with 三國) | 96x112 | transparent |
| Action icons: 방 만들기 (gate with +), 오늘의 도전 (map scroll), 빠른 참가 (flag with arrow), 혼자 연습 (crossed spears), in gold line style | 64x64 each | transparent |
| Bottom-nav icons: 내 기록 (open book), 랭킹 (trophy), 크레딧 (scroll), 대문으로 (gate), in the same gold style | 56x56 each | transparent |
| Room-creation mode icons: 1인 (one general), 축성 (fortress wall), 2인 경쟁 (crossed swords), 2인 협동 (two banners), 4인 협동 (four banners), in the same gold style | 72x72 each | transparent |
| The room-creation sheet's corner flag (a small red pennant for the sheet's top-left corner, `docs/mockups/room_create_portrait_mockup.png`) | 64x80 | transparent |

The room creation on a phone is a bottom sheet: 게임 방식 (5 tiles), 난이도 (쉬움 / 어려움 as one segment control, with
"쉬움은 랭킹에 반영되지 않아요."), then one big red 방 만들기.

## Checks
- `test/ui-kit.test.ts`, run in `npx vitest run`, fails when:
  - a button in `src/` has no kit class;
  - a `<select>` is not `.uisel`;
  - a slider or checkbox does not come from `controls.ts`;
  - a CSS rule for a selected / ON / pressed state paints a flat gold background.
- `node scripts/ui-audit.cjs <dev url> <label>` covers every screen and popup, on desktop and in phone landscape:
  - title, lobby, room creation, daily challenge, records and ranking tabs, settings, credits, patch notes, manual,
    codex and achievements;
  - the HUD, with 2배속 on / off, merge mode, the damage meter tabs, a unit card, the menu and in-game settings;
  - team view, spectating (needs `npm run dev:room`), and the summary with its sort toggle.

  It clicks each toggle and tab and saves a screenshot after each step to `shots/ui-audit/<label>/` (not committed).
  It then lists every visible control that is not in the kit.
