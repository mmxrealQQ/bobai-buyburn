// /defi: the "Last N days" line beside "This range alone" (2026-12-05). PASS when it is there with 7 days, fees, price
// and against holding in BNB, its figures equal /lp/portfolio's pnl.last_7d, /ar/defi shows it in Arabic, and nothing
// goes sideways — at 344, 390 and 1280 px.   node temp/newpage/qa/defi7d.mjs [base]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const base = (process.argv[2] || 'https://brainonbnb.com').replace(/\/$/, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), port = 9500 + Math.floor(Math.random() * 90), prof = (process.env.TEMP || '/tmp') + '/bobai-prof-' + port;
let api = null; for (let i = 0; i < 4 && !(api && api.pnl && api.pnl.last_7d); i++) { api = await fetch('https://agent.brainonbnb.com/lp/portfolio').then((r) => r.json()).catch(() => null); if (!(api && api.pnl && api.pnl.last_7d)) await sleep(4000); }
const L = api && api.pnl && api.pnl.last_7d;
const ch = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${port}`, '--user-data-dir=' + prof, 'about:blank'], { stdio: 'ignore' });
let tab; for (let i = 0; i < 40 && !tab; i++) { await sleep(500); try { tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json(); } catch {} }
const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let id = 0; const pend = {}; ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expression) => (await send('Runtime.evaluate', { returnByValue: true, expression })).result?.result?.value;
await send('Page.enable'); await send('Runtime.enable');
let fails = 0;
if (!L) { console.log('FAIL api: /lp/portfolio has no pnl.last_7d'); fails++; }
else console.log(`api: ${L.days} days, fees ${L.fees_bnb}, price ${L.price_bnb}, vs holding ${L.vs_holding_bnb} (${L.vs_holding_pct}%)`);
for (const [p, ar] of [['/defi', 0], ['/ar/defi', 1]]) for (const [W, H, mob] of [[344, 882, 1], [390, 844, 1], [1280, 800, 0]]) {
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: !!mob });
  await send('Page.navigate', { url: base + p + '?r=' + Date.now() });
  let j = null;
  for (let t = 0; t < 40 && !j; t++) { await sleep(1000); j = await ev(`(()=>{const e=[...document.querySelectorAll('.pf-eq')];const i=e.findIndex(x=>/This range alone|هذا النطاق وحده/.test(x.textContent));if(i<0)return null;const n=e[i+1];if(!n)return {none:1};return {text:n.textContent.replace(/[\\u2066-\\u2069]/g,''),side:document.documentElement.scrollWidth>innerWidth+1,cut:n.scrollWidth>n.clientWidth+1}})()`); }
  const tag = `${p} ${W}px`, bad = [];
  if (!j) bad.push('no range line on the page');
  else if (j.none) bad.push('no line after "This range alone"');
  else {
    const t = j.text;
    if (!ar && !/^Last 7 days/.test(t)) bad.push('not the last-7-days line: ' + t.slice(0, 40));
    if (ar && !/آخر/.test(t)) bad.push('not Arabic: ' + t.slice(0, 40));
    if (L) for (const v of [L.fees_bnb, L.vs_holding_bnb]) { const s = Math.abs(v).toFixed(4); if (!t.includes(s)) bad.push('figure ' + s + ' missing'); }
    if (j.side) bad.push('page goes sideways');
    if (j.cut) bad.push('line cut');
  }
  console.log(`${bad.length ? 'FAIL' : 'PASS'} ${tag}${bad.length ? ' — ' + bad.join('; ') : ': ' + j.text.slice(0, 110)}`);
  if (bad.length) fails++;
}
console.log(fails ? `${fails} FAIL` : 'ALL PASS');
ws.close(); ch.kill(); await sleep(800); try { fs.rmSync(prof, { recursive: true, force: true }); } catch {}
process.exit(fails ? 1 : 0);
