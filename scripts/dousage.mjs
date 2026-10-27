// Durable Object usage of this account from Cloudflare's GraphQL analytics (duration GB-s, active time, requests,
// WebSocket messages) per namespace for a time window. Run through scripts/cf.mjs so the token stays in the env:
//   node scripts/cf.mjs node scripts/dousage.mjs <fromISO> <toISO>
const token = process.env.CLOUDFLARE_API_TOKEN;
const account = process.env.CLOUDFLARE_ACCOUNT_ID;
if (!token || !account) throw new Error('run through scripts/cf.mjs');
const [from, to] = process.argv.slice(2);
const query = `query ($account: String!, $from: Time!, $to: Time!) {
  viewer { accounts(filter: { accountTag: $account }) {
    durableObjectsPeriodicGroups(limit: 1000, filter: { datetimeMinute_geq: $from, datetimeMinute_leq: $to }) {
      dimensions { namespaceId }
      sum { activeTime cpuTime duration inboundWebsocketMsgCount outboundWebsocketMsgCount }
    }
    durableObjectsInvocationsAdaptiveGroups(limit: 1000, filter: { datetimeMinute_geq: $from, datetimeMinute_leq: $to }) {
      dimensions { namespaceId }
      sum { requests }
    }
  } }
}`;
const r = await fetch('https://api.cloudflare.com/client/v4/graphql', {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ query, variables: { account, from, to } }),
});
const j = await r.json();
if (j.errors?.length) {
  console.log('errors:', j.errors.map((e) => e.message).join('; '));
  process.exit(1);
}
const acc = j.data.viewer.accounts[0];
const by = {};
for (const g of acc.durableObjectsPeriodicGroups) {
  const k = g.dimensions.namespaceId;
  const s = (by[k] ??= { activeS: 0, cpuMs: 0, gbs: 0, wsIn: 0, wsOut: 0, requests: 0 });
  s.activeS += g.sum.activeTime / 1e6;
  s.cpuMs += g.sum.cpuTime / 1e3;
  s.gbs += g.sum.duration;
  s.wsIn += g.sum.inboundWebsocketMsgCount;
  s.wsOut += g.sum.outboundWebsocketMsgCount;
}
for (const g of acc.durableObjectsInvocationsAdaptiveGroups) {
  const k = g.dimensions.namespaceId;
  (by[k] ??= { activeS: 0, cpuMs: 0, gbs: 0, wsIn: 0, wsOut: 0, requests: 0 }).requests += g.sum.requests;
}
for (const [k, s] of Object.entries(by)) console.log(k.slice(0, 8), `GB-s ${s.gbs.toFixed(2)} · active ${s.activeS.toFixed(1)} s · cpu ${s.cpuMs.toFixed(0)} ms · ws in ${s.wsIn} out ${s.wsOut} · requests ${s.requests}`);
if (!Object.keys(by).length) console.log('no data yet (analytics lag a few minutes)');
