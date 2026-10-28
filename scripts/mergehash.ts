// A 합성 + upgrade / refund scenario as plain code, for comparing the state hash between Node and the browser
// (the sandbox page exposes createSim / step / hashState / pointAt / GEO as window.__sim).  npx tsx scripts/mergehash.ts
import { createSim, GEO, hashState, pointAt, step } from '../src/sim';

export const SCENARIO = `
  let slot = 0;
  const s = sim.createSim(4242);
  const add = (def, n) => { for (let i = 0; i < n; i++) s.units.push({ id: s.nextId++, team: 0, def, cell: -1, slot: slot++, cooldown: 0, born: 0 }); };
  add('s:sword:0', 7); add('s:strategist:1', 6); add('g:하후돈', 1); add('g:여몽', 1); add('g:태사자', 2);
  for (const tier of [0, 1, 3, 0, 1, 2]) sim.step(s, [{ t: 'mergeTier', seat: 1, tier }]);
  s.teams[0].coins = 900;
  for (const t of ['upgrade', 'upgrade', 'refund', 'upgrade']) sim.step(s, [{ t, seat: 1, group: 1 }]);
  sim.step(s, [{ t: 'refund', seat: 1, group: 1 }]);
  for (let i = 0; i < 400; i++) sim.step(s);
  return sim.hashState(s);`;

// boss counters (x2 vs a boss) and 전위's second hit: units of every category against a spear boss
export const BOSS_SCENARIO = `
  const s = sim.createSim(77);
  const defs = ['s:sword:2', 's:spear:2', 's:cavalry:2', 's:bow:2', 's:strategist:2', 'g:전위', 'g:관우'];
  defs.forEach((def, i) => s.units.push({ id: s.nextId++, team: 0, def, cell: i * 2, slot: -1, cooldown: 0, born: 0 }));
  const p = sim.pointAt(sim.GEO.paths[0], 2);
  s.enemies.push({ id: s.nextId++, side: 0, tier: 'boss', category: 'spear', faction: 0, hp: 5e8, maxHp: 5e8, dist: 2, x: p.x, y: p.y, area: p.area, slowTicks: 0, slow: 0 });
  for (let i = 0; i < 600; i++) sim.step(s);
  return sim.hashState(s);`;

// 이순신: 천자총통 splash on the densest group, 거북선 돌격 every 3rd shot with knockback, against a stream
export const YISUNSIN_SCENARIO = `
  const s = sim.createSim(1597);
  s.units.push({ id: s.nextId++, team: 0, def: 'g:이순신', cell: 0, slot: -1, cooldown: 0, born: 0 });
  s.units.push({ id: s.nextId++, team: 0, def: 'g:이순신', cell: 8, slot: -1, cooldown: 0, born: 0 });
  const cats = ['sword', 'spear', 'cavalry', 'bow', 'strategist'];
  for (let i = 0; i < 900; i++) {
    if (i % 15 === 0) {
      const p = sim.pointAt(sim.GEO.paths[0], 0);
      s.enemies.push({ id: s.nextId++, side: 0, tier: 'normal', category: cats[i % 5], faction: 0, hp: 5e8, maxHp: 5e8, dist: 0, x: p.x, y: p.y, area: p.area, slowTicks: 0, slow: 0 });
    }
    sim.step(s);
  }
  return sim.hashState(s);`;

// 영웅 / 전설 generals that really fight (road-side and ranged cells) against a tough stream: their damage, procs and
// skills reach the hash
export const HEROES_SCENARIO = `
  const s = sim.createSim(4040);
  const team = [['g:황충', 0], ['g:태사자', 1], ['g:하후돈', 2], ['g:육손', 7], ['g:손책', 8], ['g:사마의', 9], ['g:장비', 3], ['g:조운', 14]];
  for (const [def, cell] of team) s.units.push({ id: s.nextId++, team: 0, def, cell, slot: -1, cooldown: 0, born: 0 });
  const cats = ['sword', 'spear', 'cavalry', 'bow', 'strategist'];
  for (let i = 0; i < 900; i++) {
    if (i % 15 === 0) {
      const p = sim.pointAt(sim.GEO.paths[0], 0);
      s.enemies.push({ id: s.nextId++, side: 0, tier: 'normal', category: cats[i % 5], faction: 0, hp: 5e8, maxHp: 5e8, dist: 0, x: p.x, y: p.y, area: p.area, slowTicks: 0, slow: 0 });
    }
    sim.step(s);
  }
  return sim.hashState(s);`;

// 몽고군: round 65 (round 55's plan, HP and speed x1.5, cavalry first) against archers and 이순신, castle kept up
export const MONGOL_SCENARIO = `
  const s = sim.createSim(6170);
  s.phase = 'running';
  s.round = 63;
  for (let k = 0; k < 2; k++) { s.enemies = []; s.advanceAt = s.tick; sim.step(s); }
  const team = [['g:이순신', 0], ['g:황충', 1], ['s:bow:2', 2], ['s:bow:2', 7], ['g:주유', 8], ['s:strategist:2', 9]];
  for (const [def, cell] of team) s.units.push({ id: s.nextId++, team: 0, def, cell, slot: -1, cooldown: 0, born: 0 });
  for (let i = 0; i < 700; i++) { sim.step(s); s.castleHp = 100; }
  return sim.hashState(s) + ' r' + s.round;`;

// the 22 generals of 2026-10-27, two groups (melee by the road), a tough stream with some 1-HP enemies (kills)
export const NEW22_SCENARIO = `
  const groups = [
    [['g:조인', 0], ['g:고순', 1], ['g:주태', 2], ['g:황개', 3], ['g:능통', 4], ['g:화웅', 5], ['g:장수', 6], ['g:순욱', 8], ['g:방통', 9], ['g:법정', 10], ['g:진궁', 11]],
    [['g:방덕', 0], ['g:마대', 1], ['g:문추', 2], ['g:마등', 3], ['g:강유', 4], ['g:엄안', 8], ['g:손권', 9], ['g:손상향', 10], ['g:장임', 11], ['g:황조', 12], ['g:가후', 16]],
  ];
  const hashes = [];
  for (const team of groups) {
    const s = sim.createSim(2210);
    for (const [def, cell] of team) s.units.push({ id: s.nextId++, team: 0, def, cell, slot: -1, cooldown: 0, born: 0 });
    const cats = ['sword', 'spear', 'cavalry', 'bow', 'strategist'];
    for (let i = 0; i < 900; i++) {
      if (i % 10 === 0) {
        const p = sim.pointAt(sim.GEO.paths[0], 0);
        const hp = i % 30 === 0 ? 1 : 5e7;
        s.enemies.push({ id: s.nextId++, side: 0, tier: i % 70 === 0 ? 'legend' : 'normal', category: cats[(i / 10) % 5], faction: 0, hp, maxHp: hp, dist: 0, x: p.x, y: p.y, area: p.area, slowTicks: 0, slow: 0 });
      }
      sim.step(s);
      s.castleHp = 50;
    }
    hashes.push(sim.hashState(s));
  }
  return hashes.join('/');`;

// 4-player map: units in all four zones and on the shared cells, a boss round, the 공동 창고 in use, 1500 ticks
export const COOP4_SCENARIO = `
  const s = sim.createSim(4444, 4);
  const defs = ['s:bow:2', 's:sword:2', 'g:이순신', 's:strategist:2', 'g:유비', 's:spear:2'];
  for (let t = 0; t < 4; t++) for (let k = 0; k < 6; k++) s.units.push({ id: s.nextId++, team: t, def: defs[(k + t) % 6], cell: [0, 3, 6, 8, 14, 20][k], slot: -1, cooldown: 0, born: 0 });
  for (let k = 0; k < 6; k++) s.units.push({ id: s.nextId++, team: k % 4, def: 's:bow:2', cell: 100 + k * 3, slot: -1, cooldown: 0, born: 0 });
  for (const t of s.teams) t.coins = 30;
  for (let i = 0; i < 1500; i++) {
    const cmds = [];
    if (i === 100) cmds.push({ t: 'deposit', seat: 1, amount: 12 }, { t: 'deposit', seat: 3, amount: 4 });
    if (i === 200) cmds.push({ t: 'withdraw', seat: 2, amount: 7 }, { t: 'withdraw', seat: 1, amount: 4 });
    if (i === 600) { s.round = 8; s.advanceAt = s.tick; }
    sim.step(s, cmds);
    s.castleHp = 100;
  }
  return sim.hashState(s) + ' r' + s.round;`;

// 도원결의: 유비 관우 장비 by the road against a tough stream; 장비 is sold at tick 300 (off), a new 장비 comes at 600 (on)
export const OATH_SCENARIO = `
  const s = sim.createSim(1840);
  for (const [def, cell] of [['g:유비', 0], ['g:관우', 1], ['g:장비', 2], ['s:bow:2', 7]]) s.units.push({ id: s.nextId++, team: 0, def, cell, slot: -1, cooldown: 0, born: 0 });
  const cats = ['sword', 'spear', 'cavalry', 'bow', 'strategist'];
  for (let i = 0; i < 900; i++) {
    if (i % 15 === 0) {
      const p = sim.pointAt(sim.GEO.paths[0], 0);
      s.enemies.push({ id: s.nextId++, side: 0, tier: 'normal', category: cats[i % 5], faction: 0, hp: 5e8, maxHp: 5e8, dist: 0, x: p.x, y: p.y, area: p.area, slowTicks: 0, slow: 0 });
    }
    const cmds = i === 300 ? [{ t: 'sell', seat: 1, unit: s.units.find((u) => u.def === 'g:장비').id }] : [];
    if (i === 600) s.units.push({ id: s.nextId++, team: 0, def: 'g:장비', cell: 3, slot: -1, cooldown: 0, born: 0 });
    sim.step(s, cmds);
  }
  return sim.hashState(s) + ' oath ' + s.oath.join(',');`;

// 악래와 호치: 조조 전위 허저 by the road against a tough stream; 허저 is sold at tick 300 (off), a new 허저 comes at 600 (on)
export const GUARD_SCENARIO = `
  const s = sim.createSim(1960);
  for (const [def, cell] of [['g:조조', 0], ['g:전위', 1], ['g:허저', 2], ['s:bow:2', 7]]) s.units.push({ id: s.nextId++, team: 0, def, cell, slot: -1, cooldown: 0, born: 0 });
  const cats = ['sword', 'spear', 'cavalry', 'bow', 'strategist'];
  for (let i = 0; i < 900; i++) {
    if (i % 15 === 0) {
      const p = sim.pointAt(sim.GEO.paths[0], 0);
      s.enemies.push({ id: s.nextId++, side: 0, tier: 'normal', category: cats[i % 5], faction: 0, hp: 5e8, maxHp: 5e8, dist: 0, x: p.x, y: p.y, area: p.area, slowTicks: 0, slow: 0 });
    }
    const cmds = i === 300 ? [{ t: 'sell', seat: 1, unit: s.units.find((u) => u.def === 'g:허저').id }] : [];
    if (i === 600) s.units.push({ id: s.nextId++, team: 0, def: 'g:허저', cell: 3, slot: -1, cooldown: 0, born: 0 });
    sim.step(s, cmds);
  }
  return sim.hashState(s) + ' guard ' + s.guard.join(',');`;

// 강동의 호랑이: 손견 손책 손권 by the road (crits drawn from the seed); 손권 is sold at tick 300 (off), back at 600 (on)
export const TIGER_SCENARIO = `
  const s = sim.createSim(1910);
  for (const [def, cell] of [['g:손견', 0], ['g:손책', 1], ['g:손권', 2], ['s:bow:2', 7]]) s.units.push({ id: s.nextId++, team: 0, def, cell, slot: -1, cooldown: 0, born: 0 });
  const cats = ['sword', 'spear', 'cavalry', 'bow', 'strategist'];
  for (let i = 0; i < 900; i++) {
    if (i % 15 === 0) {
      const p = sim.pointAt(sim.GEO.paths[0], 0);
      s.enemies.push({ id: s.nextId++, side: 0, tier: 'normal', category: cats[i % 5], faction: 0, hp: 5e8, maxHp: 5e8, dist: 0, x: p.x, y: p.y, area: p.area, slowTicks: 0, slow: 0 });
    }
    const cmds = i === 300 ? [{ t: 'sell', seat: 1, unit: s.units.find((u) => u.def === 'g:손권').id }] : [];
    if (i === 600) s.units.push({ id: s.nextId++, team: 0, def: 'g:손권', cell: 3, slot: -1, cooldown: 0, born: 0 });
    sim.step(s, cmds);
  }
  return sim.hashState(s) + ' tiger ' + s.tiger.join(',');`;

// 오호대장군: 관우 장비 조운 마초 황충 (+ 유비: 도원결의 on too) by the road; 황충 sold at tick 300 (off), back at 600 (on)
export const FIVE_SCENARIO = `
  const s = sim.createSim(2190);
  for (const [def, cell] of [['g:관우', 0], ['g:장비', 1], ['g:조운', 2], ['g:마초', 3], ['g:황충', 7], ['g:유비', 8]]) s.units.push({ id: s.nextId++, team: 0, def, cell, slot: -1, cooldown: 0, born: 0 });
  const cats = ['sword', 'spear', 'cavalry', 'bow', 'strategist'];
  for (let i = 0; i < 900; i++) {
    if (i % 12 === 0) {
      const p = sim.pointAt(sim.GEO.paths[0], 0);
      s.enemies.push({ id: s.nextId++, side: 0, tier: i % 60 === 0 ? 'elite' : 'normal', category: cats[i % 5], faction: 0, hp: 5e8, maxHp: 5e8, dist: 0, x: p.x, y: p.y, area: p.area, slowTicks: 0, slow: 0 });
    }
    const cmds = i === 300 ? [{ t: 'sell', seat: 1, unit: s.units.find((u) => u.def === 'g:황충').id }] : [];
    if (i === 600) s.units.push({ id: s.nextId++, team: 0, def: 'g:황충', cell: 9, slot: -1, cooldown: 0, born: 0 });
    sim.step(s, cmds);
  }
  return sim.hashState(s) + ' five ' + s.five.join(',') + ' oath ' + s.oath.join(',');`;

// 항우: two by the road against a dense stream (the cone sweep), the castle dropping from full to low (파부침주)
export const XIANGYU_SCENARIO = `
  const s = sim.createSim(2020);
  for (const [def, cell] of [['g:항우', 1], ['g:항우', 8], ['s:bow:2', 7]]) s.units.push({ id: s.nextId++, team: 0, def, cell, slot: -1, cooldown: 0, born: 0 });
  const cats = ['sword', 'spear', 'cavalry', 'bow', 'strategist'];
  for (let i = 0; i < 900; i++) {
    if (i % 6 === 0) {
      const p = sim.pointAt(sim.GEO.paths[0], 0);
      s.enemies.push({ id: s.nextId++, side: 0, tier: i % 48 === 0 ? 'elite' : 'normal', category: cats[i % 5], faction: 0, hp: 5e8, maxHp: 5e8, dist: 0, x: p.x, y: p.y, area: p.area, slowTicks: 0, slow: 0 });
    }
    sim.step(s);
    s.castleHp = Math.max(5, 100 - Math.floor(i / 10));
  }
  return sim.hashState(s);`;

const sim = { createSim, step, hashState, pointAt, GEO };
for (const code of [SCENARIO, BOSS_SCENARIO, YISUNSIN_SCENARIO, HEROES_SCENARIO, MONGOL_SCENARIO, NEW22_SCENARIO, COOP4_SCENARIO, OATH_SCENARIO, GUARD_SCENARIO, TIGER_SCENARIO, FIVE_SCENARIO, XIANGYU_SCENARIO]) console.log((new Function('sim', code) as (sim: unknown) => string)(sim));
