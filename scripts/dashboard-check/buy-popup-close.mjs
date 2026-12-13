// The buy popup (operator, 2026-12-13: "nicer", and "the x took many clicks"): tiers swap in place inside the popup
// (no request, no history step), and one click on x closes it after any number of taps.
//   node scripts/dashboard-check/buy-popup-close.mjs [origin]
import {launch,newTab} from '../scanner-audit/cdp.mjs';
import fs from 'node:fs';
const O=process.argv[2]||'https://brainonbnb.com';
const {proc,port}=await launch(9356); let fail=0; const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fail++};
try{ for (const [w,h] of [[390,844],[1280,900]]) { const t=await newTab(port); await t.send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:w<800});
  await t.send('Page.navigate',{url:O+'/?v='+Date.now()}); await new Promise(r=>setTimeout(r,9000));
  const hl0=await t.eval('history.length');
  await t.eval(`document.querySelector('#bt .bt-ladder a[data-tier="kraken"]').click()`); await new Promise(r=>setTimeout(r,4500));
  const fr=`[...document.querySelectorAll('iframe')].find(x=>/\\/buy/.test(x.src))`;
  for (const k of ['thunder','whale','nice']) { await t.eval(`${fr}.contentDocument.querySelector('.ld a[data-k="${k}"]').click()`); await new Promise(r=>setTimeout(r,500)); }
  const st=await t.eval(`(()=>{const d=${fr}.contentDocument;return {hl:d.getElementById('hl').textContent,go:d.getElementById('go').getAttribute('href'),on:d.querySelector('.ld a.on')?.dataset.k,hist:history.length}})()`);
  ok(st.hl==='NICE BUY'&&/tier=nice/.test(st.go)&&st.on==='nice', `${w}px: three taps inside the popup swap the alert in place (${st.hl}, ${st.go})`);
  await t.eval(`(()=>{const x=[...document.querySelectorAll('[data-close-win]')].find(b=>b.offsetParent);x&&x.click()})()`); await new Promise(r=>setTimeout(r,900));
  const open=await t.eval(`!!${fr} && !${fr}.closest('[hidden]') && ${fr}.offsetParent!==null`);
  ok(!open, `${w}px: one click on × closes the popup`);
  const s=await t.send('Page.captureScreenshot',{format:'png'});
  await t.eval(`document.querySelector('#bt .bt-ladder a[data-tier="thunder"]').click()`); await new Promise(r=>setTimeout(r,4500));
  const s2=await t.send('Page.captureScreenshot',{format:'png'}); fs.writeFileSync(`D:/temp/claude/s/402492758308/scratchpad/buynew-${w}.png`,Buffer.from(s2.data,'base64'));
}} finally{proc.kill()} console.log(fail?fail+' FAIL':'ALL PASS'); process.exit(fail?1:0);
