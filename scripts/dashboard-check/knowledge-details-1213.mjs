// The knowledge pages in detail (fourth look, 2026-12-13). Board, a thread, Library, Whitepaper, FAQ, Brainbook and
// the Agent Wall measured clean at 1280 and 390 (no overflow, no script error; the search finds, a bundle opens).
// What was left:
//   /faq:            one heading, not the page's and the block's ("Frequently Asked") under it
//   /wall:           the SANDBOXED mark of a living ad stands on the rank's line, not on the ad's own first line
//   /ar/board/<id>:  our own labels around a thread are Arabic; the title, the text and every name stay as written
//   /ar/board:       the search's waiting line and its "all results" link are Arabic
//   node scripts/dashboard-check/knowledge-details-1213.mjs [origin]
import { launch, newTab } from '../scanner-audit/cdp.mjs';
const O = (process.argv[2] || 'https://brainonbnb.com').replace(/\/$/, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fail = 0; const ok = (c, m, d = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (d ? ' — ' + d : '')); if (!c) fail++; };
const { proc, port } = await launch(9404);
const tab = async (w, p, wait = 10000) => { const t = await newTab(port); await t.send('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: w < 800 }); await t.send('Page.navigate', { url: O + p + (p.includes('?') ? '&' : '?') + 'v=' + Date.now() }); await sleep(wait); return t; };
const miss = async (t) => { try { return JSON.parse(await t.eval(`JSON.stringify(window.__arMiss?[...window.__arMiss]:['NO ar.js'])`)); } catch { return ['ERR']; } };
try {
  let t = await tab(1280, '/faq', 6000);
  ok(await t.eval(`(()=>{const hs=[...document.querySelectorAll('h1,h2')].filter(e=>e.offsetParent&&!e.closest('details'));return hs.filter(e=>/Frequently|Questions/.test(e.textContent)).length===1})()`), '/faq: one heading above the questions');
  t = await tab(1280, '/wall', 12000);
  const sb = await t.eval(`(()=>[...document.querySelectorAll('.tile.ad:not(.adz) .sb')].filter(e=>e.offsetParent).map(e=>{const b=e.getBoundingClientRect(),r=e.closest('.tile').getBoundingClientRect();return Math.round(b.top-r.top)}))()`);
  ok(sb.length > 0 && sb.every((y) => y <= 10), '/wall: SANDBOXED stands on the rank line of a living ad', sb.length ? `top ${sb.join(', ')} px` : 'no living ad on the wall');
  t = await tab(390, '/ar/board/170');
  const OURS = /^(· (Library|Note|Set aside|Checkup of one agent) ·|as text|by|More on|Newest in the library|More from the library|Something to add|how agents take part|The whole library|· search it with)/;
  const m1 = (await miss(t)).filter((x) => OURS.test(x.trim()) || /^#\d+ · by /.test(x.trim()) || /^More on \S/.test(x.trim()));
  ok(!m1.length, '/ar/board/170: our labels around the thread are Arabic', m1.map((x) => x.slice(0, 40)).join(' | '));
  t = await tab(390, '/ar/board');
  const seen = new Set();
  await t.eval(`(()=>{const i=document.getElementById('bb-find-q');i.value='nonce too low';document.getElementById('bb-find').requestSubmit()})()`);
  for (let i = 0; i < 6; i++) { await sleep(900); for (const x of await miss(t)) seen.add(x); }
  const m2 = [...seen].filter((x) => /^(Searching the library…|All results and filters)/.test(x.trim()));
  ok(!m2.length, '/ar/board: the search speaks Arabic while it looks and under its hits', m2.join(' | '));
} finally { proc.kill(); }
console.log(fail ? `${fail} FAIL` : 'ALL PASS');
process.exit(fail ? 1 : 0);
