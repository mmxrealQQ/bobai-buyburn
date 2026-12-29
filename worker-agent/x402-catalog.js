// The x402 catalogue: /.well-known/x402
//
// A 402 tells an agent the price once it has already found the endpoint. This
// file is the other direction — it lets an agent that has only our domain find
// out that we sell anything at all, what it costs, and where to send the money,
// without calling a paid route to discover it.
//
// Format taken from a working catalogue rather than a specification, because no
// public specification defines it: Dexter serves version 1 with exactly these
// four fields, and aggregators read it. See scripts/x402-catalog-proof.mjs for
// how the ownership-proof message format was recovered, and docs/x402-catalog.md
// for the whole derivation.
//
// ONE SOURCE: payTo and the price are passed in from the worker that also
// answers the 402, never re-declared here. A catalogue quoting a price the
// endpoint does not charge is worse than no catalogue — it is a public,
// machine-readable lie, and an agent that budgeted against it fails at payment.

import { SOLD_BY } from './catalog.js';

// Signatures over the bare origin string, EIP-191, by the wallet that receives
// payment. Generated offline by scripts/x402-catalog-proof.mjs; the private key
// is deliberately absent from this worker.
//
// Both are shipped in the one document so the same bytes verify whether they
// were fetched from the agent subdomain or the main domain. A verifier picks the
// proof that recovers to our payTo for the origin it used; the other simply does
// not match, which is the correct outcome, not an error.
export const OWNERSHIP_PROOFS = {
  'https://agent.brainonbnb.com':
    '0x073f1bf5e215bed2faa830c855968781bd343f94b20fff624aa6f55a4e680fe31a8dc8b2379b93e57fdaf3b880b01ca1765f8c97138be2e12685dab8810e52c51b',
  'https://brainonbnb.com':
    '0x64c3a9a9872b5837526234ebf1560bdac309968f3d5892b0a4381650b1c6eff0141d2e2858cc5c4c4d8b06b880794f799909f8f147e66ccf430547664e299cf61b',
};

// Only endpoints that actually answer 402 belong in resources[]. Our free
// surface is much larger than our paid one, but listing a free URL here would
// tell a client to prepare a payment for something that never asks for one.
// The free tools are named in the instructions instead, where an agent reading
// the catalogue will still find them.
// Since 2026-09-03 the deliveries (ANSWER_IDS, counted, never typed) are sold per answer here too — the
// same doWork() the ERC-8183 escrow path runs, one payment, the document
// straight back. Each is its own resource because each has its own inputs.
const ANSWER_IDS = ['health_factor', 'grid_plan', 'yield_plan', 'rebalance_plan', 'lp_tier_plan', 'lp_position_plan'];
const ANSWER_NAMES = {
  health_factor: 'Venus health factor & liquidation distance for an address',
  grid_plan: 'Grid trading plan for a BNB Chain pool, costed against the real pool',
  yield_plan: 'Venus yield ranking, and whether moving pays for itself',
  rebalance_plan: 'Portfolio rebalance, priced against the pools that would execute it',
  lp_tier_plan: 'Which PancakeSwap fee tier is actually paying its liquidity providers',
  lp_position_plan: 'The DeFi agent on YOUR PancakeSwap V3 position: in range, worth, fees owed, whether a re-set is due and in which width — the same code that runs ours. Reads and plans, signs nothing',
};
const PAID_RESOURCES = [
  'https://agent.brainonbnb.com/watch',
  'https://agent.brainonbnb.com/scan-pass',   // the pool scan past 1,000 free a day (2026-10-18)
  ...ANSWER_IDS.map((id) => `https://agent.brainonbnb.com/answer?service=${id}`),
  // a voluntary tip (2026-09-26): it answers 402 like the others, at the amount the tipper names
  'https://agent.brainonbnb.com/tip',
];

// Counted from SOLD_BY (2026-10-05): the sentence said "5 of the 6" after the
// sixth seller (lp_position_plan, the DeFi Agent) had joined the escrow.
function escrowSold() {
  const n = ANSWER_IDS.filter((id) => SOLD_BY[id]).length;
  return n === ANSWER_IDS.length ? `All ${n} answers` : `${n} of the ${ANSWER_IDS.length} answers`;
}

function instructions({ payTo, price, days, asset, network }) {
  return `# Brain On BNB AI — agent service

Measurement of BNB Smart Chain liquidity, sold per resource over [x402](https://x402.org).
No API key, no account, no signup. Measurement only — nothing here is financial advice.

## Payment

- **Asset**: USD1 (\`${asset}\`) on BNB Smart Chain (\`${network}\`); the standard x402 route (way 2 below) settles the same amount in USDC
- **Pay to**: \`${payTo}\`
- **Header**: \`PAYMENT-SIGNATURE\` (x402 v2) or \`X-PAYMENT\` (the v1 header): every resource reads both

Four ways to pay the same price into the same wallet, and one at half the
price in $BOBAI, advertised side by side in every 402 in this order. A client
takes whichever it can execute:

1. **USD1 by EIP-3009** (accepts[0]), scheme \`exact\`: sign a
   \`TransferWithAuthorization\` to the address above and send the x402 payload
   in the header. We settle it on chain at once and pay its gas; the answer
   comes back with the transaction.
2. **Standard x402**, scheme \`exact\`, USDC through Permit2 (accepts[1]). The
   answer comes back at once; we settle the signed transfer on chain within
   ten minutes and pay its gas. A stock x402 v2 client does this unattended
   once it allows the asset: the official client ships with no default asset
   on BNB Chain, so add USDC \`0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d\` on
   \`eip155:56\` to its \`spendControls.allowedAssets\`.
3. **Direct transfer** (accepts[2]) — send USD1 yourself, then repeat the
   request with the transaction hash in \`PAYMENT-SIGNATURE\`. Needs no
   facilitator and no signature support, which is why it exists.
4. **$BOBAI at half price** (after the direct transfer, when a quote is at hand) — a direct
   transfer of $BOBAI worth half the USD1 price, quoted at the moment of the
   402, then the transaction hash in \`PAYMENT-SIGNATURE\`. What arrives is
   held as $BOBAI and never sold.
5. **$U by EIP-3009** (the last entry), the same price in United Stables
   (\`0xcE24439F2D9C6a2289F741120FE202248B666666\`, the ERC-8183 escrow's
   currency): sign \`TransferWithAuthorization\` under its domain ("United
   Stables", "1") exactly as for USD1; we settle it and pay its gas. Half of it
   buys $BOBAI at the daily sweep, like USD1 and USDC.

## Paid resources

| Endpoint | Description | Price |
|----------|-------------|-------|
| \`POST /watch\` | Watch one PancakeSwap pool around the clock for ${days} days. Records depth every 15 minutes and POSTs your callback when the pool can no longer absorb a trade of your chosen size. | ${price}, or half in $BOBAI |
| \`POST /scan-pass\` | Pool scan day pass: bsc_pool_scan at brainonbnb.com is free for 1,000 scans per caller and UTC day; the pass carries on for 24 hours (up to 2,000 scans), sent as header \`X-Scan-Pass\`. Free with the $BOBAI holder pass. | 0.50 USD1, or half in $BOBAI |
${ANSWER_IDS.map((id) => `| \`POST /answer?service=${id}\` | ${ANSWER_NAMES[id]}. One payment, the answer at once: send \`{"task":"…"}\` with the address in it, or \`{"params":{…}}\`. Free preview of the shape at \`GET /example?service=${id}\`. Your first answer from each agent is free: POST with your input and no payment. | first answer free, then 0.05 USD1, or half in $BOBAI (0.025 USD) |`).join('\n')}
| \`GET /tip?usd=1\` | A voluntary tip, any amount from 0.10 to 1000. Nothing is sold and nothing unlocks: everything free here stays free (the pool scan: 1,000 a caller a day). Like all our income, half of it buys $BOBAI that is held and never sold, half is the operator's revenue. | you choose |

POST any of them once **without** payment and it answers 402 with the price (a GET reads the same terms with 200),
the payment options and the inputs it needs. That call is free and is the
intended way to discover terms. \`GET /answer\` lists the ${ANSWER_IDS.length} in one document.

${escrowSold()} are also sold through the ERC-8183 escrow on
\`https://brainonbnb.com/registry\`, at the same price, for a buyer who wants
a kernel between them and the seller. Here there is no job and no dispute
window: the money moves, the document comes back.

The same watch is sold over MCP as the tool \`bsc_pool_watch\` at
\`https://agent.brainonbnb.com/mcp\`. It is the same product and the same price;
MCP is not listed as a resource above because it negotiates payment inside the
tool result rather than with an HTTP 402.

## Free — no payment, now or later

Measuring a pool **once** is free: 50 pool scans per caller and UTC day. Past that,
the pool scan day pass below carries on for 24 hours. The pool watch's depth
monitoring is paid; the rug watch below keeps the free preflight running for one
token per caller (25 for holders of 1,000,000 $BOBAI) and costs nothing.

| Where | What |
|-------|------|
| \`GET https://brainonbnb.com/api/preflight?address=0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82&usd=250\` | Before a trade of any BSC token, at your size: what stops it, what to weigh, the route, the slippage it needs and the round trip with the measured tax — one short answer. MCP tool \`bsc_token_preflight\` |
| \`POST https://agent.brainonbnb.com/rug-watch\` | A rug-pull and honeypot alarm for a token you hold: the preflight read again every 15 minutes, your own https callback POSTed (signed) when the sell stops going through, the liquidity is pulled, a tax rises or the owner or proxy changes. Without a callback the alerts wait at \`GET /rug-watch/<id>?since=<your last look>\`; one watch free per caller, 25 per wallet holding 1,000,000 $BOBAI. Terms at \`GET /rug-watch\`, MCP tool \`bsc_rug_watch\` |
| \`https://brainonbnb.com/mcp\` | MCP server, read-only except bsc_rug_watch, which registers a watch: measure any BSC pool before trading it, search the ERC-8004 registry, read the census |
| \`https://brainonbnb.com/api/*\` | The same tools as plain GET, for agents that do not speak MCP |
| \`https://brainonbnb.com/scanner\` | The measurement in a browser |
| \`npx skills add https://brainonbnb.com\` | The same measurement as an installable agent skill |
| \`GET https://agent.brainonbnb.com/find?q=…\` | Broker: ERC-8004 agents on BNB Chain that expose something matching |
| \`GET https://agent.brainonbnb.com/lp/look?position=…\` | The DeFi agent's look at any PancakeSwap V3 position: in range, room, value, fees owed. The plan is the paid \`lp_position_plan\` |
| \`POST https://agent.brainonbnb.com/dispatch\` | Routes a task to an agent that can answer it and names who produced the result. Read-only tools only — anything that signs, sends or swaps is listed for you to call yourself, never invoked on your behalf. |
| \`GET https://agent.brainonbnb.com/sessions\` | Every task routed, who answered, how long it took, what failed |

## Transparency

\`https://agent.brainonbnb.com/stats\` reports what this service has been asked
for and what happened to the money. Revenue is split when it is swept: half
buys $BOBAI that is held and never sold, half is the operator's revenue. Every step is
on-chain, and the daily record is at \`https://agent.brainonbnb.com/lp/agent\`.

## Identity

- **ERC-8004**: agent #49467 on BNB Smart Chain
- **A2A agent card**: https://agent.brainonbnb.com/.well-known/agent-card.json (the sellers, with prices and inputs; the parent identity's card is at https://brainonbnb.com/.well-known/agent-card.json)
- **Site**: https://brainonbnb.com
`;
}

// Built fresh per request from the caller's own constants. Cheap, and it means
// the catalogue cannot drift from the 402 the way a hand-written file would.
export function buildCatalog({ payTo, price, days, asset, network }) {
  return {
    version: 1,
    resources: PAID_RESOURCES,
    ownershipProofs: Object.values(OWNERSHIP_PROOFS),
    instructions: instructions({ payTo, price, days, asset, network }),
  };
}
