// Build id of this client / room server: set at deploy time (scripts/deploy-all.mjs) for both the Pages build
// (Vite define) and the room Worker (wrangler define), 'dev' locally. A client must match the room to join.
// Node test scripts (scripts/spectest.ts) against the live room pass it as BUILD_ID in the environment.
declare const __BUILD_ID__: string;
const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
export const BUILD_ID: string = typeof __BUILD_ID__ === 'string' ? __BUILD_ID__ : (env?.BUILD_ID ?? 'dev');
