// A HAND ON THE BUY PAGE (2026-12-17): 16.12. read 21 "people" going on to PancakeSwap and the chain $1 bought. The
// buy page reports the first trusted input (one beacon, POST /buy?hand=1) and only then marks its links on with h=1.
// Here in a real (headless) browser: nothing before a hand moves, one beacon after, both links marked, a tier tapped
// afterwards still carries the mark.   node scripts/dashboard-check/buy-hand.mjs [origin]
import { launch, newTab } from '../scanner-audit/cdp.mjs';
const O = process.argv[2] || 'https://brainonbnb.com';
const { proc, port } = await launch(9364); let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  const t = await newTab(port);
  await t.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  // the beacons the page sends, seen from inside the page (sendBeacon wrapped before any script of the page runs)
  await t.send('Page.enable');
  await t.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__beacons=[];(function(){var o=navigator.sendBeacon.bind(navigator);navigator.sendBeacon=function(u,d){window.__beacons.push(String(u));return o(u,d)}})();' });
  await t.send('Page.navigate', { url: O + '/buy?tier=thunder&from=terminal&v=' + Date.now() });
  await wait(3500);
  const hrefs = '({go:document.getElementById("go").getAttribute("href"),bn:document.getElementById("bn").getAttribute("href"),b:window.__beacons})';
  const before = await t.eval(hrefs);
  ok(Array.isArray(before.b), 'the page ran with the beacon watcher in place');
  ok(before.b && before.b.length === 0 && !/h=1/.test(before.go) && !/h=1/.test(before.bn), 'no hand yet: no beacon, the links on carry no mark');
  await t.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 300, y: 300 });
  await t.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 340, y: 330 });
  await wait(400);
  const after = await t.eval(hrefs);
  ok(after.b && after.b.length === 1 && /^\/buy\?hand=1&from=terminal$/.test(after.b[0]), `a hand moved: one beacon (${(after.b || []).join(' | ') || 'none'})`);
  ok(/[?&]h=1/.test(after.go) && /[?&]h=1/.test(after.bn), 'both links on carry h=1 now');
  await t.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 500, y: 400 });
  await t.eval('document.querySelector(\'.ld a[data-k="kraken"]\').click()');
  await wait(300);
  const tier = await t.eval(hrefs);
  ok(tier.b && tier.b.length === 1, 'more movement: still one beacon');
  ok(/tier=kraken/.test(tier.go) && /[?&]h=1/.test(tier.go), 'a tier tapped afterwards: its link carries the mark too');
} finally { proc.kill(); }
console.log(fail ? fail + ' FAIL' : 'ALL PASS'); process.exit(fail ? 1 : 0);
