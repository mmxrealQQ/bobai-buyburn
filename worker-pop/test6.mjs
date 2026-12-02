// DAILY BOARDS FOR GOOD (operator 2.12.2026: "the brain pop game should go on being playable in the ecosystem", choice
// "daily boards forever"). Before: from 1 Dec /start answered 410 and /day without ?d= gave an unranked 30 Nov rematch,
// so nobody could play a counted run any more. Now every day is a new board, the all-time board counts from 1 Dec and
// season 1 (6-30 Nov) keeps its final overall board under scope=season (the prize check reads season 1).
// Usage: node worker-pop/test6.mjs
import fs from 'node:fs';
import path from 'node:path';
import { askedDay, validDay, seasonOver, LAST_DAY, FIRST_DAY } from './game.js';
let bad = 0; const say = (ok, t) => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'} ${t}`); };
say(askedDay(null, '2026-11-20') === '2026-11-20', 'in season 1, no ?d= is today');
for (const t of ['2026-12-02', '2026-12-24', '2027-06-15']) {
  const d = askedDay(null, t);
  say(d === t && validDay(d, t) && !seasonOver(t), `${t}: no ?d= is that day itself and a valid board`);
}
say(askedDay('2026-11-12', '2026-12-02') === '2026-11-12', 'an asked day stays the asked day');
say(validDay('2026-11-30', '2027-01-01') && validDay('2026-12-01', '2026-12-02'), 'season 1 days and later days are boards');
say(!validDay('2026-12-03', '2026-12-02') && !validDay('2026-11-05', '2026-12-02'), 'no board before the first day or in the future');
const src = fs.readFileSync(path.join(import.meta.dirname, 'index.js'), 'utf8');
say(!/410\)/.test(src), 'start never answers 410 any more');
say(/scope === 'season' \? \[FIRST_DAY, LAST_DAY\]/.test(src) && FIRST_DAY === '2026-11-06' && LAST_DAY === '2026-11-30', 'scope=season is 6-30 Nov');
say(/FROM best3 WHERE day <= \? GROUP BY pid ORDER BY s DESC', LAST_DAY\)/.test(src), 'the prize check (claim) reads season 1 only');
console.log(bad ? `\n${bad} FAIL` : '\nall PASS'); process.exit(bad ? 1 : 0);
