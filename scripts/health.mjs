// One command that answers "is everything actually running".
//
//   node scripts/health.mjs
//
// The checks themselves live in scripts/lib/health-checks.mjs, because the same
// body runs every morning in worker-health/ and reports to the operator on
// Telegram. This file is the hand: it runs them and prints them.
import fs from 'node:fs';
import { runHealth } from './lib/health-checks.mjs';

// the two local Windows tasks write their logs here; the morning worker cannot read them, this hand can (2026-11-28)
const readLog = (f) => { try { return fs.readFileSync(new URL('../data/' + f, import.meta.url), 'utf8'); } catch { return ''; } };
const taskLogs = { 'BOBAI Plaza refresh': readLog('plaza-refresh.log'), 'BOBAI jobs refresh': readLog('jobs-refresh.log') };
const results = await runHealth({ rpc: process.env.BSC_RPC_URL || undefined, taskLogs });

const areas = [...new Set(results.map((r) => r.area))];
let bad = 0;
console.log('');
for (const a of areas) {
  console.log(a);
  for (const r of results.filter((x) => x.area === a)) {
    if (!r.good) bad++;
    console.log(`  ${r.good ? 'ok  ' : 'FAIL'}  ${r.name.padEnd(42)} ${r.detail}`);
  }
  console.log('');
}
console.log(bad === 0
  ? `${results.length} checks, everything running\n`
  : `${results.length} checks, ${bad} FAILING\n`);
process.exitCode = bad ? 1 : 0;   // not process.exit right after the fetches: Node on Windows aborts there at times (0xC0000409, A-Z 24.12.2026)
