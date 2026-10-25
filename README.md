# 삼국 랜덤 디펜스 (samguk-td)

4인 협동 삼국지 랜덤 타워 디펜스 — Step 1: 한 브라우저에서 도형으로 플레이 가능한 코어 게임.

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # sim unit tests (Node)
npm run sim -- --games 2000   # headless greedy-bot simulator
npm run tune     # tune enemy HP to a ~5% bot clear rate (hell level), writes config/balance.ts
npm run deploy   # build + Cloudflare Pages (static) -> https://samguk-td.pages.dev
npm run build
```

- `config/balance.ts` — every number (and the unit roster)
- `src/sim/` — pure deterministic simulation (no Phaser/DOM), runs in Node and the browser
- `src/game/` — Phaser renderer, DOM HUD, local client (command queue)
- `docs/design.md` — spec + chosen defaults · `docs/network.md` — hosting / multiplayer budget · `docs/art.md` — art pipeline
- `art/` — prompts, generation scripts, raw finals and 48 px sprites

Controls: drag units to move/store, click a unit then click it again to merge 3 identical, right-click or long-press to sell.
Keys: 1-4 seat, D draw, M merge, S sell, B to barracks, Space pause. URL `?seed=N` for a fixed seed.

Multiplayer (Step 4): lobby → "방 만들기" (4-letter code) / "참가", seats A1 A2 B1 B2, 준비, host starts.
Room server: `worker/` (Cloudflare Worker + Durable Object, lockstep relay). `npm run dev:room`, `npm run deploy:room`,
`npm run mptest -- --server ws://127.0.0.1:8787 --seconds 60` (4 headless clients, desync + reconnect test). Details: `docs/network.md`.
