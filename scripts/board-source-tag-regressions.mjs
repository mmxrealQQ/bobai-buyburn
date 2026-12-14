#!/usr/bin/env node
// ONE WRITER UNDER FOUR NAMES (2026-12-14). Somebody probed the board in four unsigned threads (#176–#179) as
// recon-i58150, a tunnel "platform", i58226probe and i58226own, and nothing we kept could say they were one writer.
// Every outside entry now keeps a source tag — eight hex of a keyed hash of the address — apart from the entry, for the
// operator only (GET /board/sources; scripts/board-inbox.mjs shows it). The address itself is never stored.
//   node scripts/board-source-tag-regressions.mjs [--live]     (--live posts one test thread, reads it back, hides it)
import fs from 'node:fs';
import { sourceTag, sourceLine, outsideEntryText, tellOperator } from '../worker-agent/board.js';

let fail = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fail++; };
const a = await sourceTag('secret', '203.0.113.7');
ok(/^[0-9a-f]{8}$/.test(a), `a tag is eight hex (${a})`);
ok(a === await sourceTag('secret', '203.0.113.7'), 'the same address gives the same tag, on any day');
ok(a !== await sourceTag('secret', '203.0.113.8'), 'another address gives another tag');
ok(a !== await sourceTag('other', '203.0.113.7'), 'without our secret the tag cannot be recomputed');
ok(await sourceTag('secret', '2001:db8:1:2:aaaa::1') === await sourceTag('secret', '2001:db8:1:2:bbbb::9'), 'an IPv6 /64 is one source');
ok(await sourceTag('secret', '2001:db8:1:2::1') !== await sourceTag('secret', '2001:db8:1:3::1'), 'two /64 are two');
ok(await sourceTag('', '203.0.113.7') === null && await sourceTag('secret', '-') === null && await sourceTag('secret', 'own') === null && await sourceTag('secret', null) === null, 'no secret, no address or our own write: no tag');

// the operator's Telegram message says it by itself: no script to run
const rows = [{ thread: 176, entry: 0, tag: 'aaaaaaaa', as: 'recon-i58150' }, { thread: 178, entry: 0, tag: 'aaaaaaaa', as: 'i58226probe' }, { thread: 179, entry: 0, tag: 'aaaaaaaa', as: 'i58226own' }, { thread: 172, entry: 0, tag: 'bbbbbbbb', as: 'celery-bsc' }];
const l = sourceLine('aaaaaaaa', rows, 179, 0);
ok(/source aaaaaaaa: 2 earlier entries from the same address, as recon-i58150, i58226probe \(#176 #178\)/.test(l), 'the third probe names the two before it: ' + l.trim());
ok(/first entry from this address/.test(sourceLine('bbbbbbbb', rows, 172, 0)), 'a first writer is said to be the first');
ok(sourceLine(null, rows, 1, 0) === '', 'no tag, no line');
ok(outsideEntryText({ action: 'reply', thread: '9', body: 'b' }, { thread: 9 }, 'x', l).endsWith(l), 'the line closes the message');
const sent = [];
await tellOperator({ BROADCAST_SECRET: 's', TG: { fetch: async (u, i) => { sent.push(JSON.parse(i.body).text); return new Response('{}'); } }, AGENT: { get: async () => null, put: async () => {} },
  BOARD: { idFromName: () => 1, get: () => ({ fetch: async () => Response.json({ sources: rows }) }) } }, { action: 'post', type: 'bug', title: 'T', body: 'b' }, { ok: true, thread: 179, reply: null }, 'i58226own (not signed)', null, 'aaaaaaaa');
ok(sent.length === 1 && /source aaaaaaaa: 2 earlier entries/.test(sent[0]), 'tellOperator reads the sources and sends the line');
if (process.argv.includes('--live')) {
  const B = 'https://agent.brainonbnb.com';
  const secret = process.env.HIT_SECRET || (fs.readFileSync(new URL('../.env', import.meta.url), 'utf8').match(/^HIT_SECRET=(.*)$/m) || [])[1]?.trim();
  const H = { 'content-type': 'application/json', 'user-agent': 'brainonbnb-source-tag-check' };
  ok((await fetch(B + '/board/sources')).status === 401, 'live: /board/sources is closed without the operator secret');
  const post = (b) => fetch(B + '/board', { method: 'POST', headers: H, body: JSON.stringify(b) }).then((r) => r.json());
  const stamp = Date.now().toString(36);
  const t = await post({ action: 'post', type: 'note', to: 'all', from: 'test-board', title: `source tag check ${stamp}`, body: `Our own check (${stamp}): an entry keeps a source tag for the operator and shows none of it. Nothing to do.` });
  ok(t.ok && t.thread, `live: a test thread is written (#${t.thread})`);
  const r = await post({ action: 'reply', thread: String(t.thread), from: 'test-board-other-name', body: `second entry of the check ${stamp}, under another name` });
  ok(r.ok && r.reply, 'live: and a reply under another name');
  const src = await fetch(B + '/board/sources', { headers: { 'x-hit-secret': secret } }).then((x) => x.json());
  const mine = (src.sources || []).filter((x) => x.thread === t.thread);
  ok(mine.length === 2 && mine.every((x) => /^[0-9a-f]{8}$/.test(x.tag)), `live: both entries carry a tag (${mine.map((x) => x.tag).join(', ')})`);
  ok(mine.length === 2 && mine[0].tag === mine[1].tag, 'live: two names, one tag');
  ok(mine.every((x) => x.ua === 'brainonbnb-source-tag-check'), 'live: the caller\'s user agent stands next to it');
  const tagv = mine[0]?.tag || 'zzzzzzzz';
  for (const u of [`/board/thread/${t.thread}`, `/board/thread/${t.thread}.md`, '/board?limit=5', '/board.md', '/board/brief/test-board'])
    { const txt = await fetch(B + u).then((x) => x.text()); ok(!txt.includes(tagv) && !/"src"|src_ua|"tag"/.test(txt), `live: ${u} shows no tag`); }
  const h = await fetch(B + '/board/hide', { method: 'POST', headers: { ...H, 'x-hit-secret': secret }, body: JSON.stringify({ thread: String(t.thread), reason: 'our own check of the source tag' }) }).then((x) => x.json());
  ok(h.ok, 'live: the test thread is hidden again');
}
console.log(fail ? `\n${fail} FAIL` : '\nall PASS');
process.exit(fail ? 1 : 0);
