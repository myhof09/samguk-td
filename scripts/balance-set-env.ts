// Test-only skill values for the balance scripts: BAL_SET="xunyu.haste=0.06,gongsunzan.mult=4" sets
// BALANCE.skills.<id>.<key> in this process (and its worker threads, which inherit the environment). Import it BEFORE
// src/sim: the sim copies some numbers when it loads.

import { BALANCE } from '../config/balance';

const skills = BALANCE.skills as unknown as Record<string, Record<string, number>>;
for (const part of (process.env.BAL_SET ?? '').split(',').filter(Boolean)) {
  const [path, value] = part.split('=');
  const [id, key] = path.split('.');
  if (!skills[id] || !(key in skills[id]) || !Number.isFinite(Number(value))) throw new Error(`BAL_SET: unknown ${part}`);
  skills[id][key] = Number(value);
}
