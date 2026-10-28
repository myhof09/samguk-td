// Round trips from this machine to the room server: the Cloudflare edge it reaches (colo), where the room objects run,
// and warm request times (keep-alive): edge only (cdn-cgi/trace) and edge -> Worker -> Lobby object (/hof).
//   node scripts/rtt.mjs [https base, default the live Worker]
const base = process.argv[2] ?? 'https://samguk-td.pages.dev/api'; // the Seoul edge (workers.dev goes through LAX)
const origin = new URL(base).origin;
const ms = async (url, n = 12) => {
  const t = [];
  await fetch(url).then((r) => r.text()); // warm the connection
  for (let i = 0; i < n; i++) {
    const t0 = performance.now();
    await fetch(url, { headers: { Origin: 'https://samguk-td.pages.dev' } }).then((r) => r.text());
    t.push(performance.now() - t0);
  }
  t.sort((a, b) => a - b);
  return `median ${Math.round(t[t.length >> 1])} ms, min ${Math.round(t[0])} ms`;
};
const trace = await (await fetch(`${origin}/cdn-cgi/trace`)).text();
console.log('edge colo:', /colo=(\w+)/.exec(trace)?.[1]);
for (const r of [1, 2]) console.log(`room ${r}:`, await (await fetch(`${base}/room?where=1&room=${r}`)).text());
console.log('edge round trip (cdn-cgi/trace):', await ms(`${origin}/cdn-cgi/trace`));
console.log('edge -> Worker -> Lobby object (/hof):', await ms(`${base}/hof`));
