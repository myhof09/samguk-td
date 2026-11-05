// Admin actions on the live room server, with the admin secret from .admin_secret.txt (git-ignored; also set as
// the Worker secret ADMIN_SECRET). The secret is only sent in the Authorization header, never printed.
//   node scripts/admin.mjs backup        the lobby's whole storage (records, profiles, rankings AND accounts:
//                                        private) -> D:/ai-game/samguk-td-private/backups/lobby-<UTC time>.json
//   node scripts/admin.mjs season-end [N]  end this season (it stays readable as 지난 시즌), start the next one (or
//                                        season N: the onestore server jumps 0 -> 3 to match the web numbering)
//   node scripts/admin.mjs season-wipe N delete season N's records (profiles + rankings); run backup first
//   node scripts/admin.mjs maintenance on [message] | off    서버 패치 중: start screens show it, rooms take nobody
//                                        new, players in a game get the notice
//   node scripts/admin.mjs forget <nickname>   삭제 요청 (privacy policy): that player's records in every season,
//                                        name, ranking rows, others' 함께한 사람 entries, and the nickname in rooms' results
//   node scripts/admin.mjs flags          flagged round-100 clears (정복 시간): too fast = not counted, near the floor =
//                                        counted; nobody is banned by it, look and decide
//   node scripts/admin.mjs verify         1인 기록 검증: re-simulate the ranking candidates waiting (every edition, or
//                                        --edition=...) and mark them verified / rejected (scripts/verify.ts)
//   node scripts/admin.mjs hide <pub> <mode 1|2|4> [season] [why]   take a player out of that mode's rankings (the
//                                        records stay); unhide <pub> <mode> [season] puts them back
//   node scripts/admin.mjs daily-reset <nickname or id> [YYYY-MM-DD]   오늘의 도전: give that player's run of the day
//                                        (default today) back so they can play it again; logged
//   node scripts/admin.mjs daily-remove <pub> <YYYY-MM-DD>   오늘의 도전: take a game's row out of that day's ranking
//                                        (the run stays used; look first: it cannot be undone)
//   node scripts/admin.mjs daily-voids    오늘의 도전 runs given back (by the server: a deploy / restart / crash lost
//                                        them, one a day; or by daily-reset), newest first
// ROOM_HTTP=https://samguk-td-one.pages.dev/api for the onestore server (default: the web one); --edition=global (or
// --edition=onestore) picks that edition's server, e.g.  node scripts/admin.mjs forget <nickname> --edition=global
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const ed = process.argv.find((a) => a.startsWith('--edition='))?.slice(10);
process.argv = process.argv.filter((a) => !a.startsWith('--edition='));
const SITES = { web: 'https://samguk-td.pages.dev/api', onestore: 'https://samguk-td-one.pages.dev/api', global: 'https://samguk-td-global.pages.dev/api' };
if (ed && !SITES[ed]) throw new Error(`unknown edition ${ed}`);
const BASE = process.env.ROOM_HTTP ?? SITES[ed ?? 'web'];
const PRIVATE = 'D:/ai-game/samguk-td-private/backups'; // outside the repository: never committed
const secret = readFileSync(new URL('../.admin_secret.txt', import.meta.url), 'utf8').trim();
const auth = { Authorization: `Bearer ${secret}` };
const cmd = process.argv[2];

if (cmd === 'backup') {
  const r = await fetch(`${BASE}/admin/export`, { headers: auth });
  if (!r.ok) throw new Error(`export failed: ${r.status}`);
  const data = await r.json();
  mkdirSync(PRIVATE, { recursive: true });
  const file = `${PRIVATE}/lobby-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  writeFileSync(file, JSON.stringify(data, null, 1));
  const keys = Object.keys(data);
  const kind = (k) => (k.startsWith('p') && k.includes(':') ? 'profiles' : k.startsWith('hof') ? 'rankings' : k.startsWith('n:') ? 'names' : k.startsWith('a:') || k.startsWith('acct') ? 'accounts' : 'other');
  const count = {};
  for (const k of keys) count[kind(k)] = (count[kind(k)] ?? 0) + 1;
  console.log('backup', file, `${keys.length} keys`, JSON.stringify(count));
} else if (cmd === 'season-end') {
  const to = process.argv[3] === undefined ? undefined : Number(process.argv[3]);
  const r = await fetch(`${BASE}/admin/season/end`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify(to === undefined ? {} : { to }) });
  if (!r.ok) throw new Error(`season-end failed: ${r.status}`);
  console.log(JSON.stringify(await r.json()));
} else if (cmd === 'season-wipe') {
  const season = Number(process.argv[3]);
  if (!Number.isInteger(season) || season < 1) throw new Error('usage: season-wipe <season number>');
  const r = await fetch(`${BASE}/admin/season/wipe`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ season }) });
  if (!r.ok) throw new Error(`season-wipe failed: ${r.status}`);
  console.log(JSON.stringify(await r.json()));
} else if (cmd === 'maintenance') {
  const on = process.argv[3] === 'on';
  const msg = process.argv.slice(4).join(' ');
  const r = await fetch(`${BASE}/admin/maintenance`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ on, msg }) });
  if (!r.ok) throw new Error(`maintenance failed: ${r.status}`);
  console.log(JSON.stringify(await r.json()));
} else if (cmd === 'forget') {
  const nick = process.argv.slice(3).join(' ').trim();
  if (!nick) throw new Error('usage: forget <nickname>');
  const r = await fetch(`${BASE}/admin/forget`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ nick }) });
  if (!r.ok) throw new Error(`forget failed: ${r.status}`);
  console.log(JSON.stringify(await r.json()));
} else if (cmd === 'flags') {
  const r = await fetch(`${BASE}/admin/flags`, { headers: auth });
  if (!r.ok) throw new Error(`flags failed: ${r.status}`);
  const list = await r.json();
  if (!list.length) console.log('no flagged clears');
  for (const f of list) console.log(`${new Date(f.at).toISOString()} ${f.mode}인 ${f.counted ? 'counted' : 'NOT counted'} ${Math.round(f.ms / 1000)}s ticks ${f.ticks} | ${f.why} | ${f.players.join(', ')}`);
} else if (cmd === 'verify') {
  const r = spawnSync(process.execPath, [new URL('../node_modules/tsx/dist/cli.mjs', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), new URL('verify.ts', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), ...(ed ? [ed] : [])], { stdio: 'inherit' });
  process.exitCode = r.status ?? 1;
} else if (cmd === 'hide' || cmd === 'unhide') {
  const [pub, mode, season, ...why] = process.argv.slice(3);
  if (!pub || !['1', '2', '4'].includes(mode)) throw new Error(`usage: ${cmd} <pub> <mode 1|2|4> [season] [why]`);
  const r = await fetch(`${BASE}/admin/hide`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ pub, mode: Number(mode), ...(season ? { season: Number(season) } : {}), why: why.join(' ') || '관리자', on: cmd === 'hide' }) });
  if (!r.ok) throw new Error(`${cmd} failed: ${r.status}`);
  console.log(JSON.stringify(await r.json()));
} else if (cmd === 'daily-reset') {
  const args = process.argv.slice(3);
  const day = /^\d{4}-\d{2}-\d{2}$/.test(args.at(-1) ?? '') && args.length > 1 ? args.pop() : '';
  const who = args.join(' ').trim();
  if (!who) throw new Error('usage: daily-reset <nickname or id> [YYYY-MM-DD]');
  const r = await fetch(`${BASE}/admin/daily/reset`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ who, ...(day ? { day } : {}) }) });
  if (!r.ok) throw new Error(`daily-reset failed: ${r.status}`);
  const j = await r.json();
  console.log(j.ok ? `${j.day}: run given back (${who}) - they can play again today` : `${j.day}: not reset - ${j.error ?? 'nothing to give back'}`);
} else if (cmd === 'daily-remove') {
  const [pub, day] = process.argv.slice(3);
  if (!pub || !/^\d{4}-\d{2}-\d{2}$/.test(day ?? '')) throw new Error('usage: daily-remove <pub> <YYYY-MM-DD>');
  const r = await fetch(`${BASE}/admin/daily/remove`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ pub, day }) });
  if (!r.ok) throw new Error(`daily-remove failed: ${r.status}`);
  console.log(JSON.stringify(await r.json()));
} else if (cmd === 'daily-voids') {
  const r = await fetch(`${BASE}/admin/daily/voids`, { headers: auth });
  if (!r.ok) throw new Error(`daily-voids failed: ${r.status}`);
  const list = await r.json();
  if (!list.length) console.log('no runs given back');
  for (const v of list) console.log(`${new Date(v.at).toISOString()} ${v.day} ${v.by === 'admin' ? 'admin' : 'server'} ${v.ok ? 'retry given' : 'NOT given (retry used: counted)'} | ${v.nick ?? '-'} (${v.pub.slice(0, 10)}) | ${v.why}`);
} else {
  console.log('usage: node scripts/admin.mjs backup | season-end [N] | season-wipe N | maintenance on [message] | maintenance off | forget <nickname> | flags | verify | hide <pub> <mode> [season] [why] | unhide <pub> <mode> [season] | daily-reset <nickname or id> [YYYY-MM-DD] | daily-voids');
}
