// Sim state snapshots for late joiners: JSON -> deflate (CompressionStream) -> base64, and back. DOM-free (browsers and
// Node 18+). The host sends one every NET.snapEveryRounds rounds; the room keeps only the latest one that the other
// seated player's hash confirms, and a late joiner replays from it instead of from the game's first tick.

const CHUNK = 0x8000;

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += CHUNK) s += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(s);
}

function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export async function packState(json: string): Promise<string> {
  const stream = new Blob([json]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return toBase64(new Uint8Array(await new Response(stream).arrayBuffer()));
}

export async function unpackState(b64: string): Promise<string> {
  const stream = new Blob([fromBase64(b64) as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Response(stream).text();
}
