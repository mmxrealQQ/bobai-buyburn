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
const v = publicView({ pools: { b: { ...pools.b, dex: 'PancakeSwap V2', tok: '0x1', sym: 'RUG', q: '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c', big: { usd: 8000, tx: '0x9', to: TO, block: 5 } } }, coveredFrom: now - 6 * 3600, at: 'x' }, { nowSec: now });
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
  const st = { coveredFrom: now - 24 * 3600, pools: { p1: { tok: '0xt', dex: 'PancakeSwap V2', q: '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c', hours: { 1000: [3000, 1, 0] }, nowUsd: 1000 }, p2: { tok: '0xt', dex: 'PancakeSwap V3', hours: { 1000: [500, 1, 400] } }, p3: { tok: '0xother', hours: { 1000: [9e6, 1, 0] } } } };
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

console.log(fail ? `${fail} FAIL, ${pass} pass` : `all pass (${pass})`);
process.exit(fail ? 1 : 0);
