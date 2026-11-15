# Phone UI touch audit (2026-11-04)

Measured with `node scripts/touch-audit.cjs <dev url> <label>`. It uses Playwright with touch emulation (`isMobile`,
`hasTouch`) in landscape. It runs at 800x360, 844x390 and 915x412, and again with about 60 px less height for the
browser's bars (800x300, 844x330, 915x350). It lists every visible control that is under 44 px, off screen, or covered
at its centre. Screenshots and `report.txt` go to `shots/touch-audit/<label>/`, which is not committed.

**Baseline.** The web build (`http://localhost:5190`), before the phone-UI changes now in progress (title.ts, lobby.ts,
stage.ts, style.css), with the room server running. OneStore (`:5196`) and global (`:5197`) were not finished. Rerun
the script for them, and rerun it after the fixes.

## Findings (web)

**Lobby (방 고르기)**
- At 800x300, `#solo` "혼자 연습 (한 화면에서 두 팀)" is off screen (y 279 of 300).
- The music row (`.mprev`, `.mnext`, `.mshuf`, `select.mlist`) is off screen at 800x360 and 915x350 (y 342).
- `#refeed` "↻ 새로고침" is 99x30 at every size: too small.
- `select.uisel.mlist` (곡 고르기) is 150x34: too small.
- The page does not scroll. Only `.lobbybox` scrolls, so these controls are reached only by scrolling inside the panel.

**Lobby, 방 만들기 picker open (`#mkpick`)**
- The difficulty chips (어려움, 쉬움) are off screen at 844x330 (y 311).
- `#solo` is off screen at 844x390 and 915x350.
- The music row is off screen at 915x412.

**Title (대문)**
- No problems. The start button and the dock fit at every size.
- The audit checks `#title` only. The lobby underneath is covered by design.

**In game, phone layout (`html.phonecam`)**
- HUD, unit card and menu: no controls under 44 px, off screen or covered.
- 뽑기 sits in the left column (`.phcol.l`), but about 10 px in from the screen's left edge, not flush with it.
- The open menu (`.hmenu`) covers the zoom buttons (확대, 축소, 맞춤). That is expected while it is open, so the audit
  scopes that screen to the menu.

## Findings (OneStore, global)

These two runs finished later. They may already include some of the other session's in-progress edits. They show the
same lobby and 방 만들기 picker problems as web, plus:
- **OneStore:** the quick-match buttons (2인 협동, 2인 경쟁, 4인 협동) are off screen at 800x300 (y 276). OneStore had
  no room server running, so its room list was empty.
- **Global:** in the 방 만들기 picker, `.lmkgo` "만들기" is 40 px high, which is too small. It is off screen at 800x360 and
  915x350. At 800x300, the mode, difficulty and 취소 buttons are off screen too.
- **Both:** the title and in-game screens have no problems.

**Not covered by the script**
- Portrait. The phone layout needs `w >= h`. Upright web phones get the scaled desktop HUD.
- Real safe-area insets (notches).
- Hover-only controls. Check by hand: for example, `#lobby .lseat.dark:not(:disabled):hover` and the `.ldock:hover`
  effects. These are only effects, not hidden controls.
