// Build id of this client / room server: set at deploy time (scripts/deploy-all.mjs) for both the Pages build
// (Vite define) and the room Worker (wrangler --define), 'dev' locally. A client must match the room to join.
declare const __BUILD_ID__: string;
export const BUILD_ID: string = typeof __BUILD_ID__ === 'string' ? __BUILD_ID__ : 'dev';
