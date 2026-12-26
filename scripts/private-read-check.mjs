// PRIVATE READ on /scanner in a real browser (2026-12-16). First a scan with the switch off (the page as it always
// was, timed), then the switch on and the same scan, while the browser's own network log is watched: with the switch
// on, no request may leave directly to an RPC node, an outside API or our /api/*.
// PASS needs: the row is there; the route is proven (exit address differs); a whole scan completes through the mixnet;
// one read is left out (the quick first card) and the page says so, the age of the contracts is read through the
// tunnel from the archive node (since 17.12.); zero direct requests to routed hosts; no CSP refusal; off
// brings the page back as it was; the row fits at 390 px. On a page without the switch (live before go-live) the first
// line FAILS, which is the proof the check can fail.
// usage: node scripts/private-read-check.mjs [base] [--ar] [--report]     (default base: https://brainonbnb.com)
//   --ar      the Arabic twin (/ar/scanner): the row is Arabic, nothing of it is missing from the dictionary
//   --report  writes docs/private-read-routing-report.md from this run's measurements
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { AR as AR_ENTRIES, AR_SECOND } from './lib/private-read-ar.mjs';
const base = (process.argv.slice(2).find((a) => !a.startsWith('--')) || 'https://brainonbnb.com').replace(/\/$/, ''), host = new URL(base).host;
const AR = process.argv.includes('--ar'), REPORT = process.argv.includes('--report'), pre = AR ? '/ar' : '';
// --json=<file>: what this run measured, as data, written whether the run passed or not (the daily report reads it:
// scripts/private-read-daily.mjs). A day the mixnet does not route is a result too.
const JSON_OUT = (process.argv.find((a) => a.startsWith('--json=')) || '').slice(7) || null;
const J = { measured_at: new Date().toISOString(), base, page: pre + '/scanner', ok: false, connected: false, failed_checks: [] };
const CAKE = '0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const port = 9300 + Math.floor(Math.random() * 150), prof = (process.env.TEMP || process.env.TMPDIR || '/tmp') + '/bobai-prof-' + port + '-' + process.pid + '-' + Date.now();   // new for every run: a profile left behind by an earlier run keeps its switch on (21.12.2026: 85 were lying there, one in three runs started connecting)
const ch = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${port}`, '--user-data-dir=' + prof, 'about:blank'], { stdio: 'ignore' });
const bye = () => { try { ch.kill(); } catch {} try { fs.rmSync(prof, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {} };   // Windows holds the files for a moment after the kill
process.on('exit', bye);
let tab; for (let i = 0; i < 40 && !tab; i++) { await sleep(500); try { tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json(); } catch {} }
if (!tab) { console.log('FAIL  Chrome did not start'); process.exit(1); }
const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let id = 0; const pend = {}; const csp = [], reqs = []; let watching = false, loads = 0;
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; return; }
  if (d.method === 'Page.frameNavigated' && watching && !d.params.frame.parentId) loads++;   // the page itself loading again
  if (d.method === 'Network.requestWillBeSent' && watching) reqs.push(d.params.request.url);
  const txt = d.method === 'Log.entryAdded' ? d.params.entry.text : d.method === 'Runtime.consoleAPICalled' ? (d.params.args || []).map((a) => a.value).join(' ') : d.method === 'Runtime.exceptionThrown' ? d.params.exceptionDetails?.exception?.description : '';
  if (txt && /Content Security Policy|Refused to (connect|load|create|compile)/i.test(txt)) csp.push(String(txt).slice(0, 220));
};
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => (await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true })).result?.result?.value;
let fails = 0; const ok = (n, c, x = '') => { console.log((c ? 'PASS  ' : 'FAIL  ') + n + (x ? ' — ' + x : '')); if (!c) { fails++; J.failed_checks.push(n.slice(0, 90)); } };
const done = () => { console.log(`\nprivate-read check on ${host}${pre}: ${fails ? fails + ' FAIL' : 'all PASS'}`);
  if (JSON_OUT) { J.ok = fails === 0; try { fs.writeFileSync(JSON_OUT, JSON.stringify(J, null, 1)); } catch (e) { console.log('        the data file was not written: ' + e.message); } }
  bye(); process.exit(fails ? 1 : 0); };
const txt = (sel) => ev(`(document.querySelector(${JSON.stringify(sel)})||{}).textContent||''`);
const arabic = (s) => /[\u0600-\u06FF]/.test(s);
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
// a scan is over when the button is free again and the result holds text
const scan = async (limit) => {
  const t = Date.now();
  await ev(`(()=>{const i=document.getElementById('sc-in');i.value='${CAKE}';i.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('sc-go').click()})()`);
  let quiet = 0;
  for (let i = 0; i < limit * 2; i++) { await sleep(500);
    quiet = i > 8 && await ev(`!document.getElementById('sc-go').disabled && window.__privateRead.pending === 0 && ((document.getElementById('sc-out')||{}).innerText||'').length > 400`) ? quiet + 1 : 0;
    if (quiet >= 8) return { secs: Math.round((Date.now() - t) / 1000) - 4, out: await ev(`(document.getElementById('sc-out')||{}).innerText||''`) }; }   // quiet for four seconds: no read under way
  return { secs: 0, out: await ev(`(document.getElementById('sc-out')||{}).innerText||''`) };
};
await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable'); await send('Network.enable');
await send('Network.setUserAgentOverride', { userAgent: 'Mozilla/5.0 brainonbnb-qa' });
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: `${base}${pre}/scanner?r=${Date.now()}` });
let has = false; for (let i = 0; i < 30 && !has; i++) { await sleep(500); has = await ev(`!!document.getElementById('prd-sw')`); }
ok('the scanner carries the Private read switch', has);
if (!has) done();
await sleep(AR ? 2500 : 300);
const offMsg = await txt('#prd-msg');
ok('it starts off, and says so', (await ev(`window.__privateRead.state`)) === 'off' && (AR ? arabic(offMsg) : /^Off:/.test(offMsg)), offMsg.slice(0, 60));
const row = await ev(`(()=>{const r=document.getElementById('prd-row').getBoundingClientRect(),g=document.getElementById('sc-go').getBoundingClientRect();return {top:Math.round(r.top),h:Math.round(r.height),below:r.top>=g.bottom}})()`);
ok('the row sits under the scan box', row.below && row.h > 20 && row.h < 150, JSON.stringify(row));

// OFF: the page as it always was, timed
const d0 = await scan(120);
const clear = await ev(`JSON.parse(JSON.stringify(window.__privateRead.clear))`);
ok('with the switch off a scan runs directly, as before', d0.secs > 0 && Object.keys(clear).length >= 2 && (AR || !/left out while Private read/.test(d0.out)), d0.secs ? `${d0.secs} s, ${Object.values(clear).reduce((a, f) => a + f.n - f.fail, 0)} direct reads` : 'no result in 120 s');
// THE SECOND WITNESS (2026-12-19): under the result one line says what BNB Chain's own node and the node that carried
// the scan answered to the same reads at one block. The line must stand and must not say "different"; "not answered"
// is a result the page states and this run records (a public node that throttles is not the page's failure). On a
// page without the line this FAILS, which is the proof the check can fail.
const second = async () => { for (let i = 0; i < 40; i++) { const w = await ev(`(()=>{const b=document.getElementById('sc-second');if(!b||b.hidden)return null;const f=[...b.querySelectorAll('[data-noar]')].map(e=>e.textContent);return {state:b.dataset.state,block:f.length>=3?Number(f[0].replace(/,/g,'')):null,reads:f.length>=3?Number(f[1]):null,hosts:f[f.length-1]||'',text:b.innerText.replace(/\\s+/g,' ').slice(0,200)}})()`); if (w) return w; await sleep(500); } return null; };
const w0 = await second();
ok('under a direct scan the second witness line stands: BNB Chain\'s own node, asked the same reads at the same block', !!w0 && /bnbchain\.org/.test(w0.hosts) && w0.state !== 'differ', w0 ? `${w0.state}${w0.block ? ', block ' + w0.block + ', ' + w0.reads + ' reads' : ''} · ${w0.hosts}` : 'no line under the result');
await send('Page.navigate', { url: `${base}${pre}/scanner?r=${Date.now()}b` });
for (let i = 0; i < 30; i++) { await sleep(500); if (await ev(`!!document.getElementById('prd-sw')`)) break; }
await sleep(AR ? 2500 : 300);

// ON
watching = true; loads = 0; const tOn = Date.now();
await ev(`document.getElementById('prd-sw').click()`);
await sleep(1500);
const cMsg = await txt('#prd-msg');
ok('while it connects the page says it is connecting', (await ev(`window.__privateRead.state`)) === 'connecting' ? (AR ? arabic(cMsg) : /^Connecting/.test(cMsg)) : true, cMsg.slice(0, 60));
let st = ''; for (let i = 0; i < 400; i++) { await sleep(500); st = await ev(`window.__privateRead.state`); if (st === 'on' || st === 'failed') break; }
const pr = await ev(`JSON.parse(JSON.stringify(window.__privateRead))`);
ok('the route is proven: the far side saw another address', st === 'on' && !!pr.exit?.ip, st === 'on' ? `exit ${pr.exit.ip} (${pr.exit.loc}), connected in ${(pr.setupMs / 1000).toFixed(1)} s` : `state ${st} after ${Math.round((Date.now() - tOn) / 1000)} s: ${pr.error}`);
if (st !== 'on') {
  // THE DAY THE MIXNET DOES NOT ROUTE (17.12.2026: six of six connections failed at the exit). The route is not proven,
  // so the check fails above; what the page does then is checked all the same: it says so within its set time, names
  // the reason, offers "Try again", has not loaded again, and nothing left directly.
  const secs = Math.round((Date.now() - tOn) / 1000), fMsg = await txt('#prd-msg');
  Object.assign(J, { connected: false, state: st, said_after_s: secs, tunnels: pr.tunnels || 0, why: pr.why || null, error: String(pr.error || '').slice(0, 160), line: fMsg.slice(0, 160) });
  ok('a failed connection is shown within the set time (90 s, one more minute for a tunnel still under way, and the tunnel code to load)', st === 'failed' && secs <= 185, `${st} after ${secs} s, ${pr.tunnels} tunnel(s): ${pr.error}`);
  ok('the line names the reason and says nothing was sent directly', AR ? arabic(fMsg) : /^Not private: (no exit of the mixnet answered in time|the mixnet reports it cannot route right now|the tunnel did not come up)\. Nothing was sent directly\./.test(fMsg), fMsg.slice(0, 110));
  ok('"Try again" is offered', await ev(`(()=>{const b=document.getElementById('prd-again');return !!b&&!b.hidden&&b.getBoundingClientRect().width>20})()`));
  ok('the page did not load again', loads === 0, loads + ' load(s) after the switch was turned on');
  const leakF = reqs.filter((u) => { let x; try { x = new URL(u); } catch { return false; } if (!/^https?:$/.test(x.protocol)) return false; if (x.host === host) return x.pathname.startsWith('/api/'); return !/(^|\.)nymtech\.net$|(^|\.)nym\.com$/.test(x.host); });
  ok('nothing left directly to an RPC node, an outside API or /api/', leakF.length === 0, leakF.slice(0, 3).join(', '));
  ok('no CSP refusal', !csp.length, csp.slice(0, 3).join(' | ')); done();
}
await sleep(12000);                                                    // the two warm-up reads

// A WHOLE SCAN THROUGH THE TUNNEL
const d1 = await scan(300), out = d1.out;
// where the page stood when a scan did not end (2026-12-25: three red days said "0 reads" or "41 reads" and nothing on
// whether the tunnel had died, a spare was coming up, or reads were still waiting on a living tunnel)
const stood = d1.secs ? null : await ev(`(()=>{const p=window.__privateRead||{};const f=Object.entries(p.flows||{}).map(([h,x])=>h+' '+(x.n-x.fail)+' ok/'+x.fail+' failed').join(', ');return {state:p.state,tunnels:p.tunnels||0,swaps:p.swaps||0,swapping:!!p.swapping,pending:p.pending||0,error:p.error||null,row:((document.getElementById('prd-msg')||{}).innerText||'').slice(0,140),flows:f}})()`);
if (stood) J.stood_still = { state: stood.state, tunnels: stood.tunnels, swaps: stood.swaps, swapping: stood.swapping, pending: stood.pending };
ok('a whole scan of CAKE completes through the mixnet', d1.secs > 0, d1.secs ? `${d1.secs} s (direct: ${d0.secs} s)` : 'no result in 300 s: ' + String(await txt('#sc-status')).slice(0, 120) + ' · the page stood at: ' + JSON.stringify(stood));
if (!AR) {
  const swaps = (out.match(/([\d,]+)\s*\n\s*Swaps/) || [])[1];
  ok('the swaps of the last hour are counted', !!swaps && !/log node did not answer/.test(out), swaps ? swaps + ' swaps' : 'the log node did not answer');
  const shortTax = (out.match(/^(No transfer tax[^\n]*|This token takes[^\n]*|Whether it takes a transfer tax[^\n]*)$/m) || [])[1] || '';
  ok('the short answer says what the tax is', !!shortTax && !/could not be established/i.test(shortTax), shortTax.slice(0, 90));
}
const fl = await ev(`JSON.parse(JSON.stringify(window.__privateRead.flows))`);
const total = Object.values(fl).reduce((a, f) => a + f.n - f.fail, 0), failed = Object.values(fl).reduce((a, f) => a + f.fail, 0);
ok('the reads went through the tunnel, on more than one host', total >= 10 && Object.keys(fl).length >= 2, `${total} reads, ${failed} failed`);
for (const [h, f] of Object.entries(fl)) console.log(`        ${h}  mixnet ${f.n - f.fail} ok${f.fail ? '/' + f.fail + ' failed' : ''} ${med(f.ms)} ms  ·  direct ${clear[h] ? med(clear[h].ms) + ' ms' : 'not read'}`);
const lo = (await ev(`JSON.parse(JSON.stringify(window.__privateRead.leftOut||{}))`)) || {};
ok('one read is left out, the quick first card: not sent through the tunnel, not sent directly', Object.keys(lo).join() === 'the quick first card' && !reqs.some((u) => u.includes('/api/preflight')), JSON.stringify(lo));
// THE AGE OF THE CONTRACTS IS READ AGAIN (17.12.): two words a block from the archive node, through the tunnel
const arch = fl['bsc-mainnet.public.blastapi.io'];
ok('the age of the contracts is read through the tunnel, from the archive node, and never directly', !!arch && arch.n - arch.fail >= 1 && !reqs.some((u) => u.includes('blastapi.io')), arch ? `${arch.n - arch.fail} reads, median ${med(arch.ms)} ms${arch.fail ? ', ' + arch.fail + ' failed' : ''}` : 'the archive node was not read');
const agesThere = !/left out while Private read is on/.test(out) && !/the archive node did not answer/.test(out) && !(AR && out.includes('تُرك أثناء تشغيل القراءة الخاصة'));
ok('the result carries the ages: no "left out", no "the archive node did not answer"', agesThere, arch ? `the archive node was asked ${arch.n} time(s) through the tunnel (three rounds is a whole search; two is one round refused and asked again)` : '');
// WHAT THE ARCHIVE NODE SAID TO THE MIXNET'S EXIT (2026-12-26). On that day the ages were missing with two archive
// reads "ok": the page counts a read as carried when ANY answer came back, and the scanner then refused the answer
// (not a list, or an item with an error). What it was, nobody kept. Directly the same node answered six of six
// searches that day, so the refusal belongs to the exit's address, and the exit is another one on every connection.
// Only when the ages are missing: the same question once more through the tunnel, small (2 blocks) and at the size
// of a first round (46 blocks), and the status and the first words of each answer go into the output (which
// private-read-daily keeps in data/private-read-red.log). Two reads, on a red day only. The question is a balance at
// an old block: it needs the archive like the search does, and its answer is a few bytes (the code of CAKE at 46
// blocks is 672 KB, far too much to pull through the mixnet for a note). PRIVATE_READ_PROBE=1 asks on a green run
// too, to see what a good answer looks like through the tunnel.
if (!agesThere || process.env.PRIVATE_READ_PROBE === '1') {
  const probe = (n) => ev(`(async()=>{const t=performance.now();try{const r=await fetch('https://bsc-mainnet.public.blastapi.io',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Array.from({length:${n}},(_,k)=>({jsonrpc:'2.0',id:k,method:'eth_getBalance',params:['${CAKE}','0x'+(30000000+k*1000000).toString(16)]}))),signal:AbortSignal.timeout(60000)});const x=await r.text();let items=null,errs=null,first=null;try{const j=JSON.parse(x);if(Array.isArray(j)){items=j.length;const e=j.filter(i=>i.error);errs=e.length;first=e[0]?JSON.stringify(e[0].error).slice(0,200):null}}catch(e){}return {status:r.status,ms:Math.round(performance.now()-t),bytes:x.length,items,errs,first,head:items===null?x.slice(0,240):null}}catch(e){return {thrown:String(e&&e.message||e).slice(0,200),ms:Math.round(performance.now()-t)}}})()`);
  for (const n of [2, 46]) console.log(`        archive node asked again through the tunnel, ${n} blocks: ${JSON.stringify(await probe(n))}`);
}
// the second witness through the tunnel: its reads are among the routed ones, and nothing of it left directly
const w1 = await second(), ownFl = Object.entries(fl).filter(([h]) => /bnbchain\.org$/.test(h));
ok('the second witness is asked through the mixnet too: BNB Chain\'s own node is among the routed hosts, never reached directly', !!w1 && w1.state !== 'differ' && ownFl.some(([, f]) => f.n - f.fail >= 1) && !reqs.some((u) => /bnbchain\.org/.test(u)), w1 ? `${w1.state}${w1.block ? ', block ' + w1.block + ', ' + w1.reads + ' reads' : ''} · ${w1.hosts}` : 'no line under the result');
if (AR && w1) ok('the witness line is Arabic', arabic(w1.text), w1.text.slice(0, 80));
const rowTxt = await txt('#prd-row');
ok('the row names the one read that is left out', AR ? rowTxt.includes('البطاقة السريعة الأولى') && !rowTxt.includes('عمر العقود') : /Left out while it is on: the quick first card\./.test(rowTxt) && !/age of the contracts/.test(rowTxt));
ok('the module carries no test aid', (await ev(`window.__privateRead.max`)) === undefined && (await ev(`window.__privateRead.log`)) === undefined);

// THE BROWSER'S OWN LOG: nothing routed may have left directly
const leak = reqs.filter((u) => { let x; try { x = new URL(u); } catch { return false; } if (!/^https?:$/.test(x.protocol)) return false; if (x.host === host) return x.pathname.startsWith('/api/'); return !/(^|\.)nymtech\.net$|(^|\.)nym\.com$/.test(x.host); });
const directHosts = [...new Set(reqs.map((u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.host + (x.host === host ? (x.pathname.startsWith('/api/') ? '/api' : ' (own files)') : '') : null; } catch { return null; } }).filter(Boolean))];
ok('with the switch on, no request left directly to an RPC node, an outside API or /api/', leak.length === 0, leak.length ? leak.length + ' direct: ' + [...new Set(leak.map((u) => new URL(u).host))].slice(0, 6).join(', ') : `direct only: ${directHosts.join(', ')}`);
if (pr.tunnels > 1) console.log(`        ${pr.tunnels} tunnels were started; the first to prove its route carries the reads`);
ok('the page did not load again to connect', loads === 0, loads + ' load(s) after the switch was turned on');
ok('the echo was asked directly exactly once', reqs.filter((u) => u.includes('/cdn-cgi/trace')).length === 1, String(reqs.filter((u) => u.includes('/cdn-cgi/trace')).length));
// A BYPASS, TRIED ON PURPOSE (2026-12-17): a check that has only ever seen "0 direct requests" could be blind. Two
// attempts with the switch still on. An XMLHttpRequest to an RPC node: the page's own guard must stop it. And one
// request sent AROUND the guard (a beacon, which the guard does not see) to an RPC node, marked as this test and naming
// no token: it does leave directly, and the detector above, Chrome's own network log, must show exactly that one.
const MARK = 'private-read-deliberate-bypass-test';
const blockedBefore = await ev(`window.__privateRead.blocked`);
const xhr = await ev(`(()=>{ try { const x = new XMLHttpRequest(); x.open('POST', 'https://bsc.publicnode.com/?${MARK}'); return 'opened'; } catch (e) { return 'stopped'; } })()`);
ok('a direct request tried on purpose (XMLHttpRequest to an RPC node) is stopped by the page and counted', xhr === 'stopped' && (await ev(`window.__privateRead.blocked`)) === blockedBefore + 1 && !reqs.some((u) => u.includes(MARK)), xhr);
const seenBefore = reqs.length;
await ev(`navigator.sendBeacon('https://bsc.publicnode.com/?${MARK}', '')`); await sleep(2500);
const caught = reqs.slice(seenBefore).filter((u) => u.includes(MARK));
ok('a request sent around the guard on purpose (a beacon to an RPC node) is seen by the detector: it can fail', caught.length === 1, caught.length + ' seen in the browser\'s network log');
Object.assign(J, { connected: true, connect_ms: pr.setupMs, exit: pr.exit, tunnels: pr.tunnels, private_scan_s: d1.secs, direct_scan_s: d0.secs, reads: total, failed, left_out: Object.keys(lo),
  hosts: Object.entries(fl).map(([h, f]) => ({ host: h === host ? h + '/api' : h, route: 'mixnet', reads: f.n - f.fail, failed: f.fail, median_ms: med(f.ms), direct_median_ms: clear[h] ? med(clear[h].ms) : null })),
  direct_requests_to_routed_hosts: leak.length, echo_asked_directly: reqs.filter((u) => u.includes('/cdn-cgi/trace')).length, page_loads_to_connect: loads,
  bypass_test: { xhr_to_rpc_node: xhr, beacon_around_the_guard_seen_by_detector: caught.length },
  second_witness: { what: 'the same reads asked at one block of BNB Chain\'s own node and of the node that carried the scan: same, differ or unread', direct: w0 && { state: w0.state, block: w0.block, reads: w0.reads, hosts: w0.hosts }, mixnet: w1 && { state: w1.state, block: w1.block, reads: w1.reads, hosts: w1.hosts } } });
const figTxt = await txt('#prd-fig'), onMsg = await txt('#prd-msg');
// the exit of the tunnel that carries the reads NOW: a tunnel replaced in the middle of the scan (19.12., "Tunnels 2")
// has another exit than the one proven at connect, and the row rightly shows the new one
const exitNow = (await ev(`window.__privateRead.exit && window.__privateRead.exit.ip`)) || pr.exit.ip;
ok('the page shows the exit and the count', figTxt.includes(exitNow) && (AR ? arabic(onMsg) : /^On\./.test(onMsg)), (onMsg + ' ' + figTxt).replace(/\s+/g, ' ').slice(0, 130));
await ev(`(()=>{document.getElementById('prd-rep').open=true;document.getElementById('prd-rep').dispatchEvent(new Event('toggle'))})()`); await sleep(AR ? 1500 : 300);
ok('"What went where" lists the hosts', (await ev(`document.querySelectorAll('#prd-rep-b tr').length`)) >= 2);
// MEASURED EVERY DAY (2026-12-17): the block under the switch shows the last whole run the daily check wrote
const dayThere = await ev(`!!document.getElementById('prd-day')`);
ok('the row carries the daily report', dayThere);
if (dayThere) {
  await ev(`(()=>{const d=document.getElementById('prd-day');d.open=true;d.dispatchEvent(new Event('toggle'))})()`); await sleep(AR ? 3000 : 1500);
  const dTxt = (await txt('#prd-day-b')).replace(/\s+/g, ' ');
  ok('it shows a measured run: the connect time, the scan both ways, the direct requests and the two bypasses tried on purpose', /\d+(\.\d+)? s/.test(dTxt) && /UTC/.test(dTxt) && (AR ? arabic(dTxt)
    : /Connected in/.test(dTxt) && /The scan, through the mixnet/.test(dTxt) && /Requests that left directly to a node or an API/.test(dTxt) && /stopped by the page/.test(dTxt) && /seen by the detector/.test(dTxt)), dTxt.slice(0, 150));
  ok('… the hosts it read, and one mark for each day measured', (await ev(`document.querySelectorAll('#prd-day-b table')[1] ? document.querySelectorAll('#prd-day-b table')[1].rows.length : 0`)) >= 3 && (await ev(`document.querySelectorAll('#prd-day-b .prd-days i').length`)) >= 1);
  ok('the report was loaded from this site\'s own file, directly', reqs.some((u) => u.includes('/api-private-read.json')));
}
if (AR) {
  const miss = (await ev(`[...(window.__arMiss||[])]`)) || [], mine = [...Object.keys(AR_ENTRIES), ...Object.keys(AR_SECOND)].filter((k) => miss.includes(k));
  ok('nothing of the row is missing from the Arabic dictionary', mine.length === 0, mine.slice(0, 3).join(' | '));
  const left = await ev(`[...document.querySelectorAll('#prd-row *')].flatMap(e=>[...e.childNodes]).filter(n=>n.nodeType===3&&!n.parentElement.closest('[data-noar]')&&/[A-Za-z]{4}/.test(n.nodeValue)&&!/[\\u0600-\\u06FF]/.test(n.nodeValue)).map(n=>n.nodeValue.trim().slice(0,50))`);
  ok('the row holds no English sentence', (left || []).filter((s) => s !== 'mixnet').length === 0, (left || []).slice(0, 3).join(' | '));
}
ok('no CSP refusal', !csp.length, csp.slice(0, 3).join(' | '));

// 390 px, still on
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }); await sleep(800);
const m = await ev(`(()=>{const r=document.getElementById('prd-row').getBoundingClientRect();return {w:innerWidth,sw:document.documentElement.scrollWidth,l:Math.round(r.left),r:Math.round(r.right)}})()`);
// a table wider than the row is cut off at the row's edge without the page scrolling: 17.12. the daily block's last
// column ("Direct") was cut at 390 px, seen only on a screenshot. Every table and every cell must end inside the row.
const cut = await ev(`(()=>{const r=document.getElementById('prd-row').getBoundingClientRect();return [...document.querySelectorAll('#prd-row table, #prd-row td')].filter(e=>e.getBoundingClientRect().width>0&&e.getBoundingClientRect().right>r.right+1).length})()`);
ok('at 390 px no table of the row is cut off at its edge', cut === 0, cut + ' table(s) or cell(s) end outside the row');
ok('at 390 px the row fits and the page does not scroll sideways', m.sw <= m.w + 1 && m.l >= 0 && m.r <= m.w + 1, JSON.stringify(m));

// OFF
watching = false;
await ev(`document.getElementById('prd-sw').click()`); await sleep(6000);
const off = await ev(`(()=>({s:window.__privateRead&&window.__privateRead.state,k:localStorage.getItem('bobai-private-read'),c:document.getElementById('prd-sw')&&document.getElementById('prd-sw').getAttribute('aria-checked')}))()`);
ok('off brings the page back as it was (fresh page, nothing stored)', off && off.s === 'off' && off.k === null && off.c === 'false', JSON.stringify(off));
console.log(`        switch-on to proven route: ${((pr.setupMs || 0) / 1000).toFixed(1)} s · private scan: ${d1.secs} s · direct scan: ${d0.secs} s · total ${Math.round((Date.now() - tOn) / 1000)} s`);

if (REPORT && !fails) {
  const day = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const rows = Object.entries(fl).map(([h, f]) => `| ${h} | mixnet | ${f.n - f.fail}${f.fail ? ' (+' + f.fail + ' failed)' : ''} | ${med(f.ms)} ms | ${clear[h] ? med(clear[h].ms) + ' ms' : 'not read in the direct scan'} |`);
  const md = `# Private read: routing report

Measured ${day} UTC by \`scripts/private-read-check.mjs\` in headless Chrome against ${base}/scanner, one scan of CAKE (\`${CAKE}\`).
Every figure below is from that one run; run the check again to get your own.

## a. Every outbound flow, mixnet or clearnet

With the switch on:

| Host | Route | Reads | Median, mixnet | Median, direct (switch off) |
|---|---|---|---|---|
${rows.join('\n')}
| ${host} (HTML, scripts, styles, pictures, /i18n, /vendor) | clearnet | | | |
| ${host}/cdn-cgi/trace | clearnet, once | 1 | | |
| mixnet gateway (WebSocket, chosen by the network) | clearnet to the gateway: this is the tunnel itself | | | |

The clearnet exceptions, and why:
- **The site's own files.** The host that served the page has seen the visitor already; fetching its scripts through the tunnel would hide nothing. Its API (\`/api/*\`) is different: a call there names the token being looked at, so it goes through the tunnel.
- **One echo request** to \`/cdn-cgi/trace\` on the same host, asked directly once and through the tunnel once, to compare the two addresses (b).
- **Left out, not sent at all** while the switch is on: ${Object.keys(lo).join('; ')}. It is a preview the scan itself replaces, and through the tunnel it arrives after the scan has passed it (36 to 44 s measured). The row says so. Everything the scan's answer is made of is read through the mixnet, the age of the contracts included: until 17 Dec that read was left out as well (the archive node answered 1.2 MB); it now asks "is there code at this address at this block, and when was the block" in two words a block.

## b. The source address the far side sees

The same echo, asked both ways in the page: directly it answered with the visitor's address (not printed here), through the mixnet with **${pr.exit.ip} (${pr.exit.loc})**. The switch only shows "on" when the two differ; if they are equal, or the echo does not answer, the state is "failed" and no read is sent.

## c. A check that detects or prevents a bypass

- **Prevention, in the page:** \`window.fetch\` is wrapped before any other script runs. With the switch on a read goes through the tunnel or fails; while the tunnel connects it waits; there is no fallback to a direct request. \`XMLHttpRequest\` to another host throws.
- **Detection, from outside the page:** this check reads Chrome's own network log (DevTools protocol, \`Network.requestWillBeSent\`) from the moment the switch is turned on. Direct requests in this run: ${leak.length} to an RPC node, an outside API or \`/api/\`. Hosts that were reached directly: ${directHosts.join(', ')}.
- The check FAILS on a page without the switch, so it can fail.

## d. Latency with and without the mixnet

| | Direct | Mixnet |
|---|---|---|
| Whole scan of CAKE | ${d0.secs} s | ${d1.secs} s |
| Connecting (code, tunnel, proof) | – | ${(pr.setupMs / 1000).toFixed(1)} s |
${Object.entries(fl).filter(([h]) => clear[h]).slice(0, 5).map(([h, f]) => `| One read, ${h} (median) | ${med(clear[h].ms)} ms | ${med(f.ms)} ms |`).join('\n')}

${total} reads went through the mixnet in this scan, ${failed} failed.

${(() => { const one = (w) => !w ? 'no line' : w.state === 'same' ? `**the same** at block ${w.block}, ${w.reads} reads` : w.state === 'differ' ? `**different** at block ${w.block}` : 'not answered at the same block';
  return `## e. BNB Chain's own node as a second witness (use of the BNB stack)

Every figure of a scan is read from nodes other companies run. BNB Chain runs RPC endpoints of its own (\`bsc-dataseed.bnbchain.org\` and its siblings, from BNB Chain's JSON-RPC documentation). When a result stands, the page asks the same few reads (the token's supply, the scanned pool, the pool that prices BNB) at ONE block of both: BNB Chain's own node and the node that carried the scan, and compares the answers word for word. One line under the result says what came back: the same, different (a warning), or not answered.

In this run: through the mixnet ${one(w1)} (${w1 ? w1.hosts : ''}); in the direct scan ${one(w0)}.

- With the switch on, the witness reads travel through the mixnet like every other read; \`${(ownFl[0] || [''])[0]}\` is in the table of (a) with its reads and its latency.
- Why BNB Chain's nodes are the witness and not the carrier, measured 19 Dec 2026: they answer \`eth_call\`, a batch of 25 and Multicall3 and allow a browser (CORS), but refuse \`eth_getLogs\` outright and keep state for about 127 blocks, under a minute. A scan needs an hour of swap logs. So the block that is compared is the own node's head less 20.
- What else of BNB Chain the scan stands on: BNB Smart Chain mainnet only (chain 56); Multicall3 at \`0xcA11bde05977b3631167028862bE2a173976CA11\` for the tick walks; PancakeSwap V2 pairs read by their reserves, V3 and Infinity pools priced through PancakeSwap's own quoter contracts; BEP-20's \`getOwner()\` beside \`owner()\`; the CAS20 token address space of BEP-702.
- Pinned offline by \`scripts/second-witness-regressions.mjs\`: two stand-in nodes that agree, that disagree, that do not answer.
`; })()}

Both scan times run until the last read has ended. The direct one includes the one read the private scan leaves out; on this host that quick first card alone (\`/api/preflight\`) took ${clear[host] ? (med(clear[host].ms) / 1000).toFixed(0) + ' s' : 'part of it'}, so the direct result itself stood on the page well before that.

Connecting does not always succeed at the first try: on 16 Dec 2026 about one connection in four ended in "operation timed out", and on 17 Dec six of six, each at the exit. The page can hold more than one tunnel, each its own worker, so it needs no reload: a tunnel that is neither up nor down after 25 s gets a second beside it, one that fails is replaced (three in all), and the first to prove its route carries the reads; the others are closed. Each tunnel leaves an exit that does not answer after about 17 s and tries the next. Without a proven route after 90 s the page says "Not private" with the reason the tunnel gave, sends nothing, and offers "Try again"; if a tunnel is still on its way at that moment, neither up nor failed, the page waits one more minute, once, and says so in the row. A tunnel can also die in the middle of a scan: a read that fails, or has no answer after 30 s, has the tunnel asked for its echo; if that is not answered either, another tunnel is brought up and proven like the first, and the reads that were waiting are sent again through it (every read of the page asks and changes nothing, so a second sending is safe). Each tunnel comes to its gateway under a name of its own, so two tunnels of one page, or of two tabs, are not taken for one client. In this run ${pr.tunnels} tunnel${pr.tunnels === 1 ? ' was' : 's were'} started.
`;
  fs.writeFileSync(new URL('../docs/private-read-routing-report.md', import.meta.url), md);
  console.log('        report written: docs/private-read-routing-report.md');
}
done();
