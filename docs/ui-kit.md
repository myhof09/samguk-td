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
- Layout: the map is full-bleed under everything, because the camera covers the whole screen. On top of it sit one
  thin dark top bar (36 px plus the safe area) and a small floating panel at the left middle (gold, then 뽑기, 합성
  and 강화). My zone is framed into the area under the bar, and the barracks stay above the home indicator.
- Touch targets are at least 44 px and labels at least 14 px.
- A new in-game button joins the selector lists in that block. `node scripts/ui-audit.cjs` fails on any visible
  in-game button of another size. `PHONE_ONLY=1` runs the five phone presets: 740x360, 844x390, 915x412, and the
  iPhones 852x393 and 932x430 with simulated safe areas.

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
