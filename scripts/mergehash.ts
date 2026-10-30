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
// 진영 통일, 2-player: 촉 (한실 부흥) on 홍군's field, 오 (적벽대화: fire waves) on 청군's, real waves
export const REALM_SCENARIO = `
  const s = sim.createSim(1313);
  const shu = ['관우','제갈량','유비','장비','조운','마초','강유','위연','황충','방통','마대','엄안','법정'];
  const wu = ['주유','손책','육손','손권','감녕','태사자','손견','여몽','노숙','주태','황개','능통','손상향'];
  shu.forEach((n, i) => s.units.push({ id: s.nextId++, team: 0, def: 'g:' + n, cell: i, slot: -1, cooldown: 0, born: 0 }));
  wu.forEach((n, i) => s.units.push({ id: s.nextId++, team: 1, def: 'g:' + n, cell: i, slot: -1, cooldown: 0, born: 0 }));
  let waves = 0;
  for (let i = 0; i < 3000; i++) { s.castleHp = 100; for (const e of sim.step(s)) if (e.e === 'chibi') waves++; }
  return sim.hashState(s) + ' realm ' + s.realm.join(',') + ' chibi ' + waves;`;

// 진영 통일, 4-player: 위 (attack speed) and 군웅 (crit) spread over all four players' zones, real waves
export const REALM4_SCENARIO = `
  const s = sim.createSim(1314, 4);
  const wei = ['조조','장료','사마의','하후돈','허저','전위','장합','서황','하후연','곽가','방덕','조인','순욱'];
  const gun = ['여포','항우','가후','안량','공손찬','화웅','고순','장수','문추','마등','장임','황조','진궁'];
  [...wei, ...gun].forEach((n, i) => s.units.push({ id: s.nextId++, team: i % 4, def: 'g:' + n, cell: Math.floor(i / 4), slot: -1, cooldown: 0, born: 0 }));
  for (let i = 0; i < 2400; i++) { s.castleHp = 100; sim.step(s); }
  return sim.hashState(s) + ' realm ' + s.realm.join(',');`;

// 조합, 2-player: 4대 도독 + 오자양장 on 홍군's field, 종친 + 서량의 바람 on 청군's, real waves
export const COMBO_SCENARIO = `
  const s = sim.createSim(1515);
  const put = (team, names) => names.forEach((n, i) => s.units.push({ id: s.nextId++, team, def: 'g:' + n, cell: i, slot: -1, cooldown: 0, born: 0 }));
  put(0, ['주유','노숙','여몽','육손','장료','장합','서황']);
  put(1, ['조조','하후돈','하후연','조인','가후','장수','마등']);
  for (let i = 0; i < 3000; i++) { s.castleHp = 100; sim.step(s); }
  return sim.hashState(s) + ' combo ' + Object.entries(s.combo).map(([k, v]) => k + ':' + v.join('')).join(',');`;

// 조합, 4-player: one or two per player (호걸, 북벌, 하북, 지낭 + 모사), real waves
export const COMBO4_SCENARIO = `
  const s = sim.createSim(1516, 4);
  const put = (team, names) => names.forEach((n, i) => s.units.push({ id: s.nextId++, team, def: 'g:' + n, cell: i, slot: -1, cooldown: 0, born: 0 }));
  put(0, ['감녕','능통','손상향']); put(1, ['강유','위연','마대']); put(2, ['안량','문추','공손찬']); put(3, ['제갈량','방통','법정','순욱','곽가','사마의']);
  for (let i = 0; i < 2400; i++) { s.castleHp = 100; sim.step(s); }
  return sim.hashState(s) + ' combo ' + Object.entries(s.combo).map(([k, v]) => k + ':' + v.join('')).join(',');`;

// 2-player shared upgrades: both players buy (their own gold), one refunds his top level, units of both fight
export const SHARED_SCENARIO = `
  const s = sim.createSim(1717);
  s.teams[0].coins = 400; s.teams[1].coins = 400;
  ['s:bow:2','s:spear:2','g:관우'].forEach((d, i) => s.units.push({ id: s.nextId++, team: i % 2, def: d, cell: i, slot: -1, cooldown: 0, born: 0 }));
  const cmds = [[1, 'upgrade', 0], [2, 'upgrade', 0], [1, 'upgrade', 1], [2, 'upgrade', 1], [2, 'refund', 1], [1, 'upgrade', 2], [2, 'upgrade', 0], [1, 'refund', 0]];
  for (const [seat, t, group] of cmds) sim.step(s, [{ t, seat, group }]);
  sim.step(s, [{ t: 'upgrade', seat: 1, group: 0 }, { t: 'upgrade', seat: 2, group: 0 }]);
  for (let i = 0; i < 1500; i++) { s.castleHp = 100; sim.step(s); }
  return sim.hashState(s) + ' up ' + s.teams.map((t) => t.upgrades.join('')).join('/') + ' by ' + s.upBuyers.map((b) => b.join('')).join('|');`;

// 진시황의 병마용: rounds 73-74 (enemies capped at 20k HP: revives) against archers, then the round-80 boss; castle kept up
export const TERRACOTTA_SCENARIO = `
  const s = sim.createSim(7171);
  ['g:황충','s:bow:2','s:bow:2','g:주유','s:spear:2'].forEach((d, i) => s.units.push({ id: s.nextId++, team: i % 2, def: d, cell: i, slot: -1, cooldown: 0, born: 0 }));
  s.phase = 'running'; s.round = 73; s.advanceAt = s.tick; sim.step(s); s.enemies = []; s.advanceAt = s.tick; sim.step(s);
  let crumbles = 0;
  // (weak enough to die here: every crumble, rise and final death happens)
  for (let i = 0; i < 1600; i++) { s.castleHp = 100; for (const e of s.enemies) if (e.hp > 20000) e.hp = 20000; for (const e of sim.step(s)) if (e.e === 'crumble' && !e.rise) crumbles++; }
  s.round = 78; s.enemies = []; s.advanceAt = s.tick; sim.step(s); s.enemies = []; s.advanceAt = s.tick; sim.step(s);
  for (let i = 0; i < 600; i++) { s.castleHp = 100; sim.step(s); }
  return sim.hashState(s) + ' r' + s.round + ' crumbles ' + crumbles + ' faction ' + s.faction;`;

// a player alone in a 2-player room refunds the partner's top level (the room marks the refund solo)
export const SOLO_SCENARIO = `
  const s = sim.createSim(5150);
  s.teams[0].coins = s.teams[1].coins = 400;
  for (const c of [[1, 'upgrade'], [2, 'upgrade'], [1, 'refund'], [2, 'upgrade'], [1, 'refund']]) sim.step(s, [{ t: c[1], seat: c[0], group: 2, solo: c[1] === 'refund' && c[0] === 1 }]);
  return sim.hashState(s) + ' solo ' + s.teams.map((t) => t.upgrades.join('') + ':' + t.coins).join('/') + ' by ' + s.upBuyers.map((b) => b.join('')).join('|');`;

// started alone (upmode at tick 0): individual lines at the base prices; the partner joins later and buys their own
export const UPMODE_SCENARIO = `
  const s = sim.createSim(6262);
  sim.step(s, [{ t: 'upmode', seat: 1, solo: true }]);
  s.teams[0].coins = 300; s.teams[1].coins = 0;
  ['s:sword:2','g:관우','s:bow:2'].forEach((d, i) => s.units.push({ id: s.nextId++, team: i === 2 ? 1 : 0, def: d, cell: i, slot: -1, cooldown: 0, born: 0 }));
  for (const g of [0, 0, 1, 2, 0]) sim.step(s, [{ t: 'upgrade', seat: 1, group: g }]);
  sim.step(s, [{ t: 'refund', seat: 1, group: 0 }]);
  for (let i = 0; i < 600; i++) { s.castleHp = 100; sim.step(s); }
  s.teams[1].coins += 60;
  sim.step(s, [{ t: 'upgrade', seat: 2, group: 0 }]);
  for (let i = 0; i < 600; i++) { s.castleHp = 100; sim.step(s); }
  return sim.hashState(s) + ' upmode ' + s.teams.map((t) => t.upgrades.join('') + ':' + t.coins).join('/');`;

// 4-player central loop route (2026-10-29: 3/4 lap, top clockwise / bottom counter-clockwise): enemies walk to the castle
export const ROUTE4_SCENARIO = `
  const s = sim.createSim(4848, 4);
  let leaks = 0;
  for (let i = 0; i < 1500; i++) { s.castleHp = 100; for (const e of sim.step(s)) if (e.e === 'leak') leaks++; }
  return sim.hashState(s) + ' route4 leaks ' + leaks + ' r' + s.round;`;

// 2인 경쟁: own roads, castles, gold, draws, upgrades and synergies; a castle falls (the winner plays on), 11 rounds
export const VS_SCENARIO = `
  const s = sim.createSim(7373, 'vs');
  s.teams[0].coins = s.teams[1].coins = 200;
  ['g:관우','g:장비','g:유비','s:bow:2','g:조운'].forEach((d, i) => s.units.push({ id: s.nextId++, team: 0, def: d, cell: i, slot: -1, cooldown: 0, born: 0 }));
  ['s:spear:1','s:bow:1'].forEach((d, i) => s.units.push({ id: s.nextId++, team: 1, def: d, cell: i, slot: -1, cooldown: 0, born: 0 }));
  sim.step(s, [{ t: 'upgrade', seat: 1, group: 0 }, { t: 'upgrade', seat: 2, group: 1 }, { t: 'draw', seat: 1 }, { t: 'draw', seat: 2 }]);
  let leaks = 0;
  for (let i = 0; i < 9000 && s.phase !== 'lost'; i++) for (const e of sim.step(s)) if (e.e === 'leak') leaks += e.damage;
  return sim.hashState(s) + ' vs ' + s.castles.join('/') + ' winner ' + s.vsWinner + ' r' + s.round + ' leaks ' + leaks;`;

// 제천대성 (81-90): the four kinds, 둔갑 요괴 splitting into 작은 요괴 (killed by units, not by the test), co-op then 4-player
export const WUKONG_SCENARIO = `
  const run = (seed, mode) => {
    const s = sim.createSim(seed, mode);
    ['g:황충','s:bow:2','s:bow:2','g:주유','s:spear:2','g:관우'].forEach((d, i) => s.units.push({ id: s.nextId++, team: i % 2, def: d, cell: i, slot: -1, cooldown: 0, born: 0 }));
    s.phase = 'running'; s.round = 82; s.advanceAt = s.tick; sim.step(s); s.enemies = []; s.advanceAt = s.tick; sim.step(s);
    let splits = 0, imps = 0;
    // (weak enough to die here: every split and every imp happens)
    for (let i = 0; i < 1800; i++) { s.castleHp = 100; for (const e of s.enemies) if (e.hp > 15000) e.hp = 15000; for (const e of sim.step(s)) if (e.e === 'split') splits++; imps = Math.max(imps, s.enemies.filter((e) => e.kind === 'imp').length); }
    return sim.hashState(s) + ' r' + s.round + ' splits ' + splits + ' imps ' + imps;
  };
  return run(8181) + ' | ' + run(8282, 4);`;

// 손오공 (90): 여의봉 (warnings, strikes, sealed generals) and 반도 복숭아, co-op then 2인 경쟁 (his own board only)
export const WUKONG_BOSS_SCENARIO = `
  const run = (seed, mode) => {
    const s = sim.createSim(seed, mode);
    const gens = ['g:관우','s:bow:1','s:spear:1','g:황충','s:sword:1','s:bow:1','g:주유','s:strategist:1'];
    for (let c = 0; c < 16; c++) s.units.push({ id: s.nextId++, team: c % 2, def: gens[c % gens.length], cell: c * 3, slot: -1, cooldown: 0, born: 0 });
    s.phase = 'running'; s.round = 88;
    for (let i = 0; i < 2000 && s.round < 90; i++) { s.enemies = []; if (s.advanceAt < 0) s.advanceAt = s.tick; sim.step(s); }
    let warns = 0, strikes = 0, sealed = 0, peach = 0;
    for (let i = 0; i < 1400 && s.phase === 'running'; i++) {
      if (s.castles) s.castles = s.castles.map(() => 100); else s.castleHp = 100;
      for (const e of s.enemies) if (e.kind === 'wukong' && !e.cut) { e.cut = 1; e.hp = Math.round(e.maxHp * 0.32); } // (the units then push him under 30 %)
      for (const e of sim.step(s)) { if (e.e === 'staffWarn') warns++; if (e.e === 'staffStrike') { strikes++; sealed += e.units.length; } if (e.e === 'peach') peach++; }
    }
    return sim.hashState(s) + ' warns ' + warns + ' strikes ' + strikes + ' sealed ' + sealed + ' peach ' + peach + ' ' + s.phase;
  };
  return run(9090) + ' | ' + run(9191, 'vs');`;

// 무기 각성: generals of every awakened-skill kind start awakened on one side (their skills, auras, marks), the other
// side's generals awaken by themselves (kill and support rolls on their own RNG stream); co-op, 4-player, 2인 경쟁
export const AWAKEN_SCENARIO = `
  const pre = ['관우','제갈량','주유','조조','유비','순욱','노숙','강유','사마의','가후','하후돈','곽가','허저','황충','태사자','손상향','조인','주태','항우','여포','하후연','장합'];
  const own = ['하후돈','허저','서황','황충','장합','곽가','법정','여몽','고순','조인','위연','감녕'];
  const run = (seed, mode) => {
    const s = sim.createSim(seed, mode);
    const teams = s.teams.length;
    pre.forEach((n, i) => s.units.push({ id: s.nextId++, team: 0, def: 'g:' + n, cell: i, slot: -1, cooldown: 0, born: 0 }));
    s.teams[0].awakened = pre.slice();
    for (let t = 1; t < teams; t++) own.forEach((n, i) => s.units.push({ id: s.nextId++, team: t, def: 'g:' + n, cell: i * 2, slot: -1, cooldown: 0, born: 0 }));
    s.phase = 'running'; s.round = 18; s.advanceAt = s.tick; sim.step(s); s.enemies = []; s.advanceAt = s.tick; sim.step(s);
    let woke = 0, skills = 0;
    for (let i = 0; i < 2600; i++) {
      if (s.castles) s.castles = s.castles.map(() => 100); else s.castleHp = 100;
      for (const e of sim.step(s)) { if (e.e === 'awaken') woke++; if (e.e === 'awkSkill') skills++; }
    }
    return sim.hashState(s) + ' r' + s.round + ' woke ' + woke + ' skills ' + skills + ' [' + s.teams.map((T) => (T.awakened || []).length).join(',') + ']';
  };
  return run(7070) + ' | ' + run(7171, 4) + ' | ' + run(7272, 'vs');`;

for (const code of [SCENARIO, BOSS_SCENARIO, YISUNSIN_SCENARIO, HEROES_SCENARIO, MONGOL_SCENARIO, NEW22_SCENARIO, COOP4_SCENARIO, OATH_SCENARIO, GUARD_SCENARIO, TIGER_SCENARIO, FIVE_SCENARIO, XIANGYU_SCENARIO, REALM_SCENARIO, REALM4_SCENARIO, COMBO_SCENARIO, COMBO4_SCENARIO, SHARED_SCENARIO, TERRACOTTA_SCENARIO, SOLO_SCENARIO, UPMODE_SCENARIO, ROUTE4_SCENARIO, VS_SCENARIO, WUKONG_SCENARIO, WUKONG_BOSS_SCENARIO, AWAKEN_SCENARIO]) console.log((new Function('sim', code) as (sim: unknown) => string)(sim));
