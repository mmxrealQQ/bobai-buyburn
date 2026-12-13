// The windows 01-07 in detail (second look, 2026-12-13):
//   04: the Board card counts as /board does (no "open"), the LATEST line writes its date as window 03 does ("Dec 13, …"),
//       the Agent Wall and Brainbook cards are short (no card more than a line taller than its neighbours in the row)
//   05: the Giggle row does not say "Giggle pot" twice
//   07: the Whitepaper stands above the developer block
//   node scripts/dashboard-check/windows-details-1213.mjs [origin]
import { launch, newTab } from '../scanner-audit/cdp.mjs';
const O = (process.argv[2] || 'https://brainonbnb.com').replace(/\/$/, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fail = 0; const ok = (c, m, d = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (d ? ' — ' + d : '')); if (!c) fail++; };
const { proc, port } = await launch(9382);
try {
  for (const [w, h] of [[1280, 900], [390, 844]]) {
    const t = await newTab(port);
    await t.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 800 });
    await t.send('Page.navigate', { url: O + '/?v=' + Date.now() });
    await sleep(11000);
    const open = async (id) => { await t.eval(`(()=>{const x=[...document.querySelectorAll('[data-close-win]')].find(b=>b.offsetParent);x&&x.click()})()`); await sleep(500); await t.eval(`document.querySelector('button.bw-card[data-open="${id}"]').click()`); await sleep(4500); };
    await open('w04');
    const r4 = await t.eval(`(()=>{const b=document.querySelector('#w04 .bw-body');const cards=[...b.querySelectorAll('a.ec')].filter(c=>c.offsetParent);
      const board=cards.find(c=>/Brain Board/.test(c.querySelector('h3')?.textContent||''));const latest=b.querySelector('.ec-lt-when');
      const rows={};for(const c of cards){const r=c.getBoundingClientRect();const k=Math.round(r.top);(rows[k]=rows[k]||[]).push(c)}
      const lh=(p)=>Math.round(p.getBoundingClientRect().height/(parseFloat(getComputedStyle(p).lineHeight)||20));
      const lines=cards.map(c=>({n:c.querySelector('h3')?.textContent.trim(),l:c.querySelector('p')?lh(c.querySelector('p')):0}));
      return {board:board?board.innerText.replace(/\\s+/g,' '):'',latest:latest?latest.textContent.replace(/\\s+/g,' ').trim().slice(0,80):'',max:Math.max(...lines.map(x=>x.l)),tall:lines.filter(x=>x.l>3).map(x=>x.n+' '+x.l)}})()`);
    ok(/solved in public/.test(r4.board) && !/\bopen\b/.test(r4.board.replace(/JOIN.*/, '')), `${w}px 04: the Board card counts threads and solved, no "open"`, r4.board.slice(0, 90));
    ok(/^[A-Z][a-z]{2} \d{1,2}, \d\d:\d\d UTC$/.test(r4.latest), `${w}px 04: LATEST writes its date as "Dec 13, 13:51 UTC"`, r4.latest);
    if (w === 1280) ok(r4.max <= 3, `${w}px 04: no card text runs over three lines`, r4.tall.join(' · ') || `longest ${r4.max} lines`);
    await open('w06');
    const g = await t.eval(`(()=>{const e=[...document.querySelectorAll('#w06 .cx5-g')].find(x=>/The Giggle pot/.test(x.textContent));return e?e.querySelector('span').textContent.trim():''})()`);
    ok(!!g && !/^Giggle pot/.test(g), `${w}px 05: the Giggle row is not named twice`, g);
    await open('w08');
    const r8 = await t.eval(`(()=>{const p=document.querySelector('#w08 .mo-a'),c=document.querySelector('#w08 .cx07');return p&&c?{paper:Math.round(p.getBoundingClientRect().top),code:Math.round(c.getBoundingClientRect().top)}:null})()`);
    ok(!!r8 && r8.paper < r8.code, `${w}px 07: the Whitepaper stands above the developer block`, r8 ? `paper ${r8.paper}, code ${r8.code}` : 'not found');
  }
} finally { proc.kill(); }
console.log(fail ? `${fail} FAIL` : 'ALL PASS');
process.exit(fail ? 1 : 0);
