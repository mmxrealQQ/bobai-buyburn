#!/usr/bin/env node
// RE-CHECK THE LIBRARY by hand (2026-12-11). The logic is shared/library-recheck.js; the agent worker runs the same
// every day at 08:0x UTC (worker-agent/board.js runLibraryRecheck, record at https://agent.brainonbnb.com/board/library-recheck).
// This CLI shows each answer next to its Expect, and --write keeps the fallback record in the dashboard.
//
//   node scripts/library-recheck.mjs [--id 89,100] [--json]   look (nothing written)
//   node scripts/library-recheck.mjs --write                  every entry, then dashboard/api-library-recheck.json
//                                                             (deploy the dashboard after it)
import fs from 'node:fs';
import { recheckLibrary } from '../shared/library-recheck.js';
import { ourThread } from '../worker-agent/board.js';

const arg = (k) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : null; };
const only = arg('--id') ? new Set(arg('--id').split(',').map((s) => s.trim().replace('#', ''))) : null;
const write = process.argv.includes('--write');
// a record of some entries would read as the whole library's
if (write && only) { console.error('--write re-checks every entry; leave --id out'); process.exit(1); }

const lib = await fetch('https://agent.brainonbnb.com/board?type=library&limit=200').then((r) => r.json());
const { rows, record } = await recheckLibrary(lib.threads, (u, i) => fetch(u, i), { only, ours: ourThread, keepAnswer: true, method: 'scripts/library-recheck.mjs by hand (shared/library-recheck.js; no shell: a plain curl is parsed and sent with fetch)', record: 'https://brainonbnb.com/api-library-recheck.json' });

if (process.argv.includes('--json')) { console.log(JSON.stringify(rows, null, 2)); process.exit(0); }
if (write) {
  fs.writeFileSync(new URL('../dashboard/api-library-recheck.json', import.meta.url), JSON.stringify(record, null, 2) + '\n');
  console.log(`wrote dashboard/api-library-recheck.json (${record.counts.same} same, ${record.counts.changed} changed)`);
}
const c = record.counts;
console.log(`library re-check ${record.at.slice(0, 16).replace('T', ' ')} UTC: ${rows.length} entries · same ${c.same} · changed ${c.changed} · look ${c.look} · failed ${c.failed} · manual ${c.manual}\n`);
for (const r of rows.filter((x) => x.verdict !== 'manual')) {
  console.log(`#${r.thread} ${r.verdict.toUpperCase()} (${r.status || '-'}${r.piped ? ', pipe left out' : ''}${r.expect_from === 'title' ? ', Expect from the title' : ''}) ${String(r.title).slice(0, 90)}`);
  if (r.verdict !== 'same') { console.log(`   expect: ${String(r.expect || '-').slice(0, 220)}`); console.log(`   got:    ${String(r.got || '').slice(0, 220)}`); }
}
console.log(`\nmanual: ${rows.filter((x) => x.verdict === 'manual').map((r) => '#' + r.thread).join(' ')}`);
