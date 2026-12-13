// The tool pages in detail (third look, 2026-12-13). The pages themselves measured clean (no overflow, no script error,
// no empty figure at 1280 and 390; a scan and a dispatch answer). What was left: on the Arabic pages our own words around
// a Plaza answer stayed English, and the LATEST date written anew ("Dec 13, 13:51 UTC") had no Arabic entry.
//   /ar/registry: ask, then load again (the "You asked before" list) — none of OUR sentences is left without Arabic;
//                 the agent's own words and names stay as written
//   /ar/scanner:  no date line left without Arabic
//   /registry:    the asked-before line still reads "· answered by <name>", the name in its own node
//   node scripts/dashboard-check/tool-pages-details-1213.mjs [origin]
import { launch, newTab } from '../scanner-audit/cdp.mjs';
const O = (process.argv[2] || 'https://brainonbnb.com').replace(/\/$/, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fail = 0; const ok = (c, m, d = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (d ? ' — ' + d : '')); if (!c) fail++; };
const OURS = /^(Asking…|Asking the agent…|Finding an agent that can answer that…|the whole answer, as the agent sent it|Answered for free, read-only\.|One of ours sells exactly this|You asked before:|· answered by|Hire\b|for .*→)/;
const { proc, port } = await launch(9395);
const tab = async (p) => { const t = await newTab(port); await t.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false }); await t.send('Page.navigate', { url: O + p + '?v=' + Date.now() }); await sleep(11000); return t; };
const miss = async (t) => JSON.parse(await t.eval(`JSON.stringify(window.__arMiss?[...window.__arMiss]:['NO ar.js'])`));
const askTry = (t) => t.eval(`(()=>{const c=[...document.querySelectorAll('button[data-q]')].filter(b=>b.offsetParent&&/yield/i.test(b.dataset.q));c[0]&&c[0].click();return c.length /* by its question, the chip's own text is Arabic on /ar/ */})()`);
try {
  let t = await tab('/ar/registry');
  const seen = new Set();
  const n = await askTry(t);
  for (let i = 0; i < 9; i++) { await sleep(2000); for (const x of await miss(t)) seen.add(x); }   // the waiting lines come and go
  await t.send('Page.navigate', { url: O + '/ar/registry?v=' + Date.now() }); await sleep(11000);
  for (const x of await miss(t)) seen.add(x);
  const left = [...seen].filter((x) => OURS.test(x.trim()));
  ok(n > 0 && !left.length, '/ar/registry: our own words around an answer are Arabic', left.length ? left.map((x) => x.slice(0, 50)).join(' | ') : `${seen.size} left, all names or the agent's words`);
  t = await tab('/ar/'); // the Brain page carries the LATEST line in window 04
  const dates = (await miss(t)).filter((x) => /^[A-Z][a-z]{2} \d{1,2}, \d\d:\d\d UTC$/.test(x.trim()));
  ok(!dates.length, '/ar/: the LATEST date line has its Arabic', dates.join(' | '));
  t = await tab('/registry');
  await askTry(t); await sleep(16000);
  await t.send('Page.navigate', { url: O + '/registry?v=' + Date.now() }); await sleep(11000);
  const li = await t.eval(`(()=>{const l=[...document.querySelectorAll('li')].find(x=>/answered by/.test(x.textContent));if(!l)return null;const s=l.querySelector('span');return {txt:s.textContent.replace(/\\s+/g,' ').trim(),own:!!s.querySelector('[data-noar]')}})()`);
  ok(!!li && /^· answered by \S/.test(li.txt) && li.own, '/registry: "· answered by <name>", the name in its own node', li ? li.txt : 'no asked-before line');
  // the hire button under an answer stays inside its card on a phone
  for (const p of ['/registry', '/ar/registry']) {
    const tp = await newTab(port); await tp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }); await tp.send('Page.navigate', { url: O + p + '?v=' + Date.now() }); await sleep(11000);
    await askTry(tp); await sleep(17000);
    const hb = await tp.eval(`(()=>{const b=document.querySelector('.rg-ask-hire .rg-hirebtn');if(!b)return null;const r=b.getBoundingClientRect(),c=b.closest('.rg-ask-hire').getBoundingClientRect();return {in:r.left>=c.left-1&&r.right<=c.right+1,w:Math.round(r.right-c.right)}})()`);
    ok(hb === null || hb.in, `${p} at 390: the hire button stays inside its card`, hb === null ? 'no hire line in this answer' : hb.in ? '' : `${hb.w} px past it`);
  }
} finally { proc.kill(); }
console.log(fail ? `${fail} FAIL` : 'ALL PASS');
process.exit(fail ? 1 : 0);
