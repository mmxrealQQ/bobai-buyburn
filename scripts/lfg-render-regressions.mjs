// lfg-render-regressions.mjs (2026-11-30): the "Liquidity for good" block (lfg-*, from Dec 1, 00:01 UTC, no end) is
// counted on the server too, for readers without a browser: dashboard/_worker.js lfgSummary/lfgRewriter, called from
// bb3Rewriter on /, /classic and /token. Counted as app.js lfgdata counts. Offline. node scripts/lfg-render-regressions.mjs
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

registerHooks({ load(url, ctx, next) { return /\/(dashboard|shared)\/(?:i18n\/)?[^/]+\.js$/.test(url) ? next(url, { ...ctx, format: 'module' }) : next(url, ctx); } });
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const { lfgSummary, LFG_FROM } = await import(pathToFileURL(path.join(ROOT, 'dashboard/_worker.js')).href);
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log('FAIL', name); } };

const tx = (n) => '0x' + String(n).repeat(64).slice(0, 64);
const log = [
  { time: '2026-11-16T19:41:11.868Z', bnb: '0.0202', lpBurned: '16.7', addLiqTx: tx(1) },  // Boost III, not counted
  { time: '2026-12-01T00:00:30.000Z', bnb: '0.5', lpBurned: '1', addLiqTx: tx(2) },        // before 00:01, not counted
  { time: '2026-12-01T00:10:12.000Z', bnb: '0.0123', lpBurned: '9.5', addLiqTx: tx(3) },
  { time: '2026-12-01T00:20:12.000Z', bnb: '0.0077', addLiqTx: tx(4) },                    // no lpBurned
];
ok('start is Dec 1, 00:01 UTC (as app.js LFG_START)', LFG_FROM === Date.parse('2026-12-01T00:01:00Z'));
ok('app.js counts from the same moment', fs.readFileSync(path.join(ROOT, 'dashboard/app.js'), 'utf8').includes("LFG_START=new Date('2026-12-01T00:01:00Z')"));
ok('no log: nothing written', lfgSummary(null) === null);
ok('before the start: "from Dec 1"', lfgSummary(log.slice(0, 2), Date.parse('2026-11-30T12:00:00Z'))?.before === true);
ok('after the start, none yet: 0, not "from Dec 1"', lfgSummary(log.slice(0, 2), Date.parse('2026-12-01T00:05:00Z'))?.count === 0);
const s = lfgSummary(log, Date.parse('2026-12-01T01:00:00Z'));
ok('counts only adds from 00:01', s.count === 2);
ok('sums their BNB', Math.abs(s.bnb - 0.02) < 1e-12);
ok('sums LP burned, a missing one as 0', Math.abs(s.lp - 9.5) < 1e-12);
ok('newest row first', s.rows[0].addLiqTx === tx(4));
const W = fs.readFileSync(path.join(ROOT, 'dashboard/_worker.js'), 'utf8');
ok('bb3Rewriter runs the lfg rewriter (all three pages)', /function bb3Rewriter\(rw, all\) \{\n  if \(!all\) return rw;\n  lfgRewriter\(rw, all\);/.test(W));
for (const p of ['dashboard/index.html', 'dashboard/token.html', 'dashboard/brain/index.html']) {
  const h = fs.readFileSync(path.join(ROOT, p), 'utf8');
  ok(`${p} has lfg-count, lfg-bnb, lfg-lp, lfg-tx-body`, ['lfg-count', 'lfg-bnb', 'lfg-lp', 'lfg-tx-body'].every((id) => h.includes(`id="${id}"`)));
}
console.log(`lfg-render-regressions: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
