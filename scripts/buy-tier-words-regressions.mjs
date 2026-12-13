// The A2A endpoint reads a buy alert from plain words (2026-12-13): a tier by its name, dollars only when $BOBAI or an alert
// is named. Offline, against worker-agent/sell.js. node scripts/buy-tier-words-regressions.mjs
import { registerHooks } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const ROOT = path.resolve(import.meta.dirname, '..');
let fail = 0; const ok = (c, m, d = '') => { console.log((c ? '  ok    ' : '  FAIL  ') + m + (d ? ' — ' + d : '')); if (!c) fail++; };
let S; try { S = await import(pathToFileURL(path.join(ROOT, 'worker-agent/sell.js')).href); } catch (e) { console.log('  FAIL  sell.js loads: ' + String(e.message).slice(0, 160)); process.exit(1); }
const { buyTierArgs, textTool, addressTool } = S, W = '0x000000000000000000000000000000000000b0Ba', CAKE = '0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82';
const j = (x) => JSON.stringify(x);
ok(j(buyTierArgs('buy a kraken alert of BOBAI')) === j({ tier: 'kraken' }), '"buy a kraken alert of BOBAI" is the kraken tier');
ok(j(buyTierArgs('thunder buy please')) === j({ tier: 'thunder' }), '"thunder buy" is the thunder tier');
ok(j(buyTierArgs('buy $1,000 of BOBAI')) === j({ usd: 1000 }), '"buy $1,000 of BOBAI" is 1000 dollars');
ok(j(buyTierArgs('buy 2k usd of bobai')) === j({ usd: 2000 }), '"buy 2k usd of bobai" is 2000 dollars');
ok(buyTierArgs('what do the whales do') === null && buyTierArgs('big wallets') === null, 'whales and big wallets are no buy');
ok(buyTierArgs('buy $500 of this token') === null, 'dollars without $BOBAI or an alert are no $BOBAI buy');
ok(buyTierArgs('how do I buy BOBAI') === null, 'the plain question keeps the plain guide');
const t1 = textTool('buy a whale alert'); ok(t1 && t1.tool === 'bobai_purchase_guide' && t1.args.tier === 'whale', 'in words: "buy a whale alert" goes to the purchase, not to the holders', j(t1));
const t2 = textTool('what do the whales do with BOBAI'); ok(!t2 || t2.tool !== 'bobai_purchase_guide', 'a question about whales is no purchase', j(t2 && t2.tool));
const a1 = addressTool(`buy a thunder alert for ${W}`, W); ok(a1.tool === 'bobai_purchase_guide' && a1.args.tier === 'thunder' && a1.args.address === W, 'with a wallet: the tier and the wallet that receives', j(a1));
const a2 = addressTool(`buy $500 of ${CAKE}`, CAKE); ok(a2.tool === 'bsc_token_preflight' && a2.args.usd === 500, '"buy $500 of 0x<token>" stays that token\'s check at $500', j(a2));
console.log(fail ? `${fail} FAIL` : 'all PASS'); process.exit(fail ? 1 : 0);
