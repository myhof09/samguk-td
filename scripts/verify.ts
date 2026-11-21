// 1인 기록 검증 (offline, on the admin's PC): download the ranking candidates waiting for the check, re-simulate each
// with the sim of the build it was played on, and send back verified / rejected. Run by `node scripts/admin.mjs verify`
// (and hourly by the Windows task of scripts/verify-task.ps1).
//   npx tsx scripts/verify.ts [web] [onestore] [global]      (default: all three)
// A build whose sim (src/sim, config) is the same as this checkout's is replayed here; an older one in a git worktree
// of that commit (D:/ai-game/samguk-td-private/verify-builds/<commit>, made once, node_modules linked). A build that
// cannot be found is sent back as "old": the game leaves the waiting list and keeps its ranking row with no badge
// (like the records from before the check). Prints the count per build.
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { VerifyEntry } from '../src/net/replay';

const ROOT = path.resolve(import.meta.dirname, '..');
const SITES: Record<string, string> = { web: 'https://samguk-td.pages.dev/api', onestore: 'https://samguk-td-one.pages.dev/api', global: 'https://samguk-td-global.pages.dev/api' };
const BUILDS = 'D:/ai-game/samguk-td-private/verify-builds';
const REJECTED = 'D:/ai-game/samguk-td-private/verify-rejected'; // every rejected entry, in full (scripts/verify.ts)
const HOLD_GAP = 10; // a replay ending this many rounds or more before the claim: 보류, not rejected
// (ROOM_HTTP + ADMIN_SECRET in the environment: one other server, e.g. the local dev worker)
if (process.env.ROOM_HTTP) for (const k of Object.keys(SITES)) delete SITES[k];
if (process.env.ROOM_HTTP) SITES.local = process.env.ROOM_HTTP;
const secret = process.env.ADMIN_SECRET ?? readFileSync(path.join(ROOT, '.admin_secret.txt'), 'utf8').trim();
const auth = { Authorization: `Bearer ${secret}` };
const git = (...a: string[]) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

/** The checkout to replay a build's games in, or null (unknown build). */
function checkoutFor(build: string, clean = false): string | null {
  const commit = build.split('-')[0];
  if (!/^[0-9a-f]{7,40}$/.test(commit)) return null;
  try {
    git('cat-file', '-e', `${commit}^{commit}`);
  } catch {
    try {
      git('fetch', '--quiet');
      git('cat-file', '-e', `${commit}^{commit}`);
    } catch {
      return null;
    }
  }
  // the same sim as this checkout's FILES (the working tree, not just HEAD: uncommitted work in src/sim / config once
  // replayed old games with a sim they were not played on, 2026-11-14): replay here
  const same =
    spawnSync('git', ['diff', '--quiet', commit, '--', 'src/sim', 'config'], { cwd: ROOT }).status === 0 &&
    !String(spawnSync('git', ['status', '--porcelain', '--untracked-files=all', '--', 'src/sim', 'config'], { cwd: ROOT, encoding: 'utf8' }).stdout).trim();
  if (same && !clean) return ROOT;
  const dir = path.join(BUILDS, commit);
  if (!existsSync(dir)) {
    mkdirSync(BUILDS, { recursive: true });
    git('worktree', 'add', '--detach', dir, commit);
    symlinkSync(path.join(ROOT, 'node_modules'), path.join(dir, 'node_modules'), 'junction');
  }
  return dir;
}

/** A checkout's general pool version (config/balance.ts ROSTER; none = 1, the pool before 2026-11-14). */
function rosterOf(dir: string): number {
  const m = readFileSync(path.join(dir, 'config', 'balance.ts'), 'utf8').match(/export const ROSTER = (\d+);/);
  return m ? Number(m[1]) : 1;
}

function replay(dir: string, entries: VerifyEntry[]): { id: string; ok: boolean; why: string }[] {
  const runner = path.join(dir, 'scripts', '_replay-run.ts');
  copyFileSync(path.join(ROOT, 'scripts', 'replay-run.ts'), runner);
  const r = spawnSync(process.execPath, [path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs'), runner], { cwd: dir, input: JSON.stringify(entries), encoding: 'utf8', maxBuffer: 64 << 20 });
  if (r.status !== 0) throw new Error(`replay failed in ${dir}: ${r.stderr.slice(-800)}`);
  return JSON.parse(r.stdout);
}

const editions = process.argv.slice(2).filter((a) => SITES[a]);
for (const ed of editions.length ? editions : Object.keys(SITES)) {
  const base = SITES[ed];
  const res = await fetch(`${base}/admin/verify/pending`, { headers: auth });
  if (!res.ok) {
    console.log(`${ed}: pending failed ${res.status}`);
    continue;
  }
  const pending = (await res.json()) as VerifyEntry[];
  if (!pending.length) {
    console.log(`${ed}: nothing waiting`);
    continue;
  }
  const byBuild = new Map<string, VerifyEntry[]>();
  for (const e of pending) byBuild.set(e.build, [...(byBuild.get(e.build) ?? []), e]);
  const results: { id: string; ok: boolean; why: string; old?: true }[] = [];
  const perBuild: string[] = [];
  for (const [build, list] of byBuild) {
    const dir = checkoutFor(build);
    if (!dir) {
      for (const e of list) results.push({ id: e.id, ok: false, why: `이전 빌드 (${build}): 검증 불가`, old: true });
      perBuild.push(`${build || '(no build)'}: ${list.length} old (build not found: no badge, kept)`);
      continue;
    }
    // the general pool: replay only with a checkout of the same roster (config ROSTER; a record without one = 1)
    const have = rosterOf(dir);
    const mismatch = list.filter((e) => (e.roster ?? 1) !== have);
    for (const e of mismatch) results.push({ id: e.id, ok: false, why: `장수 목록 ${e.roster ?? 1} != ${have} (${build}): 검증 불가`, old: true });
    if (mismatch.length) perBuild.push(`${build}: ${mismatch.length} with another roster (no badge, kept)`);
    const same = list.filter((e) => (e.roster ?? 1) === have);
    if (!same.length) continue;
    let ok = 0;
    let rej = 0;
    let res = replay(dir, same);
    // a rejection is final only from the build's own commit, checked out clean: one reached here (this checkout) is
    // replayed again in a worktree of that commit, and that answer counts (nobody hidden by a local file)
    const rejIds = res.filter((r) => !r.ok).map((r) => r.id);
    if (dir === ROOT && rejIds.length) {
      const clean = checkoutFor(build, true);
      if (clean) {
        const again = new Map(replay(clean, same.filter((e) => rejIds.includes(e.id))).map((r) => [r.id, r]));
        res = res.map((r) => again.get(r.id) ?? r);
        perBuild.push(`${build}: ${rejIds.length} rejection(s) re-checked in a clean worktree, ${[...again.values()].filter((r) => !r.ok).length} confirmed`);
      }
    }
    let held = 0;
    for (const r0 of res) {
      const e = list.find((x) => x.id === r0.id)!;
      // 보류 (the user's call, 2026-11-21): a replay that ends HOLD_GAP or more rounds before the claimed round looks like
      // our own replay going wrong (an input / unit-id misalignment), not like a doctored result - it is not hidden: it
      // goes back as "cannot be checked" (old: no badge, stays in the rankings) and its entry is kept to be looked at.
      // Smaller gaps (an inflated damage / kills / round) and the speed / 완전 정복 checks still reject.
      const gap = /라운드 (\d+) > 재현 (\d+)/.exec(r0.why);
      const hold = !r0.ok && !!gap && Number(gap[1]) - Number(gap[2]) >= HOLD_GAP;
      const r = hold ? { ...r0, why: `보류 (재현이 크게 어긋남, 확인 필요): ${r0.why}`, old: true as const } : r0;
      console.log(`${ed} ${r.ok ? 'OK ' : hold ? 'HOLD' : 'REJ'} ${e.nick} (${e.pub}) ${e.src} round ${e.claim.round}: ${r.why}`);
      // a rejection or a hold: the whole entry (its input log) kept here first - the server deletes it once the result is
      // in, and a wrong one can only be traced from it (private folder: players' pubs and logs, never committed)
      if (!r0.ok) {
        mkdirSync(REJECTED, { recursive: true });
        writeFileSync(path.join(REJECTED, `${ed}-${hold ? 'held' : 'rej'}-${e.id}.json`), JSON.stringify({ ...e, why: r0.why, held: hold, checkedAt: new Date().toISOString() }));
      }
      results.push(r);
      if (r.ok) ok++;
      else if (hold) held++;
      else rej++;
    }
    if (held) perBuild.push(`${build}: ${held} held (보류: not hidden, entries in ${REJECTED})`);
    perBuild.push(`${build}: ${ok} verified, ${rej} rejected`);
  }
  for (const line of perBuild) console.log(`${ed} build ${line}`);
  if (!results.length) continue;
  const post = await fetch(`${base}/admin/verify/result`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify(results) });
  console.log(`${ed}: ${post.ok ? JSON.stringify(await post.json()) : `result failed ${post.status}`}`);
}
