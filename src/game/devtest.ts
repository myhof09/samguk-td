// DEV SERVER ONLY (src/main.ts imports this module behind import.meta.env.DEV, so production builds never contain it;
// test/devflags.test.ts checks that). The 신화 play test on the 1인 map:
//   ?solo&mythic=guanyu&round=60   the game played to round 60 by the smart bot (a typical field for that round), then
//                                   the chosen mythic(s) put on free cells (comma list: several)
//   ?solo&mythic=all&round=80      one mythic at a time; the "다음 신화 ▶" dev button swaps it for the next of the 12
//   ?solo&ancients=4[&ancient=lubu] 4 copies of one ancient (default 관우, or the mythic's) in the barracks: they merge
//                                   into a mythic by themselves (the merge band / 제갈량's pick window)
// The castle never falls in these games (a test, not a record: no log is kept).
import { BALANCE, GENERALS } from '../../config/balance';
import { MYTH_IDS, MYTH_ONLY, MYTH_SKILL } from '../../config/mythic';
import { canStandOn, geoOf, getDef, smartBotCommand, step, type Unit } from '../sim';
import type { Client } from './client';

const nameOf = (id: string) => [...GENERALS.ancient, ...MYTH_ONLY].find((g) => g.id === id)?.name; // (세종대왕: mythic only)

export function mythTest(client: Client, p: URLSearchParams) {
  const round = Math.max(5, Math.min(109, Number(p.get('round')) || 40));
  const s = client.sim;
  client.inLog = null; // (a test game is never recorded)
  delete s.duelSeed;
  while (s.round < round) {
    const c = s.tick % 5 === 0 ? smartBotCommand(s, 0, 1) : undefined;
    step(s, c ? [c] : []);
    if (s.phase === 'lost') ((s.phase = 'running'), (s.castleHp = BALANCE.castle.hp));
  }
  const raw = (p.get('mythic') ?? p.get('myth') ?? '').trim();
  const all = raw === 'all';
  const want = all ? [MYTH_IDS[0]] : raw ? raw.split(',').filter((id) => nameOf(id)) : [];
  const geo = geoOf(s);
  const placed: number[] = [];
  const put = (id: string) => {
    const def = getDef(`g:${nameOf(id)}`);
    const fits = [...Array(geo.cellCount).keys()].filter((c) => canStandOn(def, c, geo));
    let cell = fits.find((c) => !s.units.some((u) => u.team === 0 && u.cell === c));
    if (cell === undefined) {
      // no free cell it can stand on: the weakest (non-mythic) general on one of them goes
      const weakest = s.units.filter((u) => u.team === 0 && fits.includes(u.cell) && !u.myth).sort((x, y) => getDef(x.def).tier - getDef(y.def).tier)[0];
      if (!weakest) return;
      s.units = s.units.filter((u) => u !== weakest);
      cell = weakest.cell;
    }
    const u: Unit = { id: s.nextId++, team: 0, def: def.key, cell, slot: -1, cooldown: 0, born: s.round, myth: 1 };
    s.units.push(u);
    placed.push(u.id);
  };
  want.forEach(put);
  // ?ancients=N: N copies of one ancient in the barracks (they merge by themselves at 4)
  const n = Math.max(0, Math.min(4, Number(p.get('ancients')) || 0));
  if (n) {
    const id = p.get('ancient') ?? (want[0] && !all ? want[0] : 'guanyu');
    const name = nameOf(id) ?? '관우';
    for (let i = 0; i < n; i++) {
      s.units = s.units.filter((u) => !(u.team === 0 && u.slot === i));
      s.units.push({ id: s.nextId++, team: 0, def: `g:${name}`, cell: -1, slot: i, cooldown: 0, born: s.round });
    }
  }
  client.onEvents(() => {
    if (s.phase === 'lost') ((s.phase = 'running'), (s.castleHp = BALANCE.castle.hp));
  });
  if (all) cycleButton(client, placed, put);
}

/** ?mythic=all: a dev button that swaps the placed mythic for the next of the 12. */
function cycleButton(client: Client, placed: number[], put: (id: string) => void) {
  let k = 0;
  const b = document.createElement('button');
  b.className = 'wbtn devmyth';
  const label = () => (b.textContent = `${nameOf(MYTH_IDS[k])} · ${MYTH_SKILL[MYTH_IDS[k]]?.name ?? ''} — 다음 신화 ▶`);
  label();
  b.style.cssText = 'position:fixed;z-index:90;left:50%;top:calc(env(safe-area-inset-top) + 92px);transform:translateX(-50%);padding:4px 12px;font-size:13px';
  b.onclick = () => {
    k = (k + 1) % MYTH_IDS.length;
    const old = placed.shift();
    client.sim.units = client.sim.units.filter((x) => x.id !== old);
    put(MYTH_IDS[k]); // (on a cell it can stand on: melee next to the road)
    label();
  };
  document.body.append(b);
}
