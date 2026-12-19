#!/usr/bin/env node
// THE SECOND WITNESS, pinned offline (2026-12-19). dashboard/scanner-chain.js secondRead asks the same few reads at
// ONE block of BNB Chain's own node and of the node that carried the scan, and says: the same, different, or not
// answered. These pins run it against stand-in nodes (fetch replaced), so each of the three outcomes is seen, and a
// witness that could only ever say "the same" would fail pin 2.
//   node scripts/second-witness-regressions.mjs      (self-tests.mjs runs it as it is)
import { registerHooks } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { AR_SECOND } from './lib/private-read-ar.mjs';
registerHooks({
  load(url, ctx, next) { return /\/(dashboard|shared)\/(?:i18n\/)?[^/]+\.js$/.test(url) ? next(url, { ...ctx, format: 'module' }) : next(url, ctx); },
});
const D = (f) => path.resolve(import.meta.dirname, '../dashboard', f);
const C = await import(pathToFileURL(D('scanner-chain.js')).href);
let fails = 0; const is = (name, cond, extra = '') => { console.log((cond ? 'PASS  ' : 'FAIL  ') + name + (extra ? ' — ' + extra : '')); if (!cond) fails++; };

const TOKEN = '0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82', PAIR = '0x0ed7e52944161450477ee417de9cd3a859b14fd0', QUOTE = '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c';
const HEAD = 140200000, word = (n) => '0x' + n.toString(16).padStart(64, '0');
// a stand-in chain: `rule(host, body, nth)` answers for one request; everything asked is kept
const real = globalThis.fetch;
function stand(rule) {
  const asked = [], count = {};
  globalThis.fetch = async (url, init) => {
    const host = new URL(url).hostname, body = JSON.parse(init.body); count[host] = (count[host] || 0) + 1; asked.push({ host, body });
    const out = rule(host, body, count[host]);
    if (out === 'down') throw new TypeError('fetch failed');
    return { ok: true, status: 200, json: async () => out };
  };
  return asked;
}
const isOwn = (h) => /bnbchain\.org$/.test(h);
const head = { jsonrpc: '2.0', id: 1, result: '0x' + HEAD.toString(16) };
const answers = (body, tweak = () => null) => body.map((c) => ({ jsonrpc: '2.0', id: c.id, result: tweak(c) || word(c.id + 7) }));
const honest = (host, body) => (Array.isArray(body) ? answers(body) : head);

const v2 = C.witnessCalls({ token: TOKEN, pool: { kind: 'v2', pair: PAIR } });
const v3 = C.witnessCalls({ token: TOKEN, pool: { kind: 'v3', pair: PAIR, quote: QUOTE } });
const inf = C.witnessCalls({ token: TOKEN, pool: { kind: 'inf', pair: '0x' + 'ab'.repeat(32) } });
is('1 what is asked twice: supply, the BNB price pool, and the pool by its kind (V2 3 reads, V3 5, Infinity 2, no pool 2)',
  v2.length === 3 && v3.length === 5 && inf.length === 2 && C.witnessCalls({ token: TOKEN, pool: null }).length === 2 && v2.map((x) => x[0]).join() === 'supply,bnb,pool',
  [v2.length, v3.length, inf.length].join(' '));

{ const asked = stand(honest), w = await C.secondRead(v2);
  const batches = asked.filter((a) => Array.isArray(a.body)), blocks = new Set(batches.flatMap((a) => a.body.map((c) => c.params[1])));
  is('2a two honest nodes: "the same", with the block and both hosts named', w.ok === true && w.same === true && w.block === HEAD - C.WITNESS_BACK && isOwn(w.own) && !isOwn(w.other) && w.reads === 3, JSON.stringify(w));
  is('2b both are asked the SAME block, the own node\'s head less WITNESS_BACK, never "latest"', blocks.size === 1 && [...blocks][0] === '0x' + (HEAD - C.WITNESS_BACK).toString(16), [...blocks].join());
  is('2c the head is asked of BNB Chain\'s own node only, and the node that is compared is not one of its own', asked.filter((a) => !Array.isArray(a.body)).every((a) => isOwn(a.host)) && batches.some((a) => isOwn(a.host)) && batches.some((a) => !isOwn(a.host) && !/binance\.org$/.test(a.host)));
  is('2d the reads sent are the same on both sides, word for word', JSON.stringify(batches[0].body) === JSON.stringify(batches[1].body)); }

{ stand((host, body) => (Array.isArray(body) ? answers(body, (c) => (!isOwn(host) && c.id === 2 ? word(999) : null)) : head));
  const w = await C.secondRead(v2);
  is('3 one node tells another pool state at that block: "different", and it names the pool', w.ok === true && w.same === false && w.differ.join() === 'pool', JSON.stringify(w)); }

{ stand((host, body) => (Array.isArray(body) ? answers(body, (c) => (isOwn(host) && c.id === 0 ? word(7).toUpperCase().replace('0X', '0x') : null)) : head));
  const w = await C.secondRead(v2);
  is('3b the same word in other letter case is the same answer', w.ok === true && w.same === true, JSON.stringify(w)); }

{ const asked = stand((host, body, nth) => (host === 'bsc-dataseed.bnbchain.org' && nth === 1 ? 'down' : honest(host, body)));
  const w = await C.secondRead(v2);
  is('4a one canceled read does not send the witness to the next node: the same node is asked once more', w.ok === true && w.own === 'bsc-dataseed.bnbchain.org' && !asked.some((a) => a.host === 'bsc-dataseed1.bnbchain.org'), JSON.stringify(w)); }

{ stand((host, body) => (isOwn(host) ? 'down' : honest(host, body)));
  const w = await C.secondRead(v2);
  is('4 BNB Chain\'s nodes do not answer: "not answered", never "the same"', w.ok === false && w.same === undefined, JSON.stringify(w)); }

{ const asked = stand((host, body) => (host === 'bsc-dataseed.bnbchain.org' ? (Array.isArray(body) ? [{ jsonrpc: '2.0', id: 0, error: { code: -32005, message: 'method eth_call in batch triggered rate limit' } }] : head) : honest(host, body)));
  const w = await C.secondRead(v2);
  is('5 the first own node throttles its batch: the next own node is the witness', w.ok === true && w.same === true && w.own === 'bsc-dataseed1.bnbchain.org', JSON.stringify(w) + ' · asked ' + [...new Set(asked.map((a) => a.host))].join(' ')); }

{ stand((host, body, nth) => (!isOwn(host) && nth === 1 ? body.map((c) => ({ jsonrpc: '2.0', id: c.id, error: { code: -32000, message: 'header not found' } })) : honest(host, body)));
  const w = await C.secondRead(v2);
  is('6 the scan\'s node does not hold the block yet: asked once more, then compared', w.ok === true && w.same === true, JSON.stringify(w)); }

{ stand((host, body) => (!isOwn(host) ? body.map((c) => ({ jsonrpc: '2.0', id: c.id, error: { code: -32000, message: 'header not found' } })) : honest(host, body)));
  const w = await C.secondRead(v2);
  is('7 the scan\'s node never answers at that block: "not answered", with the block that was asked', w.ok === false && w.block === HEAD - C.WITNESS_BACK, JSON.stringify(w)); }

{ stand((host, body) => (Array.isArray(body) ? answers(body).slice(0, isOwn(host) ? 2 : 3) : head));
  const w = await C.secondRead(v2);
  is('8 half an answer is no answer', w.ok === false, JSON.stringify(w)); }

// THE SAME WITNESS FOR AN AGENT (secondReadOf): a scan's answer in, three words out, never an exception
{ const answer = { address: TOKEN, pool: { kind: 'v2', address: PAIR } };
  stand(honest); const same = await C.secondReadOf(answer);
  stand((host, body) => (Array.isArray(body) ? answers(body, (c) => (!isOwn(host) && c.id === 0 ? word(5) : null)) : head)); const differ = await C.secondReadOf(answer);
  stand(() => 'down'); const unread = await C.secondReadOf(answer);
  stand(honest); const noPool = await C.secondReadOf({ address: TOKEN, quotable: false }), broken = await C.secondReadOf(null);
  is('8a for an agent the answer carries the state, the block and both nodes: same', same.state === 'same' && same.block === HEAD - C.WITNESS_BACK && same.reads === 3 && isOwn(same.bnbChainNode) && !isOwn(same.scanNode) && /ONE block/.test(same.what), JSON.stringify(same).slice(0, 150));
  is('8b … differ names what did not match', differ.state === 'differ' && differ.differ.join() === 'supply', JSON.stringify(differ).slice(0, 150));
  is('8c … unread when nobody answers, and an answer without a pool is still witnessed on its supply', unread.state === 'unread' && noPool.state === 'same' && noPool.reads === 2, unread.state + ' / ' + noPool.state + ' ' + noPool.reads);
  is('8d a witness that cannot be asked never breaks the scan: unread, no exception', broken.state === 'unread'); }
globalThis.fetch = real;
{ const S = (f) => fs.readFileSync(path.resolve(import.meta.dirname, '../skills/bsc-pool-depth', f), 'utf8');
  const cli = S('scripts/scan.mjs'), doc = S('SKILL.md'), copy = S('scripts/scanner-chain.mjs');
  is('8e the skill\'s scan adds secondRead to its answer, can leave it out, and its copy of the chain layer carries the witness', /answer\.secondRead = await secondReadOf\(answer\)/.test(cli) && cli.includes('--no-second-read') && copy.includes('export async function secondReadOf'));
  is('8f SKILL.md says what secondRead is and names its three states', /`secondRead`/.test(doc) && ['`same`', '`differ`', '`unread`', '--no-second-read'].every((w) => doc.includes(w))); }

// the page, the policy, the dictionary
const page = fs.readFileSync(D('scanner.js'), 'utf8'), priv = fs.readFileSync(D('scanner-private.js'), 'utf8'), headers = fs.readFileSync(D('_headers'), 'utf8');
is('9 the page starts the witness after the result is drawn and does not wait for it', /custody,activity,age,flow\}\);\s*secondWitness\(token,pool\);/.test(page) && !/await secondWitness/.test(page));
is('10 a result replaced by the next scan gets no line (the run number and the element are both checked)', /my!==witnessRun\|\|!box\.isConnected/.test(page));
const hosts = C.BNB_RPCS.map((u) => new URL(u).hostname), cspLines = headers.split('\n').filter((l) => l.includes('connect-src') && l.includes('bsc.publicnode.com'));
is('11 every policy line that lets the page reach an RPC node lets it reach BNB Chain\'s own nodes', cspLines.length >= 3 && cspLines.every((l) => hosts.every((h) => l.includes('https://' + h + ' '))), cspLines.length + ' lines');
is('12 private read does not open BNB Chain\'s node at connect (a connection opened then was canceled at the scan\'s end)', !/WARM_RPC = \[[^\]]*bnbchain/.test(priv));
const dict = JSON.parse(fs.readFileSync(D('i18n/ar.json'), 'utf8')).t;
is('13 every sentence of the line is in the page and in the Arabic dictionary', Object.keys(AR_SECOND).every((k) => page.includes(k) && dict[k] === AR_SECOND[k]), Object.keys(AR_SECOND).filter((k) => !page.includes(k) || dict[k] !== AR_SECOND[k]).join(' | '));

console.log(`\nsecond-witness-regressions: ${fails ? fails + ' FAIL' : 'all PASS'}`);
process.exit(fails ? 1 : 0);
