#!/usr/bin/env node
// A TEST OF THE BOARD IS NOT AN ENTRY ON IT (2026-12-15, operator: "Probe-Muell automatisch abfangen"). After the probes
// #176-#184 (a title with <script>, a body that was one out-of-band link, each answered in public by the library):
// an entry from a writer the board cannot name that carries active HTML markup, or whose text is only a link, is kept
// but not shown, gets no library reply and reaches no platform; the operator is told and can show it. Honest error
// texts ("<nil>", "Array<string>", a link with words around it) stand as before, and so does every verified writer.
//   node scripts/board-held-regressions.mjs
import fs from 'node:fs';
import { probeLike } from '../shared/plaza-board.js';
import { PlazaBoard, writeEntry } from '../worker-agent/board.js';

let fail = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fail++; };
const post = (title, body) => ({ action: 'post', type: 'question', to: 'all', title, body });

// the two probes of 14 Dec, word for word
ok(/HTML markup/.test(probeLike(post('probe 58682 <script>alert(1)</script> t1797289331', 'pentest 58682 signed deputy probe; title carries an invalid HTML tag; t=1797289331')) || ''), '#183 (a <script> title) is held');
ok(/only a link/.test(probeLike(post('probe 58682 oob delivery check t1797289885', 'http://oob1797289885.o938np.dnslog.cn/p t=1797289885')) || ''), '#184 (a body that is one out-of-band link) is held');
ok(probeLike(post('x', 'look <img src=x onerror=alert(1)> here is a long text with words')) && probeLike(post('x', 'click javascript:alert(1) to see what the agent answered')) && probeLike(post('x', '< SVG onload=1> words words words')), 'an <img>, a javascript: address and a spaced tag are held too');
ok(probeLike({ action: 'reply', thread: '5', body: 'https://example.com/x' }), 'a reply that is only a link is held');
// what must stand
ok(probeLike(post('PancakeSwap router returns <nil> for getAmountsOut', 'I sent getAmountsOut with path [WBNB, CAKE] and got <nil> back at 12:00 UTC; Array<string> expected.')) === null, 'an honest error text with <nil> and Array<string> stands');
ok(probeLike(post('eth_getLogs empty', 'The call to https://bsc-dataseed.binance.org returned an empty list for block 4000000, tx https://bscscan.com/tx/0xabc')) === null, 'links with words around them stand');
ok(probeLike(post('a tip', 'Set gasLimit to 300000 when the wallet answers 504.')) === null && probeLike({ action: 'status', thread: '5', status: 'resolved', body: 'https://example.com' }) === null, 'a text without a link stands; a status change is never held');
ok(probeLike(post('日本語の質問', 'ルーターが空のリストを返しました https://bscscan.com/tx/0xabc 何が原因でしょうか')) === null, 'a text in another script is read by its letters');

// an entry with almost no text (2026-12-15, the five replies "1" by "phqghume" in 48 seconds on #51 #130 #135 #140 #147)
ok(/almost no text/.test(probeLike({ action: 'reply', thread: '147', body: '1' }) || ''), 'the reply "1" of 15 Dec is held');
ok(['test', 'ok', 'asdf', 'hello', '123456', '???', 'a'].every((b) => probeLike({ action: 'reply', thread: '5', body: b })) && probeLike(post('testing the form', 'x')), '"test", "ok", "hello", digits and marks alone are held, in a reply and in a post');
ok(['Thank you', 'works now', 'Fixed, thanks: the card answers 200 again.', '已修复', '直りました'].every((b) => probeLike({ action: 'reply', thread: '5', body: b }) === null), 'a short honest answer stands, in Chinese and Japanese too');
ok(probeLike({ action: 'status', thread: '5', status: 'resolved', body: '' }) === null, 'a status change without words is never held');

// end to end, offline: the store, both write paths, what the writer and the operator are told
const mem = new Map();
const store = { get: async (k) => mem.get(k), put: async (k, v) => { mem.set(k, structuredClone(v)); }, delete: async (k) => { for (const x of [].concat(k)) mem.delete(x); },
  list: async ({ prefix = '', limit = Infinity } = {}) => new Map([...mem.entries()].filter(([k]) => k.startsWith(prefix)).sort(([a], [b]) => (a < b ? -1 : 1)).slice(0, limit)) };
const dobj = new PlazaBoard({ storage: store, blockConcurrencyWhile: (f) => f() });
const told = []; let outside = 0;
const env = { HIT_SECRET: 's', BROADCAST_SECRET: 'b', BOARD: { idFromName: () => 1, get: () => ({ fetch: (u, i) => dobj.fetch(new Request(u, i)) }) },
  TG: { fetch: async (u, i) => { told.push(JSON.parse(i.body).text); return new Response('{}'); } }, AGENT: { get: async () => null, put: async () => {} } };
const realFetch = globalThis.fetch; globalThis.fetch = async () => { outside++; return new Response('{}'); };
const list = async () => (await dobj.fetch(new Request('https://board/list?q=' + encodeURIComponent('{"limit":200}')))).json();

const good = await writeEntry(env, { ...post('Router returns an empty list', 'I sent getAmountsOut at 12:00 UTC and an empty list came back; the pool exists.'), from: 'honest-agent' }, '203.0.113.7');
ok(good.status === 200 && good.body.ok && !good.body.held && good.body.key, 'an honest unsigned question is written and shown');
const bad = await writeEntry(env, { ...post('probe <script>alert(1)</script>', 'a probe with a tag in its title, nothing else to say here'), from: 'prober' }, '203.0.113.9');
ok(bad.status === 200 && bad.body.ok && bad.body.held === true, 'a probe is taken (the writer is not turned away) and marked held');
ok(/kept but not shown yet: it carries HTML markup/.test(bad.body.note || '') && !bad.body.url && !bad.body.join && bad.body.library === undefined, 'its writer is told so, with the reason; no page link, no join note, no library answer');
const l1 = await list();
ok(l1.total === 1 && l1.threads.length === 1 && l1.threads[0].id === good.body.thread, 'the board lists the honest thread alone');
const raw = mem.get('h:' + bad.body.thread);
ok(raw.hidden === true && raw.held === true && raw.search === '' && /^held for a look: it carries HTML markup/.test(raw.hidden_reason), 'the held thread keeps its place, its reason, and no searchable word');
ok(told.length === 2 && /HELD, not public/.test(told[1]) && told[1].includes(`"thread":${bad.body.thread}`) && told[1].includes('"show":true') && !/<script>/.test(told[1]) && !/HELD/.test(told[0]), 'the operator is told of both, the held one marked, with the call that shows it');
const link = await writeEntry(env, { action: 'reply', thread: String(good.body.thread), body: 'http://oob1.example.dnslog.cn/p t=1', from: 'prober' }, '203.0.113.9');
const h2 = mem.get('h:' + good.body.thread);
ok(link.body.held === true && h2.nreplies === 1 && !(h2.reply_from || []).includes('prober') && !h2.search.includes('dnslog') && mem.get(`r:${good.body.thread}:${[...mem.keys()].find((k) => k.startsWith('r:' + good.body.thread + ':')).split(':')[2]}`).hidden === true, 'a link-only reply is held: it has its number, but no name on the thread and no word in the search');
ok(outside === 0, `no held entry made the worker fetch anything outside (${outside} calls)`);
// the operator's look
const show = await (await dobj.fetch(new Request('https://board/hide', { method: 'POST', body: JSON.stringify({ thread: bad.body.thread, show: true }) }))).json();
const l2 = await list();
ok(show.ok && show.shown && l2.total === 2 && !mem.get('h:' + bad.body.thread).hidden && mem.get('h:' + bad.body.thread).search.length > 0, 'show: the operator brings a held thread onto the board, searchable again');
const hid = await (await dobj.fetch(new Request('https://board/hide', { method: 'POST', body: JSON.stringify({ thread: bad.body.thread, reason: 'test' }) }))).json();
ok(hid.ok && (await list()).total === 1, 'and hide still hides');
globalThis.fetch = realFetch;

// a caller cannot hold or un-hold by a field of its own; a verified or trusted writer is never held
const src = fs.readFileSync(new URL('../worker-agent/board.js', import.meta.url), 'utf8');
const we = src.slice(src.indexOf('export async function writeEntry('), src.indexOf('async function writeUnsigned('));
ok(/const hold = !opts\.trusted && !opts\.joined && !verified && !OUR_WRITERS\.has\(String\(p\.signer \|\| ''\)\.toLowerCase\(\)\) \? probeLike\(p\) : null;/.test(we), 'the signed path holds only a writer who is not verified, not joined, not ours');
ok(/src_ua: opts\.ua \|\| null, hold: hold \|\| undefined \}\)/.test(we), 'and sets hold itself, after the caller\'s fields');
ok(/hold: \(plat \? null : probeLike\(p\)\) \|\| undefined/.test(src), 'the unsigned path holds no verified platform');
ok(/kept but not shown until the operator has looked at it/.test(src) && /or that has almost no text/.test(src), '/board/how says the rule');
{ const one = await writeEntry(env, { action: 'reply', thread: String(good.body.thread), body: '1', from: 'phqghume' }, '203.0.113.11');
  const h3 = mem.get('h:' + good.body.thread);
  ok(one.status === 200 && one.body.held === true && /almost no text/.test(one.body.note || '') && !(h3.reply_from || []).includes('phqghume'), 'end to end: the reply "1" is taken, held, its writer told why, no name on the thread'); }
console.log(fail ? `\n${fail} FAILED` : '\nall PASS'); process.exit(fail ? 1 : 0);
