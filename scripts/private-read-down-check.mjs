// PRIVATE READ WHEN THE MIXNET CANNOT BE REACHED, in a real browser (2026-12-17: six of six connections failed that
// day and the page took 2 x 130 s and a reload to say so). Here the way to the mixnet is cut on purpose: this Chrome
// resolves no host but the site's own, so a tunnel loads its code and can never reach a gateway. (A cut set through
// the DevTools protocol does not hold: a tunnel lives in a worker, and on 17.12. the third worker came up through it.)
// The switch is turned on, and the page must: say "Not private" within its set time, name a reason, offer "Try
// again", not load again, send nothing directly, and refuse the read that was waiting. "Try again" must then connect
// anew in the same page. That a retry brings the route up when the mixnet answers is pinned offline
// (private-read-regressions 1i) and seen by private-read-check.mjs on any day the mixnet routes.
// usage: node scripts/private-read-down-check.mjs [base]     (default base: https://brainonbnb.com)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const base = (process.argv.slice(2).find((a) => !a.startsWith('--')) || 'https://brainonbnb.com').replace(/\/$/, ''), host = new URL(base).host;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const port = 9300 + Math.floor(Math.random() * 150), prof = (process.env.TEMP || process.env.TMPDIR || '/tmp') + '/bobai-prof-' + port + '-' + process.pid + '-' + Date.now();   // new for every run: a profile left behind by an earlier run keeps its switch on (21.12.2026: 85 were lying there, one in three runs started connecting)
const ch = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${port}`, '--user-data-dir=' + prof, `--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE ${host}, EXCLUDE 127.0.0.1`, 'about:blank'], { stdio: 'ignore' });
const bye = () => { try { ch.kill(); } catch {} try { fs.rmSync(prof, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {} };   // Windows holds the files for a moment after the kill
process.on('exit', bye);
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
const done = () => { console.log(`\nprivate-read down check on ${host}: ${fails ? fails + ' FAIL' : 'all PASS'}`); bye(); process.exit(fails ? 1 : 0); };
await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
await send('Network.setUserAgentOverride', { userAgent: 'Mozilla/5.0 brainonbnb-qa' });
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: `${base}/scanner?r=${Date.now()}` });
let has = false; for (let i = 0; i < 30 && !has; i++) { await sleep(500); has = await ev(`!!document.getElementById('prd-sw')`); }
ok('the scanner carries the Private read switch', has); if (!has) done();
watching = true; const t0 = Date.now();
await ev(`document.getElementById('prd-sw').click()`);
// a read made while it connects must wait, and be refused when the connection fails: never sent directly
await ev(`window.__held = 'waiting'; fetch('https://bsc.publicnode.com', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"jsonrpc":"2.0","id":1,"method":"eth_blockNumber","params":[]}' }).then(() => { window.__held = 'answered'; }, (e) => { window.__held = 'refused'; }); 0`);
let st = '', most = 0; for (let i = 0; i < 400; i++) { await sleep(500); st = await ev(`window.__privateRead.state`); most = Math.max(most, (await ev(`window.__privateRead.tunnels`)) || 0); if (st !== 'connecting') break; }
const secs = Math.round((Date.now() - t0) / 1000), pr = await ev(`JSON.parse(JSON.stringify(window.__privateRead))`), msg = await ev(`document.getElementById('prd-msg').textContent`);
ok('with the mixnet out of reach the page says "Not private" within its set time (90 s, one more minute for a tunnel still under way, and the tunnel code to load)', st === 'failed' && secs <= 185, `${st} after ${secs} s, ${most} tunnel(s) tried: ${pr.error}`);
ok('it tried more than one tunnel before saying so, and not more than three', most >= 2 && most <= 3, String(most));
ok('the line names a reason and says nothing was sent directly', /^Not private: (no exit of the mixnet answered in time|the mixnet reports it cannot route right now|the tunnel did not come up)\. Nothing was sent directly\./.test(msg), msg.slice(0, 120));
ok('"Try again" is offered', await ev(`(()=>{const b=document.getElementById('prd-again');return !!b&&!b.hidden&&b.getBoundingClientRect().width>20})()`));
ok('the read that was waiting is refused, not sent directly', (await ev(`window.__held`)) === 'refused', await ev(`window.__held`));
ok('the page did not load again', loads === 0, String(loads));
const leak = () => reqs.filter((u) => { let x; try { x = new URL(u); } catch { return false; } if (!/^https?:$/.test(x.protocol)) return false; if (x.host === host) return x.pathname.startsWith('/api/'); return !/(^|\.)nymtech\.net$|(^|\.)nym\.com$/.test(x.host); });
ok('nothing left directly to an RPC node, an outside API or /api/', leak().length === 0, leak().slice(0, 3).join(', '));
// "TRY AGAIN", in the same page: it connects anew at once, and with the mixnet still out of reach ends as before
const t1 = Date.now();
await ev(`document.getElementById('prd-again').click()`); await sleep(800);
ok('"Try again" starts connecting at once, in the same page', (await ev(`window.__privateRead.state`)) === 'connecting' && (await ev(`document.getElementById('prd-again').hidden`)) === true && loads === 0);
for (let i = 0; i < 400; i++) { await sleep(500); st = await ev(`window.__privateRead.state`); if (st !== 'connecting') break; }
ok('and ends as "Not private" again, without a reload and with nothing sent directly', st === 'failed' && loads === 0 && leak().length === 0, `${st} after ${Math.round((Date.now() - t1) / 1000)} s`);
done();
