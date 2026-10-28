// Build id of this client / room server: set at deploy time (scripts/deploy-all.mjs) for both the Pages build
// (Vite define) and the room Worker (wrangler define), 'dev' locally. A client must match the room to join.
// Node test scripts (scripts/spectest.ts) against the live room pass it as BUILD_ID in the environment.
declare const __BUILD_ID__: string;
const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
export const BUILD_ID: string = typeof __BUILD_ID__ === 'string' ? __BUILD_ID__ : (env?.BUILD_ID ?? 'dev');

/** The deploy time in a build id (`<commit>-<yyyymmddhhmm>`), 0 for 'dev' / unknown. */
export function buildTime(id: string): number {
  const m = /-(\d{12})$/.exec(id);
  return m ? Number(m[1]) : 0;
}

/**
 * `id` is a later deploy than `than`. Cloudflare keeps a Durable Object that is in use on the code it started with
 * after a deploy; a room / the lobby that sees a newer client restarts itself (ctx.abort) onto the new code.
 */
export const isNewerBuild = (id: string, than: string): boolean => buildTime(than) > 0 && buildTime(id) > buildTime(than);
