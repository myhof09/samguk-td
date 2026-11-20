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

On a landscape phone (`html.phonecam`) every in-game button has one of exactly three heights, with one gap between
buttons. The variables are defined once, at the end of `src/style.css` ("BUTTON SIZES"). They are in css px outside
the stage (the duel prompt, the result screen) and in stage px inside `#hud`. The desktop is not affected.

| Size | Variable | Height | Text | Used for |
|---|---|---|---|---|
| L (primary) | `--btn-l` | 72 px | 20 px | 뽑기 only |
| M (standard) | `--btn-m` | 48 px | 15 px | 합성, 강화, 2배속, 메뉴, 일기토 시작 / 거절, the unit card's 합성 / 잠금 / 판매 / 병영으로, menu and pop-up items, settings controls, result buttons |
| S (icon) | `--btn-s` | 44 px square | 18 px | ✕, the fit icon, ↩, small toggles |

- The gap between buttons is `--btn-gap` (6 px).
- Buttons in one row or column share their width: the menu's two columns, 2배속 and 메뉴, the unit card's 2x2
  actions, 확인 / 취소, and 시작 / 거절.
- The left column is one stack: gold, 뽑기 (L), then 합성 and 강화 (M, the same size).
- Touch targets are at least 44 px and labels at least 14 px.
- A new in-game button joins the M (or S) selector list in that block. `node scripts/ui-audit.cjs` fails on any
  visible in-game button of another height.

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
