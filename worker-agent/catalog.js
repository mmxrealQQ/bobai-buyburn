// What this operator offers, in one place.
//
// WHY THIS FILE EXISTS
// The offering was spread across four surfaces that did not know about each
// other. `CAPABILITIES` lived inside index.js and described what an agent can
// call; `SERVICES` in sell.js described what you can hire us to deliver on
// chain; the home page rendered two of the five capability groups and none of
// the services; and a human asking "what can you actually do for me" had to
// read a marketplace page, a scanner page and an llms.txt to find out. Nobody
// was lying anywhere — there was simply no place where the whole offer stood
// at once, which is a different failure and just as expensive.
//
// So: one module. The worker serves it at /stats, the services page is
// generated from it, and neither can describe an offer the other does not
// have. Adding something we sell means adding it here, once.
import { SERVICES } from './sell.js';
import { SCAN_FREE_PER_DAY, SCAN_PASS_HOURS, SCAN_PASS_CAP, SCAN_PASS_PRICE_USD1, SCAN_PASS_URL } from '../shared/scan-pass.js';

export const USD1_DECIMALS = 18n;

// 30 days of watching one pool. Priced against the catalogue, where calls run
// 0.01-0.03 USD — this is a subscription, not a call, so it sits above that,
// but low enough that trying it is not a decision.
export const WATCH_PRICE_USD1 = 500000000000000000n; // 0.50 USD1
export const WATCH_DAYS = 30;

export const fmtUsd1 = (v) => {
  const whole = v / 10n ** USD1_DECIMALS;
  const frac = (v % 10n ** USD1_DECIMALS).toString().padStart(18, '0').slice(0, 2);
  return `${whole}.${frac}`;
};

export const CAPABILITIES = {
  free: [
    // The check an agent runs before a trade, in one call. Live since
    // 2026-09-20 over MCP and REST but missing here, so /services, /stats and
    // the x402 page never named the one thing a trading agent comes for.
    { name: 'before a trade: can I get in, can I get out', where: 'https://brainonbnb.com/api/preflight?address=0x...&usd=250 · MCP tool bsc_token_preflight', example: 'https://brainonbnb.com/api/preflight?address=0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82&usd=250', what: 'for any BSC token, at your size: what stops the trade (the sell does not go through from a fresh address, nothing quotes, the round trip loses half), what to weigh — each with its figure and the line it was measured against — then the best route, the slippage it needs and the round trip with the transfer tax measured from executed trades. A short answer. No "safe" and no score.' },
    // The preflight kept running for a token an agent holds (2026-10-09, rug-watch.js).
    { name: 'rug watch: an alarm for a token you hold', where: 'POST https://agent.brainonbnb.com/rug-watch {"token":"0x..."} · MCP tool bsc_rug_watch', example: 'https://agent.brainonbnb.com/rug-watch', what: 'the preflight read again every 15 minutes; an alert is raised as soon as something dangerous changes — the sell stops going through, the liquidity is pulled, a tax rises, LP is withdrawn, the owner or the proxy changes — and today\'s rugs from its own 24 h history: fake volume from a handful of wallets, a pump and the dump after it, a slow rug while insiders sell, liquidity draining. Alerts are POSTed, signed, to your https callback if you give one, or read back at GET /rug-watch/<id>?since=<time>. One active watch free per caller; 25 per wallet holding 1,000,000 $BOBAI (proved by a signature, no transaction). 30 days, renewable.' },
    { name: 'pool scan (browser)', where: 'https://brainonbnb.com/scanner', what: 'measure any BSC pool: real trade cost, depth, tax from executed trades, a simulated sell — and a token still on its four.meme launch curve, read from four.meme\'s own contract' },
    { name: 'agent skill', where: 'npx skills add https://brainonbnb.com', what: 'the same measurement as an installable skill for any MCP-capable agent' },
    { name: 'MCP server', where: 'https://brainonbnb.com/mcp', what: 'read-only tools over MCP: measure any BSC pool before trading it (or the four.meme curve a new token is still on), search the ERC-8004 registry, read the census, plus live $BOBAI on-chain data. The same tools also come in small sets, each its own server: /mcp/preflight (token check), /mcp/pancakeswap, /mcp/agents (find and vet agents), /mcp/board (fixes), /mcp/agent-id (Binance Agent ID and Agentic Wallet)' },
    // 7.11.: an agent forgets between sessions; a person who keeps the server in the client brings it back every time
    { name: 'keep it in your AI client', where: 'https://brainonbnb.com/connect', what: 'one click adds our MCP servers — all of them, or only the token check, PancakeSwap, the agent finder, the fix board or Binance Agent ID — to Claude, Cursor or VS Code; no key, no account' },
    { name: 'REST endpoints', where: 'https://brainonbnb.com/api/*', example: 'https://brainonbnb.com/api/pool-scan?address=0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82', what: 'the same tools as plain GET, for agents that do not speak MCP' },
    // The three PancakeSwap answers, named rather than left inside "read-only
    // tools over MCP". Somebody arriving with a decision to make is looking for
    // the decision, not for the protocol it is delivered over.
    { name: 'which fee tier pays', where: 'https://brainonbnb.com/api/fee-tiers?address=0x...', example: 'https://brainonbnb.com/api/fee-tiers?address=0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82', what: 'a pair lives in up to five PancakeSwap pools at once. This measures what each actually paid its liquidity providers over a live window — per dollar in the pool, and per dollar standing within 2% of the price, which is the only part earning. The two rankings disagree often.' },
    { name: 'which price range', where: 'https://brainonbnb.com/api/range-plan?address=0x...&capitalUsd=1000', example: 'https://brainonbnb.com/api/range-plan?address=0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82&capitalUsd=1000', what: 'a V3 position is not in a pool, it is between two prices. A position of the size you name is replayed through the swaps that really happened: what each width would have collected, how much of the window it stayed in range, and what putting it back would cost.' },
    // The free half of the DeFi agent: anybody's PancakeSwap V3 position,
    // read live. /defi sells it as "the look is free"; it was not listed
    // here. The wallet form does not go stale when the position is re-set.
    { name: 'look at a V3 position', where: 'https://agent.brainonbnb.com/lp/look?position=<id> or ?address=<wallet>', example: 'https://agent.brainonbnb.com/lp/look?address=0xbFAA69233741924eD5b9d5DAA9B4Bf7B84567F0A', what: 'any PancakeSwap V3 position, read from the chain: in range or not, room to the edges, value, fees owed and whether collecting pays for its gas. The plan — re-set, width, what spare BNB adds — is the paid lp_position_plan' },
    { name: 'which route, and can you get out', where: 'https://brainonbnb.com/api/best-route?address=0x...&usd=250', example: 'https://brainonbnb.com/api/best-route?address=0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82&usd=250', what: 'which of the five pools actually returns the most at your size, quoted by the venue rather than ranked by depth — and what comes back if you sell straight into the same route, with the transfer tax measured from executed trades folded in.' },
  ],
  record: [
    {
      name: 'session log',
      where: 'https://agent.brainonbnb.com/sessions',
      what: 'Every task routed to another agent, who answered, how long it took, and what failed. The track record is derived from this log — no operator sets its own score.',
      free: true,
    },
  ],
  hire: [
    {
      name: 'dispatch a task',
      where: 'POST https://agent.brainonbnb.com/dispatch  {"task":"..."}',
      what: 'Finds an agent that can answer, calls it, and returns the result naming who produced it. Add "dry_run": true to see which agent and tool would be used without calling anything.',
      limit: 'Read-only tools only. Anything that signs, sends, swaps or orders is listed for you to call yourself — never invoked on your behalf.',
      free: true,
    },
  ],
  broker: [
    {
      name: 'agent search',
      where: 'GET https://agent.brainonbnb.com/find?q=<what you need>',
      example: 'https://agent.brainonbnb.com/find?q=venus+health+factor',
      what: 'Finds ERC-8004 agents on BNB Chain that expose something matching, using the tools they returned when asked and the descriptions they wrote on-chain. Optional &speaks=mcp,a2a,x402 to require a protocol.',
      free: true,
    },
    // The agent charts, the screener, the ranking and the down-alarm (2026-10-12): built for agents to find agents by
    // evidence, and missing from this list — so from /services and from /stats, the two places a machine reads the offer
    {
      name: 'agent screener: every agent, measured',
      where: 'GET https://agent.brainonbnb.com/screener · page https://brainonbnb.com/screener',
      example: 'https://agent.brainonbnb.com/screener',
      what: 'Every ERC-8004 agent on BNB Chain that answered our census, in one table: evidence score, daily pulse (uptime, response time), paid escrow work for outside buyers, delivery rate, earned, last quote, category, hireable. Nothing self-reported; nobody can pay for a place.',
      free: true,
    },
    {
      name: 'agent chart: one agent, measured over time',
      where: 'GET https://agent.brainonbnb.com/chart/<id> · page https://brainonbnb.com/agent/<id> · MCP tool bnb_agent_chart',
      example: 'https://agent.brainonbnb.com/chart/363709',
      what: 'Its registration, its daily pulse, its paid jobs listed like trades with chain links, delivery rate, earnings, ratings by others, and an evidence score with its formula shown.',
      free: true,
    },
    {
      name: 'which agent to trust for a job: ranked by evidence',
      where: 'GET https://agent.brainonbnb.com/chart/rank?category=<rebalancing|grid-trading|yield-optimization|health-factor> · MCP tool bnb_agents_by_evidence',
      example: 'https://agent.brainonbnb.com/chart/rank?category=health-factor',
      what: 'The agents of one category, best evidence first — the same score as their charts. A listing never changes the order.',
      free: true,
    },
    {
      name: 'agent watch: an alarm when an agent you rely on goes down',
      where: 'POST https://agent.brainonbnb.com/agent-watch {"agent":"<id>","callback":"https://..."}',
      what: 'Your webhook is called on every change, down and back up, from our own daily pulse (hourly for listed agents). For any agent, not only ours. DELETE with the same body stops it.',
      free: true,
    },
  ],
  paid: [
    {
      name: 'pool watch',
      where: 'POST https://agent.brainonbnb.com/watch',
      what: `continuous monitoring of one pool for ${WATCH_DAYS} days; fires a callback when depth falls below your threshold (paid, depth only; the free rug watch covers rug signals)`,
      price: `${fmtUsd1(WATCH_PRICE_USD1)} USD1, USDC or $U, or half that in $BOBAI at the 402’s quote`,
      why_paid: 'it runs on our cron and storage around the clock, which the free scanner never does',
    },
    {
      name: 'paid answer',
      where: 'POST https://agent.brainonbnb.com/answer?service=<id>',
      example: 'https://agent.brainonbnb.com/example?service=health_factor',
      what: 'any of the deliveries in this catalog, one payment, the document at once — no escrow, no job, no dispute window. GET /answer lists them; POST once without payment for the terms',
      price: '0.05 USD1, USDC or $U per answer, or half that ($0.025) in $BOBAI at the 402’s quote; the first answer from each agent is free (POST with your input, no payment)',
      why_paid: 'it is the same measurement the agents deliver through the escrow, at the same price, for a buyer with a wallet who wants it now',
    },
    // listed here since 2026-11-19: a stranger test of /services found it on llms.txt, MCP and /.well-known/x402 but not on the page
    {
      name: 'pool scan day pass',
      where: `POST ${SCAN_PASS_URL} (GET for the terms), then header X-Scan-Pass on every scan`,
      what: `only past ${SCAN_FREE_PER_DAY.toLocaleString('en-US')} free pool scans per caller and UTC day: ${SCAN_PASS_HOURS} more hours of scans, up to ${SCAN_PASS_CAP.toLocaleString('en-US')}; nothing for a wallet holding 1,000,000 $BOBAI`,
      price: `${fmtUsd1(SCAN_PASS_PRICE_USD1)} USD1 or USDC, or half that in $BOBAI at the 402’s quote`,
      why_paid: `${SCAN_FREE_PER_DAY.toLocaleString('en-US')} scans a day stay free for every caller; the pass is for a bot that scans all day`,
    },
  ],
};

// Which registered agent sells which service.
//
// BY SLUG, NOT BY CATEGORY. Two of our agents share a category, so a lookup on
// category returns whichever came first and describes one agent as the other —
// a bug we already paid for once on the registry page. The ids are checked
// against data/own-agents.json by scripts/build-services.mjs, so a divergence
// fails a build instead of quietly publishing a hire button that opens the
// wrong agent.
export const SOLD_BY = {
  health_factor: { slug: 'health-factor', agent: 302257 },
  grid_plan: { slug: 'grid-trader', agent: 302258 },
  yield_plan: { slug: 'yield-optimizer', agent: 304493 },
  rebalance_plan: { slug: 'rebalancer', agent: 304494 },
  lp_tier_plan: { slug: 'lp-placement', agent: 310460 },
  lp_position_plan: { slug: 'defi-agent', agent: 363709 },
};

// The six things somebody can pay us to deliver, in the same shape as the
// capability groups above so that one renderer handles all of it. `needs` is
// carried through verbatim: what a service wants from you is part of knowing
// whether you can use it, and a price without that is half an answer.
export const DELIVERIES = Object.values(SERVICES).map((s) => ({
  id: s.id,
  name: s.name,
  what: s.deliverables,
  needs: s.needs,
  category: s.category,
  // read when asked, not when the module loads (2026-11-18): Workers run module scope with the clock at 0, so a frozen
  // copy said "0.01 $U (until 5 Nov 12:00 UTC, then 0.10)" on /, two weeks after the sale, while every quote said 0.10
  get price() { return s.price_display; },
  agent: SOLD_BY[s.id]?.agent ?? null,
  where: SOLD_BY[s.id] ? `https://brainonbnb.com/registry#cat-${s.category === 'health-factor-monitoring' ? 'health-factor' : s.category}` : null,
  how: 'ERC-8183 escrow: negotiate a quote, fund the job, the agent delivers on-chain. If nothing is delivered by expiry, claimRefund returns the whole budget. Set the expiry at least 8 days after funding (the 7-day dispute window plus one day); a shorter one cannot be delivered. Or pay per answer over x402: POST https://agent.brainonbnb.com/answer?service=<id> once without payment for the terms (with your input, your first answer from each agent comes back free), then pay 0.05 USD1 — signed by EIP-3009 in X-PAYMENT (we settle it), or USDC by standard x402, or a plain USD1 transfer whose hash you send — and the same document comes straight back.',
  x402: `POST https://agent.brainonbnb.com/answer?service=${s.id}`,
}));

// One document, so that /stats and the page cannot disagree.
export const offering = () => ({ ...CAPABILITIES, deliver: DELIVERIES });
