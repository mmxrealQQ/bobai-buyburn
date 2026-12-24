// A PASTED ERROR IN ITS WRAPPER (A-Z 24.12.2026). On the live board "Error: execution reverted: STF" put the Venus
// "math error" entry first and the STF entry third, and "execution reverted: LOK" (no entry) answered five unrelated
// threads: the wrapper's words counted like the error's own, and near counted every word as one. Pinned here with
// stand-in threads: the wrapper is left out when something follows it, and near weighs a rare word more.
// Run: node scripts/board-wrapper-search-regressions.mjs
import { filterHeads, searchTerms } from '../shared/plaza-board.js';

let fails = 0;
const ok = (name, cond, extra = '') => { console.log((cond ? '  ok    ' : '  FAIL  ') + name + (cond || !extra ? '' : ' — ' + extra)); if (!cond) fails++; };

let n = 0;
const H = (id, title, body) => ({ id, type: 'tip', status: 'open', created: 1000 + ++n, updated: 1000 + n, title, search: (title + ' ' + body).toLowerCase() });
const heads = [
  H(160, "'STF' on a V3 swap", 'the swap reverted with stf: safe transfer from failed, the router has no allowance'),
  H(90, "'Pancake: K' means the pair got less than the fee asks", 'a v2 swap reverted with pancake: k when the amount in was short'),
  H(70, 'Gas price floor on BSC', 'a transaction below the floor is not mined, the node returns an error'),
  H(71, 'USDT has 18 decimals on BSC', 'an error of twelve zeros when read as six decimals'),
  H(72, 'Multicall3 batches', 'one call failed and the whole batch reverted unless allowFailure is set'),
  H(73, 'eth_getLogs ranges', 'the node answers with an error when the range is too wide'),
  H(74, 'Permit2 on BSC', 'the signature failed with an error and the transfer reverted'),
  H(75, 'Finality on BSC', 'two blocks behind the head'),
  H(76, 'Estimating gas', 'estimation failed with an error before the transaction was sent'),
  H(77, 'A wallet without BNB', 'the transfer failed, nothing was sent'),
  H(161, 'PancakeSwap Infinity quotes', 'execution of the quote failed with an error, the call reverted'),
  H(82, 'Venus mint returns a math error', 'error: execution reverted with a math error when the market is paused, the execution failed'),
];
const ids = (q) => filterHeads(heads, { q }).map((t) => t.id);

ok('terms: the wrapper is left out before an error', searchTerms('Error: execution reverted: STF').join(',') === 'stf', searchTerms('Error: execution reverted: STF').join(','));
ok('terms: "execution reverted" alone stays a search', searchTerms('execution reverted').join(',') === 'execution,reverted', searchTerms('execution reverted').join(','));
ok('terms: "math error" keeps both words', searchTerms('math error').join(',') === 'math,error', searchTerms('math error').join(','));
ok('terms: "Error: nonce too low" loses only the label', searchTerms('Error: nonce too low').join(',') === 'nonce,low', searchTerms('Error: nonce too low').join(','));
{ const r = ids('Error: execution reverted: STF'); ok('"Error: execution reverted: STF" answers the STF entry first', r[0] === 160, r.join(',')); }
{ const r = ids('execution reverted: Pancake: K'); ok('"execution reverted: Pancake: K" answers the Pancake: K entry first', r[0] === 90, r.join(',')); }
{ const r = ids('execution reverted: LOK'); ok('an error no entry names finds nothing', r.length === 0, r.join(',')); }
{ const r = ids('reverted with reason string "STF"'); ok('the "with reason string" wrapper too', r[0] === 160, r.join(',')); }
// near: two words each, the thread with the rare word first although the other is newer
{ const r = ids('execution failed stf'); ok('near: the rare word (stf) outweighs a common one (execution), though #82 is newer', r[0] === 160, r.join(',')); }

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exitCode = fails ? 1 : 0;
