// The buy-alert ladder (operator, 2026-12-13): /buy?tier= fills PancakeSwap with the BNB that makes that alert,
// the MCP purchase answer hands an agent the unsigned router call (simulated here with eth_call), and the terminal
// shows the six tiers under its prompt without pushing anything off screen.
//   node scripts/dashboard-check/buy-ladder.mjs [origin]
import { launch, newTab } from '../scanner-audit/cdp.mjs';
const O = (process.argv[2] || 'https://brainonbnb.com').replace(/\/$/, '');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const RPC = 'https://bsc-dataseed.binance.org';
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rpc = async (method, params) => (await (await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json());
const bnbUsd = Number(BigInt((await rpc('eth_call', [{ to: '0x0567F2323251f0Aab15c8dFb1967E4e8A7D42aeE', data: '0x50d25bcd' }, 'latest'])).result)) / 1e8;

// 1. /buy?tier= : the page names the tier, go=1 lands on PancakeSwap with an amount worth at least the tier
for (const [tier, usd] of [['nice', 100], ['thunder', 1000], ['kraken', 2500]]) {
  const page = await (await fetch(`${O}/buy?tier=${tier}&from=terminal`, { headers: { 'user-agent': UA } })).text();
  ok(page.includes(tier.toUpperCase() + ' BUY') && /BNB on PancakeSwap/.test(page), `/buy?tier=${tier} names the tier and the amount`);
  const r = await fetch(`${O}/buy?go=1&tier=${tier}&from=terminal`, { headers: { 'user-agent': UA }, redirect: 'manual' });
  const loc = r.headers.get('location') || '', amt = +(loc.match(/exactAmount=([\d.]+)/) || [])[1];
  ok(r.status === 302 && /pancakeswap\.finance\/swap/.test(loc) && /exactField=input/.test(loc) && /inputCurrency=BNB/.test(loc), `${tier}: go=1 -> PancakeSwap with the amount filled in`);
  ok(amt * bnbUsd >= usd && amt * bnbUsd <= usd * 1.03, `${tier}: ${amt} BNB = $${(amt * bnbUsd).toFixed(2)} (>= $${usd}, <= +3%)`);
}
{ const r = await fetch(`${O}/buy?go=1&from=home`, { headers: { 'user-agent': UA }, redirect: 'manual' });
  ok(!/exactAmount/.test(r.headers.get('location') || ''), 'plain /buy stays the plain swap page'); }

// 2. MCP: purchase with tier + address -> unsigned router call that a node accepts (eth_call with the balance overridden)
const to = '0x000000000000000000000000000000000000b0Ba';
const mcp = await (await fetch(`${O}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'bobai_token', arguments: { what: 'purchase', tier: 'thunder', address: to } } }) })).text();
const body = JSON.parse(mcp.replace(/^[\s\S]*?(\{)/, '$1'));
const res = body.result?.structuredContent || JSON.parse(body.result?.content?.[0]?.text || '{}');
ok(res.alert_tier === 'THUNDER BUY', 'MCP purchase tier=thunder says THUNDER BUY');
const tx = res.transaction;
ok(tx && tx.to === '0x10ED43C718714eb63d5aA57B78B54704E256024E' && tx.data.startsWith('0xb6f9de95') && tx.chainId === 56, 'MCP gives the unsigned router call');
if (tx) {
  ok(Number(BigInt(tx.value)) / 1e18 * bnbUsd >= 1000, `value ${tx.value_bnb} BNB is worth at least $1,000`);
  const sim = await rpc('eth_call', [{ from: to, to: tx.to, value: tx.value, data: tx.data }, 'latest', { [to]: { balance: '0x' + (10n ** 21n).toString(16) } }]);
  ok(sim.result === '0x' && !sim.error, 'the call goes through on chain (eth_call, balance overridden)' + (sim.error ? ': ' + sim.error.message : ''));
}
{ const r = await (await fetch(`${O}/api/how-to-buy?tier=kraken`)).json().catch(() => ({}));
  ok(r.alert_tier === 'KRAKEN BUY' && r.transaction === null && r.next, '/api/how-to-buy?tier=kraken answers without an address'); }

// 3. the terminal: six tier buttons under the prompt, a tap answers with the PancakeSwap button, nothing overflows
const { proc, port } = await launch(9343);
try {
  for (const [w, h] of [[344, 740], [390, 844], [768, 1024], [1280, 900]]) {
    const t = await newTab(port);
    await t.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 800 });
    await t.send('Page.navigate', { url: O + '/?v=' + Date.now() });
    let n = 0; for (let i = 0; i < 40 && !n; i++) { await sleep(500); n = await t.eval(`document.querySelectorAll('#bt .bt-ladder a[data-tier]').length`).catch(() => 0); }
    ok(n === 6, `${w}px: six tier links on the terminal`);
    await sleep(2500);
    const r = await t.eval(`(async()=>{const row=document.querySelector('#bt .bt-ladder'),rb=row.getBoundingClientRect(),host=row.parentElement.getBoundingClientRect();
      const bars=[...row.parentElement.querySelectorAll(':scope > .mtabs, :scope > .tl, .chart-open')].filter(e=>e.offsetParent&&getComputedStyle(e).display!=='none').map(e=>e.getBoundingClientRect().top);
      const k=row.querySelector('a[data-tier="kraken"]');k.addEventListener('click',e=>e.preventDefault(),{once:true});k.click();await new Promise(r=>setTimeout(r,800));
      const a=[...document.querySelectorAll('#bt-log a.bt-buy')].pop();const kb=k.getBoundingClientRect();
      return {href:k.href,ans:a&&a.href,shown:rb.height>10&&rb.height<40&&rb.top>=host.top&&rb.bottom<=Math.min(...bars)+1&&getComputedStyle(row).visibility!=='hidden',
        inView:kb.width>0&&kb.top>=0&&kb.bottom<=innerHeight,allSix:[...row.querySelectorAll('a[data-tier]')].every(x=>{const b=x.getBoundingClientRect();return b.width>0&&b.left>=host.left-1&&b.right<=host.right+1}),over:document.documentElement.scrollWidth>innerWidth+1}})()`);
    ok(/\/buy\?tier=kraken&from=terminal/.test(r.href || '') && /\/buy\?tier=kraken&from=terminal/.test(r.ans || ''), `${w}px: KRAKEN links to /buy?tier=kraken and BOBAI answers in the log`);
    ok(r.shown && !r.over, `${w}px: the ladder stands above the bottom bars, no sideways scroll`);
    ok(r.allSix, `${w}px: all six tiers in view, THUNDER and KRAKEN included`);
    await t.send('Page.captureScreenshot', { format: 'png' }).then((s) => import('node:fs').then((fs) => fs.writeFileSync(`D:/temp/claude/s/402492758308/scratchpad/ladder-${w}.png`, Buffer.from(s.data, 'base64'))));
  }
} finally { proc.kill(); }
console.log(fail ? `${fail} FAIL` : 'ALL PASS');
process.exit(fail ? 1 : 0);
