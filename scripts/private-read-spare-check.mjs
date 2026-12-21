// PRIVATE READ WHEN THE TUNNEL DIES IN THE MIDDLE, in a real browser (2026-12-17: after 26 reads of a scan every read
// ran into its 90 s limit and the scan never ended). The switch is turned on and the route proven; then the worker
// that IS the tunnel is closed from outside, as if it had died. A read made after that must: get no answer from the
// dead tunnel, have the page bring up another one and prove its route, and be answered through that one, in the same
// page, with nothing sent directly. Needs a mixnet that routes; on a day it does not, the first line fails.
// usage: node scripts/private-read-spare-check.mjs [base]     (default base: https://brainonbnb.com)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const base = (process.argv.slice(2).find((a) => !a.startsWith('--')) || 'https://brainonbnb.com').replace(/\/$/, ''), host = new URL(base).host;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const port = 9300 + Math.floor(Math.random() * 150), prof = (process.env.TEMP || process.env.TMPDIR || '/tmp') + '/bobai-prof-' + port + '-' + process.pid + '-' + Date.now();   // new for every run: a profile left behind by an earlier run keeps its switch on (21.12.2026: 85 were lying there, one in three runs started connecting)
const ch = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${port}`, '--user-data-dir=' + prof, 'about:blank'], { stdio: 'ignore' });
const bye = () => { try { ch.kill(); } catch {} try { fs.rmSync(prof, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {} };   // Windows holds the files for a moment after the kill
process.on('exit', bye);
const list = async () => (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
let tab; for (let i = 0; i < 40 && !tab; i++) { await sleep(500); try { tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json(); } catch {} }
if (!tab) { console.log('FAIL  Chrome did not start'); process.exit(1); }
const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let id = 0; const pend = {}, reqs = []; let watching = false, loads = 0;
ws.onmessage = (m) => { const d = JSON.parse(m.data);
  if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; return; }
  if (d.method === 'Page.frameNavigated' && watching && !d.params.frame.parentId) loads++;
  if (d.method === 'Network.requestWillBeSent' && watching) reqs.push(d.params.request.url); };
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => (await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true })).result?.result?.value;
let fails = 0; const ok = (n, c, x = '') => { console.log((c ? 'PASS  ' : 'FAIL  ') + n + (x ? ' — ' + x : '')); if (!c) fails++; };
const done = () => { console.log(`\nprivate-read spare check on ${host}: ${fails ? fails + ' FAIL' : 'all PASS'}`); bye(); process.exit(fails ? 1 : 0); };
await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
await send('Network.setUserAgentOverride', { userAgent: 'Mozilla/5.0 brainonbnb-qa' });
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: `${base}/scanner?r=${Date.now()}` });
let has = false; for (let i = 0; i < 30 && !has; i++) { await sleep(500); has = await ev(`!!document.getElementById('prd-sw')`); }
if (!has) { ok('the scanner carries the Private read switch', false); done(); }
// every worker the page starts from here on is remembered, so that the tunnel's can be ended below
await ev(`(()=>{ const W = window.Worker; window.__workers = []; window.Worker = class extends W { constructor(...a) { super(...a); window.__workers.push(this); } }; })()`);
watching = true;
await ev(`document.getElementById('prd-sw').click()`);
let st = ''; for (let i = 0; i < 300; i++) { await sleep(500); st = await ev(`window.__privateRead.state`); if (st === 'on' || st === 'failed') break; }
const pr = await ev(`JSON.parse(JSON.stringify(window.__privateRead))`);
ok('the route is proven (the mixnet routes today)', st === 'on' && !!pr.exit?.ip, st === 'on' ? `exit ${pr.exit.ip} (${pr.exit.loc})` : `${st}: ${pr.error}`);
if (st !== 'on') done();
for (let i = 0; i < 80; i++) { await sleep(500); if ((await ev(`window.__privateRead.pending`)) === 0) break; }   // the warm-up reads
// Any answer of the far side counts, also a refusal: on 17.12. one RPC node sent a mixnet exit "Your access…" instead
// of a block number. What is checked here is that the read is CARRIED, not what the node thinks of the exit.
const rpc = `fetch('https://bsc.publicnode.com', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"jsonrpc":"2.0","id":1,"method":"eth_blockNumber","params":[]}' }).then((r) => 'HTTP ' + r.status, (e) => 'ERR ' + e.message)`;
const first = String(await ev(rpc));
ok('a read goes through the first tunnel', /^HTTP \d+$/.test(first), first);
// THE TUNNEL DIES: the page ends the worker that IS the tunnel (and any other worker started so far: a loser of the
// race may be one). From outside it cannot be done: the worker's target does not answer the DevTools protocol
// (/json/close, self.close(), a network cut were all tried on 17.12. and the tunnel went on answering), because its
// thread is the tunnel's. The page's own Worker.terminate() ends it at once. A worker started later, the spare, is
// not in the list and is not touched.
const ended = await ev(`(()=>{ const w = window.__workers || []; w.forEach((x) => x.terminate()); const n = w.length; window.__workers = []; return n; })()`);
ok('the tunnel\'s worker was there, and is ended', ended >= 1, ended + ' worker(s) ended');
const t0 = Date.now();
await ev(`window.__late = 'waiting'; (${rpc}).then((v) => { window.__late = String(v); }); 0`);
let late = 'waiting', sawSwap = '';
for (let i = 0; i < 400 && late === 'waiting'; i++) { await sleep(500); late = await ev(`window.__late`); if (!sawSwap && await ev(`!!window.__privateRead.swapping`)) sawSwap = await ev(`document.getElementById('prd-msg').textContent`); }
const secs = Math.round((Date.now() - t0) / 1000), pr2 = await ev(`JSON.parse(JSON.stringify(window.__privateRead))`);
ok('the read made after the tunnel died is answered all the same', /^HTTP \d+$/.test(late), `${late} after ${secs} s`);
ok('through another tunnel that proved its route, in the same page', pr2.state === 'on' && pr2.swaps === 1 && !!pr2.exit?.ip && loads === 0, `exit ${pr2.exit?.ip} (${pr2.exit?.loc}), swaps ${pr2.swaps}, ${pr2.tunnels} tunnels in all, ${loads} load(s)`);
ok('while it connected the row said so', /The tunnel stopped answering\. Connecting another one/.test(sawSwap), sawSwap.slice(0, 90));
ok('the row shows the second tunnel', /Tunnels\s*2/.test((await ev(`document.getElementById('prd-fig').textContent`)) || ''), (await ev(`document.getElementById('prd-fig').textContent`) || '').replace(/\s+/g, ' ').slice(0, 110));
const leak = reqs.filter((u) => { let x; try { x = new URL(u); } catch { return false; } if (!/^https?:$/.test(x.protocol)) return false; if (x.host === host) return x.pathname.startsWith('/api/'); return !/(^|\.)nymtech\.net$|(^|\.)nym\.com$/.test(x.host); });
ok('nothing left directly to an RPC node, an outside API or /api/', leak.length === 0, leak.slice(0, 3).join(', '));
ok('the echo was asked directly exactly once (the spare is proven against the same answer)', reqs.filter((u) => u.includes('/cdn-cgi/trace')).length === 1, String(reqs.filter((u) => u.includes('/cdn-cgi/trace')).length));
done();
