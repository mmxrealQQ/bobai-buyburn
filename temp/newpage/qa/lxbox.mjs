// SCANNER: "Where liquidity is leaving" (2026-12-05). Clicks "Show me" on /scanner and /ar/scanner at 344, 390 and
// 1280 px. PASS only when rows arrive, every row has a symbol or address and a "$" net figure, the note is there, the
// page does not go sideways and no cell spills out of the box; on /ar the heading is Arabic.
//   node temp/newpage/qa/lxbox.mjs [base]   (default https://brainonbnb.com)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const base = (process.argv[2] || 'https://brainonbnb.com').replace(/\/$/, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), port = 9400 + Math.floor(Math.random() * 90), prof = (process.env.TEMP || '/tmp') + '/bobai-prof-' + port;
const ch = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${port}`, '--user-data-dir=' + prof, 'about:blank'], { stdio: 'ignore' });
let tab; for (let i = 0; i < 40 && !tab; i++) { await sleep(500); try { tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json(); } catch {} }
const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let id = 0; const pend = {}; ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expression) => (await send('Runtime.evaluate', { returnByValue: true, awaitPromise: true, expression })).result?.result?.value;
await send('Page.enable'); await send('Runtime.enable');
let fails = 0;
for (const [p, ar] of [['/scanner', 0], ['/ar/scanner', 1]]) for (const [W, H, mob] of [[344, 882, 1], [390, 844, 1], [1280, 800, 0]]) {
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: !!mob });
  await send('Page.navigate', { url: base + p + '?r=' + Date.now() });
  let ready = false;
  for (let t = 0; t < 20 && !ready; t++) { await sleep(700); ready = await ev(`!!document.getElementById('sc-exits-go')`); }
  const tag = `${p} ${W}px`;
  if (!ready) { console.log(`FAIL ${tag}: no box`); fails++; continue; }
  await sleep(ar ? 2500 : 500);
  await ev(`document.getElementById('sc-exits-go').click()`);
  let j = null;
  for (let t = 0; t < 30; t++) { await sleep(1000); j = await ev(`(()=>{const b=document.getElementById('sc-exits-body');const rows=[...b.querySelectorAll('tr[tabindex]')];if(!rows.length&&!b.querySelector('.sc-feed-note'))return null;
    const box=document.getElementById('sc-exits');box.scrollIntoView({block:'start'});const br=box.getBoundingClientRect();
    const spill=[...box.querySelectorAll('td,th,p,b,span,a')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&(r.right>br.right+1||r.left<br.left-1)}).map(e=>e.textContent.trim().slice(0,20));
    return {rows:rows.length,bad:rows.filter(r=>!/\\$\\d/.test(r.children[2]?.textContent||'')||!(r.children[0]?.textContent||'').trim()).length,note:(b.querySelector('.sc-feed-note')||{}).textContent||'',head:box.querySelector('.sc-feed-h b').textContent,spill:spill.slice(0,4),side:document.documentElement.scrollWidth>innerWidth+1}})()`); if (j && (j.rows || j.note)) break; }
  const bad = [];
  if (!j) bad.push('nothing came back'); else {
    if (!j.rows) bad.push('no rows: ' + j.note.slice(0, 60));
    if (j.bad) bad.push(j.bad + ' rows without name or $ figure');
    if (!j.note) bad.push('no note');
    if (ar && !/[؀-ۿ]/.test(j.head)) bad.push('heading not Arabic: ' + j.head);
    if (j.spill.length) bad.push('spills: ' + j.spill.join(' | '));
    if (j.side) bad.push('page goes sideways');
  }
  console.log(`${bad.length ? 'FAIL' : 'PASS'} ${tag}: ${j ? j.rows + ' rows' : ''}${bad.length ? ' — ' + bad.join('; ') : ''}`);
  if (bad.length) fails++;
  if (process.env.SHOTS && W === 390) { const s = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${process.env.SHOTS}/lx${p.replace(/\W+/g, '-')}-${W}.png`, Buffer.from(s.result.data, 'base64')); }
}
console.log(fails ? `${fails} FAIL` : 'ALL PASS');
ws.close(); ch.kill(); await sleep(800); try { fs.rmSync(prof, { recursive: true, force: true }); } catch {}
process.exit(fails ? 1 : 0);
