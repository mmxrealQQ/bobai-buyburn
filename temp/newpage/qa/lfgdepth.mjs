// LIQUIDITY FOR GOOD — "what the pool can take, now" (2026-12-05). The row under the card's stats on Classic, /token,
// /ar/token and Brain window 02: LP locked %, the price move of a $100 and a $1,000 sell, the pool line under it.
// PASS only when all three figures are filled with a plausible value, the $1,000 move is larger than the $100 move,
// the Arabic page shows Arabic labels, and no label or figure is cut or pushes the page sideways — at 344, 390, 1280.
//   node temp/newpage/qa/lfgdepth.mjs [base]   (default https://brainonbnb.com)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const base = (process.argv[2] || 'https://brainonbnb.com').replace(/\/$/, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), port = 9300 + Math.floor(Math.random() * 90), prof = (process.env.TEMP || '/tmp') + '/bobai-prof-' + port;
const ch = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${port}`, '--user-data-dir=' + prof, 'about:blank'], { stdio: 'ignore' });
let tab; for (let i = 0; i < 40 && !tab; i++) { await sleep(500); try { tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json(); } catch {} }
const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let id = 0; const pend = {}; ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expression) => (await send('Runtime.evaluate', { returnByValue: true, awaitPromise: true, expression })).result?.result?.value;
await send('Page.enable'); await send('Runtime.enable');
const pages = [['/classic', 0], ['/token', 0], ['/ar/token', 1], ['/', 0]];
const sizes = [[344, 882, 1], [390, 844, 1], [1280, 800, 0]];
let fails = 0;
const shotDir = process.env.SHOTS;
for (const [p, ar] of pages) for (const [W, H, mob] of sizes) {
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: !!mob });
  await send('Page.navigate', { url: base + p + (p.includes('?') ? '&' : '?') + 'r=' + Date.now() });
  let j = null;
  for (let t = 0; t < 30; t++) { await sleep(1000); j = await ev(`(()=>{const L=document.getElementById('lfg-locked');if(!L)return {none:1};if(L.textContent.replace(/[⁦-⁩]/g,'')==='--')return null;
    ${p === '/' ? "const w=document.getElementById('w02');if(w&&w.hidden){const b=[...document.querySelectorAll('[data-open],[data-win]')].find(e=>/w02|^02$|tokenomics/i.test((e.dataset.open||e.dataset.win||'')));if(b)b.click();}" : ''}
    const card=document.getElementById('liq-for-good');card.scrollIntoView({block:'center'});
    const cells=[...card.querySelectorAll('.lfg-depth .lb-stat .l,.lfg-depth .lb-stat .v,#lfg-depth-cap')];
    const cut=cells.filter(e=>e.getBoundingClientRect().width>0&&(e.scrollWidth>e.clientWidth+1)).map(e=>e.id||e.textContent.trim());
    const cr=card.getBoundingClientRect();
    return {locked:L.textContent,s1:document.getElementById('lfg-s100').textContent,s2:document.getElementById('lfg-s1k').textContent,cap:document.getElementById('lfg-depth-cap').textContent,
      label:card.querySelector('.lfg-depth .lb-stat .l').textContent,visible:cr.width>0,cut,side:document.documentElement.scrollWidth>innerWidth+1}})()`); if (j) break; }
  const tag = `${p} ${W}px`;
  if (!j || j.none) { console.log(`FAIL ${tag}: ${j ? 'no row on the page' : 'figures never filled'}`); fails++; continue; }
  for (const k of ['locked', 's1', 's2']) j[k] = String(j[k]).replace(/[⁦-⁩]/g, ''); // the Arabic page isolates figures
  const pct = (s) => Number(String(s).replace(/[^\d.]/g, ''));
  const bad = [];
  if (!(pct(j.locked) > 99 && pct(j.locked) <= 100)) bad.push('locked ' + j.locked);
  if (!(pct(j.s1) > 0 && pct(j.s1) < 50) || !/^[−-]/.test(j.s1)) bad.push('$100 ' + j.s1);
  if (!(pct(j.s2) > pct(j.s1))) bad.push('$1,000 ' + j.s2 + ' not above ' + j.s1);
  if (!/BNB/.test(j.cap) || /…$/.test(j.cap)) bad.push('pool line ' + j.cap.slice(0, 40));
  if (ar && !/[؀-ۿ]/.test(j.label + j.cap)) bad.push('not Arabic: ' + j.label);
  if (j.cut.length) bad.push('cut: ' + j.cut.join(', '));
  if (j.side) bad.push('page goes sideways');
  if (p === '/' && !j.visible) bad.push('window 02 did not open (card not measured)');
  console.log(`${bad.length ? 'FAIL' : 'PASS'} ${tag}: ${j.locked} · ${j.s1} · ${j.s2}${bad.length ? ' — ' + bad.join('; ') : ''}`);
  if (bad.length) fails++;
  if (shotDir && W === 390) { const s = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${shotDir}/lfg${p.replace(/\W+/g, '-')}-${W}.png`, Buffer.from(s.result.data, 'base64')); }
}
console.log(fails ? `${fails} FAIL` : 'ALL PASS');
ws.close(); ch.kill(); await sleep(800); try { fs.rmSync(prof, { recursive: true, force: true }); } catch {}
process.exit(fails ? 1 : 0);
