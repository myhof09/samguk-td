# 삼국 랜덤 디펜스 (samguk-td)

4인 협동 삼국지 랜덤 타워 디펜스 — Step 1: 한 브라우저에서 도형으로 플레이 가능한 코어 게임.

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # sim unit tests (Node)
npm run simulate # bots play full games, prints results
npm run build
```

- `config/balance.ts` — every number (and the unit roster)
- `src/sim/` — pure deterministic simulation (no Phaser/DOM), runs in Node and the browser
- `src/game/` — Phaser renderer, DOM HUD, local client (command queue)
- `docs/design.md` — spec + chosen defaults

Controls: click a unit → click a cell to place/move (Shift: swap), right-click to deselect.
Keys: 1-4 seat, D draw, M merge, S sell, B to barracks, Space pause. URL `?seed=N` for a fixed seed.
