// Season 1 frozen: the final public rankings (2인 / 4인 / 2인 경쟁) and each player's public season summary, from a
// private lobby backup (scripts/admin.mjs backup), written as static src/data/season1.json shipped with the site, so
// viewing season 1 never asks the room server. Public fields only: nickname, the ranking value, games, dates; no
// profile ids, accounts or other private data. Also each player's awakened weapon unlocks (the 장수 도감 keeps them).
//   node scripts/season1-export.mjs <backup.json>
import { readFileSync, writeFileSync } from 'node:fs';

const file = process.argv[2];
if (!file) throw new Error('usage: node scripts/season1-export.mjs <backup.json>');
const d = JSON.parse(readFileSync(file, 'utf8'));
const strip = (rows) => (rows ?? []).map((r) => ({ nick: r.nick, v: r.v, n: r.n }));
const hof = (h) => (h ? { avg: strip(h.avg), round: strip(h.round), clears: strip(h.clears) } : null);
const vs = (h) => (h ? { wins: strip(h.wins), rate: strip(h.rate) } : null);

// each player's season summary, by nickname (the latest nick of the profile)
const players = {};
for (const [k, pr] of Object.entries(d)) {
  if (!/^p1:/.test(k) || !pr || typeof pr !== 'object') continue;
  const four = pr.four;
  const s = {
    games: pr.games ?? 0,
    clears: pr.clears ?? 0,
    best: pr.bestRound ?? 0,
    ...(four?.games ? { games4: four.games, best4: four.bestRound ?? 0 } : {}),
    ...(pr.vs ? { vs: pr.vs } : {}),
    ...(pr.awk || four?.awk ? { awk: [...new Set([...Object.keys(pr.awk ?? {}), ...Object.keys(four?.awk ?? {})])] } : {}),
  };
  if (s.games || s.games4 || s.vs) players[pr.nick] = s;
}
const season = d.season ?? { no: 1, startedAt: 0 };
const out = {
  no: 1,
  startedAt: season.no === 1 ? season.startedAt : 0,
  endedAt: Date.now(),
  hof: hof(d['hof:1']),
  hof4: hof(d['hof4:1']),
  hofvs: vs(d['hofvs:1']),
  players,
};
writeFileSync(new URL('../src/data/season1.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
console.log('season1.json:', Object.keys(players).length, 'players;', out.hof?.round.length ?? 0, '/', out.hof4?.round.length ?? 0, '/', out.hofvs?.wins.length ?? 0, 'ranking rows (2인 / 4인 / 경쟁)');
