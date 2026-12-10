#!/usr/bin/env node
// OUT OF RANGE SAID AS SUCH (2026-12-10). Our own paid test of lp_position_plan read
// "Room to the edges: 46.68% below, -45.6% above" for a price above the range. The summary row now says the side
// and how far the price must move to come back; in range it keeps the room to both edges.
//   node scripts/lp-room-wording-regressions.mjs
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const ROOT = path.resolve(import.meta.dirname, '..');
const { summarize: summarizeJob, roomRow } = await import(pathToFileURL(path.join(ROOT, 'shared/job-summary.js')).href);

let fails = 0;
const ok = (name, cond, extra = '') => { console.log((cond ? '  ok    ' : '  FAIL  ') + name + (cond || !extra ? '' : ' — ' + extra)); if (!cond) fails++; };

const plan = (room, in_range) => ({ service: 'lp_position_plan', plan: { position: '7408923', in_range, value_bnb: 0.0002, room, pool: { fee_tier_pct: 0.05, ticks: [-67380, -67180], tick: -61091 } } });
const rowOf = (r) => { const s = summarizeJob('lp_position_plan', r); return (s.facts || []).find(([k]) => /Room|Back in range/.test(k)) || []; };

let [k, v] = rowOf(plan({ to_lower_pct: 46.68, to_upper_pct: -45.6 }, false));
ok('price above the range: no negative percent', !/-\d/.test(String(v)), v);
ok('… says above and how far it must fall', k === 'Back in range' && /above the range/.test(v) && /fall 45\.6/.test(v), `${k}: ${v}`);
[k, v] = rowOf(plan({ to_lower_pct: -12.5, to_upper_pct: 30 }, false));
ok('price below the range: says below and how far it must rise', k === 'Back in range' && /below the range/.test(v) && /rise 12\.5/.test(v), `${k}: ${v}`);
[k, v] = rowOf(plan({ to_lower_pct: 3.2, to_upper_pct: 4.1 }, true));
ok('in range: the room to both edges', k === 'Room to the edges' && /3\.2.*below/.test(v) && /4\.1.*above/.test(v), `${k}: ${v}`);
ok('full range: no limit instead of a dash', /no lower limit/.test(roomRow({ to_lower_pct: null, to_upper_pct: null, full_range: true })[1]));

console.log(fails ? `${fails} FAIL` : 'all pass');
process.exit(fails ? 1 : 0);
