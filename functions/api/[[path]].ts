// Pages Function: /api/* -> the room Worker (samguk-td-room) through a Service binding. Korean players reach the
// Pages site at the Seoul edge (ICN) while the Worker's own workers.dev host is served from LAX; a Service binding
// runs the Worker where this Function runs, so the WebSocket and the record requests enter at ICN and go on to the
// Asia-Pacific Durable Objects. Path without /api: /room, /lobby, /profile, /hof, /find, /account/*.
interface Env {
  ROOM_WORKER: { fetch: (req: Request) => Promise<Response> };
}

export const onRequest = ({ request, env }: { request: Request; env: Env }): Promise<Response> => {
  const url = new URL(request.url);
  url.pathname = url.pathname.replace(/^\/api/, '') || '/';
  return env.ROOM_WORKER.fetch(new Request(url, request));
};
