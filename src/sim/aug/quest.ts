// 증강 개인 blocks: 삼고초려 samgo (skip 3 picks after taking it -> the next offer is 3 prisms, once).
// Hooks: ./registry.ts (augHook); helpers: AUG_API. Contract: docs/augment-solo.md.
// Progress for the UI: ag.q.samgoSkips (0..3, while ag.q.samgoOn), ag.q.samgoDone (1 once the prism offer is earned).

import { augHook, nv, sv } from './registry';
import type { AugState } from './types';

/** Skips since samgo was taken; at its n (3) the engine's next offer is 3 prisms (ag.q.samgoReady). */
function samgo(ag: AugState) {
  if (sv(ag, 'samgo') <= 0 || ag.q.samgoDone) return;
  if (!ag.q.samgoOn) ((ag.q.samgoOn = 1), (ag.q.samgoBase = ag.q.skips ?? 0));
  ag.q.samgoSkips = Math.max(0, (ag.q.skips ?? 0) - ag.q.samgoBase);
  if (ag.q.samgoSkips >= nv(ag, 'samgo', 1)) {
    ag.q.samgoSkips = nv(ag, 'samgo', 1);
    ag.q.samgoReady = 1;
    ag.q.samgoDone = 1;
  }
}

augHook('pick', (_s, ag) => samgo(ag));
augHook('tick', (_s, ag) => samgo(ag));
augHook('round', (_s, ag) => samgo(ag));
