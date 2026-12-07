// Test scripts: rooms are made on demand (방 만들기, src/net/rooms.ts). Make one on a room server and return its number.
export async function makeRoom(server: string, mode: 2 | 4 | 'vs' | 'solo' | 'hex' | 'aug' = 2): Promise<number> {
  const r = await fetch(`${server.replace(/^ws/, 'http')}/create`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode }) });
  const j = (await r.json()) as { room?: number; error?: string };
  if (!j.room) throw new Error(`방 만들기 failed: ${j.error ?? r.status}`);
  return j.room;
}
