// The rug-watch cron's sign of life (2026-12-13): aliveOf judges the stored last_checked_at of the active watches;
// pinned both ways, offline. node scripts/rug-alive-regressions.mjs
import { aliveOf, RUG_ALIVE_MAX_H } from '../worker-agent/rug-watch.js';
let fail = 0; const ok = (c, m) => { console.log((c ? '  ok    ' : '  FAIL  ') + m); if (!c) fail++; };
const now = Date.parse('2026-12-13T12:00:00Z'), H = 3600e3, exp = now + 10 * 24 * H;
ok(aliveOf([{ expires_at: exp, last_checked_at: now - 2 * H }], now).alive === true, 'a watch checked 2 h ago: alive');
ok(aliveOf([{ expires_at: exp, last_checked_at: now - (RUG_ALIVE_MAX_H + 1) * H }], now).alive === false, `a watch not checked for ${RUG_ALIVE_MAX_H + 1} h: not alive`);
ok(aliveOf([{ expires_at: exp, paused: 'holder_line', last_checked_at: now - 30 * H }], now).alive === true, 'a paused watch is not judged');
ok(aliveOf([{ expires_at: now - H, last_checked_at: now - 30 * H }], now).active === 0, 'an ended watch is not active');
ok(aliveOf([{ expires_at: exp, created_at: now - 20 * 60e3 }], now).alive === true, 'saved 20 min ago, not checked yet: fresh');
ok(aliveOf([{ expires_at: exp, created_at: now - 3 * H }], now).alive === false, 'saved 3 h ago and never checked: not alive');
ok(aliveOf([], now).alive === true && aliveOf([], now).active === 0, 'no watch at all: nothing to judge');
console.log(fail ? `${fail} FAIL` : 'all PASS'); process.exit(fail ? 1 : 0);
