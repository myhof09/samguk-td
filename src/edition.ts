// The two editions from one codebase: web (samguk-td.pages.dev: 롤캐 login, the public room list, everything as
// before) and onestore (the ONE store app: guest play with records per device, matchmaking instead of the room list,
// its own Pages project / room Worker / Durable Objects). Set at build time: EDITION=onestore (scripts/deploy-all.mjs);
// local dev: `EDITION=onestore npm run dev` (and the room server: npm run dev:room:one).
declare const __EDITION__: string | undefined;

export type Edition = 'web' | 'onestore';
export const EDITION: Edition = typeof __EDITION__ !== 'undefined' && __EDITION__ === 'onestore' ? 'onestore' : 'web';
export const ONESTORE = EDITION === 'onestore';
