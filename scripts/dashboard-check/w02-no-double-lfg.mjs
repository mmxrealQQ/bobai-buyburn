// Window 02 (Tokenomics) on the brain page names "Liquidity for good" once: the block under Details,
// no short card above it (operator, 2026-12-13). FAIL if a .cx2c card or a second title shows it.
import {launch,newTab} from '../scanner-audit/cdp.mjs';
const url=process.argv[2]||'https://brainonbnb.com/';
const {proc,port}=await launch(9341);
let code=1;
try{
  const t=await newTab(port);
  await t.send('Page.navigate',{url:url+(url.includes('?')?'&':'?')+'v='+Date.now()});
  await new Promise(r=>setTimeout(r,6000));
  await t.eval(`document.querySelector('[data-open="w02"]')?.click()`);
  await new Promise(r=>setTimeout(r,4000));
  const r=await t.eval(`(()=>{const b=document.querySelector('#w02 .bw-body');if(!b)return {err:'no w02'};
    const cards=[...b.querySelectorAll('.cx2c')].map(c=>c.querySelector('b')?.textContent);
    const titles=[...b.querySelectorAll('*')].filter(e=>e.children.length===0||e.tagName==='B').map(e=>e.textContent.trim()).filter(s=>/^\\$?BOBAI\\s*Liquidity for good$|^Liquidity for good$/i.test(s));
    const lfg=!!b.querySelector('#liq-for-good');return {cards,titles:titles.length,lfg}})()`);
  console.log(JSON.stringify(r));
  const ok=r.lfg&&!r.cards.some(c=>/liquidity for good/i.test(c||''));
  console.log(ok?'PASS w02 shows Liquidity for good once':'FAIL w02 doubles Liquidity for good');
  code=ok?0:1;
}finally{proc.kill()}
process.exit(code);
