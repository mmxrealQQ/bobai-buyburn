// List one of our ERC-8004 agents on Marque (marque.trade/builders), the five
// checks its builder page runs, from a script. Read out of the live page
// 2026-10-04: claim/identity -> personal_sign of its message by the owner ->
// claim/verify (claimToken) -> probe (callable) -> declare (category) ->
// claim/test (the category's assertion test, e.g. MCS-REB-1). One off-chain
// signature by the owner wallet; no transaction, nothing spent.
// Usage (repo root): node scripts/bnb-sdk/list-marque.mjs <tokenId> <endpoint> <category> [--from defi]
// REBALANCING over the A2A card (2026-11-22): https://agent.brainonbnb.com/<slug>/.well-known/agent-card.json —
// over MCP Marque fills only the chosen tool's schema fields from its case (lp-placement got {address: <pool>}),
// never the position or the block, so MCS-REB-1 cannot pass there. All three passed every field over A2A.
import path from 'node:path';
import dotenv from 'dotenv';
import { privateKeyToAccount } from 'viem/accounts';

dotenv.config({ path: path.resolve(import.meta.dirname, '../../.env'), quiet: true });
const SITE = 'https://marque.trade';
const TESTS = { yield: 'MCS-YIELD-1', grid: 'MCS-GRID-1', rebalancing: 'MCS-REB-1', health_factor: 'MCS-HF-2' }; // HF-2 since 2026-12-22: Marque refuses the old id ("Provide claimToken, endpoint, testId and kind")
const rawArgs = process.argv.slice(2);
const fromDefi = rawArgs.includes('--from') && rawArgs[rawArgs.indexOf('--from') + 1] === 'defi';
const [tokenId, endpoint, category] = rawArgs.filter((a, i) => a !== '--from' && rawArgs[i - 1] !== '--from');
if (!/^\d+$/.test(tokenId || '') || !/^https:\/\//.test(endpoint || '') || !TESTS[category]) {
  console.log('usage: node scripts/bnb-sdk/list-marque.mjs <tokenId> <https endpoint> <yield|grid|rebalancing|health_factor>');
  process.exit(1);
}
// --from defi: the owner is the DeFi wallet 0xbFAA (the DeFi Agent #363709 since 2026-10-04).
const pk = process.env[fromDefi ? 'LP_PRIVATE_KEY' : 'AGENT_PROVIDER_PRIVATE_KEY'];
const account = privateKeyToAccount(pk.startsWith('0x') ? pk : `0x${pk}`);
const post = async (p, body) => {
  const r = await fetch(SITE + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(120000) });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, j };
};

const id = await post('/api/v1/builders/claim/identity', { input: tokenId, chainId: 56 });
if (!id.ok) { console.log('identity:', id.j.detail || JSON.stringify(id.j)); process.exit(1); }
console.log(`identity     #${tokenId} agentId ${id.j.identity?.agentId}`);
console.log(`message      ${String(id.j.message).split('\n')[0].slice(0, 100)}…`);
const signature = await account.signMessage({ message: id.j.message });
const ver = await post('/api/v1/builders/claim/verify', { agentId: id.j.identity.agentId, nonceToken: id.j.nonceToken, message: id.j.message, signature });
if (!ver.ok) { console.log('verify:', ver.j.detail || JSON.stringify(ver.j)); process.exit(1); }
const claimToken = ver.j.claimToken;
console.log('proved       ownership signed by', account.address);
const probe = await post('/api/v1/builders/probe', { chainId: 56, tokenId, endpoint });
console.log('callable    ', probe.j.ok ? `answered in ${probe.j.latencyMs} ms` : `NO (${probe.j.liveness}): ${probe.j.detail || JSON.stringify(probe.j).slice(0, 200)}`);
const dec = await post('/api/v1/builders/declare', { claimToken, category });
console.log('classified  ', dec.ok ? `declared ${category}` : `NO: ${dec.j.detail || JSON.stringify(dec.j).slice(0, 200)}`);
// taskConsent (2026-10-22): Marque's own page sends it — the test invokes a real task on the endpoint, and without
// the consent the test refuses ("Confirm that you control or have permission for this endpoint")
const test = await post('/api/v1/builders/claim/test', { claimToken, endpoint, testId: TESTS[category], taskConsent: true, kind: /\/mcp\b/i.test(endpoint) ? 'mcp' : 'a2a' });
if (!test.ok) console.log('tested       NO:', test.j.detail || JSON.stringify(test.j).slice(0, 300));
else if (test.j.error) console.log(`tested       ${TESTS[category]}: no gradable answer (${String(test.j.error).slice(0, 300)})`);
else console.log(`tested       ${TESTS[category]}: ${test.j.pass ? 'passed every field' : 'failed fields: ' + JSON.stringify((test.j.diffs || []).filter((d) => !d.pass)).slice(0, 600)}`);
// --publish (2026-10-22): the builder page's last step, the owner listing published with its service — what binds the
// listing to the endpoint again (the two Venus agents kept a stale service with the provider of before 21.10.)
if (rawArgs.includes('--publish')) {
  const pub = await post('/api/v1/builders/claim/publish', { claimToken, category, serviceKind: /\/mcp\b/i.test(endpoint) ? 'mcp' : 'a2a', endpoint });
  console.log('published   ', pub.ok ? JSON.stringify(pub.j).slice(0, 300) : `NO: ${pub.j.detail || JSON.stringify(pub.j).slice(0, 300)}`);
}
const checks = await (await fetch(`${SITE}/api/v1/builders/checks?wallet=${account.address}&chainId=56&tokenId=${tokenId}`)).json().catch(() => null);
console.log('checks      ', JSON.stringify(checks?.identities?.[0]?.checks ?? checks).slice(0, 700));
