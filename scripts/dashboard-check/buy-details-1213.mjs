// The buy path in detail (second look, 2026-12-13): what the first build left crooked.
//   /buy without a tier shows no empty "Amount" row · /buy?usd=60 promises no alert · the whole address on a wide card
//   the LOG view: the buy ladder does not lie on the log's prompt · 'buy 300' keeps the 300 dollars typed · two answers
//   in a row are worded differently · on /ar/ the ladder and the Buy button open the window as on the English page,
//   and a page link inside an Arabic window keeps the window
//   node scripts/dashboard-check/buy-details-1213.mjs [origin]
import { launch, newTab } from '../scanner-audit/cdp.mjs';
const O = (process.argv[2] || 'https://brainonbnb.com').replace(/\/$/, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fail = 0; const ok = (c, m, d = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (d ? ' — ' + d : '')); if (!c) fail++; };
const { proc, port } = await launch(9377);
const tab = async (w, h, path, wait) => { const t = await newTab(port); await t.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 800 }); await t.send('Page.navigate', { url: O + path + (path.includes('?') ? '&' : '?') + 'v=' + Date.now() }); await sleep(wait); return t; };
const safe = async (t, expr, dflt) => { try { return await t.eval(expr); } catch (e) { return dflt; } };
try {
  let t = await tab(390, 844, '/buy?from=home', 3500);
  ok(await safe(t, `(()=>{const e=document.getElementById('amtw');return !!e&&getComputedStyle(e).display==='none'})()`, false), '/buy without a tier: no empty Amount row');
  t = await tab(390, 844, '/buy?usd=60&from=home', 3500);
  const hp = await safe(t, `document.getElementById('hp').textContent`, '');
  ok(/no alert/.test(hp) && !/Lands as a/.test(hp), '/buy?usd=60 says no alert fires under $100', hp.slice(0, 80));
  t = await tab(1280, 900, '/buy?tier=kraken&from=home', 3500);
  ok(await safe(t, `(()=>{const e=document.querySelector('.cr code .ca1');return !!e&&e.scrollWidth<=e.clientWidth+1})()`, false), 'a wide card shows the whole contract address');
  for (const [w, h] of [[1280, 900], [390, 844]]) {
    t = await tab(w, h, '/', 10000);
    await safe(t, `document.querySelector('#bt-mtabs [data-v="log"]')?.click()`); await sleep(1500);
    const r = await safe(t, `(()=>{const c=document.getElementById('bt-cmd').getBoundingClientRect(),l=document.querySelector('#bt .bt-ladder').getBoundingClientRect();return {cmd:Math.round(c.bottom),lad:Math.round(l.top),shown:c.height>0&&l.height>0}})()`, {});
    ok(r.shown && r.cmd <= r.lad + 1, `${w}px LOG view: the prompt ends above the buy ladder`, `prompt bottom ${r.cmd}, ladder top ${r.lad}`);
  }
  t = await tab(1280, 900, '/', 10000);
  const ask = async (q) => { await t.eval(`(()=>{const i=document.getElementById('bt-cmdIn');i.value=${JSON.stringify(q)};document.getElementById('bt-cmd').requestSubmit()})()`); await sleep(700); return safe(t, `(()=>{const l=[...document.querySelectorAll('#bt-log .ln')].pop();const a=l.querySelector('a.bt-buy');return {txt:l.querySelector('.m').textContent,href:a?a.getAttribute('href'):''}})()`, {}); };
  const a300 = await ask('buy 300');
  ok(/\$300/.test(a300.txt || '') && /usd=300/.test(a300.href || '') && /HUGE BUY/.test(a300.txt || ''), `'buy 300' keeps the 300 dollars and names its alert`, (a300.href || '') + ' · ' + (a300.txt || '').slice(0, 40));
  const w1 = await ask('buy whale'), w2 = await ask('buy whale');
  ok(/tier=whale/.test(w1.href || '') && w1.txt && w2.txt && w1.txt.replace(/[\d.]+ BNB/g, '') !== w2.txt.replace(/[\d.]+ BNB/g, ''), 'two answers in a row are worded differently');
  // the Arabic page behaves as the English one
  const st = (tt) => safe(tt, `(()=>{const w=document.querySelector('#wpage');const f=w&&w.querySelector('iframe');let at='';try{at=f.contentWindow.location.pathname+f.contentWindow.location.search}catch(e){}return {open:!!w&&!w.hidden,src:at||(f?f.getAttribute('src')||f.src:'')} /* the frame's own address: an open frame is sent on with replace(), its src attribute stays */})()`, {});
  t = await tab(1280, 900, '/ar/', 11000);
  await safe(t, `document.querySelector('#bt .bt-ladder a[data-tier="whale"]').click()`); await sleep(5000);
  let s = await st(t); ok(s.open && /\/ar\/buy\?tier=whale/.test(s.src || ''), '/ar/: the buy ladder opens the window', s.src);
  t = await tab(1280, 900, '/ar/', 11000);
  await safe(t, `[...document.querySelectorAll('a[href*="buy?from="]')].find(x=>x.offsetParent).click()`); await sleep(5000);
  s = await st(t); ok(s.open && /\/ar\/buy/.test(s.src || ''), '/ar/: the Buy button opens the window', s.src);
  t = await tab(1280, 900, '/ar/', 11000);
  await safe(t, `document.querySelector('[data-open="page:/ar/services"]').click()`); await sleep(7000);
  const inner = await safe(t, `(()=>{const d=document.querySelector('#wpage iframe').contentDocument;const x=[...d.querySelectorAll('a[href]')].find(x=>x.offsetParent&&/^\\/ar\\/(registry|board|defi|pass|scanner)(\\?|#|$)/.test(x.getAttribute('href')));if(!x)return '';const h=x.getAttribute('href');x.click();return h})()`, '');
  await sleep(6000); s = await st(t);
  ok(!!inner && s.open && (s.src || '').includes(inner.split('?')[0].split('#')[0]), '/ar/: a page link inside a window opens that page in the window', `${inner} -> ${s.open ? s.src : 'window closed'}`);
} finally { proc.kill(); }
console.log(fail ? `${fail} FAIL` : 'ALL PASS');
process.exit(fail ? 1 : 0);
