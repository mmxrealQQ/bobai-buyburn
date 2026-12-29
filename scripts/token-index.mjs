#!/usr/bin/env node
// THE TOKENS WHOSE SCAN GETS A PAGE OF ITS OWN (2026-12-26, the scanner's search door; shared/token-index.js).
//
// Where the list comes from: the chain, nothing else. PancakeSwap's V2 factory numbers every pair it ever made
// (allPairsLength, allPairs(i)), so the newest pairs are plain reads: no log search, which the free nodes refuse
// without an address. About 18,000 pairs are made a day (26.12.), so the reads go through Multicall3, 400 in one call:
// one by one the free nodes answered 1,500 pairs in eight minutes. A pair with BNB or a dollar stable on one side and 10,000 dollars or more of it is a token
// somebody is trading now. Each of those, and every token already kept, is measured with the same preflight the API
// answers with (dashboard/preflight.js, imported, at a 100 dollar size), and the records that pass the rule of
// shared/token-index.js are written to dashboard/api-token-index.json, the file the page and the sitemap read.
//
//   node scripts/token-index.mjs                 read and measure, write NOTHING, say what would be written
//   node scripts/token-index.mjs --write         the same, then write the two files
//   node scripts/token-index.mjs --pairs=30000   how many of the newest pairs to read (default 60000, about three days)
//   node scripts/token-index.mjs --only=0x..,0x..  measure these tokens only (with the kept ones), no pair read
//   node scripts/token-index.mjs --refile        no read at all: the published file run through the rule as it stands
//                                                now (after the rule changed), written back with --write
//
// Any other argument stops the run before a single read (4.11.: an unknown flag once ran the real thing).
// Kept between runs: data/token-index/state.json (which tokens were found, when, on which pair).
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import { encodeFunctionData, decodeFunctionResult } from 'viem';

const ROOT = path.resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const bad = args.filter((a) => !/^(--write|--refile|--pairs=\d{1,5}|--only=0x[0-9a-fA-F]{40}(,0x[0-9a-fA-F]{40})*)$/.test(a));
if (bad.length) { console.error(`token-index: unknown argument ${bad.join(' ')}. Nothing was read. See the head of this file.`); process.exit(2); }
const WRITE = args.includes('--write');
const PAIRS = Number((args.find((a) => a.startsWith('--pairs=')) || '--pairs=60000').slice(8));
const ONLY = (args.find((a) => a.startsWith('--only=')) || '').slice(7).toLowerCase().split(',').filter(Boolean);

registerHooks({ load(url, ctx, next) { return /\/(dashboard|shared)\/(?:i18n\/)?[^/]+\.js(\?.*)?$/.test(url) ? next(url, { ...ctx, format: 'module' }) : next(url, ctx); } });
const mod = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);
const { preflight } = await mod('dashboard/preflight.js');
const { tokenRecord, doorRefusal, tokenIndexFile, DOOR_MIN_HARD_USD, DOOR_SIZE_USD, isTokenAddress, measureOrder, carryOver } = await mod('shared/token-index.js');

const OUT = path.join(ROOT, 'dashboard', 'api-token-index.json');
const STATE = path.join(ROOT, 'data', 'token-index', 'state.json');
const MAX_MEASURED = 150;     // a run measures this many tokens at most: the newest finds first, then the kept ones
const DROP_AFTER_DAYS = 7;    // a token that was no good page for a week is forgotten

const FACTORY = '0xca143ce32fe78f1f7019d7d551a6402fc5350c73';
const FEED_BNB_USD = '0x0567f2323251f0aab15c8dfb1967e4e8a7d42aee';   // Chainlink BNB/USD, 8 decimals
const QUOTE = new Map([
  ['0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c', 'BNB'], ['0x55d398326f99059ff775485246999027b3197955', 'USDT'],
  ['0x8d0d000ee44948fc98c9b98a4fa4921476f08b0d', 'USD1'], ['0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d', 'USDC'],
  ['0xe9e7cea3dedca5984780bafc599bd69add087d56', 'BUSD'],
]);
// always measured: our own token and the one every example of ours uses
const ALWAYS = ['0x245c386dcfed896f5c346107596141e5edcbffff', '0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82'];

const HOSTS = ['https://bsc-rpc.publicnode.com', 'https://bsc.publicnode.com', 'https://bsc-dataseed.bnbchain.org', 'https://bsc-dataseed1.bnbchain.org'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let host = 0;
async function batch(calls) {
  let last = null;
  for (let k = 0; k < 8; k++) {
    const h = HOSTS[host % HOSTS.length];
    try {
      const r = await fetch(h, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(calls.map((c, i) => ({ jsonrpc: '2.0', id: i, method: 'eth_call', params: [c, 'latest'] }))), signal: AbortSignal.timeout(20000) });
      const j = await r.json();
      if (!Array.isArray(j) || j.length !== calls.length) throw new Error(JSON.stringify(j).slice(0, 120));
      j.sort((x, y) => x.id - y.id);
      const e = j.find((x) => x.error || typeof x.result !== 'string'); if (e) throw new Error(JSON.stringify(e.error || e).slice(0, 120));
      return j.map((x) => x.result);
    } catch (e) { last = e; host++; await sleep(600 + 400 * k); }
  }
  throw new Error(`no node answered a batch of ${calls.length}: ${last?.message}`);
}
const MULTICALL3 = '0xca11bde05977b3631167028862be2a173976ca11';
const AGG3 = [{ type: 'function', name: 'aggregate3', stateMutability: 'payable', inputs: [{ name: 'calls', type: 'tuple[]', components: [{ name: 'target', type: 'address' }, { name: 'allowFailure', type: 'bool' }, { name: 'callData', type: 'bytes' }] }], outputs: [{ name: 'returnData', type: 'tuple[]', components: [{ name: 'success', type: 'bool' }, { name: 'returnData', type: 'bytes' }] }] }];
// many reads in one call; a read that failed comes back as null (a pair that is no pair answers nothing)
async function all(calls, size = 400) {
  const out = [];
  for (let i = 0; i < calls.length; i += size) {
    const part = calls.slice(i, i + size);
    const [hex] = await batch([{ to: MULTICALL3, data: encodeFunctionData({ abi: AGG3, functionName: 'aggregate3', args: [part.map((c) => ({ target: c.to, allowFailure: true, callData: c.data }))] }) }]);
    const res = decodeFunctionResult({ abi: AGG3, functionName: 'aggregate3', data: hex });
    if (res.length !== part.length) throw new Error(`multicall answered ${res.length} of ${part.length}`);
    out.push(...res.map((x) => (x.success && x.returnData.length > 2 ? x.returnData : null)));
    if (i && (i / size) % 25 === 0) console.log(`  … ${i.toLocaleString('en-US')} of ${calls.length.toLocaleString('en-US')} reads`);
    await sleep(200);
  }
  return out;
}
const pad = (n) => n.toString(16).padStart(64, '0');
const addr = (h) => '0x' + h.slice(-40).toLowerCase();

const now = Date.now(), nowIso = new Date(now).toISOString();

// ---- the rule changed, the list did not: the file through the rule again, nothing measured ----
if (args.includes('--refile')) {
  const old = JSON.parse(fs.readFileSync(OUT, 'utf8'));
  const file = tokenIndexFile(old.tokens, old.measured_at, now);
  // what the measuring run left out stays counted; what the rule now refuses is added to it
  file.read = old.read; file.left_out = { ...old.left_out };
  for (const t of old.tokens) { const why = doorRefusal(t, now); if (why) file.left_out[why] = (file.left_out[why] || 0) + 1; }
  console.log(`${old.count} pages in the file, ${file.count} by the rule as it stands. Now left out: ${old.tokens.filter((t) => doorRefusal(t, now)).map((t) => `${JSON.stringify(t.s)} (${doorRefusal(t, now)})`).join(', ') || 'none'}. First: ${file.tokens[0]?.s}`);
  if (!WRITE) console.log('Nothing written (no --write).');
  else if (!file.count) { console.error('REFUSED: the rule would leave no page. Nothing written.'); process.exitCode = 1; }
  else { fs.writeFileSync(OUT, JSON.stringify(file, null, 1) + '\n'); console.log(`written: ${path.relative(ROOT, OUT)}`); }
  process.exit(process.exitCode || 0);
}
const state = (() => { try { return JSON.parse(fs.readFileSync(STATE, 'utf8')); } catch { return { tokens: {} }; } })();
if (!state.tokens || typeof state.tokens !== 'object') state.tokens = {};

// ---- 1. the newest pairs with real money on the hard side ----
const found = [];
if (ONLY.length) { for (const a of ONLY) found.push({ token: a, pair: null, quote: null, usd: null }); }
else {
  const [lenHex, feedHex] = await batch([{ to: FACTORY, data: '0x574f2ba3' }, { to: FEED_BNB_USD, data: '0x50d25bcd' }]);
  const len = Number(BigInt(lenHex)), bnbUsd = Number(BigInt(feedHex)) / 1e8;
  if (!(len > 1e6) || !(bnbUsd > 10 && bnbUsd < 1e5)) throw new Error(`the factory or the price feed answered oddly: ${len} pairs, BNB ${bnbUsd}`);
  const idx = []; for (let i = len - 1; i >= Math.max(0, len - PAIRS); i--) idx.push(i);
  console.log(`${len.toLocaleString('en-US')} pairs at the factory, BNB $${bnbUsd.toFixed(2)}; reading the newest ${idx.length} …`);
  const pairHex = await all(idx.map((i) => ({ to: FACTORY, data: '0x1e3dd18b' + pad(i) })));
  if (pairHex.some((h) => !h)) throw new Error('the factory did not name every pair asked for');
  const pairs = pairHex.map(addr);
  const raw = await all(pairs.flatMap((p) => [{ to: p, data: '0x0dfe1681' }, { to: p, data: '0xd21220a7' }, { to: p, data: '0x0902f1ac' }]), 450);
  let quoted = 0;
  for (let i = 0; i < pairs.length; i++) {
    if (!raw[3 * i] || !raw[3 * i + 1] || !raw[3 * i + 2]) continue;
    const t0 = addr(raw[3 * i]), t1 = addr(raw[3 * i + 1]), res = raw[3 * i + 2];
    const q0 = QUOTE.get(t0), q1 = QUOTE.get(t1);
    if (!q0 === !q1 || res.length < 130) continue;      // neither side or both sides a quote: not a token against hard money
    quoted++;
    const hard = Number(BigInt('0x' + (q0 ? res.slice(2, 66) : res.slice(66, 130)))) / 1e18, q = q0 || q1;
    const usd = hard * (q === 'BNB' ? bnbUsd : 1);
    if (usd >= DOOR_MIN_HARD_USD) found.push({ token: q0 ? t1 : t0, pair: pairs[i], quote: q, usd: Math.round(usd), index: idx[i] });
  }
  console.log(`${quoted} of them pair a token with BNB or a dollar stable; ${found.length} hold $${DOOR_MIN_HARD_USD.toLocaleString('en-US')} or more of it.`);
}
for (const f of found) if (!state.tokens[f.token]) state.tokens[f.token] = { first_seen: nowIso, pair: f.pair, quote: f.quote };
for (const a of ALWAYS) if (!state.tokens[a]) state.tokens[a] = { first_seen: nowIso, pair: null, quote: null, always: true };

// ---- 2. measure: our own two, the standing pages, the finds of this run, then the rest ----
// THE STANDING PAGES COME BEFORE THE NEW FINDS (2026-12-29). The order was "this run's finds, the two we always
// measure, then the state in the order it was filled", cut at MAX_MEASURED: past 150 known tokens the ones cut were
// the tail, which is where the pages of the day before stand, and a day with 149 finds would have cut $BOBAI's own
// page. A page that was announced yesterday is measured again before a pool nobody has seen yet.
const keptBefore = Object.entries(state.tokens).filter(([, st]) => st.last === 'kept').map(([a]) => a);
const order = measureOrder(ALWAYS, keptBefore, found.map((f) => f.token), Object.keys(state.tokens), MAX_MEASURED);
const records = [];
let n = 0;
for (const a of order) {
  n++;
  let line;
  try {
    let p = await preflight(a, { usd: DOOR_SIZE_USD }, {});
    // A SELL TEST THAT DID NOT RUN IS ASKED AGAIN (26.12.: on one run Cake and BOBAI came back "sell not tested" and
    // were fine a minute later: the free nodes had refused the simulation). Twice more, with a pause; a test that RAN
    // and failed is an answer and is not asked again.
    for (let k = 0; k < 2 && p?.kind === 'pool' && p.exit?.sellable == null; k++) { await sleep(4000); p = await preflight(a, { usd: DOOR_SIZE_USD }, {}).catch(() => p); }
    const rec = tokenRecord(p), why = doorRefusal(rec, now);
    if (rec) records.push(rec);
    const st = state.tokens[a];
    if (!why) st.last_good = nowIso;
    st.last = why || 'kept';
    line = `${why ? 'left ' : 'KEPT '} ${a} ${rec ? `${JSON.stringify(rec.s)} hard $${rec.hard == null ? '?' : Math.round(rec.hard).toLocaleString('en-US')} gate ${rec.gate}` : `kind ${p?.kind}`}${why ? ` (${why})` : ''}`;
  } catch (e) {
    state.tokens[a].last = 'not read: ' + String(e.headline || e.message).slice(0, 100);
    line = `left  ${a} not read: ${String(e.headline || e.message).slice(0, 100)}`;
  }
  console.log(`${String(n).padStart(3)}/${order.length} ${line}`);
  await sleep(700);
}

// ---- 3. forget what was no good page for a week; write ----
for (const [a, st] of Object.entries(state.tokens)) {
  if (st.always) continue;
  const since = Date.parse(st.last_good || st.first_seen);
  if (now - since > DROP_AFTER_DAYS * 86400e3) delete state.tokens[a];
}
state.updated = nowIso;
// A PAGE THAT WAS NOT MEASURED THIS RUN STAYS UNTIL ITS RECORD IS THREE DAYS OLD (2026-12-29). The file was built from
// this run's records alone: a token the run did not reach, a node that refused the read, a test sell that did not
// run, and a page announced the day before was gone without having failed anything (24 of 133 on 29.12. were left out
// as "the test sell did not run or did not go through"). The record of the last file is carried when this run has no
// answer for the token; an answer that refuses the page still removes it, and the rule ages the old record out.
const before = (() => { try { return JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch { return null; } })();
const merged = carryOver(records, before?.tokens, now);
if (merged.carried.length) console.log(`carried from the last file, not answered in this run: ${merged.carried.length} (${merged.carried.join(', ')})`);
const file = tokenIndexFile(merged.records, nowIso, now);
console.log(`\n${file.count} of ${file.read} measured tokens are a page a search engine may keep. Left out: ${JSON.stringify(file.left_out)}`);
if (!WRITE) { console.log('Nothing written (no --write).'); process.exitCode = 0; }
else {
  // a run that measured nothing must not empty a list that had pages (a node outage is not "no tokens")
  const had = before?.count || 0;
  if (file.count === 0 && had > 0) { console.error(`REFUSED: this run kept 0 tokens and the published file has ${had}. Nothing written.`); process.exitCode = 1; }
  else {
    fs.mkdirSync(path.dirname(STATE), { recursive: true });
    fs.writeFileSync(STATE, JSON.stringify(state, null, 1) + '\n');
    fs.writeFileSync(OUT, JSON.stringify(file, null, 1) + '\n');
    console.log(`written: ${path.relative(ROOT, OUT)} (${(fs.statSync(OUT).size / 1024).toFixed(1)} KB), ${path.relative(ROOT, STATE)}`);
  }
}
