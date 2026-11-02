# 1인 기록 검증 (record verification, 2026-11-02)

No simulation on the server and no extra request per game; the replay runs on the admin's PC.

## Flow

1. **Seed from the server.** Offline 1인 (OneStore / global / any build without a room) plays the seed of a signed game
   token (`src/net/replay.ts`: game id, server issue time, server seed, HMAC). The reply of every `/solo/record` brings
   the token for the next game; only the very first game (or after a lost token) makes one small `GET /solo/token`
   (no storage access). A web 1인 room needs no token: the room picks the seed and seals every command itself.
2. **One record per game.** `/solo/record` carries the claimed summary, the token and the packed input log (every
   command with its tick, plus the start hold; JSON → deflate-raw → base64). The server checks only the token's
   signature, that it is newer than the last token this player used (`Profile.tokT`, in the profile write that happens
   anyway), and that enough server time passed since it was issued (rounds × 3 s, play time ≤ elapsed).
3. **Logs only for ranking candidates.** A game whose player ranks ≤ 100 in a shown tab after it (web: 평균 피해량; other
   editions: 평균 피해량 / 최고 라운드 / 클리어 횟수), or any round-100 clear, keeps its log under `vlog:<id>` and a row in
   `vpend` (two writes, candidates only). Every other game stores only its result, as before.
4. **검증 대기.** `/hof` marks rows of players with a waiting game (`p: 1`; `vpend` is read once per wake-up).
5. **Offline check.** `node scripts/admin.mjs verify` (hourly by the Windows task) downloads the waiting candidates,
   re-simulates each with the sim of the build it was played on (this checkout, or a git worktree of that commit under
   `D:/ai-game/samguk-td-private/verify-builds/`), and posts the results: verified = the badge goes; rejected = the
   player is hidden from that mode's rankings (`Profile.hide`, the data stays). Rejected when the claim is higher than
   the replay (round, damage, kills), claims a clear / 완전 정복 that did not happen, or came faster than 2.6× allows.

Admin: `node scripts/admin.mjs hide <pub> <mode> [season] [why]` / `unhide <pub> <mode> [season]`.
Rankings keep 20 rows and show 10, so a hidden player leaves no gap.

## The hourly task (Windows)

1. Open PowerShell in `D:\ai-game\samguk-td`.
2. Run: `powershell -ExecutionPolicy Bypass -File scripts\verify-task.ps1`
3. Check it: `Get-ScheduledTask -TaskName 'samguk-td verify'` (or 작업 스케줄러 → 작업 스케줄러 라이브러리).
4. Run it once now: `Start-ScheduledTask -TaskName 'samguk-td verify'`, then read
   `D:\ai-game\samguk-td-private\verify.log`.
5. Remove it: `powershell -ExecutionPolicy Bypass -File scripts\verify-task.ps1 -Remove`

It runs as you while you are logged on (no password stored); `.admin_secret.txt`, node and git must be available.
