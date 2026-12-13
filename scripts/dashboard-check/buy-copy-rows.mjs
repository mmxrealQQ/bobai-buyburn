// The buy page step 2 (operator, 2026-12-13): the contract and the chosen alert's BNB, each with its copy button beside
// it inside the card at 344/390/1280; a tier tap moves the amount. node scripts/dashboard-check/buy-copy-rows.mjs [origin]
import {launch,newTab} from '../scanner-audit/cdp.mjs';
import fs from 'node:fs';
const O=process.argv[2]||'https://brainonbnb.com';
const {proc,port}=await launch(9363); let fail=0; const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fail++};
try{ for (const w of [344,390,1280]) { const t=await newTab(port); await t.send('Emulation.setDeviceMetricsOverride',{width:w,height:900,deviceScaleFactor:1,mobile:w<800});
  await t.send('Page.navigate',{url:O+'/buy?tier=thunder&from=terminal&v='+Date.now()}); await new Promise(r=>setTimeout(r,3500));
  const r=await t.eval(`(()=>{const row=(id)=>{const e=document.getElementById(id),r=e.closest('.cr'),b=r.querySelector('button').getBoundingClientRect(),c=r.querySelector('code').getBoundingClientRect();const card=document.querySelector('.c').getBoundingClientRect(),st=r.closest('.st').getBoundingClientRect();return {same:Math.abs(b.top-c.top)<12&&b.left>c.left,inView:b.right<=st.right+1&&st.right<=card.right+1&&card.right<=innerWidth+1}};
    const a=document.getElementById('amt').textContent;document.querySelector('.ld a[data-k="kraken"]').click();const a2=document.getElementById('amt').textContent;
    return {ca:row('cp'),amt:row('cpa'),a,a2,go:document.getElementById('go').getAttribute('href'),over:document.documentElement.scrollWidth>innerWidth+1}})()`);
  ok(r.ca.same&&r.ca.inView, `${w}px: copy stands beside the contract`);
  ok(r.amt.same&&r.amt.inView&&/^\d+\.\d{4}$/.test(r.a), `${w}px: the amount ${r.a} BNB with its copy beside it`);
  ok(r.a2!==r.a&&/tier=kraken/.test(r.go), `${w}px: KRAKEN tapped, the amount follows (${r.a2})`);
  ok(!r.over, `${w}px: no sideways scroll`);
  const s=await t.send('Page.captureScreenshot',{format:'png'});  }
} finally{proc.kill()} console.log(fail?fail+' FAIL':'ALL PASS'); process.exit(fail?1:0);
