// TOLD ONCE, AND IN ONE THREAD (A-Z 24.12.2026): the Sunday checkup outreach told a finding again every 14 days, each
// time as a new thread (Plinth keeper four threads, marque.trade three, OptimAI two with the same words). Pins the plan
// in scripts/lib/board-outreach-plan.mjs and that scripts/board-outreach.mjs goes through it.
// Run: node scripts/board-outreach-once-regressions.mjs
import { readFileSync } from 'node:fs';
import { neverTold, splitByThread, replyFor, threadFor } from './lib/board-outreach-plan.mjs';
import { checkPost } from '../shared/plaza-board.js';

let fails = 0;
const ok = (name, cond, extra = '') => { console.log((cond ? '  ok    ' : '  FAIL  ') + name + (cond || !extra ? '' : ' — ' + extra)); if (!cond) fails++; };

const red = [{ check: 'image', detail: 'none', fix: 'add an image' }, { check: 'agent card loads', detail: '404', fix: 'serve the card' }];
const long = 1_700_000_000;   // told long ago: more than 14 days by any clock
ok('a finding told long ago is not told again', neverTold('7', red, { '7:image': long }).map((k) => k.check).join() === 'agent card loads');
ok('a finding never told is told', neverTold('7', red, {}).length === 2);
ok('everything told: nothing to say', neverTold('7', red, { '7:image': long, '7:agent card loads': long }).length === 0);
ok('another agent\'s record does not count', neverTold('8', red, { '7:image': long }).length === 2);

const found = [{ id: '7', name: 'A', score: '5/9', red: [red[1]] }, { id: '8', name: 'B', score: '6/9', red }, { id: '9', name: 'C', score: '4/9', red }];
const { replies, fresh } = splitByThread(found, (id) => ({ 7: 35, 9: 35 })[id] || null);
ok('agents with a thread go to it, together when it is the same thread', replies.size === 1 && replies.get(35).map((f) => f.id).join() === '7,9');
ok('an agent with no thread is the only one that gets a new one', fresh.length === 1 && fresh[0].id === '8');

const r1 = replyFor(35, [found[0]], '2026-12-27');
ok('the reply goes into the thread, as a tip, with the new finding and its fix', r1.action === 'reply' && r1.thread === 35 && r1.type === 'tip' && /agent card loads: 404/.test(r1.body) && /fix: serve the card/.test(r1.body) && /2026-12-27/.test(r1.body));
ok('… and names the agent, without repeating what was told', /for A \(#7\)/.test(r1.body) && !/image/.test(r1.body) && /not repeated here/.test(r1.body));
const r2 = replyFor(35, [found[0], found[2]], '2026-12-27');
ok('a host thread: each agent under its own name', /A \(#7\), checkup 5\/9/.test(r2.body) && /C \(#9\), checkup 4\/9/.test(r2.body));
ok('the reply passes the board\'s own rules but for the signature', (() => { const bad = checkPost({ ...r1, ts: Math.floor(Date.now() / 1000), signer: '0x15ba17075ef5e0736292b030e3715d9100fe3d38', signature: '0x' + '1'.repeat(130) }); return !bad || /signature|sign/i.test(String(bad)); })());

const OUR = '0x15ba17075ef5e0736292b030e3715d9100fe3d38';
const threads = [
  { id: 187, title: 'Checkup for Plinth keeper (#363619): 1 thing', to: '363619', author: OUR, body: 'x' },
  { id: 35, title: 'Checkup for Plinth keeper (#363619): 3 things', to: '363619', author: OUR, body: 'x' },
  { id: 34, title: 'Checkup for 6 agents on marque.trade: what', to: '341556', author: OUR, body: 'Keel (#341556, 5/9) and Plinth keeper (#363619, 6/9)' },
  { id: 90, title: 'Checkup for Plinth keeper (#363619): fake', to: '363619', author: '0x' + '9'.repeat(40), body: 'x' },
  { id: 12, title: 'A question about #363619', to: '363619', author: OUR, body: 'x' },
];
ok('the thread for an agent is the OLDEST checkup of ours that names it (the host entry #34, not #35 or #187)', threadFor('363619', threads, OUR) === 34);
ok('a stranger\'s "Checkup for" and a thread that is no checkup are not ours', threadFor('363619', [threads[3], threads[4]], OUR) === null);
ok('an agent nobody told has no thread', threadFor('1', threads, OUR) === null);

const src = readFileSync(new URL('./board-outreach.mjs', import.meta.url), 'utf8');
ok('the script asks neverTold, and has no 14-day repeat left', /const fresh = neverTold\(id, red, told\);/.test(src) && !/AGAIN_DAYS/.test(src));
ok('the script posts replies into existing threads and records the thread', /replyFor\(thread, fs2, today\)/.test(src) && /told\[`\$\{f\.id\}:thread`\] = e\.thread/.test(src) && /told\[`\$\{f\.id\}:thread`\] = r\.thread/.test(src));
ok('new threads are built only from agents without one', /for \(const f of unthreaded\) \{/.test(src));

console.log(fails ? `\n${fails} FAIL` : '\nall PASS');
process.exitCode = fails ? 1 : 0;
