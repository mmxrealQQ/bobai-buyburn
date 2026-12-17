// The game's board in a real browser (2026-12-17): the outside script still loads with its integrity hash, the three
// lists fill, and no name with an angle bracket stands on them (the 4.12. rows are in the table).
//   node scripts/dashboard-check/game-board.mjs [origin]
import { launch, newTab } from '../scanner-audit/cdp.mjs';
const O = process.argv[2] || 'https://brainonbnb.com';
const { proc, port } = await launch(9365); let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
try {
  const t = await newTab(port);
  await t.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await t.send('Page.navigate', { url: O + '/game/?v=' + Date.now() });
  await new Promise((r) => setTimeout(r, 6000));
  const r = await t.eval(`(async()=>{ if (typeof loadHighscores==='function') await loadHighscores();
    const names=[...document.querySelectorAll('.hs-entry .hs-name')].map(e=>e.textContent);
    return {h2c: typeof html2canvas, lists:{d:highscores.daily.length,m:highscores.monthly.length,a:highscores.alltime.length}, names:names.length, marked:names.filter(n=>/[<>]/.test(n)).length,
      inj: document.querySelectorAll('.hs-entry img, .hs-entry svg, .hs-entry script').length, max: document.getElementById('playerName').maxLength}})()`);
  ok(r.h2c === 'function', 'the share script loaded with its integrity hash (html2canvas is ' + r.h2c + ')');
  ok(r.lists.a > 0 && r.names > 0, `the board fills (all time ${r.lists.a}, monthly ${r.lists.m}, daily ${r.lists.d}; ${r.names} rows drawn)`);
  ok(r.marked === 0 && r.inj === 0, 'no name with an angle bracket on the board, no element inside a row');
  ok(r.max === 24, 'the name field takes 24 characters');
} finally { proc.kill(); }
console.log(fail ? fail + ' FAIL' : 'ALL PASS'); process.exit(fail ? 1 : 0);
