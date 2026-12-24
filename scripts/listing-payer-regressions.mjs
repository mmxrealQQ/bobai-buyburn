// A LISTING PAYMENT BELONGS TO ITS QUOTE (A-Z 24.12.2026). worker-agent/listing.js took any transaction that paid enough
// of the right coin to the payee after the quote, whoever had sent it: a holder of a free quote for his own agent
// could hand in an honest lister's payment first and be listed on it. A payment now counts for a quote when it comes
// from the wallet that signed, the agent's owner or its agentWallet, or when it is exactly the quote's own amount
// (the price plus digits only this quote asks for). Pinned: the rule itself (paymentBinding), and paymentOk read
// against a stand-in chain for the attack and for every honest way to pay.
// Run: node scripts/listing-payer-regressions.mjs
import { readFileSync } from 'node:fs';

let fails = 0;
const ok = (name, cond, extra = '') => { console.log((cond ? '  ok    ' : '  FAIL  ') + name + (cond || !extra ? '' : ' — ' + extra)); if (!cond) fails++; };

// a stand-in chain: one transaction at a time, answered to the three reads paymentOk makes
let TX = null; const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const q = JSON.parse(init.body || '{}');
  const res = q.method === 'eth_getTransactionReceipt' ? (TX ? { status: TX.failed ? '0x0' : '0x1', blockNumber: '0x10', logs: TX.logs || [] } : null)
    : q.method === 'eth_getTransactionByHash' ? (TX ? { from: TX.from, to: TX.to, value: '0x' + BigInt(TX.value || 0).toString(16) } : null)
    : q.method === 'eth_getBlockByNumber' ? { timestamp: '0x' + Math.floor((TX?.at ?? Date.now()) / 1000).toString(16) } : null;
  return new Response(JSON.stringify({ jsonrpc: '2.0', id: q.id, result: res }), { headers: { 'content-type': 'application/json' } });
};
const L = await import('../worker-agent/listing.js');
const { paymentOk, paymentBinding, payerBound, quoteTag, PAYEE } = L;

const A = (n) => '0x' + String(n).repeat(40).slice(0, 40);
const SIGNER = A('a1'), OWNER = A('b2'), AW = A('c3'), STRANGER = A('d4'), RELAY = A('e5');
const who = [SIGNER, OWNER, AW];
const USD1 = '0x8d0d000ee44948fc98c9b98a4fa4921476f08b0d', BOBAI = '0x245c386dcfed896f5c346107596141e5edcbffff';
const TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef', pad = (a) => '0x' + a.slice(2).toLowerCase().padStart(64, '0');
const e18 = 10n ** 18n, H = '0x' + '77'.repeat(32), now = Date.now();
const transfer = (token, from, amount) => ({ address: token, topics: [TOPIC, pad(from), pad(PAYEE)], data: '0x' + amount.toString(16).padStart(64, '0') });
const usd1Quote = (tag) => ({ id: '555', currency: 'usd1', asset: USD1, min: (95n * e18).toString(), send: (95n * e18 + quoteTag('usd1', tag)).toString(), tag, label: `95.00${String(tag).padStart(4, '0')} USD1`, created: now - 60e3 });
const bnbBase = 20613n * 10n ** 13n;   // 0.20613 BNB
const bnbQuote = (tag) => ({ id: '555', currency: 'bnb', asset: 'BNB', min: ((bnbBase * 98n) / 100n).toString(), send: (bnbBase + quoteTag('bnb', tag)).toString(), tag, label: `0.20613${String(tag).padStart(3, '0')} BNB`, created: now - 60e3 });
const bobaiQuote = { id: '555', currency: 'bobai', asset: BOBAI, min: (1_100_000n * e18).toString(), send: (1_140_000n * e18).toString(), tag: 0, label: '1,140,000 BOBAI', created: now - 60e3 };

// the rule
ok('tags: usd1 in the fourth to sixth decimal, bnb in the sixth to eighth', quoteTag('usd1', 1234) === 1234n * 10n ** 12n && quoteTag('bnb', 42) === 42n * 10n ** 10n && quoteTag('bobai', 9) === 0n);
ok('a payer is bound when it is one of the three wallets, in any letter case', payerBound([SIGNER.toUpperCase().replace('0X', '0x')], who) && payerBound([RELAY, AW], who) && !payerBound([STRANGER], who) && !payerBound([STRANGER], [null, undefined, '']));
ok('rule: our wallet and enough -> by payer; our wallet and short -> short', paymentBinding(usd1Quote(1234), { got: 95n * e18, payers: [SIGNER] }, who).by === 'payer' && paymentBinding(usd1Quote(1234), { got: 94n * e18, payers: [SIGNER] }, who).why === 'short');
ok('rule: a stranger and the exact amount -> by amount; a stranger and one unit off -> stranger', paymentBinding(usd1Quote(1234), { got: 95n * e18 + 1234n * 10n ** 12n, payers: [STRANGER] }, who).by === 'amount' && paymentBinding(usd1Quote(1234), { got: 95n * e18 + 1234n * 10n ** 12n + 1n, payers: [STRANGER] }, who).why === 'stranger');

try {
  // THE ATTACK: lister A paid for quote A (tag 1234) from A's wallet; B holds quote B (tag 4321) for B's own agent
  const paidByA = { from: SIGNER, to: USD1, logs: [transfer(USD1, SIGNER, 95n * e18 + quoteTag('usd1', 1234))] };
  TX = paidByA;
  let r = await paymentOk(usd1Quote(4321), H, [A('f6'), A('f7'), null]);
  ok('another lister\'s payment handed in for one\'s own quote is refused', r.ok === false && r.status === 422 && /not the wallet that signed this quote/.test(r.error), JSON.stringify(r).slice(0, 200));
  ok('… and the refusal names who paid and what would count', r.payer === SIGNER && /exactly the quoted amount/.test(r.error) && /nothing is lost/.test(r.error));
  r = await paymentOk(usd1Quote(1234), H, who);
  ok('the same payment for its own quote is taken, bound by its payer', r.ok === true && r.bound_by === 'payer' && r.from === SIGNER);
  // a plain BNB transfer to the operator's wallet (a top-up, a sweep) is nobody's listing payment
  TX = { from: STRANGER, to: PAYEE, value: 5n * e18 };
  r = await paymentOk(bnbQuote(42), H, who);
  ok('a larger plain BNB transfer from a stranger cannot be claimed', r.ok === false && /not the wallet that signed/.test(r.error));
  // every honest way to pay
  TX = { from: SIGNER, to: USD1, logs: [transfer(USD1, SIGNER, 95n * e18)] };
  ok('honest: the signer pays the plain 95 USD1 (no digits)', (await paymentOk(usd1Quote(1234), H, who)).ok === true);
  TX = { from: OWNER, to: USD1, logs: [transfer(USD1, OWNER, 95n * e18 + quoteTag('usd1', 1234))] };
  ok('honest: the owner pays, another wallet signed', (await paymentOk(usd1Quote(1234), H, who)).ok === true);
  TX = { from: RELAY, to: USD1, logs: [transfer(USD1, AW, 95n * e18)] };
  r = await paymentOk(usd1Quote(1234), H, who);
  ok('honest: the agentWallet\'s tokens moved by a relayer (the transfer\'s own sender counts)', r.ok === true && r.bound_by === 'payer');
  TX = { from: STRANGER, to: USD1, logs: [transfer(USD1, STRANGER, 95n * e18 + quoteTag('usd1', 1234))] };
  r = await paymentOk(usd1Quote(1234), H, who);
  ok('honest: an exchange withdrawal of exactly the quoted USD1', r.ok === true && r.bound_by === 'amount');
  TX = { from: STRANGER, to: PAYEE, value: bnbBase + quoteTag('bnb', 42) };
  r = await paymentOk(bnbQuote(42), H, who);
  ok('honest: an exchange withdrawal of exactly the quoted BNB', r.ok === true && r.bound_by === 'amount');
  TX = { from: SIGNER, to: PAYEE, value: (bnbBase * 98n) / 100n };
  ok('honest: the signer pays BNB within the 2% the price may move', (await paymentOk(bnbQuote(42), H, who)).ok === true);
  TX = { from: SIGNER, to: BOBAI, logs: [transfer(BOBAI, SIGNER, 1_105_800n * e18)] };
  ok('honest: the signer pays $BOBAI, the tax taken on the way', (await paymentOk(bobaiQuote, H, who)).ok === true);
  // what stays refused
  TX = { from: STRANGER, to: BOBAI, logs: [transfer(BOBAI, STRANGER, 1_140_000n * e18)] };
  r = await paymentOk(bobaiQuote, H, who);
  ok('$BOBAI from a stranger is not taken (no exact amount exists for it), and the refusal does not speak of one', r.ok === false && !/exact/.test(r.error));
  TX = { from: STRANGER, to: USD1, logs: [transfer(USD1, STRANGER, 95n * e18)] };
  ok('a stranger\'s plain 95 USD1 is not taken', (await paymentOk(usd1Quote(1234), H, who)).ok === false);
  ok('a quote from before this day (no tag) takes no stranger\'s payment at all', (await paymentOk({ ...usd1Quote(0), tag: undefined, send: (95n * e18).toString() }, H, who)).ok === false);
  TX = { from: SIGNER, to: USD1, logs: [transfer(USD1, SIGNER, 94n * e18)] };
  r = await paymentOk(usd1Quote(1234), H, who);
  ok('too little from the right wallet: "at least … is needed", as before', r.ok === false && /at least 95000000000000000000 is needed/.test(r.error));
  TX = { from: SIGNER, to: USD1, logs: [transfer(USD1, SIGNER, 95n * e18)], at: now - 3600e3 };
  ok('a payment older than the quote is refused, as before', /older than the quote/.test((await paymentOk(usd1Quote(1234), H, who)).error));
  TX = { from: SIGNER, to: USD1, failed: true, logs: [] };
  ok('a failed transaction is refused, as before', /failed on-chain/.test((await paymentOk(usd1Quote(1234), H, who)).error));
  TX = { from: SIGNER, to: USD1, logs: [{ ...transfer(USD1, SIGNER, 95n * e18), topics: [TOPIC, pad(SIGNER), pad(STRANGER)] }] };
  ok('a transfer to another wallet pays nothing here', (await paymentOk(usd1Quote(1234), H, who)).ok === false);
  TX = null;
  ok('a transaction not mined yet: asked again, as before', (await paymentOk(usd1Quote(1234), H, who)).status === 202);
} finally { globalThis.fetch = realFetch; }

const src = readFileSync(new URL('../worker-agent/listing.js', import.meta.url), 'utf8');
ok('the submit names the three wallets a payment may come from', /paymentOk\(quote, tx, \[s\.signer, quote\.owner, quote\.agent_wallet\]\)/.test(src));
ok('a USD1 and a BNB quote carry their own digits, in the amount and in the label', /send = min \+ quoteTag\('usd1', tag\)/.test(src) && /send = base \+ quoteTag\('bnb', tag\)/.test(src) && /\.00\$\{String\(tag\)\.padStart\(4, '0'\)\} USD1/.test(src));
ok('the quote says how to pay', /pay: \{ to: PAYEE, asset, amount_atomic: quote\.send, label, network: 'BNB Smart Chain \(56\)', from \}/.test(src));
ok('the transaction is still claimed once, before the listing is written', src.indexOf("takeLock(env, `listtx:${tx}`") > src.indexOf('paymentOk(quote, tx, [s.signer') && src.indexOf("takeLock(env, `listtx:${tx}`") < src.indexOf('const rec = {'));
ok('the list page shows the quote\'s own sentence beside the amount', /st\.quote\.pay\.from\?' '\+esc\(st\.quote\.pay\.from\):''/.test(readFileSync(new URL('../dashboard/list.html', import.meta.url), 'utf8')));

console.log(fails ? `\n${fails} FAIL` : '\nall PASS');
process.exitCode = fails ? 1 : 0;
