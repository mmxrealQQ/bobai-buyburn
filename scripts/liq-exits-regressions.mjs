// Pins for worker-agent/liq-exits.js (where liquidity is leaving on BSC, 2026-12-05). Offline, no argument.
import { tokenExits, decodeString, decodeBurn, valueOf, v3OtherInQuote, rankExits, publicView, sizeOf, V2_BURN, V3_BURN, V2_MINT, V3_MINT } from '../worker-agent/liq-exits.js';

let pass = 0, fail = 0;
const ok = (c, what) => { if (c) pass++; else { fail++; console.log('FAIL', what); } };
const w = (n) => BigInt(n).toString(16).padStart(64, '0');
const T = (a) => '0x' + '0'.repeat(24) + a.slice(2);
const POOL = '0x' + 'ab'.repeat(20), TO = '0x' + 'cd'.repeat(20);
const E = 10n ** 18n;

// 1-5 decoding: the four events, and a look-alike with the wrong number of topics is not believed
const b2 = decodeBurn({ address: POOL.toUpperCase().replace('0X', '0x'), topics: [V2_BURN, T(TO), T(TO)], data: '0x' + w(5n * E) + w(7n * E), blockNumber: '0x10', transactionHash: '0x1' });
ok(b2 && !b2.add && b2.v === 2 && b2.a0 === 5n * E && b2.a1 === 7n * E && b2.to === TO && b2.pool === POOL && b2.block === 16, 'V2 Burn decoded (amounts, recipient, pool lower-case)');
const b3 = decodeBurn({ address: POOL, topics: [V3_BURN, T(TO), w(1), w(2)], data: '0x' + w(99) + w(3n * E) + w(4n * E), blockNumber: '0x1', transactionHash: '0x2' });
ok(b3 && !b3.add && b3.v === 3 && b3.a0 === 3n * E && b3.a1 === 4n * E, 'V3 Burn decoded from words 1 and 2 (word 0 is the liquidity)');
const m2 = decodeBurn({ address: POOL, topics: [V2_MINT, T(TO)], data: '0x' + w(1n * E) + w(2n * E), blockNumber: '0x1', transactionHash: '0x3' });
ok(m2 && m2.add && m2.v === 2 && m2.a0 === E && m2.a1 === 2n * E, 'V2 Mint decoded as an add');
const m3 = decodeBurn({ address: POOL, topics: [V3_MINT, T(TO), w(1), w(2)], data: '0x' + w(7) + w(99) + w(6n * E) + w(8n * E), blockNumber: '0x1', transactionHash: '0x4' });
ok(m3 && m3.add && m3.v === 3 && m3.a0 === 6n * E && m3.a1 === 8n * E, 'V3 Mint decoded from words 2 and 3 (sender, liquidity first)');
ok(decodeBurn({ address: POOL, topics: [V2_BURN, T(TO)], data: '0x' + w(1) + w(1), blockNumber: '0x1' }) === null, 'a Burn with the wrong topic count is ignored');

// 6-8 value: V2 = 2 x quote side; V3 token side at the pool price, never more than the quote side
ok(Math.abs(valueOf({ a0: 2n * E, a1: 999n * E }, { v: 2, qi: 0, dec: 18 }, 500) - 2000) < 1e-6, 'V2: 2 WBNB at $500 = $2,000 whatever the token side');
ok(Math.abs(valueOf({ a0: 100n * E, a1: 10n * E }, { v: 3, qi: 1, dec: 18 }, 1, 0.5) - 20) < 1e-6, 'V3: 10 USDT + 100 tokens at $0.5 ($50) counts the token side as $10 -> $20');
ok(Math.abs(valueOf({ a0: 10n * E, a1: 10n * E }, { v: 3, qi: 1, dec: 18 }, 1, 0.5) - 15) < 1e-6, 'V3: 10 USDT + 10 tokens at $0.5 = $15 (under the cap, at the pool price)');
ok(Math.abs(valueOf({ a0: 1000000n * E, a1: 5n * E }, { v: 3, qi: 1, dec: 18 }, 1, 1e6) - 10) < 1e-6, 'V3: a fake pool price (1M tokens at $1M) counts no more than its 5 USDT again ($10)');

// 9-10 the pool price from sqrtPriceX96, both orientations
const sq = (p) => BigInt(Math.round(Math.sqrt(p) * 2 ** 96)); // p = raw token1 per raw token0
ok(Math.abs(v3OtherInQuote(sq(600), 1, 18, 18) - 600) < 1e-6, 'quote is token1: 1 token0 = 600 quote');
ok(Math.abs(v3OtherInQuote(sq(1 / 600), 0, 18, 18) - 600) < 1e-6, 'quote is token0: 1 token1 = 600 quote');

// 11-14 ranking: net outflow, window, minimum, share
const now = 1000 * 3600;
const pools = {
  a: { hours: { 999: [10000, 2, 9000], 1000: [0, 0, 0] }, nowUsd: 1000 },  // a market maker: out 10k, in 9k -> net 1k
  b: { hours: { 1000: [8000, 1, 0] }, nowUsd: 0 },                        // pulled to zero
  c: { hours: { 970: [50000, 1, 0], 1000: [6000, 1, 0] }, nowUsd: 6000 }, // the big one is older than 24 h
};
const r = rankExits(pools, now, { minUsd: 5000 });
ok(r.length === 2 && r[0].pool === 'b' && r[1].pool === 'c', 'ranked by net outflow; the market maker (net $1k) is under the minimum');
ok(r[1].usd === 6000, 'an hour older than the window is not counted');
ok(r[0].share === 1 && r[1].share === 0.5, 'share = net / (net + now)');
ok(rankExits(pools, now, { minUsd: 500 }).some((x) => x.pool === 'a' && x.usd === 1000), 'with a lower minimum the market maker shows its net, not its gross');

// 15-16 the public view
const v = publicView({ pools: { b: { ...pools.b, dex: 'PancakeSwap V2', tok: '0x1', sym: 'RUG', q: '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c', big: { usd: 8000, tx: '0x9', to: TO, block: 5 } } }, coveredFrom: now - 6 * 3600, cursorTs: now - 60, at: 'x' }, { nowSec: now });
ok(v.pools.length === 1 && v.pools[0].net_out_usd === 8000 && v.pools[0].quote === 'WBNB' && v.pools[0].share_removed === 100 && v.pools[0].largest.to === TO, 'public row: net, quote name, share in %, largest removal');
ok(v.hours_covered === 6, 'hours_covered says how much of the window is read yet');
ok(Math.abs(sizeOf(10, 1e9, 1, 2) - 40) < 1e-9, 'pool size: the token side counts at most as much as the quote side');

// 19-20 symbols: an ABI string in Chinese is kept (first live run: four.meme symbols came back empty), bytes32 too
{
  const b = new TextEncoder().encode('狗狗币');
  const hex = '0x' + w(32) + w(b.length) + [...b].map((x) => x.toString(16).padStart(2, '0')).join('').padEnd(64, '0');
  ok(decodeString(hex) === '狗狗币', 'a Chinese symbol is decoded, not emptied');
  ok(decodeString('0x' + Buffer.from('MKR').toString('hex').padEnd(64, '0')) === 'MKR', 'a bytes32 symbol is decoded without its zero padding');
}

// 21-22 one token (for the preflight): its pools only, any size, the market maker's net too
{
  const st = { coveredFrom: now - 24 * 3600, cursorTs: now - 300, pools: { p1: { tok: '0xt', dex: 'PancakeSwap V2', q: '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c', hours: { 1000: [3000, 1, 0] }, nowUsd: 1000 }, p2: { tok: '0xt', dex: 'PancakeSwap V3', hours: { 1000: [500, 1, 400] } }, p3: { tok: '0xother', hours: { 1000: [9e6, 1, 0] } } } };
  const t = tokenExits(st, '0xT', { nowSec: now });
  ok(t.pools.length === 2 && t.pools[0].pool === 'p1' && t.pools[0].net_out_usd === 3000 && t.pools[0].share_removed === 75 && t.pools[0].quote === 'WBNB', 'token view: only its pools, largest net first, share from the size read');
  ok(t.pools[1].net_out_usd === 100 && t.pools[1].pool_now_usd === null && t.net_out_usd === 3100 && t.hours_covered === 24, 'token view: a small pool is kept (any size), unsized is null, the total sums the nets');
}

// THE META CACHE NEVER DROPS A POOL THE WINDOW FOLLOWS (2026-12-14): the cap cut the oldest entries, a leader among
// them; the tick read m[6] of undefined and threw for three hours (list stood at 08:15 UTC, health alarm at 11:30).
{
  const { pruneMeta } = await import('../worker-agent/liq-exits.js');
  ok(typeof pruneMeta === 'function', 'pruneMeta is there');
  if (typeof pruneMeta === 'function') {
    const meta = { old1: ['d'], leader: ['d'], old2: 'x', mid: ['d'], new1: ['d'], new2: ['d'] };
    pruneMeta(meta, { leader: { hours: {} } }, 3);
    ok(Object.keys(meta).join() === 'leader,new1,new2', 'over the cap the oldest go first, but a followed pool keeps its entry (' + Object.keys(meta).join() + ')');
    const small = { a: ['d'], b: ['d'] };
    ok(Object.keys(pruneMeta(small, {}, 3)).length === 2, 'under the cap nothing is dropped');
    const all = { a: ['d'], b: ['d'], c: ['d'] };
    ok(Object.keys(pruneMeta(all, { a: 1, b: 1, c: 1 }, 1)).length === 3, 'when every entry is followed the cache stays over the cap rather than lose one');
  }
  const src = (await import('node:fs')).readFileSync(new URL('../worker-agent/liq-exits.js', import.meta.url), 'utf8');
  ok(/await learnPools\(url, lead\.filter\(\(p\) => !Array\.isArray\(meta\[p\]\)\), meta\);/.test(src), 'a leader without meta is learned again before it is sized');
  ok(/if \(q == null \|\| !Array\.isArray\(m\)\) return;/.test(src) && !/m = meta\[p\]; return \[/.test(src), 'and a pool that cannot be learned is left unsized, never read as an array');
}

// THE NODE STOOD STILL AND THE LIST SAID "24 HOURS COVERED, NO POOLS" (2026-12-20). NodeReal's month was used up on
// 19.12. 02:30 UTC; every tick after it ended in "skipped: no head", the answer kept saying 24 hours covered with an
// empty list, and the health point stayed green for 30 hours.
{
  const L = await import('../worker-agent/liq-exits.js');
  const { lxVerdict } = await import('./lib/health-checks.mjs');
  const fn = (x) => typeof x === 'function';
  ok(fn(L.coverOf) && fn(L.wholeAnswer) && fn(L.readRange) && fn(L.rpcBatch) && fn(L.logNodes) && fn(L.callNodes) && fn(lxVerdict), 'the cover, the whole-answer rule, the node lists and the verdict are there');
  const H = 3600, pool = { dex: 'PancakeSwap V2', tok: '0x1', q: '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c', hours: { [Math.floor(now / H)]: [9000, 1, 0] } };
  // a) read 30 hours ago: nothing of the window is covered, and the answer says so in words
  const old = publicView({ pools: {}, coveredFrom: now - 54 * H, cursorTs: now - 30 * H, at: new Date((now - 30 * H) * 1000).toISOString() }, { nowSec: now });
  ok(old.hours_covered === 0 && old.stale === true && old.behind_minutes === 1800 && /last read 30 hours ago/.test(old.stale_note || '') && /does not mean/.test(old.stale_note || ''), 'read 30 h ago: 0 hours covered, stale, and the note says an empty list means nothing (' + old.hours_covered + ' h, stale ' + old.stale + ')');
  // b) the same state as the live one of that day, which has no cursorTs yet: the time of the last tick counts
  const legacy = publicView({ pools: {}, coveredFrom: now - 54 * H, at: new Date((now - 30 * H) * 1000).toISOString() }, { nowSec: now });
  ok(legacy.hours_covered === 0 && legacy.stale === true, 'a state written before cursorTs is judged by its last tick');
  // c) read a few minutes ago: the whole window, no stale word
  const fresh = publicView({ pools: { p: pool }, coveredFrom: now - 24 * H, cursorTs: now - 400, at: 'x' }, { nowSec: now });
  ok(fresh.hours_covered === 24 && fresh.stale === undefined && fresh.stale_note === undefined && fresh.behind_minutes === 7 && fresh.pools.length === 1, 'read 7 minutes ago: 24 hours, not stale');
  // d) catching up: the window is read from its start to five hours ago
  const catching = publicView({ pools: {}, coveredFrom: now - 24 * H, cursorTs: now - 5 * H, at: 'x' }, { nowSec: now });
  ok(catching.hours_covered === 19 && catching.stale === true, 'catching up: 19 of 24 hours, still stale (' + catching.hours_covered + ')');
  const tk = tokenExits({ pools: {}, coveredFrom: now - 54 * H, cursorTs: now - 30 * H }, '0x' + '1'.repeat(40), { nowSec: now });
  ok(tk.hours_covered === 0 && tk.stale === true, 'the one-token view says the same');

  // e) an answer that cannot be the whole range
  const lg = (b) => ({ blockNumber: '0x' + b.toString(16) });
  ok(L.wholeAnswer([], 1000, 1100) === true && L.wholeAnswer([], 1000, 1299) === false, 'an empty list is an answer for 101 blocks, not for 300');
  ok(L.wholeAnswer([lg(1100), lg(2990)], 1000, 2999) === true && L.wholeAnswer([lg(1100), lg(2400)], 1000, 2999) === false && L.wholeAnswer(null, 1, 2) === false, 'a list that ends 599 blocks before the range does is cut short');

  // f) the readers, with stand-in nodes
  const realFetch = globalThis.fetch;
  const asked = [];
  const nodes = {
    'https://empty.test': () => ({ result: [] }),                                   // 200, an empty list, no error
    'https://refuses.test': () => ({ error: { message: 'request budget exhausted' } }),
    'https://good.test': (q) => { const p = q.params[0], a = parseInt(p.fromBlock, 16), b = parseInt(p.toBlock, 16); return { result: [lg(a), lg(b)] }; },
    'https://small.test': (q) => { const p = q.params[0], a = parseInt(p.fromBlock, 16), b = parseInt(p.toBlock, 16); return b - a + 1 > 1300 ? { error: { message: 'logs count exceeds the limit 50000' } } : { result: [lg(a), lg(b)] }; },
    'https://nobatch.test': (q) => q.map(() => ({ jsonrpc: '2.0', error: { message: 'x' } })),  // 200 with an array that carries no result
    'https://batch.test': (q) => q.map((c) => ({ id: c.id, result: '0x' + (c.id + 1).toString(16) })),
  };
  globalThis.fetch = async (url, init) => { const q = JSON.parse(init.body); asked.push(url); if (url === 'https://down.test') throw new Error('fetch failed'); return { json: async () => nodes[url](q) }; };
  try {
    const via = {};
    const got = await L.readRange(['https://down.test', 'https://empty.test', 'https://refuses.test', 'https://good.test'], 10000, 14999, via);
    ok(got.logs.length === 2 && got.readTo === 14999 && via['good.test'] === 1 && asked.join() === 'https://down.test,https://empty.test,https://refuses.test,https://good.test', 'a node that is down, one that answers empty and one that refuses are passed; the fourth carries the read');
    asked.length = 0;
    const halves = await L.readRange(['https://small.test'], 10000, 14999, {});
    ok(halves.logs.length === 8 && parseInt(halves.logs[0].blockNumber, 16) === 10000 && parseInt(halves.logs[7].blockNumber, 16) === 14999 && halves.readTo === 14999 && asked.length === 6, 'a refused range is read in smaller pieces until the node answers, in order and without a gap (' + halves.logs.length + ' logs, ' + asked.length + ' requests)');
    // a node that names its limit is asked for that size at once, not for every half on the way down
    nodes['https://max500.test'] = (q) => { const p = q.params[0], a = parseInt(p.fromBlock, 16), b = parseInt(p.toBlock, 16); return b - a + 1 > 500 ? { error: { code: -32602, message: 'invalid argument 0: block range exceeds maximum 500' } } : { result: [lg(a), lg(b)] }; };
    asked.length = 0;
    const named = await L.readRange(['https://max500.test'], 10000, 11999, {});
    ok(named.readTo === 11999 && named.logs.length === 8 && asked.length === 5, 'a node that says "maximum 500" gets pieces of 500 from then on (' + asked.length + ' requests for 2,000 blocks)');
    // a busy stretch: more logs in one answer than a function call takes arguments
    nodes['https://busy.test'] = (q) => { const p = q.params[0], a = parseInt(p.fromBlock, 16), b = parseInt(p.toBlock, 16); return { result: Array.from({ length: 200000 }, (_, i) => lg(i < 199999 ? a : b)) }; };
    let many = 0, manyErr = '';
    try { many = (await L.readRange(['https://busy.test'], 10000, 19999, {})).logs.length; } catch (e) { manyErr = e.message; }
    ok(many === 400000, 'two answers of 200,000 logs each are put together without "Maximum call stack size exceeded" (' + (manyErr || many) + ')');
    asked.length = 0;
    const none = await L.readRange(['https://refuses.test'], 10000, 10999, {});
    ok(none.readTo === 9999 && none.logs.length === 0 && /budget exhausted/.test(none.said['refuses.test'] || '') && asked.length === 1, 'a node that says its budget is used up is asked once and left alone: never in halves, nothing taken as empty, and what it said is kept (' + asked.length + ' requests)');
    // WHAT IS READ IS KEPT: the node carries the first half and then limits
    nodes['https://half.test'] = (q) => { const p = q.params[0], a = parseInt(p.fromBlock, 16), b = parseInt(p.toBlock, 16); return b - a + 1 > 2500 ? { error: { message: 'block range exceeds maximum 2500' } } : a > 12499 ? { error: 'too many requests from this address' } : { result: [lg(a), lg(b)] }; };
    asked.length = 0;
    const half = await L.readRange(['https://half.test'], 10000, 14999, {});
    ok(half.readTo === 12499 && half.logs.length === 2 && /too many requests/.test(half.said['half.test'] || '') && asked.length === 3, 'a read that stops half way says how far it came (block ' + half.readTo + '), and keeps those logs');
    asked.length = 0;
    const late = await L.readRange(['https://good.test'], 10000, 14999, {}, { deadline: Date.now() - 1 });
    ok(late.readTo === 9999 && asked.length === 0, 'after the deadline no piece is begun');
    // 'too heavy / rate-limited' is about the size: the same node carries the stretch in smaller pieces
    nodes['https://heavy.test'] = (q) => { const p = q.params[0], a = parseInt(p.fromBlock, 16), b = parseInt(p.toBlock, 16); return b - a + 1 > 1300 ? { error: { code: -32602, message: 'request rejected: too heavy / rate-limited', data: 'this endpoint declined to execute an unusually heavy request' } } : { result: [lg(a), lg(b)] }; };
    asked.length = 0;
    const heavy = await L.readRange(['https://heavy.test'], 10000, 14999, {});
    ok(heavy.readTo === 14999 && heavy.logs.length === 8 && asked.length === 6, 'a node that calls a piece too heavy is asked for smaller ones, not left alone (' + asked.length + ' requests, read to ' + heavy.readTo + ')');
    // the slow node is asked for 500 blocks at most (it needed ten seconds for that many)
    nodes['https://public-bsc.nownodes.io'] = nodes['https://good.test'];
    asked.length = 0;
    const slow = await L.readRange(['https://public-bsc.nownodes.io'], 10000, 10999, {});
    ok(slow.readTo === 10999 && asked.length === 2, 'nownodes is never asked for more than 500 blocks (' + asked.length + ' requests for 1,000)');
    asked.length = 0;
    const calls = Array.from({ length: 61 }, () => ['eth_call', [{}, 'latest']]);
    const r = await L.rpcBatch(['https://down.test', 'https://nobatch.test', 'https://batch.test'], calls);
    ok(r.length === 61 && r[0] === '0x1' && r[60] === '0x3d' && asked.filter((u) => u === 'https://batch.test').length === 2, 'a batch goes to the first node that answers it with results');
    ok((await L.rpcBatch(['https://down.test'], [['eth_blockNumber', []]]))[0] === null, 'a call no node answered is null');
    // a node that limits: "Rate limit exceeded" for part of the sixty is no answer, and it stands last from then on
    nodes['https://limits.test'] = (q) => q.map((c) => (c.id % 2 ? { id: c.id, error: { code: -32005, message: 'Rate limit exceeded.' } } : { id: c.id, result: '0xbad' }));
    nodes['https://reverts.test'] = (q) => q.map((c) => (c.id === 0 ? { id: c.id, result: '0x1' } : { id: c.id, error: { code: 3, message: 'execution reverted' } }));
    asked.length = 0;
    const order = ['https://limits.test', 'https://batch.test'];
    const two = await L.rpcBatch(order, Array.from({ length: 130 }, () => ['eth_call', [{}, 'latest']]));
    ok(two[1] === '0x2' && two[129] === '0x82' && !two.includes('0xbad') && asked.join() === 'https://limits.test,https://batch.test,https://batch.test,https://batch.test' && order[1] === 'https://limits.test', 'a node that limits part of a batch is not believed for the rest of it, and is asked last for the rest of the tick (' + asked.length + ' requests)');
    asked.length = 0;
    const rv = await L.rpcBatch(['https://reverts.test', 'https://batch.test'], [['eth_call', [{}, 'latest']], ['eth_call', [{}, 'latest']]]);
    ok(rv[0] === '0x1' && rv[1] === null && asked.length === 1, 'a call the node says reverted is an answer: null, and no second node is asked');
    ok((await L.rpcBatch(['https://limits.test'], [['a', []], ['b', []]]))[0] === '0xbad', 'when no node answers whole, the most any node gave is kept');

    // g) one whole tick after a standstill of 30 hours: it starts at the window's start, and the answer is honest
    const kv = new Map();
    const env = { AGENT: { get: async (k, t) => { const v = kv.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, put: async (k, v) => { kv.set(k, v); }, delete: async (k) => { kv.delete(k); } } };
    const HEAD = 140000000, nowMs = 1797500000000, per = L.LX.sec_per_block;
    kv.set('lx:state', JSON.stringify({ v: 1, pools: {}, cursor: HEAD - Math.round(30 * H / per), back: HEAD - Math.round(54 * H / per), coveredFrom: 1, at: '2026-12-19T02:30:34.551Z', bnbUsd: 450 }));
    const ranges = [];
    globalThis.fetch = async (url, init) => { const q = JSON.parse(init.body);
      if (Array.isArray(q)) return { json: async () => q.map((c) => ({ id: c.id, result: c.method === 'eth_blockNumber' ? '0x' + HEAD.toString(16) : '0x' + (451n * 10n ** 8n).toString(16).padStart(64, '0') })) };
      const p = q.params[0], a = parseInt(p.fromBlock, 16), b = parseInt(p.toBlock, 16); ranges.push([url, a, b]); return { json: async () => ({ result: [lg(a), lg(b)] }) }; };
    const out = await L.liqExitsTick({ ...env, BSC_RPC_KEYED_URL: 'https://keyed.test/secret' }, { now: nowMs });
    const st = JSON.parse(kv.get('lx:state')), winStart = HEAD - 20 - Math.ceil(24 * H / per);
    ok(out.ranges.length === 6 && out.ranges[0][0] === HEAD - 20 - 2000 && out.ranges[0][1] === HEAD - 20 && st.cursor === HEAD - 20 && st.back === HEAD - 20 - 2000 - L.LX.per_tick && Object.keys(st.pools).length === 0, 'after 30 h without a read the tick reads the newest 2,000 blocks first and then backwards, and what it had counted before is dropped (' + JSON.stringify(out.ranges.slice(0, 2)) + ')');
    ok(ranges.length === 6 && ranges.every((x) => x[0] === 'https://bsc.api.pocket.network') && out.via['bsc.api.pocket.network'] === 6, 'the logs are asked of the free node first; the keyed one is not spent while it answers');
    const view = publicView(st, { nowSec: Math.floor(nowMs / 1000) });
    ok(view.stale === undefined && view.behind_minutes === 0 && Math.abs(view.hours_covered - 2.75) < 0.06 && !kv.has('lx:lock'), 'and the list says how far back it reads: the first 2.75 of 24 hours, not stale (' + view.hours_covered + ')');
    // the next ticks go on from there, and with the head reached the word stale goes
    kv.set('lx:state', JSON.stringify({ ...st, cursor: HEAD - 20 - 1500, back: winStart }));
    await L.liqExitsTick(env, { now: nowMs });
    const done = publicView(JSON.parse(kv.get('lx:state')), { nowSec: Math.floor(nowMs / 1000) });
    ok(done.stale === undefined && done.hours_covered === 24 && done.behind_minutes === 0, 'at the head: 24 hours, not stale');
    // THE NODES CARRY ONLY PART OF THE WAY: the cursor moves as far as was read, and the next tick goes on from there
    kv.set('lx:state', JSON.stringify({ ...st, cursor: HEAD - 20 - 7000, back: winStart }));
    const carry = HEAD - 20 - 7000 + 5000;
    globalThis.fetch = async (url, init) => { const q = JSON.parse(init.body);
      if (Array.isArray(q)) return { json: async () => q.map((c) => ({ id: c.id, result: c.method === 'eth_blockNumber' ? '0x' + HEAD.toString(16) : '0x' + (451n * 10n ** 8n).toString(16).padStart(64, '0') })) };
      const p = q.params[0], a = parseInt(p.fromBlock, 16), b = parseInt(p.toBlock, 16); return { json: async () => (b > carry ? { error: 'too many requests from this address' } : { result: [lg(a), lg(b)] }) }; };
    const part = await L.liqExitsTick(env, { now: nowMs });
    const stp = JSON.parse(kv.get('lx:state'));
    ok(stp.cursor === carry && part.via.stopped_at === carry && /too many requests/.test(JSON.stringify(part.via.said)) && part.behind_blocks === 2000, 'a tick the nodes carried part of the way keeps that part: cursor at the last block read, 2,000 behind, with what the nodes said');
    globalThis.fetch = async (url, init) => { const q = JSON.parse(init.body);
      if (Array.isArray(q)) return { json: async () => q.map((c) => ({ id: c.id, result: c.method === 'eth_blockNumber' ? '0x' + HEAD.toString(16) : '0x' + (451n * 10n ** 8n).toString(16).padStart(64, '0') })) };
      return { json: async () => ({ error: 'too many requests from this address' }) }; };
    // (the back-fill) a stretch backwards that no node carries whole is not taken: back stays, the way forward counts
    { const kv2 = new Map(), env2 = { AGENT: { get: async (k, t) => { const v = kv2.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, put: async (k, v) => { kv2.set(k, v); }, delete: async (k) => { kv2.delete(k); } } };
      const B = HEAD - 20 - 10000;
      kv2.set('lx:state', JSON.stringify({ v: 1, pools: {}, cursor: HEAD - 20 - 100, back: B, coveredFrom: 1, at: 'x', bnbUsd: 450 }));
      const keep = globalThis.fetch;
      globalThis.fetch = async (url, init) => { const q = JSON.parse(init.body);
        if (Array.isArray(q)) return { json: async () => q.map((c) => ({ id: c.id, result: c.method === 'eth_blockNumber' ? '0x' + HEAD.toString(16) : '0x' + (451n * 10n ** 8n).toString(16).padStart(64, '0') })) };
        const p = q.params[0], a = parseInt(p.fromBlock, 16), b = parseInt(p.toBlock, 16); return { json: async () => (b < B + 1 && a < B - 2000 ? { error: 'too many requests from this address' } : { result: [lg(a), lg(b)] }) }; };
      const o = await L.liqExitsTick(env2, { now: nowMs }), s2 = JSON.parse(kv2.get('lx:state'));
      ok(s2.cursor === HEAD - 20 && s2.back === B && o.via.back_stopped_at === B && o.ranges.length === 1, 'a stretch backwards that is not carried whole is left for the next tick: back stays where it was (' + JSON.stringify(o.ranges) + ')');
      globalThis.fetch = keep; }
    let noLogs = '';
    try { await L.liqExitsTick(env, { now: nowMs }); } catch (e) { noLogs = e.message; }
    ok(/no node gave the logs from block/.test(noLogs) && /too many requests/.test(noLogs) && JSON.parse(kv.get('lx:state')).cursor === carry, 'a tick in which no piece was read is an error that carries what the nodes said, and the cursor stays');
    // no node gives the head: an error, not a quiet skip
    globalThis.fetch = async () => { throw new Error('fetch failed'); };
    let err = '';
    try { await L.liqExitsTick(env, { now: nowMs }); } catch (e) { err = e.message; }
    ok(/no node gave the block number/.test(err) && !kv.has('lx:lock'), 'a tick without a head is an error the health check sees, and the lock is given back');
  } finally { globalThis.fetch = realFetch; }
  const ln = L.logNodes({ BSC_RPC_KEYED_URL: 'k1', BSC_RPC_KEYED_URL_2: 'k2' }), cn = L.callNodes({ BSC_RPC_KEYED_URL: 'k1', BSC_RPC_KEYED_URL_2: 'k2' });
  ok(ln[0] === 'https://bsc.api.pocket.network' && ln[1] === 'k1' && !ln.includes('k2') && L.logNodes({}).length === 2, 'logs: the free node first, our metered key behind it, and never the token that refuses this read');
  ok(cn[0] === 'k2' && cn[cn.length - 1] === 'k1' && L.callNodes({}).length === 3, 'calls: our unmetered token first, the metered key last, and without any key the free nodes still read');

  // h) the health verdict
  const list = (o) => ({ pools: [], hours_covered: 24, ...o });
  ok(lxVerdict({ at: 'x', skipped: 'no head' }, list(), 10).good === false && /no head/.test(lxVerdict({ skipped: 'no head' }, list(), 10).detail), 'health: a tick that skipped for want of a head is red (it was green for 30 h)');
  ok(lxVerdict({ skipped: 'running' }, list(), 10).good === true && lxVerdict({ logs: 5 }, list(), 10).good === true, 'health: a tick that met its own lock, or read, is green');
  ok(lxVerdict({ logs: 5 }, list({ stale: true, behind_minutes: 300 }), 10).good === false && lxVerdict({ logs: 5 }, list({ hours_covered: 12 }), 10).good === false && lxVerdict({ logs: 5 }, list(), 50).good === false && lxVerdict({ error: 'boom' }, list(), 5).good === false && lxVerdict({}, null, 5).good === false, 'health: stale, half covered, a late tick, an error and a missing list are red');
}

console.log(fail ? `${fail} FAIL, ${pass} pass` : `all pass (${pass})`);
process.exit(fail ? 1 : 0);
