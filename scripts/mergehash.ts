// A 합성 + upgrade / refund scenario as plain code, for comparing the state hash between Node and the browser
// (the sandbox page exposes createSim / step / hashState as window.__sim).  npx tsx scripts/mergehash.ts
import { createSim, hashState, step } from '../src/sim';

export const SCENARIO = `
  let slot = 0;
  const s = sim.createSim(4242);
  const add = (def, n) => { for (let i = 0; i < n; i++) s.units.push({ id: s.nextId++, team: 0, def, cell: -1, slot: slot++, cooldown: 0, born: 0 }); };
  add('s:sword:0', 7); add('s:strategist:1', 6); add('g:하후돈', 1); add('g:여몽', 1); add('g:태사자', 2);
  for (const tier of [0, 1, 3, 0, 1, 2]) sim.step(s, [{ t: 'mergeTier', seat: 1, tier }]);
  s.teams[0].coins = 900;
  for (const t of ['upgrade', 'upgrade', 'refund', 'upgrade']) sim.step(s, [{ t, seat: 2, group: 1 }]);
  sim.step(s, [{ t: 'refund', seat: 1, group: 1 }]);
  for (let i = 0; i < 400; i++) sim.step(s);
  return sim.hashState(s);`;

const run = new Function('sim', SCENARIO) as (sim: unknown) => string;
console.log(run({ createSim, step, hashState }));
