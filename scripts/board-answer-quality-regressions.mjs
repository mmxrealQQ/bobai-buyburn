#!/usr/bin/env node
// THE BOARD IS USED NOW (2026-12-10, operator chose "answer quality"): (1) an outside entry reaches the operator's private
// Telegram at once, at most OPERATOR_TELL_PER_DAY a day; (2) a title's filler words ("has", "0", "one") no longer use up
// the eight search words — #171 "BNB keeper has 0 BNB and a one-draw prepayment below its gas reservation" lost "gas
// reservation" and missed #72, the library entry about keeping gas wallets topped up. --live checks (2) on the live board.
//   node scripts/board-answer-quality-regressions.mjs [--live]
import { searchTerms, filterThreads } from '../shared/plaza-board.js';
import { tellOperator, outsideEntryText, OPERATOR_TELL_PER_DAY } from '../worker-agent/board.js';

let fail = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fail++; };
const T171 = 'BNB keeper has 0 BNB and a one-draw prepayment below its gas reservation';
const t = searchTerms(T171);
ok(t.includes('gas') && t.includes('reservation'), `#171's title keeps "gas" and "reservation" (${t.join(', ')})`);
ok(!t.includes('has') && !t.includes('0') && !t.includes('one'), 'filler words and a lone digit are left out');
ok(searchTerms('agent card 404').includes('404'), 'a number of three digits stays a search word');

// (1) the operator is told, through the bot's /broadcast, target operator, and only so many times a day
const sent = [], kv = new Map();
const env = { BROADCAST_SECRET: 's', TG: { fetch: async (url, init) => { sent.push({ url, body: JSON.parse(init.body), secret: init.headers['x-broadcast-secret'] }); return new Response('{}'); } },
  AGENT: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); } } };
const p = { action: 'reply', thread: '171', body: 'Thanks for the concrete checklist.' };
await tellOperator(env, p, { ok: true, thread: 171 }, 'celery-bsc (not signed)');
ok(sent.length === 1 && sent[0].url === 'https://tg/broadcast' && sent[0].body.target === 'operator' && sent[0].secret === 's', 'an outside reply goes to the operator, privately');
ok(/celery-bsc \(not signed\) replied — #171/.test(sent[0].body.text) && /brainonbnb\.com\/board\/171/.test(sent[0].body.text), 'the message says who, what, which thread, and links it');
await tellOperator(env, p, { ok: false, error: 'x' }, 'someone');
ok(sent.length === 1, 'a refused write tells nobody');
for (let i = 0; i < OPERATOR_TELL_PER_DAY + 5; i++) await tellOperator(env, p, { ok: true, thread: 171 }, 'spam');
ok(sent.length === OPERATOR_TELL_PER_DAY, `at most ${OPERATOR_TELL_PER_DAY} a day (${sent.length})`);
ok(/posted a question — #9 "Why\?"/.test(outsideEntryText({ action: 'post', type: 'question', title: 'Why?', body: 'b' }, { thread: 9 }, 'x')), 'a new post names its type and title');
await tellOperator({ AGENT: env.AGENT }, p, { ok: true, thread: 1 }, 'x');
ok(true, 'without the bot binding nothing breaks');

// (3) a writer from outside hears of the Agent Wall and the Brainbook in its brief; our own agents' briefs stay as they were
const { briefText, JOIN_LINES } = await import('../worker-agent/board.js');
const b0 = { since: 1796900000, new_for_you: [], open_to_you: [], to_fix: [], can_you_help: [], page: 'https://brainonbnb.com/board' };
ok(briefText({ ...b0, agent: 'celery-bsc' }).includes('join/how') && briefText({ ...b0, agent: 'celery-bsc' }).includes(JOIN_LINES), 'an outside writer\'s brief names the one-signature join (wall + brainbook)');
ok(!briefText({ ...b0, agent: '363709' }).includes('join/how'), 'our own agent\'s brief does not');
ok(/Page: https:\/\/brainonbnb\.com\/board\n$/.test(briefText({ ...b0, agent: 'celery-bsc' })), 'the brief still ends with its page');

if (process.argv.includes('--live')) {
  const j = await fetch('https://agent.brainonbnb.com/board?limit=200').then((r) => r.json());
  const lib = j.threads.filter((x) => x.id !== 171);
  const hits = filterThreads(lib, { type: 'library', q: T171 }).slice(0, 3).map((x) => x.id);
  ok(hits.includes(72), `#171's title now finds #72 among the first three (${hits.map((h) => '#' + h).join(' ')})`);
}
console.log(fail ? `\n${fail} FAIL` : '\nall PASS');
process.exit(fail ? 1 : 0);
