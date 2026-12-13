// The buy ladder stays put when brain.log opens over it (operator, 2026-12-13): same place, see-through while the log
// is open, opaque again after. Classic pop-up at 1280. node scripts/dashboard-check/buy-ladder-still.mjs [origin]
import {launch,newTab} from '../scanner-audit/cdp.mjs';
import fs from 'node:fs';
const O=process.argv[2]||'https://brainonbnb.com';
const {proc,port}=await launch(9364); let fail=0; const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fail++};
try{ const t=await newTab(port); await t.send('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});
  await t.send('Page.navigate',{url:O+'/classic?v='+Date.now()+'#brain'});
  // the terminal ready, not a fixed wait (13.12.: right after a deploy it boots slower; the check moved the pointer while the
  // start screen still lay over the log and read 'not see-through')
  for (let i=0;i<60;i++){ await new Promise(r=>setTimeout(r,1000)); const ready=await t.eval(`(()=>{const l=document.querySelector('#bt .bt-ladder'),tm=document.querySelector('#bt .term'),it=document.getElementById('bt-intro');if(!l||!tm)return false;const r=tm.getBoundingClientRect();const top=document.elementFromPoint(r.left+40,r.top+30);return !!top&&tm.contains(top)&&(!it||getComputedStyle(it).display==='none'||+getComputedStyle(it).opacity<0.05||!it.textContent.trim())})()`).catch(()=>false); if(ready) break; }
  await new Promise(r=>setTimeout(r,1500));
  const pos=()=>t.eval(`(()=>{const r=document.querySelector('#bt .bt-ladder').getBoundingClientRect();return {l:Math.round(r.left),t:Math.round(r.top),op:getComputedStyle(document.querySelector('#bt .bt-ladder')).opacity}})()`);
  const a=await pos(); const tm=await t.eval(`(()=>{const r=document.querySelector('#bt .term').getBoundingClientRect();return {x:r.left+40,y:r.top+30}})()`);
  await t.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:tm.x,y:tm.y}); for (let i=0;i<10;i++){ await new Promise(r=>setTimeout(r,500)); if (await t.eval(`document.querySelector('#bt .term').matches(':hover')`)) break; await t.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:tm.x+i,y:tm.y}); } await new Promise(r=>setTimeout(r,1200));
  const b=await pos(); 
  await t.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:640,y:300}); await new Promise(r=>setTimeout(r,2600)); const c=await pos();
  ok(a.l===b.l&&a.t===b.t, `the row stays put while the log is open (${a.l},${a.t} -> ${b.l},${b.t})`);
  ok(+b.op<0.3, `the row is see-through over the open log (opacity ${b.op})`);
  ok(c.l===a.l&&+c.op===1, `the log closed: same place, opaque again (${c.l}, ${c.op})`);
} finally{proc.kill()} console.log(fail?fail+' FAIL':'ALL PASS'); process.exit(fail?1:0);
