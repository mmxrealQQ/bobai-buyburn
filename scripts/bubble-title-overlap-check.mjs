// Phone check (8.12.): when BOBAI's line ends the title row must not show while the bubble is still visible over it.
// Usage: node scripts/bubble-title-overlap-check.mjs [url]   (needs at least one line to end in 35 s: run against the live site)
// FAIL when, on a phone, the title row is visible while the bubble is still more than 30% visible over it
import * as c from 'file:///D:/ai/fourmeme/scripts/scanner-audit/cdp.mjs';
const url=process.argv[2]||'https://brainonbnb.com/';
const {proc,port}=await c.launch(9355+Math.floor(Math.random()*20)); const t=await c.newTab(port);
await t.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
await t.send('Page.navigate',{url:url+(url.includes('?')?'&':'?')+'r='+Date.now()});
await new Promise(r=>setTimeout(r,4000));
const res=await t.eval(`new Promise(res=>{const hits=[];let ends=0,was=false;const t0=performance.now();
 const tick=()=>{const b=document.querySelector('#bt .say'),ttl=document.querySelector('#bt .ttl'),w=document.querySelector('#bt .bt-win');
  if(b&&ttl&&w&&w.classList.contains('portrait')){const op=+getComputedStyle(b).opacity,vis=getComputedStyle(ttl).visibility==='visible'&&+getComputedStyle(ttl).opacity>0.1;
   const br=b.getBoundingClientRect(),tr=ttl.getBoundingClientRect();const over=br.bottom>tr.top&&br.top<tr.bottom&&br.width>0;
   const talk=w.classList.contains('talking'); if(was&&!talk)ends++; was=talk;
   if(op>0.3&&vis&&over)hits.push(((performance.now()-t0)/1000).toFixed(2)+'s op='+op.toFixed(2));}
  if(performance.now()-t0<35000)requestAnimationFrame(tick);else res({ends,hits:hits.slice(0,6),n:hits.length});};tick();})`);
console.log(res.n?'FAIL':'PASS', 'line ends seen:',res.ends,'overlap frames:',res.n, res.hits.join(' | '));
proc.kill();process.exit(0);
