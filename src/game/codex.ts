// 장수 도감 (title screen): every general, every general event / 조합 and the kingdoms' synergies. Everything comes from
// the build itself (the roster, the skill text built from BALANCE, the event / synergy config, portraits, sprites and
// the event art): no server request. The numbers are always the live config's.
//   tab 장수: a filterable grid (kingdom, tier, category, name) -> a general's page (art, portrait, skill, base numbers,
//            counters, its events / 조합)
//   tab 조합 이벤트: each event with its art, members (-> their page), effect and rule
//   tab 진영 시너지: per kingdom the N-general synergy, the 진영 통일 (realm.need of the kingdom's generals) and its members
// "써 봄" marks: the generals of my own profile when it was loaded this visit (기록지), else none.

import { MYTH, MYTH_IDS, MYTH_ONLY, MYTH_SKILL } from '../../config/mythic';
import { mythMade } from './mythic-ui';
import { BALANCE, CATEGORIES, GENERALS, type Category } from '../../config/balance';
import { createSim, getDef, unitRangeOf, type UnitDef } from '../sim';
import { CATEGORY_ICON, counterLine, fiveBuffText, portraitUrl, shortSkill, splitSkill, unitNumbers } from './unitcard';
import { GENERAL_INFO } from './generalInfo';
import { CATEGORY_KO, TIER_KO } from './scene';
import { flagHtml, kingdomColor } from './kingdoms';
import { COMBO_DETAIL, COMBO_EFFECT } from './combofx';
import { REALM_EFFECT } from './realmfx';
import { fmtDmg } from './fmt';
import { myProfileCache, season1Of } from './records-ui';
import { account } from './auth';
import { everAwakened, noteAwakened } from './awakenLog';
import { champSeen, noteChamps } from './champLog';
import { itemEffect, itemIcon, itemSeen } from './items-ui';
import { DUEL_ITEM, ITEM_GRADES, ITEMS } from '../../config/items';
import { CHAMPIONS } from '../../config/duel';
import champAtlas from '../../art/champions/champions.json';
const CHAMP_IMG = Object.values(import.meta.glob('../../art/champions/champions.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>)[0];
const CHAMP_FRAMES = Object.fromEntries(Object.entries(champAtlas.frames).map(([k, v]) => [k, v.frame])) as Record<string, { x: number; y: number; w: number; h: number }>;
const CHAMP_SHEET = champAtlas.meta.size;
import { weaponIconUrl, weaponOf } from './weaponArt';
import { awakenNums, awakenPlain, awakenTrigger } from './weaponText';
import OATH_ART from '../../art/events/도원결의.webp?url';
import GUARD_ART from '../../art/events/악래호치.webp?url';
import TIGER_ART from '../../art/events/강동의호랑이.webp?url';
import FIVE_ART from '../../art/events/오호대장군.webp?url';
import { t, td, tt } from '../i18n';

const SPRITES = import.meta.glob('../../art/sprites/generals/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const COMBO_ART = import.meta.glob('../../art/events/combo_*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const find = (urls: Record<string, string>, file: string) => Object.entries(urls).find(([p]) => p.endsWith(`/${file}`))?.[1] ?? '';
const esc = (t: string) => t.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);
const pct = (v: number) => `${+(v * 100).toFixed(1)}%`; // (7.5%, not 8%)

const TIERS: [string, string][] = [['rare', t('희귀')], ['legend', t('전설')], ['ancient', t('고대')]];
const ALL: UnitDef[] = TIERS.flatMap(([t]) => GENERALS[t as 'rare' | 'legend' | 'ancient'].map((g) => getDef(`g:${g.name}`)));
const byId = new Map(ALL.map((d) => [d.skill!, d]));
const KINGDOMS = ['위', '촉', '오', '군웅', '조선', '일본'];
const nameOf = (id: string) => td(byId.get(id)?.name ?? id);

/** Every general event and 조합: its art, members, effect (one line, or per member) and title. */
interface Ev {
  id: string;
  name: string;
  han?: string;
  art: string;
  members: string[];
  effect: string;
  per?: [string, string][]; // per member, when they differ
}
const CB = BALANCE.combos as Record<string, { name: string; han: string; members: readonly string[] }>;
const EVENTS: Ev[] = [
  { id: 'oath', name: t('도원결의'), han: '桃園結義', art: OATH_ART, members: BALANCE.oath.generals, effect: tt`세 장수 공격력 +${pct(BALANCE.oath.atk)}` },
  { id: 'guard', name: t('악래와 호치'), han: '惡來虎癡', art: GUARD_ART, members: BALANCE.guard.generals, effect: tt`세 장수 공격 속도 +${pct(BALANCE.guard.speed)}` },
  { id: 'tiger', name: t('강동의 호랑이'), han: '江東之虎', art: TIGER_ART, members: BALANCE.tiger.generals, effect: tt`세 장수 치명타 확률 +${pct(BALANCE.tiger.crit)} (피해 ${BALANCE.synergy.critMult}배)` },
  {
    id: 'five',
    name: t('오호대장군'),
    han: '五虎大將軍',
    art: FIVE_ART,
    members: BALANCE.five.generals,
    effect: t('다섯 장수가 각자 강해져요'),
    per: BALANCE.five.generals.map((m) => [m, fiveBuffText(m)]),
  },
  ...Object.entries(CB).map(([id, c]) => ({ id, name: c.name, han: c.han, art: find(COMBO_ART, `combo_${id}.png`), members: [...c.members], effect: COMBO_EFFECT[id] ?? '', ...(Array.isArray(COMBO_DETAIL[id]) ? { per: COMBO_DETAIL[id] as [string, string][] } : { effect: String(COMBO_DETAIL[id] ?? COMBO_EFFECT[id] ?? '') }) })),
];
/** The events a general is in. */
const eventsOf = (id: string) => EVENTS.filter((e) => e.members.includes(id));

/** The base numbers of a general alone (no upgrades, synergies or events): from a fresh sim. */
function baseNumbers(d: UnitDef) {
  const s = createSim(1);
  const u = { id: 1, team: 0 as const, def: d.key, cell: 0, slot: -1, cooldown: 0 };
  s.units.push(u);
  const n = unitNumbers(s, u);
  return { atk: n.atk, secs: n.secs, dps: n.dps, range: unitRangeOf(s, u, d) };
}

const stars = (tier: number) => `<span class="tmark tier-${tier}">${'★'.repeat(tier + 1)}</span>`;
const catChip = (c: Category) => `<span class="cat cat-${c}">${CATEGORY_ICON[c]}${CATEGORY_KO[c]}</span>`;
const kchip = (k: string | undefined) => (k ? flagHtml(k, 'm') : '');
const face = (d: UnitDef, cls = '') => {
  const url = portraitUrl(d);
  return `<span class="cxface ptier-${d.tier} ${cls}">${url ? `<img src="${url}" alt="" loading="lazy">` : ''}</span>`;
};

/** My generals from my own profile loaded this visit (기록지 / 내 기록): top-3 and field generals, every mode. */
function usedSet(): Set<string> {
  const pr = myProfileCache();
  const out = new Set<string>();
  if (!pr) return out;
  for (const p of [pr, pr.four]) {
    if (!p) continue;
    for (const k of [...Object.keys(p.gens ?? {}), ...Object.keys(p.mains ?? {})]) out.add(k);
  }
  return out;
}

/** The generals (ids) I have ever awakened: this browser's list + my record's, when it was loaded this visit. */
function awakenedSet(): Set<string> {
  const pr = myProfileCache();
  const ids = (names: string[]) => names.map((n) => ALL.find((d) => d.name === n)?.skill ?? '').filter(Boolean);
  if (pr) for (const p of [pr, pr.four]) if (p?.awk) noteAwakened(ids(Object.keys(p.awk)));
  const s1 = season1Of(account()?.nick ?? pr?.nick); // (season 1's unlocks stay: the frozen file, no request)
  if (s1?.awk) noteAwakened(ids(s1.awk));
  return everAwakened();
}

/** 무기 각성 on a general's page: the weapon (its art once I have awakened him), the awakened skill. */
function weaponHtml(d: UnitDef, woke: boolean): string {
  const w = weaponOf(d.skill);
  if (!w) return '';
  return tt`<div class="cxweapon ${woke ? 'woke' : 'locked'}"><img src="${weaponIconUrl(w.id)}" alt="">
    <div><b>${woke ? esc(td(w.weapon)) : '???'}</b> ${woke ? `<small>${esc(w.hanja ?? '')} · ${esc(td(w.type))}</small>` : t('<small>각성하면 무기 그림이 열려요</small>')}${woke ? t(' <i class="cxused">⚔ 각성함</i>') : ''}
    <div class="cxskill"><b>각성 · ${esc(w.skill)}</b> <small>${esc(awakenTrigger(w))}</small><p>${esc(awakenPlain(w.fx))}</p><p class="dim small">${esc(awakenNums(w.fx))} · 공격력 +${Math.round(BALANCE.awaken.atk[(['rare', 'legend', 'ancient'] as const)[d.tier - 3]] * 100)}%</p></div></div></div>`;
}

export function showCodex(start?: { tab?: 'gen' | 'ev' | 'syn' | 'champ' | 'item' | 'myth'; general?: string; event?: string }) {
  document.querySelector('.codexmodal')?.remove();
  const m = document.createElement('div');
  m.className = 'modal creditsmodal codexmodal';
  m.innerHTML = t(`<div class="win hanji"><div class="winhead wood"><b>장수 도감</b><button class="icon">✕</button></div><div class="winbody">
    <div class="modetabs cxtabs"><button class="wbtn" data-t="gen">장수</button><button class="wbtn" data-t="ev">조합 이벤트</button><button class="wbtn" data-t="syn">진영 시너지</button><button class="wbtn" data-t="champ">일기토 적장</button><button class="wbtn" data-t="item">일기토 장비</button><button class="wbtn" data-t="myth">신화</button></div>
    <div class="cxbody"></div></div></div>`);
  const body = m.querySelector<HTMLDivElement>('.cxbody')!;
  const close = () => m.remove();
  m.querySelector<HTMLButtonElement>('.winhead button')!.onclick = close;
  m.onclick = (e) => {
    if (e.target === m) close();
  };
  document.body.append(m);
  const used = usedSet();
  const woke = awakenedSet();
  const filter = { k: '', t: '', c: '', q: '' };
  let sheet = false; // phones: the filter sheet is open

  const setTab = (t: 'gen' | 'ev' | 'syn' | 'champ' | 'item' | 'myth') => m.querySelectorAll<HTMLButtonElement>('.cxtabs [data-t]').forEach((b) => b.classList.toggle('on', b.dataset.t === t));
  m.querySelectorAll<HTMLButtonElement>('.cxtabs [data-t]').forEach((b) => {
    b.onclick = () => (b.dataset.t === 'gen' ? grid() : b.dataset.t === 'ev' ? events() : b.dataset.t === 'champ' ? champions() : b.dataset.t === 'item' ? itemsTab() : b.dataset.t === 'myth' ? mythTab() : synergies());
  });
  /** Links inside a tab: a general's page, an event. */
  const wire = () => {
    body.querySelectorAll<HTMLElement>('[data-gen]').forEach((a) => (a.onclick = () => general(a.dataset.gen!)));
    body.querySelectorAll<HTMLElement>('[data-ev]').forEach((a) => (a.onclick = () => events(a.dataset.ev)));
  };

  // ---------------------------------------------------------------- 장수
  function grid() {
    setTab('gen');
    const btn = (key: 'k' | 't' | 'c', v: string, label: string) => `<button class="wbtn cxf ${filter[key] === v ? 'on' : ''}" data-f="${key}" data-v="${v}">${label}</button>`;
    const nOn = (['k', 't', 'c', 'q'] as const).filter((k) => filter[k]).length;
    // phones: the filters and the search sit in a bottom sheet behind one 필터 button (style.css html.phonecam)
    body.innerHTML = tt`
      <button class="wbtn cxfbtn ${nOn ? 'on' : ''}">${t('필터')}${nOn ? ` ${nOn}` : ''}</button>
      <div class="cxfilters ${sheet ? 'open' : ''}">
        <div class="cxrow">${btn('k', '', t('전체'))}${KINGDOMS.map((k) => btn('k', k, flagHtml(k, 's') + t(k))).join('')}</div>
        <div class="cxrow">${btn('t', '', t('전체'))}${TIERS.map(([, ko], i) => btn('t', String(i + 3), `${stars(i + 3)} ${ko}`)).join('')}</div>
        <div class="cxrow">${btn('c', '', t('전체'))}${CATEGORIES.map((c) => btn('c', c, catChip(c))).join('')}</div>
        <input class="cxsearch" placeholder="이름으로 찾기" value="${esc(filter.q)}" maxlength="8">
        <button class="wbtn cxfdone">${t('닫기')}</button>
      </div>
      <div class="cxgrid"></div>
      ${used.size ? t('<p class="dim small">✔ 써 봄: 내 기록에 남은 장수 (팀 상위 3명 / 끝날 때 필드)</p>') : ''}`;
    const cards = body.querySelector<HTMLDivElement>('.cxgrid')!;
    const draw = () => {
      const list = ALL.filter(
        (d) => (!filter.k || d.faction === filter.k) && (!filter.t || String(d.tier) === filter.t) && (!filter.c || d.category === filter.c) && (!filter.q || td(d.name).includes(filter.q)),
      );
      cards.innerHTML =
        list
          .map(
            (d) => `<button class="tile cxcard ptier-${d.tier}" data-gen="${d.skill}">
              ${face(d)}
              <span class="cxname">${esc(td(d.name))}${used.has(d.key) ? t(' <i class="cxused" title="써 봄">✔</i>') : ''}${woke.has(d.skill!) ? t(' <i class="cxwoke" title="무기 각성함">⚔</i>') : ''}</span>
              <span class="cxmeta">${stars(d.tier)}${CATEGORY_ICON[d.category]}${kchip(d.faction)}</span>
            </button>`,
          )
          .join('') || t('<p class="dim">조건에 맞는 장수가 없어요</p>');
      cards.querySelectorAll<HTMLElement>('[data-gen]').forEach((a) => (a.onclick = () => general(a.dataset.gen!)));
    };
    body.querySelectorAll<HTMLButtonElement>('[data-f]').forEach((b) => {
      b.onclick = () => {
        filter[b.dataset.f as 'k' | 't' | 'c'] = b.dataset.v!;
        grid();
      };
    });
    const sheetEl = body.querySelector<HTMLDivElement>('.cxfilters')!;
    body.querySelector<HTMLButtonElement>('.cxfbtn')!.onclick = () => sheetEl.classList.toggle('open', (sheet = !sheet));
    body.querySelector<HTMLButtonElement>('.cxfdone')!.onclick = () => {
      sheet = false;
      grid(); // (the 필터 button shows how many are on)
    };
    const q = body.querySelector<HTMLInputElement>('.cxsearch')!;
    q.oninput = () => {
      filter.q = q.value.trim();
      draw();
    };
    draw();
  }

  function general(id: string) {
    const d = byId.get(id);
    if (!d) return grid();
    setTab('gen');
    const info = GENERAL_INFO[d.name];
    const sk = splitSkill(info?.skill ?? '');
    const n = baseNumbers(d);
    const c = counterLine(d.category);
    const evs = eventsOf(id);
    const sprite = find(SPRITES, `${id}.png`);
    const anyKingdom = d.faction && BALANCE.synergy.anyKingdom.includes(d.faction);
    body.innerHTML = tt`
      <button class="linkbtn cxback">← 장수 목록</button>
      <div class="cxdetail ptier-${d.tier}">
        <div class="cxart">${sprite ? `<img src="${sprite}" alt="${esc(td(d.name))}">` : ''}</div>
        <div class="cxinfo">
          <div class="cxhead">${face(d, 'big')}<div><b class="cxbig">${esc(td(d.name))}</b>${used.has(d.key) ? t(' <i class="cxused">✔ 써 봄</i>') : ''}
            <div class="cxmeta">${stars(d.tier)} <b class="tier-${d.tier}">${TIER_KO[d.tier]}</b> ${catChip(d.category)} ${kchip(d.faction)}${d.faction ? ` <span>${esc(td(d.faction))}</span>` : ''}</div></div></div>
          <div class="cxskill"><b>${esc(td(sk.name))}</b>${sk.when ? ` <small>${esc(sk.when)}</small>` : ''}<p>${esc(shortSkill(sk.desc))}</p></div>
          ${weaponHtml(d, woke.has(id))}
          <div class="cxstats">
            <div><i>공격력</i><b>${fmtDmg(Math.round(n.atk))}</b></div>
            <div><i>공격 속도</i><b>${n.secs.toFixed(2)}초</b></div>
            <div><i>사거리</i><b>${n.range.toFixed(1)}칸</b></div>
            <div class="dps"><i>초당 피해</i><b>${fmtDmg(Math.round(n.dps))}</b></div>
          </div>
          <p class="dim small">기본값 (강화·시너지·이벤트 없이)</p>
          <div class="cxcounter"><span class="cgood">강한 상대 ${catChip(c.good)}</span><span class="cbad">약한 상대 ${catChip(c.bad)}</span></div>
          ${anyKingdom ? t('<p class="small">모든 진영 시너지에 +1명으로 셉니다 (진영 통일에는 세지 않아요)</p>') : ''}
          <div class="cxchips">${evs.length ? tt`<i>소속 조합</i>${evs.map((e) => `<button class="wbtn cxchip" data-ev="${e.id}">${esc(td(e.name))}</button>`).join('')}` : t('<i class="dim">소속 조합 없음</i>')}</div>
        </div>
      </div>`;
    body.querySelector<HTMLButtonElement>('.cxback')!.onclick = () => grid();
    wire();
  }

  // ---------------------------------------------------------------- 조합 이벤트
  function events(focus?: string) {
    setTab('ev');
    body.innerHTML = tt`
      <p class="small cxrule">멤버가 <b>한 플레이어의 필드</b>에 모두 있으면 켜져요 (등급 무관, 4인용은 공유 통로에 둔 자기 유닛 포함). 하나라도 빠지면 꺼지고, 다시 모이면 또 켜져요. <b>2인 경쟁</b>: 자기 필드만 세고, 자기 장수에게만 적용돼요.</p>
      <div class="cxevents">${EVENTS.map(
        (e) => `<div class="cxev" id="cxev-${e.id}">
          ${e.art ? `<img class="cxevart" src="${e.art}" alt="" loading="lazy">` : ''}
          <div class="cxevbody">
            <b class="cxevname">${esc(td(e.name))}${e.han ? ` <small>${esc(e.han)}</small>` : ''}</b>
            <div class="cxmembers">${e.members.map((mid) => { const d = byId.get(mid); return d ? `<button class="tile cxmember" data-gen="${mid}" title="${esc(td(d.name))}">${face(d)}<span>${esc(td(d.name))}</span></button>` : ''; }).join('')}</div>
            ${e.per ? `<ul class="cxper">${e.per.map(([mid, t]) => `<li><b>${esc(nameOf(mid))}</b> ${esc(t)}</li>`).join('')}</ul>` : `<p>${esc(e.effect)}</p>`}
          </div>
        </div>`,
      ).join('')}</div>`;
    // (its own text: the rule above keeps its translation)
    body.querySelector('.cxrule')?.insertAdjacentHTML('afterend', t(`<p class="small cxrule">피해 %는 그 장수의 일반 공격 한 번의 피해 기준이에요 (강화·버프 포함, 치명타 없음). 'N초마다'는 켜진 뒤 N초에 처음 발동하고, 닿는 적이 없으면 생길 때까지 기다려요. '가장 앞선 적'은 성에 가장 가까운 적이에요.</p>`));
    wire();
    if (focus) {
      const el = body.querySelector<HTMLElement>(`#cxev-${focus}`);
      el?.classList.add('focus');
      el?.scrollIntoView({ block: 'center' });
    }
  }

  // ---------------------------------------------------------------- 진영 시너지
  function synergies() {
    setTab('syn');
    const S = BALANCE.synergy;
    const R = BALANCE.realm;
    const WHAT: Record<string, string> = { atk: t('공격력'), speed: t('공격 속도'), skill: t('스킬 쿨다운·발동률'), crit: t('치명타 확률'), range: t('사거리'), hunt: t('희귀 이상 적에게 주는 피해') };
    const any = ALL.filter((d) => d.faction && S.anyKingdom.includes(d.faction));
    body.innerHTML = tt`
      <p class="small cxrule"><b>진영 시너지</b>: 한 플레이어 필드에 같은 진영 장수가 <b>${S.from}명 이상</b>이면 N명 × ${pct(S.perGeneral)}가 <b>맵의 모든 유닛</b>에 적용돼요${any.length ? tt` (${any.map((d) => esc(d.name)).join('·')}은 모든 진영에 +1명)` : ''}. <b>진영 통일</b>: 한 진영 장수 13명 중 <b>${R.need}명 이상</b>이 팀 필드를 합쳐 동시에 있으면 켜져요. <b>2인 경쟁</b>: 둘 다 자기 필드만 세고 자기 유닛에만 적용돼요.</p>
      <div class="cxkingdoms">${R.kingdoms
        .map((k) => {
          const members = ALL.filter((d) => d.faction === k);
          const eff = WHAT[S.effect[k]];
          return tt`<div class="cxkingdom" style="--kc:${kingdomColor(k)}">
            <div class="cxkhead">${flagHtml(k, 'l')}<b>${esc(td(k))}</b></div>
            <p><b>${esc(td(k))} 시너지</b>: ${S.from}명부터 · ${eff} 상승 (예: ${S.from}명 +${Math.round(S.from * S.perGeneral * 100)}%, 9명 +${Math.round(9 * S.perGeneral * 100)}%)${S.effect[k] === 'crit' ? tt` · 치명타 피해 ${S.critMult}배` : ''}</p>
            <p><b>${esc(td(R.names[k]))}</b> (${members.length}명 중 ${R.need}명): ${esc(REALM_EFFECT[k])}</p>
            <div class="cxmembers">${members.map((d) => `<button class="tile cxmember" data-gen="${d.skill}" title="${esc(td(d.name))}">${face(d)}<span>${esc(td(d.name))}</span></button>`).join('')}</div>
          </div>`;
        })
        .join('')}</div>`;
    wire();
  }

  // ---------------------------------------------------------------- 일기토 적장 (met / beaten)
  function champions() {
    setTab('champ');
    noteChamps(myProfileCache()?.one?.champ);
    const seen = champSeen();
    const met = CHAMPIONS.filter((c) => seen[c.id]).length;
    const beat = CHAMPIONS.filter((c) => seen[c.id] === 2).length;
    const CAT: Record<string, string> = { sword: t('검'), spear: t('창'), cavalry: t('기병'), bow: t('궁'), strategist: t('책략') };
    body.innerHTML = `<p class="small cxrule">${tt`1인 플레이에서 드물게 열리는 <b>일기토</b>의 적장이에요. 만난 적장 <b>${met}</b>/${CHAMPIONS.length} · 격파 <b>${beat}</b>/${CHAMPIONS.length}`}</p>
      <div class="cxkingdoms">${BALANCE.factions
        .map((f, i) => `<div class="cxkingdom cxchamps"><div class="cxkhead"><b>${esc(td(f))}</b></div><div class="cxmembers">${CHAMPIONS.filter((c) => c.theme === i)
          .map((c) => {
            const v = seen[c.id] ?? 0;
            const name = v ? esc(td(c.name)) : '???';
            const tip = v ? `${td(c.name)} (${c.han}) · ${CAT[c.category]}${c.pair ? ` · ${tt`명승부: ${c.pair.map((p) => td(p)).join(', ')}`}` : ''}` : t('아직 만나지 않았어요');
            const fr = CHAMP_FRAMES[`${c.id}_base`];
            const pic = fr && CHAMP_IMG ? `<i class="cxchampimg" style="background-image:url(${CHAMP_IMG});background-size:${(CHAMP_SHEET.w * 64) / fr.h}px ${(CHAMP_SHEET.h * 64) / fr.h}px;background-position:-${(fr.x * 64) / fr.h}px -${(fr.y * 64) / fr.h}px;width:${(fr.w * 64) / fr.h}px"></i>` : '';
            return `<div class="tile cxchamp ${v === 2 ? 'beat' : v ? 'met' : 'unknown'}" title="${esc(tip)}">${pic || `<b class="cxhan">${v ? esc(c.han) : '?'}</b>`}<span>${name}</span><small>${v === 2 ? t('격파') : v ? t('만남') : ''}</small></div>`;
          })
          .join('')}</div></div>`)
        .join('')}</div>`;
  }

  // ---------------------------------------------------------------- 신화 (made / not yet)
  function mythTab() {
    setTab('myth');
    const made = mythMade();
    body.innerHTML = `<p class="small cxrule">${tt`같은 고대 장수 ${MYTH.need}명을 모으면 하나의 <b class="tier-6">신화</b> 장수로 합칠 수 있어요. 원래 스킬과 각성은 그대로, 신화 스킬이 더해져요. 만든 신화 <b>${MYTH_IDS.filter((i) => made.has(i)).length}</b>/${MYTH_IDS.length}`}</p>
      <div class="cxmyths">${MYTH_IDS.map((id) => {
        const only = MYTH_ONLY.find((g) => g.id === id);
        const d = ALL.find((x) => x.skill === id) ?? (only ? getDef(`g:${only.name}`) : undefined);
        if (!d) return '';
        const on = made.has(id);
        const sk = MYTH_SKILL[id];
        const url = portraitUrl(d, true);
        return `<div class="tile cxcard cxmyth ptier-6 ${on ? 'made' : 'unknown'}" data-gen="${esc(d.name)}"><img src="${url}" alt="" style="${on ? '' : 'filter:grayscale(1) brightness(0.55)'}"><div><b class="tier-6">${esc(td(d.name))}</b> <small>${on ? t('만듦') : t('아직')}</small><p><b>${esc(t(sk.name))}</b> · ${esc(t(sk.text))}</p></div></div>`;
      }).join('')}</div>`;
    wire();
  }

  // ---------------------------------------------------------------- 일기토 장비 (unseen / seen / got)
  function itemsTab() {
    setTab('item');
    const seen = itemSeen();
    const got = ITEMS.filter((i) => seen[i.id] === 2).length;
    const met = ITEMS.filter((i) => seen[i.id]).length;
    body.innerHTML = `<p class="small cxrule">${tt`일기토에서 이기면 받는 장비예요 (그 판에서만). 본 장비 <b>${met}</b>/${ITEMS.length} · 얻은 장비 <b>${got}</b>/${ITEMS.length}`}<br>${esc(t('말: 기병으로도 계산 (상성은 유리한 쪽) · 기병이 타면 효과 1.5배'))} · ${esc(t('명마가 주인을 만나면 효과 1.3배'))}</p>
      <div class="cxkingdoms">${[3, 2, 1, 0]
        .map((g) => `<div class="cxkingdom cxitems"><div class="cxkhead"><b class="ig${g}">${esc(t(ITEM_GRADES[g]))}</b> <small>${tt`확률 ${DUEL_ITEM.odds[g]}%`}</small></div><div class="cxmembers">${ITEMS.filter((i) => i.grade === g)
          .map((i) => {
            const v = seen[i.id] ?? 0;
            const tip = v ? `${td(i.name)} · ${itemEffect(i)}${i.owners ? ` · ${tt`주인: ${i.owners.map((o) => td(o)).join(', ')}`}` : ''}` : t('아직 보지 못했어요');
            return `<div class="tile cxitem ${v === 2 ? 'got' : v ? 'seen' : 'unknown'}" title="${esc(tip)}">${itemIcon(i, 30)}<span>${v ? esc(td(i.name)) : '???'}</span><small>${v ? esc(itemEffect(i)) : ''}</small></div>`;
          })
          .join('')}</div></div>`)
        .join('')}</div>`;
  }

  if (start?.general) general(start.general);
  else if (start?.tab === 'ev') events(start.event);
  else if (start?.tab === 'syn') synergies();
  else if (start?.tab === 'champ') champions();
  else if (start?.tab === 'item') itemsTab();
  else if (start?.tab === 'myth') mythTab();
  else grid();
}
