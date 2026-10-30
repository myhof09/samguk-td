// 무기 각성 design: how often each rare / legend / ancient general would roll for awakening in a real game.
// Smart-bot 2-player games (castle kept up, so every game reaches round 90). A roll = a killing blow by that general
// on a normal / rare / elite / legend / boss enemy that pays gold (split children and 0-gold enemies do not count); support
// generals (strategists and the slow / debuff skills) also roll when an enemy dies within 1.5 s of their hit (once
// per enemy per general). Prints rolls per round on the field, per general and per tier.
//   npx tsx scripts/awaken-kills.ts [games=4] [seed=1]
import { BALANCE, GENERALS } from '../config/balance';
import { createSim, getDef, smartBotCommand, step, type Command, type Seat, type TeamId } from '../src/sim';

const games = Number(process.argv[2] ?? 4);
const seed0 = Number(process.argv[3] ?? 1);
const COUNTS = new Set(['normal', 'rare', 'elite', 'legend', 'boss']);
const SUPPORT = new Set(['caoren', 'xuhuang', 'gaoshun', 'jiangwei', 'zhangliao', 'guojia', 'simayi', 'jiaxu', 'fazheng']);
const AFFECT = 30; // ticks: a strategist's slow lasts 1.5 s
const seats: [TeamId, Seat][] = [
  [0, 1],
  [1, 2],
];
const rolls = new Map<string, number>(); // name -> rolls
const fieldRounds = new Map<string, number>(); // name -> rounds on a player's field (per player)
const firstRound = new Map<string, number[]>(); // name -> rounds it first came onto a field

for (let g = 0; g < games; g++) {
  const s = createSim(seed0 * 7919 + g * 104_729);
  const affected = new Map<number, Map<string, number>>(); // enemy -> "team:name" -> tick
  const seen = new Set<string>();
  let round = 0;
  while (s.phase !== 'won' && s.round <= BALANCE.rounds.total) {
    const cmds: Command[] = [];
    for (const [i, [team, seat]] of seats.entries())
      if ((s.tick + i * 2) % 5 === 0) {
        const c = smartBotCommand(s, team, seat);
        if (c) cmds.push(c);
      }
    const units = new Map(s.units.map((u) => [u.id, u]));
    const ev = step(s, cmds);
    s.castleHp = BALANCE.castle.hp;
    if ((s.phase as string) === 'lost') s.phase = 'running';
    let cur: string | null = null; // "team:name" of the general whose events follow
    let lastEnemy = -1;
    for (const e of ev) {
      if (e.e === 'shot' || e.e === 'skill') {
        const u = units.get(e.unit) ?? s.units.find((x) => x.id === e.unit);
        const d = u && getDef(u.def);
        cur = d && d.tier >= 3 ? `${u!.team}:${d.name}` : null;
        if (e.e === 'shot' && d && d.tier >= 3 && (d.category === 'strategist' || SUPPORT.has(d.skill ?? ''))) {
          const r = d.category === 'strategist' ? (d.skill === 'chengong' ? 1.6 : 0.9) : 0.1;
          for (const en of s.enemies)
            if (Math.hypot(en.x - e.x1, en.y - e.y1) <= r) {
              let m = affected.get(en.id);
              if (!m) affected.set(en.id, (m = new Map()));
              m.set(cur!, s.tick);
            }
        }
      } else if (e.e === 'dmg') lastEnemy = e.enemy;
      else if (e.e === 'kill') {
        if (!COUNTS.has(e.tier) || e.coins <= 0) continue;
        const who = new Set<string>();
        if (cur) who.add(cur);
        for (const [k, t] of affected.get(lastEnemy) ?? []) if (s.tick - t <= AFFECT) who.add(k);
        for (const k of who) {
          const name = k.slice(2);
          rolls.set(name, (rolls.get(name) ?? 0) + 1);
        }
        affected.delete(lastEnemy);
      }
    }
    if (s.round !== round) {
      // a round ended: count who stood on each field
      if (round > 0)
        for (const team of [0, 1]) {
          const names = new Set(s.units.filter((u) => u.team === team && u.cell >= 0).map((u) => getDef(u.def)).filter((d) => d.tier >= 3).map((d) => d.name));
          for (const n of names) {
            fieldRounds.set(n, (fieldRounds.get(n) ?? 0) + 1);
            if (!seen.has(`${team}:${n}`)) {
              seen.add(`${team}:${n}`);
              (firstRound.get(n) ?? firstRound.set(n, []).get(n)!).push(round);
            }
          }
        }
      round = s.round;
    }
    if (s.round === BALANCE.rounds.total && s.enemies.length === 0 && s.waveSpawned >= s.wave.length) break;
  }
  console.error(`game ${g + 1}/${games} done (round ${s.round})`);
}

const out: Record<string, unknown> = {};
for (const tier of ['rare', 'legend', 'ancient'] as const)
  for (const gd of GENERALS[tier]) {
    const fr = fieldRounds.get(gd.name) ?? 0;
    const fr0 = firstRound.get(gd.name) ?? [];
    out[gd.name] = { tier, rolls: rolls.get(gd.name) ?? 0, fieldRounds: fr, perRound: fr ? (rolls.get(gd.name) ?? 0) / fr : null, firstRound: fr0.length ? fr0.reduce((a, b) => a + b, 0) / fr0.length : null };
  }
console.log(JSON.stringify(out));
