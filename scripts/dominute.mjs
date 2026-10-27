// Per minute and per room object: Durable Object activity (Room namespace), for incident analysis.
//   node scripts/cf.mjs node scripts/dominute.mjs <fromISO> <toISO>
const token = process.env.CLOUDFLARE_API_TOKEN;
const account = process.env.CLOUDFLARE_ACCOUNT_ID;
const [from, to] = process.argv.slice(2);
const query = `query ($account: String!, $from: Time!, $to: Time!) {
  viewer { accounts(filter: { accountTag: $account }) {
    durableObjectsPeriodicGroups(limit: 5000, filter: { datetimeMinute_geq: $from, datetimeMinute_leq: $to }) {
      dimensions { namespaceId objectId datetimeMinute }
      sum { activeTime outboundWebsocketMsgCount inboundWebsocketMsgCount }
    }
  } }
}`;
const r = await fetch('https://api.cloudflare.com/client/v4/graphql', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ query, variables: { account, from, to } }) });
const j = await r.json();
if (j.errors?.length) { console.log('errors:', j.errors.map((e) => e.message).join('; ')); process.exit(1); }
const rows = j.data.viewer.accounts[0].durableObjectsPeriodicGroups.filter((g) => g.dimensions.namespaceId.startsWith('baf470a7'));
rows.sort((a, b) => a.dimensions.datetimeMinute.localeCompare(b.dimensions.datetimeMinute) || a.dimensions.objectId.localeCompare(b.dimensions.objectId));
for (const g of rows) console.log(g.dimensions.datetimeMinute.slice(11, 16), g.dimensions.objectId.slice(0, 8), `active ${(g.sum.activeTime / 1e6).toFixed(1)}s`, `in ${g.sum.inboundWebsocketMsgCount}`, `out ${g.sum.outboundWebsocketMsgCount}`);
