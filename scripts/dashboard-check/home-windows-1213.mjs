// The home page's windows after the A-Z of 2026-12-13: window 01 reads the contract and shows both answers (it said
// "The chain did not answer just now" when its one node refused), window 02 shows no tile row, card 02 a live dollar figure, window 06 (#w07)
// no second heading, the contract on one line at 344.
//   node scripts/dashboard-check/home-windows-1213.mjs [origin]
import { launch, newTab } from '../scanner-audit/cdp.mjs';
const O = (process.argv[2] || 'https://brainonbnb.com').replace(/\/$/, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fail = 0; const ok = (c, m, d = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (d ? ' — ' + d : '')); if (!c) fail++; };
const { proc, port } = await launch(9346);
try {
  const t = await newTab(port);
  await t.send('Emulation.setDeviceMetricsOverride', { width: 344, height: 740, deviceScaleFactor: 1, mobile: true });
  await t.send('Page.navigate', { url: O + '/?v=' + Date.now() });
  await sleep(9000);
  const card2 = await t.eval(`document.querySelector('[data-open="w02"] .bw-v')?.textContent || ''`);
  ok(/^\$[\d,]+$/.test(card2), 'card 02 shows a live dollar figure', card2);
  await t.eval(`document.querySelector('[data-open="w01"]')?.click()`);
  let r = {}; for (let i = 0; i < 20; i++) { await sleep(700); r = await t.eval(`({rows:[...document.querySelectorAll('#w01 .cx01v .cx01-r b')].map(b=>b.textContent),circ:[...document.querySelectorAll('#w01 *')].find(e=>e.children.length===0&&e.textContent.trim()==='CIRCULATING')?.parentElement?.textContent||'',
      code:(()=>{const c=document.querySelector('#w01 .cx1-row code');if(!c)return 0;const lh=parseFloat(getComputedStyle(c).lineHeight)||16;return Math.round((c.getBoundingClientRect().height-14)/lh)})()})`); if (r.rows.length === 2) break; }
  ok(r.rows.length === 2 && r.rows.every((x) => x === '✓'), 'window 01 reads the contract: owner() and feeRate() both answered', JSON.stringify(r.rows));
  ok(r.code === 1, 'the contract address stands on one line at 344', `${r.code} line(s)`);
  await t.eval(`document.querySelector('#w01 [data-close-win]')?.click()`); await sleep(600);
  await t.eval(`document.querySelector('[data-open="w02"]')?.click()`); await sleep(2500);
  ok(await t.eval(`(()=>{const e=document.querySelector('#w02 .tg4');return !e||getComputedStyle(e).display==='none'})()`), 'window 02 shows no tile row');
  await t.eval(`document.querySelector('#w02 [data-close-win]')?.click()`); await sleep(600);
  await t.eval(`document.querySelector('[data-open="w07"]')?.click()`); await sleep(2500);
  ok(await t.eval(`(()=>{const e=document.querySelector('#w07 section.sec>.sh');return !e||getComputedStyle(e).display==='none'})()`), 'window 06 (#w07) has no second heading');
} finally { proc.kill(); }
console.log(fail ? `${fail} FAIL` : 'ALL PASS');
process.exit(fail ? 1 : 0);
