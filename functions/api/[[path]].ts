// Pages Function: /api/* -> the room Worker (samguk-td-room) through a Service binding. Korean players reach the
// Pages site at the Seoul edge (ICN) while the Worker's own workers.dev host is served from LAX; a Service binding
// runs the Worker where this Function runs, so the WebSocket and the record requests enter at ICN and go on to the
// Asia-Pacific Durable Objects. Path without /api: /room, /lobby, /profile, /hof, /find, /game, /account/*.
// /game (게임 상세, immutable): answered from this edge's cache when it has it (only the first view reads the
// database), and limited per IP.
interface Env {
  ROOM_WORKER: { fetch: (req: Request) => Promise<Response> };
}
interface Ctx {
  request: Request;
  env: Env;
  waitUntil: (p: Promise<unknown>) => void;
}

const LIMIT = { n: 40, ms: 60_000 }; // detail views per IP per minute (this edge instance)
const seen = new Map<string, { n: number; t0: number }>();
function limited(ip: string, now: number): boolean {
  if (seen.size > 5000) for (const [k, v] of seen) if (now - v.t0 > LIMIT.ms) seen.delete(k);
  const v = seen.get(ip);
  if (!v || now - v.t0 > LIMIT.ms) {
    seen.set(ip, { n: 1, t0: now });
    return false;
  }
  return ++v.n > LIMIT.n;
}

export const onRequest = async ({ request, env, waitUntil }: Ctx): Promise<Response> => {
  const url = new URL(request.url);
  url.pathname = url.pathname.replace(/^\/api/, '') || '/';
  if (url.pathname === '/game' && request.method === 'GET') {
    if (limited(request.headers.get('CF-Connecting-IP') ?? '', Date.now())) return Response.json({ error: 'busy' }, { status: 429 });
    // the cache key: the game only (season, player, time), whatever else the URL had
    const key = new URL(request.url);
    key.search = `?season=${url.searchParams.get('season') ?? ''}&p=${url.searchParams.get('p') ?? ''}&at=${url.searchParams.get('at') ?? ''}`;
    const cache = (caches as unknown as { default: Cache }).default;
    const hit = await cache.match(key.toString()).catch(() => undefined);
    if (hit) return hit;
    const res = await env.ROOM_WORKER.fetch(new Request(url, request));
    if (res.ok && /public/.test(res.headers.get('Cache-Control') ?? '')) waitUntil(cache.put(key.toString(), res.clone()).catch(() => {}));
    return res;
  }
  if (url.pathname === '/daily' && request.method === 'GET') {
    // 오늘의 도전 ranking: one copy per edge for its max-age (30 s), whoever asks
    const key = new URL(request.url);
    key.search = '';
    const cache = (caches as unknown as { default: Cache }).default;
    const hit = await cache.match(key.toString()).catch(() => undefined);
    if (hit) return hit;
    const res = await env.ROOM_WORKER.fetch(new Request(url, request));
    if (res.ok && /public/.test(res.headers.get('Cache-Control') ?? '')) waitUntil(cache.put(key.toString(), res.clone()).catch(() => {}));
    return res;
  }
  if (url.pathname === '/hof' && request.method === 'GET' && !url.searchParams.get('me')) {
    // a ranking list (no "my rank" in it: the same for everyone): one copy per edge for its max-age (90 s); the key is
    // the list only (mode, tab, season), whatever else the URL had
    const key = new URL(request.url);
    key.search = `?mode=${url.searchParams.get('mode') ?? ''}&tab=${url.searchParams.get('tab') ?? ''}&season=${url.searchParams.get('season') ?? ''}`;
    const cache = (caches as unknown as { default: Cache }).default;
    const hit = await cache.match(key.toString()).catch(() => undefined);
    if (hit) return hit;
    const res = await env.ROOM_WORKER.fetch(new Request(url, request));
    if (res.ok && /public/.test(res.headers.get('Cache-Control') ?? '')) waitUntil(cache.put(key.toString(), res.clone()).catch(() => {}));
    return res;
  }
  return env.ROOM_WORKER.fetch(new Request(url, request));
};
