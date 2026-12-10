// 게임 상세: a recorded game's end-of-game screen again (my records, another player's records, a ranking's game).
// One GET per game (/api/game: immutable, served from the edge cache after its first view), kept for this visit.
// The same layout as the end-of-game summary (src/game/summary.ts) plus the end lineup; games recorded before the
// details existed (2026-11-02) show "상세 기록 없음".

import { titleTag } from './titles';
import { detailGens, type GameDetail } from '../net/records';
import { getDef, isBossRound } from '../sim';
import { clearedLoss, gameClock, soldiersLabel, summaryHtml, type RankRow, type Summary } from './summary';
import { t, td, tt } from '../i18n';

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);
const httpBase = (ws: string) => ws.replace(/^ws/, 'http');
type Hidden = { hidden: 1; dly: string }; // today's 오늘의 도전 of another player: shown after the day ends
const cache = new Map<string, Promise<GameDetail | Hidden | null>>();

function load(server: string, pub: string, at: number, season?: number): Promise<GameDetail | Hidden | null> {
  const q = `/game?season=${season ?? ''}&p=${encodeURIComponent(pub)}&at=${at}`;
  let p = cache.get(q);
  if (!p) {
    const get = async (headers?: Record<string, string>) => {
      const r = await fetch(`${httpBase(server)}${q}`, headers ? { headers } : undefined);
      if (!r.ok) throw new Error(String(r.status));
      return (await r.json()) as GameDetail | Hidden | null;
    };
    // hidden: my own game of today asks again with who I am (the server shows it only to its player)
    p = get().then(async (d) => {
      if (!d || !('hidden' in d)) return d;
      const [{ myPub, myUid }, { validAccount }] = await Promise.all([import('./records-ui'), import('./auth')]); // (records-ui needs a page: not loaded by tests)
      if (pub !== (await myPub())) return d;
      const acct = validAccount();
      return get({ 'X-Samguk-U': myUid(), ...(acct ? { 'X-Samguk-T': acct.token } : {}) });
    });
    p.then((d) => d && 'hidden' in d && cache.delete(q), () => cache.delete(q)); // (failed or hidden: asked again next time)
    cache.set(q, p);
  }
  return p;
}

const defOf = (name: string) => {
  try {
    return getDef(`g:${name}`);
  } catch {
    return undefined; // (a general this build does not know)
  }
};

const MODE_NAME: Record<number, string> = { 1: t('개인 플레이'), 2: t('2인 협동'), 3: t('축성'), 4: t('4인 협동'), 5: t('증강 개인') };

/** The summary screen's model from a stored detail. */
export function detailSummary(d: GameDetail): Summary {
  const total = d.tot || 1;
  const gens = detailGens(d);
  const rows: RankRow[] = gens
    .filter((g) => g.dmg > 0)
    .map((g) => ({ team: d.team, key: `g:${g.name}`, name: td(defOf(g.name)?.name ?? g.name), dmg: g.dmg, share: g.dmg / total, copies: g.n, ...(g.sec >= 1 ? { fdps: g.dmg / g.sec } : {}) }));
  if (d.sol > 0) rows.push({ team: d.team, key: '', name: soldiersLabel(), dmg: d.sol, share: d.sol / total });
  rows.sort((a, b) => b.dmg - a.dmg);
  const top = rows.find((r) => r.key && defOf(r.key.slice(2)));
  const rd = d.rd ? d.rd.split(',').map((x) => (parseInt(x, 36) || 0) * 1000) : [];
  const rl = d.rl ? d.rl.split(',').map((x) => parseInt(x, 36) || 0) : [];
  const rounds = rd.map((_, i) => d.round - rd.length + 1 + i);
  const sec = rl.reduce((a, b) => a + b, 0);
  // (the header's time is game time - the sim's ticks, 1.3x / 2배속 2.6x real time; this one is real time seated)
  const lines = [tt`실제 플레이 시간: ${Math.floor(d.ms / 60000)}분 ${String(Math.floor(d.ms / 1000) % 60).padStart(2, '0')}초`];
  if (d.up && !d.ag) lines.push(tt`강화 단계: ${d.up.join(' / ')}`); // (증강 개인: its own 장수 강화, augHtml)
  if (d.awk) lines.push(tt`무기 각성 ${d.awk}명`);
  lines.push(new Date(d.at).toLocaleString('ko-KR'));
  // ('clear': past round 90 - the record's clear - then the game ended without the conquest: a defeat at d.round)
  const res = d.res === 'conq' ? { text: t('완전 정복'), good: true } : d.res === 'clear' ? { text: clearedLoss(), good: false } : { text: t('패배'), good: false };
  return {
    head: { mode: MODE_NAME[d.mode] ?? '', easy: !!d.easy, round: d.round, clock: gameClock(sec), result: res, vs: '' },
    mvp: top ? { ...top, tier: defOf(top.key.slice(2))!.tier, ...(d.ag && d.kl !== undefined ? { kills: d.kl } : {}) } : null,
    ...(d.ag ? { aug: true } : {}),
    rows,
    chart: { teams: [d.team], series: [rd.map((v, i) => v / Math.max(1, rl[i] ?? 1))], rounds, boss: rounds.filter((r) => isBossRound(r)) },
    lines,
    line: gens.filter((g) => g.n > 0 && defOf(g.name)).map((g) => ({ key: `g:${g.name}`, name: td(defOf(g.name)!.name), n: g.n, tier: defOf(g.name)!.tier })),
  };
}

/** 증강 개인: the 장수 강화 levels and the cards picked (in order; hover / long-press: the card's text). */
async function augHtml(ag: NonNullable<GameDetail['ag']>): Promise<string> {
  const [{ AUG }, { AUG_CARD }, { cardText, loadAugText, questOf }, { cardIcon, RARITY_CLASS }, { TRACKS, pct }] = await Promise.all([
    import('../../config/augment'),
    import('../sim/aug'),
    import('./aug-text'),
    import('./augicons'),
    import('./aug-bar'),
  ]);
  await loadAugText();
  const up = ag.up
    ? `<div class="gdups">${TRACKS.map(({ k, name }) => {
        const lv = ag.up![k] ?? 0;
        return `<span><b>${esc(t(name))}</b> ${esc(tt`Lv ${lv}`)} <em>+${pct(lv * AUG.up[k].v)}</em></span>`;
      }).join('')}</div>`
    : `<p class="dim small">${esc(t('기록 없음'))}</p>`;
  const cards = ag.c
    .filter((id) => AUG_CARD[id])
    .map((id) => {
      const c = AUG_CARD[id];
      const tx = cardText(c);
      return `<div class="augrowi ${RARITY_CLASS[c.r]}" title="${esc(tx.reward)}">${cardIcon((questOf(c) ?? c.b[0]).id, 128)}<span><b>${esc(tx.name)}</b></span></div>`;
    });
  return `<section class="sbox gdaug"><h3>${esc(t('장수 강화'))}</h3>${up}<h3>${esc(tt`고른 증강 ${cards.length}`)}</h3><div class="gdcards">${cards.join('') || `<p class="dim small">${esc(t('아직 고른 증강이 없습니다'))}</p>`}</div></section>`;
}

/** Open a recorded game's details (read only, anyone's). */
export async function openGameDetail(server: string, pub: string, at: number, season?: number) {
  const m = document.createElement('div');
  m.className = 'modal creditsmodal resultmodal sumry gdmodal';
  m.innerHTML = t(`<div class="win hanji"><div class="winhead wood"><b>게임 상세</b><button class="icon" aria-label="닫기">✕</button></div>
    <div class="winbody"><p class="dim gdnone">불러오는 중…</p></div></div>`);
  m.querySelector<HTMLButtonElement>('.winhead button')!.onclick = () => m.remove();
  m.onclick = (e) => {
    if (e.target === m) m.remove();
  };
  document.body.append(m);
  const body = m.querySelector<HTMLDivElement>('.winbody')!;
  let d: GameDetail | Hidden | null;
  try {
    d = await load(server, pub, at, season);
  } catch {
    body.innerHTML = t('<p class="bad gdnone">불러오지 못했어요</p>');
    return;
  }
  if (d && 'hidden' in d) {
    body.innerHTML = `<p class="dim gdnone">${esc(t('오늘의 도전 · 진행 중'))}<br>${esc(t('오늘의 도전 기록은 내일 공개돼요'))}</p>`;
    return;
  }
  if (!d || d.v !== 1) {
    body.innerHTML = t('<p class="dim gdnone">상세 기록 없음</p>');
    return;
  }
  const model = detailSummary(d);
  body.innerHTML = `<p class="gdwho"><b>${esc(d.nick)}</b>${titleTag(d.ti)}</p>${summaryHtml(model)}${d.ag ? await augHtml(d.ag) : ''}`;
  const canvas = body.querySelector<HTMLCanvasElement>('#smvp');
  if (canvas && model.mvp) (await import('./unitcard')).drawPortrait(canvas, getDef(model.mvp.key)); // (the module needs a page: not loaded by tests)
}
