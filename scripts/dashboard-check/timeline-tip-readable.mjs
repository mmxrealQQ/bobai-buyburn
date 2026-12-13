// A timeline event read out is readable (operator, 2026-12-13: "the buy alerts cover the buys, burns and ecosystem
// lines"): with the pointer on an event of the timeline, its text stands in front of the buy ladder, and the ladder is
// see-through while the text shows. At 1280 and 390.
//   node scripts/dashboard-check/timeline-tip-readable.mjs [origin]
import { launch, newTab } from '../scanner-audit/cdp.mjs';
const O = (process.argv[2] || 'https://brainonbnb.com').replace(/\/$/, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fail = 0; const ok = (c, m, d = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (d ? ' — ' + d : '')); if (!c) fail++; };
const { proc, port } = await launch(9406);
try {
  for (const [w, h] of [[1280, 900], [390, 844]]) {
    const t = await newTab(port);
    await t.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    await t.send('Page.navigate', { url: O + '/?v=' + Date.now() });
    await sleep(13000);
    const tl = await t.eval(`(()=>{const r=document.getElementById('bt-tlc').getBoundingClientRect();return {l:r.left,t:r.top,w:r.width,h:r.height}})()`);
    // sweep the timeline until an event answers with its text
    let st = null;
    for (let i = 0; i < 60 && !st; i++) {
      const x = tl.l + tl.w * (0.98 - i * 0.016), y = tl.t + tl.h * 0.5;
      await t.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); await sleep(120);
      st = await t.eval(`(()=>{const tip=document.getElementById('bt-tip');if(getComputedStyle(tip).display==='none'||!tip.textContent.trim())return null;const a=tip.getBoundingClientRect(),lad=document.querySelector('#bt .bt-ladder'),b=lad.getBoundingClientRect();
        const over=!(a.right<b.left||a.left>b.right||a.bottom<b.top||a.top>b.bottom);const cx=Math.max(a.left+4,Math.min(a.right-4,(Math.max(a.left,b.left)+Math.min(a.right,b.right))/2)),cy=over?(Math.max(a.top,b.top)+Math.min(a.bottom,b.bottom))/2:a.top+a.height/2;
        const el=document.elementFromPoint(cx,cy);return {txt:tip.textContent.trim().slice(0,50),over,front:tip.style.pointerEvents!=='x'&&+getComputedStyle(tip).zIndex>+getComputedStyle(lad).zIndex,op:getComputedStyle(lad).opacity}})()`);
    }
    ok(!!st, `${w}px: an event of the timeline shows its text`, st ? st.txt : 'no event answered');
    if (st) {
      await sleep(400); const op = await t.eval(`getComputedStyle(document.querySelector('#bt .bt-ladder')).opacity`);
      ok(st.front, `${w}px: the text stands in front of the buy ladder`);
      ok(+op < 0.3, `${w}px: the ladder is see-through while the text shows`, `opacity ${op}` + (st.over ? ', they share the place' : ''));
    }
    // the chart open: the ladder is not behind its lower edge; closed again, it is back
    await t.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 });
    await t.eval(`document.querySelector('#bt-mtabs [data-v="chart"]')?.click()`); await sleep(2500);
    const oc = await t.eval(`getComputedStyle(document.querySelector('#bt .bt-ladder')).opacity`);
    await t.eval(`document.querySelector('#bt-mtabs [data-v="brain"]')?.click()`); await sleep(2500);
    const ob = await t.eval(`getComputedStyle(document.querySelector('#bt .bt-ladder')).opacity`);
    ok(+oc === 0 && +ob === 1, `${w}px: the ladder leaves with the chart open and is back after`, `chart ${oc}, back ${ob}`);
  }
} finally { proc.kill(); }
console.log(fail ? `${fail} FAIL` : 'ALL PASS');
process.exit(fail ? 1 : 0);
