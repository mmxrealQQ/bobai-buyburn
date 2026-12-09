#!/usr/bin/env node
// Builds /services — the one page that answers "what can you actually do for me".
//
// WHY THIS PAGE EXISTS
// Everything this operator offers was already published, and none of it was in
// one place. The pool scanner lived on /scanner, the marketplace on /registry,
// the paid deliveries only as five rows inside a category table, the agent
// surfaces only inside a JSON document, and two of the five capability groups
// were not rendered anywhere at all. Nobody had to be lying for that to be a
// real problem: a visitor asking the plainest question a business gets had to
// assemble the answer from four pages and an API.
//
// ONE SOURCE, NOT A FOURTH COPY
// Every word of the offering below comes from worker-agent/catalog.js, which is
// the same module the worker serves at /stats. A page that retyped it would
// become the fifth surface and the first one to be wrong. Only the framing —
// which question each thing answers — is written here, because that is the part
// this page adds.
//
// The counts are the exception and they are fetched live, from the same
// endpoints anyone else can call, and they degrade to a dash. A number baked
// into a static file at build time is a number that starts drifting the moment
// the file is written; "–" is an unanswered question and "0" is a claim.
//
// SAFETY
// The build refuses to write if the agent ids in the catalog disagree with
// data/own-agents.json. A hire button that opens the wrong agent is worse than
// no hire button, and that exact bug has been paid for once already.
//
//   node scripts/build-services.mjs
//   node scripts/build-services.mjs --self-test
import fs from 'node:fs';
import path from 'node:path';
import { CAPABILITIES, DELIVERIES, SOLD_BY } from '../worker-agent/catalog.js';
import { SERVICE_BY_SLUG } from './lib/own-agents.mjs';
import { THANKS, DEFI_WALLET } from '../shared/thanks.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'dashboard', 'services.html');
const SELFTEST = process.argv.includes('--self-test');
// The stylesheet version is the homepage's, read at build time — the template
// carried a literal v=37 while the site was at v=52 (same fix as erc8004-publish).
const STYLES_V = (fs.readFileSync(path.join(ROOT, 'dashboard', 'index.html'), 'utf8').match(/styles\.css\?v=(\d+)/) || [null, '52'])[1];
// Declared up here because page() reads it and the self-test calls page() before
// the build fetches the figure — as a const further down it made --self-test throw.
let ASKED_FLOOR = 0;
// THE CENSUS IN THE PAGE ITSELF (2026-11-04): the first two tiles opened with a dash for every reader without a browser
// ("– agent ids registered on BNB Chain · – of them send any reply") — the figures app code fetches from
// /api-registry.json. They are read from the same file at build time; the browser still raises them as before.
let REG = {};
try { REG = JSON.parse(fs.readFileSync(path.join(ROOT, 'dashboard', 'api-registry.json'), 'utf8')); } catch { /* the tiles keep their dash */ }
const nfb = (n) => (Number(n) > 0 ? Number(n).toLocaleString('en-US') : '&ndash;');
// THE REAL REQUEST PER CARD (2026-10-28, a stranger on this page: "no copy-paste request with real values", and the body
// built from the field names showed holdings as "0x…" where the answer takes an array). Read at build time from each
// service's free example (/example -> request: the body that example ran); a service that does not answer keeps the
// body built from its field names.
let EXAMPLE_REQ = {};

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ── the check that stops a wrong hire button ─────────────────────────────
// Three files have to agree about which agent sells which service: the catalog
// the worker serves, the registration receipts, and the slug map the registry
// page uses. They are separate on purpose — one is shipped code, one is a
// receipt written by the registration script — so the only safe thing is to
// compare them on every build.
export function checkAgentIds(own) {
  const problems = [];
  for (const [serviceId, { slug, agent }] of Object.entries(SOLD_BY)) {
    const registered = own.agents?.[slug];
    if (!registered) { problems.push(`catalog sells ${serviceId} through slug "${slug}", which is not a registered agent`); continue; }
    if (Number(registered.id) !== Number(agent)) {
      problems.push(`catalog says ${serviceId} is agent ${agent}, the registration receipt says ${registered.id}`);
    }
    if (SERVICE_BY_SLUG[slug] !== serviceId) {
      problems.push(`slug "${slug}" maps to ${SERVICE_BY_SLUG[slug]} on the registry page but to ${serviceId} in the catalog`);
    }
  }
  for (const slug of Object.keys(SERVICE_BY_SLUG)) {
    if (!Object.values(SOLD_BY).some((v) => v.slug === slug)) {
      problems.push(`the registry page sells slug "${slug}", the catalog does not offer it`);
    }
  }
  return problems;
}

// What each thing is FOR, in the words somebody would use before they know our
// vocabulary. This is the only prose this file owns: the descriptions of the
// services themselves come from the catalog, and duplicating them here is how
// two descriptions of one service start to disagree.
const ASKS = {
  health_factor: 'How close is my Venus position to being liquidated?',
  grid_plan: 'Can a grid actually make money in this pool, after costs?',
  yield_plan: 'Where should this sit to earn most — and is moving it worth the gas?',
  rebalance_plan: 'What would it cost me to get back to my target weights — and which of my LP ranges need re-centring?',
  lp_tier_plan: 'Which fee tier should I put liquidity in?',
  lp_position_plan: 'What would the DeFi agent decide about my position?',
};

// The count in words, so the copy cannot say "five" over a list of six
// (which it did from 3 September, the day the sixth was added).
const WORDS = ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const N_DELIVERIES = WORDS[DELIVERIES.length] || String(DELIVERIES.length);
const N_DELIVERIES_CAP = N_DELIVERIES.charAt(0).toUpperCase() + N_DELIVERIES.slice(1);

// The free surfaces a person uses with a browser. Not in the catalog because
// the catalog describes what a machine can call; these are pages.
const PAGES = [
  {
    href: '/scanner',
    name: 'Pool Scanner',
    ask: 'What would a trade of my size actually cost in this pool?',
    what: 'Measures any BNB Chain pool from the chain itself: depth, price impact at your size, and the transfer tax read from trades that really executed rather than from a label. Also compares all five PancakeSwap fee tiers a pair can live in and says which one actually paid its liquidity providers.',
    cost: 'Free, no account, no key.',
  },
  {
    href: '/registry',
    name: 'Brain Plaza',
    ask: 'Is there an agent on this chain that can do the thing I need?',
    what: 'Every ERC-8004 agent on BNB Chain, read one id at a time and contacted at the endpoint it names, sorted into the four things people hire an agent for. Each row says how we know, whether it answered when asked for a price, and what it has actually been paid for.',
    cost: 'Free to read. Hiring runs over the escrow and costs whatever that agent quotes.',
  },
  {
    href: '/screener',
    name: 'Agent Screener',
    ask: 'Which agent on this chain actually answers, gets paid and delivers?',
    what: 'Every agent that answered our census in one sortable table — evidence score, daily uptime and response time, paid work for outside buyers, delivery rate, earnings, price. Each row opens its chart. Nothing self-reported, and nobody can pay for a place in it.',
    cost: 'Free.',
  },
  {
    href: '/defi',
    name: 'The DeFi agent',
    ask: 'Does an agent that manages liquidity actually make money?',
    what: 'Our own agent running this project’s PancakeSwap V3 position every day, with every run, every gain and every loss on the record and on the chain — a curve of what it is worth against what went in.',
    cost: 'Free to read. Its plan for your position: the first one free, then $0.05.',
  },
  {
    href: '/advantage',
    name: 'Agent Advantage Report',
    ask: 'Is any of this faster than just doing it myself?',
    what: 'Three real tasks on BNB Chain, each done twice — once by asking an agent, once by hand — with wall-clock, request counts and, more usefully, what the hand-done route could not answer at all.',
    cost: 'Free.',
  },
  {
    href: '/session',
    name: 'Session keys',
    ask: 'Can I let an agent spend, without handing it my wallet?',
    what: 'A spending session with an allowlist, a cap and an expiry, registered on-chain and revocable in one transaction. Ours run on mainnet, with the transactions to prove each step.',
    cost: 'Free to read; the transactions are yours to send.',
  },
  {
    href: '/source',
    name: 'The source',
    ask: 'Can I check that any of this does what it says?',
    what: 'The whole repository, clonable from this domain: git clone https://brainonbnb.com/source.git — every measurement on this site is produced by a script in there.',
    cost: 'Free.',
  },
];

// ── the page ─────────────────────────────────────────────────────────────
const card = (p) => `      <article class="sv-card">
        <h3><a href="${esc(p.href)}">${esc(p.name)}</a></h3>
        <p class="sv-ask">${esc(p.ask)}</p>
        <details class="sv-more"><summary>What it shows</summary><p class="sv-what">${esc(p.what)}</p></details>
        <p class="sv-cost">${esc(p.cost)} &middot; <a href="${esc(p.href)}">Open &rarr;</a></p>
      </article>`;

const needsList = (needs) => {
  const items = Object.entries(needs || {});
  if (!items.length) return '';
  return `        <dl class="sv-needs">${items.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
};

// The request body a buyer sends, from the fields under "needs" (2026-10-09 review: no card showed one). A field
// described as an alternative ("or …") is left out; an address-like field shows 0x…
const bodyOf = (needs) => JSON.stringify({ params: Object.fromEntries(Object.entries(needs || {}).filter(([, v]) => !/^or[ ]/i.test(String(v))).map(([k, v]) => [k, /0x|address|wallet/i.test(String(v)) ? '0x…' : '…'])) });
// THE CARD TAKES THE ANSWER'S INPUT ITSELF (2026-10-13, operator: "the pay-per-answer POST line is huge — better a field
// where you can type it right away"): one field per thing the service needs; the button opens the Plaza's hire flow
// (wallet, quote, escrow — the path that already works) with the request written out from the fields.
// WHAT IS NEEDED STANDS OPEN, THE OPTIONS ONE TAP AWAY (2026-10-24, operator: "mach weiter mit den Kaufformularen"): six
// forms with every optional field open made the cards 4 500 px on a phone; a field the service can do without sits in
// "More options" inside the same form (it is still sent).
const isOpt = (v) => /optional/i.test(String(v));
const fieldsOf = (needs) => {
  const all = Object.entries(needs || {}).filter(([, v]) => !/^or[ ]/i.test(String(v)));
  const req = all.filter(([, v]) => !isOpt(v)), opt = all.filter(([, v]) => isOpt(v));
  return [fieldList(req), opt.length ? `          <details class="sv-opt"${req.length ? '' : ' data-only'}><summary>${req.length ? 'More options' : 'Options'} (${opt.length})</summary>\n${fieldList(opt)}\n          </details>` : ''].filter(Boolean).join('\n');
};
const needsHead = (needs) => (Object.entries(needs || {}).some(([, v]) => !/^or[ ]/i.test(String(v)) && !isOpt(v)) ? 'What it needs from you' : 'Nothing is required — the options below are yours to add');
const fieldList = (entries) => entries.map(([k, v]) => k === 'holdings'
  ? `          <label class="sv-f"><span>${esc(k)}</span><textarea name="${esc(k)}" rows="3" placeholder="one holding a line: token address, then its dollars&#10;0x0E09…cE82 600&#10;0xbb4C…095c 400${/optional/i.test(String(v)) ? '&#10;(optional when a position is named)' : ''}"></textarea></label>`
  : `          <label class="sv-f"><span>${esc(k)}</span><input name="${esc(k)}" autocomplete="off" spellcheck="false" placeholder="${esc(String(v).replace(/,? optional.*$/i, '').slice(0, 70))}${/optional/i.test(String(v)) ? ' (optional)' : ''}"></label>`).join('\n');

// THE FIRST SENTENCE ON THE CARD, THE REST ONE TAP AWAY (2026-10-13): six cards of the same price stood from 12 to 40
// lines high, the fee-tier one a page long, and the field and the button sat far below. The whole text stays on the page.
const leadOf = (t) => { const m = String(t || '').match(/^([\s\S]{60,280}?[.!?])\s+([\s\S]{80,})$/) || String(t || '').match(/^([\s\S]{60,280}?:)\s+([\s\S]{80,})$/); return m ? [m[1], m[2]] : [String(t || ''), '']; };

const delivery = (d) => `      <article class="sv-buy">
        <div class="sv-buy-h">
          <h3>${esc(d.name)}</h3>
          <span class="sv-price" title="Your first answer from this agent is free; then 0.05 USD1, USDC or $U per answer over x402, or 0.05 $U through the ERC-8183 escrow">First answer free, then $0.05</span>
          <span class="sv-price sv-bobai" title="Per answer over x402: half the price in $BOBAI, a direct transfer at the 402's quote. What arrives stays $BOBAI, never sold.">or $0.025 in $BOBAI</span>
        </div>
        ${ASKS[d.id] ? `<p class="sv-ask">${esc(ASKS[d.id])}</p>` : `<p class="sv-ask">${esc(leadOf(d.what)[0])}</p>`}
        <!-- COMPACT CARDS (2026-10-24, operator chose variant A: /services was 11,945 px on a phone, a card ~500 px):
             name, one sentence, the price and one button; the rest opens with it -->
        <details class="sv-open"><summary class="sv-open-b">Ask &mdash; first answer free</summary>
        ${ASKS[d.id] ? `<p class="sv-what">${esc(leadOf(d.what)[0])}</p>` : ''}${leadOf(d.what)[1] ? `
        <details class="sv-more"><summary>How it works</summary><p class="sv-what">${esc(leadOf(d.what)[1])}</p></details>` : ''}
        <p class="sv-needs-h">${needsHead(d.needs)}</p>
        <form class="sv-form" data-agent="${esc(String(d.agent || ''))}" data-name="${esc(d.name)}" data-service="${esc(d.id)}">
${fieldsOf(d.needs)}
          <div class="sv-form-go"><button type="submit" title="Your first answer from this agent is free, no wallet needed. After that your wallet signs 0.05 USD1 (no transaction, no gas); the answer comes back here">Get the answer &rarr;</button><button type="button" class="sv-bobai" title="Half price: your wallet sends $BOBAI in one transaction, a little gas, and the answer comes back here">Pay in $BOBAI, half price &rarr;</button><button type="button" class="sv-holder" title="With 1,000,000 $BOBAI in your wallet: one signature, no transaction, no gas, 20 answers a day">Holder? Free with your wallet</button></div>
          <div class="sv-holder-out" hidden></div>
          <p class="sv-form-msg" role="status"></p>
        </form>
        <details class="sv-dev"><summary>For developers: the same answer by one call</summary>${EXAMPLE_REQ[d.id]?.body ? `<p class="sv-cost">Pay per answer (x402). This request, with real values, answers 402 with the price; pay and send it again:</p><pre class="sv-curl"><code>${esc(`curl -s -X POST '${String(d.x402).replace(/^POST\s+/, '')}' -H 'content-type: application/json' -d '${JSON.stringify(EXAMPLE_REQ[d.id].body)}'`)}</code></pre>` : `<p class="sv-cost">Pay per answer (x402): <code>${esc(d.x402)}</code> with the body <code>${esc(bodyOf(d.needs))}</code></p>`}</details>
        <p class="sv-cost">Delivered by agent <a href="https://8004scan.io/agents/bsc/${d.agent}" rel="noopener">#${d.agent}</a> &middot; <a href="/registry?hire=${d.agent}" aria-label="Hire ${esc(d.name)} on Brain Plaza">hire it on Brain Plaza &rarr;</a></p>
        </details>
        <a class="sv-example" href="https://agent.brainonbnb.com/example?service=${esc(d.id)}" rel="noopener">See a real answer, free &rarr;</a>
      </article>`;

const capRow = (c) => {
  const isCmd = c.where && !/^(https?:\/\/|POST |GET )/i.test(c.where);
  const url = c.where && /^(POST|GET)\s+/i.test(c.where) ? c.where.replace(/^\w+\s+/, '').split(/\s+/)[0] : c.where;
  // A URL with a placeholder in it (<id>, 0x..., /api/*) is the shape of a
  // call, not a page: linking it sent a visitor to a 400 (found 2026-09-04).
  // The shape is shown as code; the catalogue's working example is the link.
  const isShape = !!url && /[<>*]|0x\.\.\./.test(url);
  // a POST endpoint is not a page: linking it showed a 400 to whoever clicked (found 2026-10-24, /dispatch)
  const head = url && !isCmd && !isShape && !/^POST\s/i.test(c.where || '')
    ? `<a href="${esc(url)}" rel="noopener">${esc(c.name)}</a>`
    : (c.example ? `<a href="${esc(c.example)}" rel="noopener">${esc(c.name)}</a>` : esc(c.name));
  // ONE LINE, THE REST ONE CLICK AWAY (2026-10-24, operator: "Seiten einfach, das Wichtigste"): the name and the first
  // sentence of what it does stand open; the whole description, the call and its limits sit in a fold
  const what = String(c.what || '');
  const first = (what.match(/^.*?\.(?=\s|$)/) || [what])[0];
  const short = first.length > 130 ? first.slice(0, 128).replace(/\s+\S*$/, '') + '…' : first;
  const detail = `          <span>${esc(what).replace(/([\d,]+) \$BOBAI/g, (m, n) => `${m} <span class="sv-busd" data-bobai="${n.replace(/,/g, '')}"></span>`)}</span>${isCmd || (isShape && !/^(POST|GET)\s/i.test(c.where || '')) ? `<code>${esc(c.where)}</code>` : ''}${
  /^(POST|GET)\s/i.test(c.where || '') ? `<code>${esc(c.where)}</code>` : ''}${
  c.example && isShape ? `<span class="sv-limit">Try it: <a href="${esc(c.example)}" rel="noopener">${esc(c.example.replace(/^https?:\/\//, ''))}</a></span>` : ''}${
  c.limit ? `<span class="sv-limit">${esc(c.limit)}</span>` : ''}${
  c.why_paid ? `<span class="sv-limit">Paid because ${esc(c.why_paid)}.</span>` : ''}`;
  const folds = short !== what || /<code>|sv-limit/.test(detail);
  return `        <li><b>${head}</b>${c.price ? ` <span class="sv-price sv-price-s">${esc(c.price)}</span>` : ''}
          ${folds ? `<span class="sv-short">${esc(short)}</span>
          <details class="sv-capd"><summary>Details and the call</summary>
${detail}
          </details>` : detail}</li>`;
};

const GROUPS = [
  ['free', 'Free, and staying free', 'Reading public chain data costs us almost nothing, so none of this has a key, an account or a signup.'],
  ['broker', 'Finding somebody else', 'We will happily point you at an agent that is not ours.'],
  ['hire', 'Handing over a task', 'One call, and it finds the agent, runs the task and names who produced the answer.'],
  ['record', 'Checking our claims', 'The track record is derived from a log, not typed in by the operator it flatters.'],
  ['paid', 'What costs money', 'The lists above are free. Apart from the deliveries under “Hire us to deliver it”, three things cost money: a watch that keeps running after you close the tab, any of those deliveries handed over at once, with no escrow in between, and a day pass for a bot that scans pools past the free 1,000 a day.'],
];

function page() {
  return `<!DOCTYPE html>
<!-- Generated by scripts/build-services.mjs from worker-agent/catalog.js, which
     is the same module the worker serves at agent.brainonbnb.com/stats.
     Do not edit by hand: an offer described in two places is an offer that will
     eventually describe itself two different ways. -->
<html lang="en" style="background:#0c0b0c">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<link rel="preload" href="/fonts/inter-var.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/spacegrotesk-var.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/fonts.css?v=1">
<title>What we can do for you — Brain on BNB</title>
<meta name="description" content="Everything Brain on BNB offers in one place: free pool measurement and an agent marketplace in the browser, ${N_DELIVERIES} things you can hire us to deliver on-chain, the first answer from each free and then $0.05, and the tools your own agent can call.">
<link rel="canonical" href="https://brainonbnb.com/services">
<link rel="icon" type="image/png" href="/favicon.png?v=4">
<meta property="og:title" content="What we can do for you — Brain on BNB">
<meta property="og:description" content="Free in the browser, hireable on-chain, callable by your agent. The whole offer on one page.">
<meta property="og:image" content="https://brainonbnb.com/og/page/services.png">
<meta property="og:url" content="https://brainonbnb.com/services">
<meta property="og:type" content="website">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="https://brainonbnb.com/og/page/services.png">
<link rel="stylesheet" href="/styles.css?v=${STYLES_V}">
<style>
  .sv{max-width:1000px;margin:0 auto;padding:0 20px 60px}
  .sv-hero{padding:106px 0 8px}
  .sv-hero h1{font-family:'Space Grotesk',system-ui,sans-serif;font-size:clamp(28px,5vw,44px);line-height:1.08;margin:0 0 14px}
  .sv-hero h1 em{color:var(--gold);font-style:normal}
  .sv-lead{color:var(--muted);font-size:17px;line-height:1.6;max-width:68ch}
  .sv-lead b{color:var(--text);font-weight:600}
  .sv-busd{color:var(--muted);font-size:.9em;font-weight:400;white-space:nowrap}
  .sv-sec{margin-top:44px}
  .sv-sec > h2{font-family:'Space Grotesk',system-ui,sans-serif;font-size:1.35rem;margin:0 0 6px}
  .sv-jump{display:flex;flex-wrap:wrap;gap:8px;margin:18px 0 0}
  .sv-jump a{border:1px solid rgba(240,185,11,.35);border-radius:999px;padding:7px 13px;font:600 .8rem Inter,sans-serif;color:var(--gold,#f0b90b);text-decoration:none;background:rgba(240,185,11,.05)}
  .sv-jump a:hover{background:var(--gold,#f0b90b);color:#0b090a}
  .sv-sec{scroll-margin-top:84px}
  .sv-plain{margin:14px 0 0;padding:12px 15px;border:1px solid rgba(240,185,11,.3);border-radius:14px;background:rgba(240,185,11,.05);font-size:.88rem;line-height:1.6;color:var(--text,#ece8e4)}
  .sv-plain b{color:var(--gold,#f0b90b)}
  .sv-form{display:grid;gap:8px;margin:12px 0 4px}
  .sv-f{display:grid;gap:3px}
  .sv-f span{font:600 .72rem ui-monospace,Consolas,monospace;color:var(--muted)}
  .sv-f input,.sv-f textarea{width:100%;min-width:0;background:rgba(255,255,255,.04);border:1px solid var(--border);border-radius:10px;color:inherit;padding:9px 11px;font:500 .86rem Inter,sans-serif}
  .sv-f input:focus,.sv-f textarea:focus{outline:none;border-color:var(--gold,#f0b90b)}
  .sv-form-go{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;margin-top:2px}
  .sv-form-go button{background:var(--gold,#f0b90b);color:#0b090a;border:0;border-radius:999px;padding:9px 16px;font:700 .86rem Inter,sans-serif;cursor:pointer}
  .sv-form-go a{color:var(--gold,#f0b90b);font-size:.82rem}
  .sv-form-msg{margin:0;font-size:.8rem;color:#ff7a6e;min-height:0}
  .sv-more{margin:-2px 0 8px}.sv-more summary{cursor:pointer;font-size:.8rem;color:var(--gold,#f0b90b);list-style:none}.sv-more summary::before{content:'+ '}.sv-more[open] summary::before{content:'− '}
  .sv-open{margin-top:10px}.sv-open>summary{list-style:none;display:inline-block;background:var(--gold,#f0b90b);color:#0b090a;border-radius:999px;padding:9px 16px;font:700 .86rem Inter,sans-serif;cursor:pointer}
  .sv-open>summary::-webkit-details-marker,.sv-capsw>summary::-webkit-details-marker,.sv-how>summary::-webkit-details-marker{display:none}
  .sv-open>summary::after{content:' ▾'}.sv-open[open]>summary{background:transparent;color:var(--gold,#f0b90b);box-shadow:inset 0 0 0 1px rgba(240,185,11,.5);margin-bottom:6px}.sv-open[open]>summary::after{content:' ▴'}
  .sv-form-go .sv-bobai{background:transparent;color:var(--gold,#f0b90b);box-shadow:inset 0 0 0 1px var(--gold,#f0b90b)}
  .sv-form-go .sv-holder{background:transparent;color:var(--gold,#f0b90b);box-shadow:inset 0 0 0 1px rgba(240,185,11,.5)}
  .sv-holder-out{margin-top:8px;font-size:.82rem;line-height:1.55;border-left:2px solid rgba(240,185,11,.5);padding:4px 0 4px 10px;overflow-wrap:anywhere}
  .sv-holder-out pre{white-space:pre-wrap;font-size:.72rem;max-height:260px;overflow:auto}.sv-holder-out .sv-no{color:#ff7a6e}
  .sv-example{display:inline-block;margin:10px 0 0;color:var(--gold,#f0b90b);font-size:.82rem}
  .sv-capsw>summary,.sv-how>summary{list-style:none;cursor:pointer;color:var(--gold,#f0b90b);font-size:.84rem;margin:2px 0 6px}.sv-capsw>summary::after,.sv-how>summary::after{content:' ▾'}.sv-capsw[open]>summary::after,.sv-how[open]>summary::after{content:' ▴'}
  .sv-how>summary b{color:var(--text)}
  .sv-dev{margin-top:6px}.sv-dev summary{cursor:pointer;font-size:.78rem;color:var(--muted)}
  .sv-dev code{word-break:break-all}
  .sv-sec > p.sv-sub{color:var(--muted);font-size:.86rem;line-height:1.6;max-width:70ch;margin:0 0 18px}
  /* auto-fit rather than a fixed count: the same rule has to hold a five-card
     row on a laptop and one column on a phone without a second breakpoint. */
  .sv-grid{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(260px,1fr))}
/* the last page card (the source) across the row instead of alone in its first cell (2026-10-13: 7 cards = 3 + 3 + 1) */
#sv-pages .sv-grid > :last-child:nth-child(odd){grid-column:1/-1}
  .sv-card,.sv-buy{border:1px solid var(--border);border-radius:var(--radius);background:var(--card);padding:16px 18px;min-width:0}
  .sv-card h3,.sv-buy h3{font-size:.95rem;margin:0 0 6px;font-weight:600}
  .sv-card h3 a{color:var(--text);text-decoration:none}
  .sv-card h3 a:hover{color:var(--gold)}
  /* the whole page card opens its page (2026-11-15: only a small "Open" link did); "What it shows" stays its own tap */
  #sv-pages .sv-card{position:relative;transition:border-color .2s}
  #sv-pages .sv-card:hover{border-color:rgba(240,185,11,.45)}
  #sv-pages .sv-card h3 a::after{content:'';position:absolute;inset:0;border-radius:inherit}
  #sv-pages .sv-card .sv-more,#sv-pages .sv-card .sv-cost a{position:relative;z-index:1}
  .sv-check-n{color:var(--muted);font-size:.78rem;margin:8px auto 0;max-width:640px}
  .sv-conn{list-style:none;display:grid;gap:12px;margin:14px 0 6px;padding:0;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr))}
  .sv-conn li{border:1px solid rgba(240,185,11,.3);border-radius:14px;background:rgba(240,185,11,.05);padding:12px 14px;min-width:0;display:flex;flex-direction:column}
  .sv-conn b{font-size:.88rem;color:var(--gold)}
  .sv-conn span{color:var(--muted);font-size:.76rem;line-height:1.55;margin:4px 0 8px;flex:1}
  .sv-conn code{display:block;padding:7px 9px;border-radius:8px;background:rgba(0,0,0,.35);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.74rem;color:var(--text);overflow-wrap:anywhere}
  .sv-copy{align-self:flex-start;margin-top:8px;background:transparent;color:var(--gold);border:1px solid rgba(240,185,11,.45);border-radius:999px;padding:4px 12px;font-size:.74rem;cursor:pointer}
  .sv-copy:hover,.sv-copy:focus-visible{background:rgba(240,185,11,.12);outline:none}
  .sv-ask{color:var(--gold);font-size:.84rem;line-height:1.5;margin:0 0 8px}
  .sv-what{color:var(--muted);font-size:.8rem;line-height:1.6;margin:0}
  .sv-cost{color:var(--muted);font-size:.75rem;line-height:1.5;margin:10px 0 0;opacity:.85}
  .sv-cost a{white-space:nowrap} /* "Open" and its arrow stay together; the example link lines up with the card (A-Z 23.11.) */
  .sv-curl{margin:6px 0 0;padding:9px 11px;border:1px solid var(--border);border-radius:10px;background:rgba(255,255,255,.03);white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-all;font-size:.72rem;line-height:1.5;max-width:100%}
  .sv-cost code{overflow-wrap:anywhere;word-break:break-all}
  .sv-buy-h{display:flex;justify-content:space-between;align-items:baseline;gap:12px;flex-wrap:wrap}
  .sv-buy-h h3{flex-basis:100%} /* the title has its own row: a short one ("The DeFi agent, on your position") pulled $0.10 up beside it and split the price row (A-Z 23.11.) */
  .sv-price{color:var(--gold);font-weight:600;font-size:.82rem;white-space:nowrap;font-variant-numeric:tabular-nums}
  .sv-bobai{font-size:.7rem;font-weight:500;opacity:.85}
  /* A price is one short figure and stays on one line. The x402 line carries a
     sentence ("0.10 USD1 per answer, or the same in $BOBAI…") and at 390px that
     sentence, kept on one line, pushed the whole page 37px wider than the phone
     (2026-09-03). Long ones wrap; the number is still the first thing read. */
  .sv-price-s{font-size:.72rem;white-space:normal;overflow-wrap:anywhere}
  .sv-needs-h{color:var(--text);font-size:.74rem;margin:12px 0 4px;font-weight:600;letter-spacing:.2px}
  .sv-needs{display:grid;grid-template-columns:auto 1fr;gap:2px 10px;font-size:.74rem;color:var(--muted);margin:0}
  .sv-needs dt{color:var(--text);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;min-width:0;overflow-wrap:anywhere}
  .sv-needs dd{margin:0;min-width:0;overflow-wrap:anywhere}
  .sv-how{border:1px solid var(--border);border-radius:var(--radius);background:rgba(240,185,11,.05);padding:14px 18px;margin-top:14px;
    color:var(--muted);font-size:.8rem;line-height:1.6}
  .sv-how b{color:var(--text)}
  .sv-steps{margin:10px 0 10px 20px;padding:0}.sv-steps li{margin:0 0 8px}.sv-how p{margin:0}
  .sv-caps{list-style:none;display:grid;gap:12px;margin:0;padding:0;grid-template-columns:repeat(auto-fill,minmax(min(100%,330px),1fr));align-items:start}
  .sv-capd{margin-top:6px}
  .sv-opt{margin:2px 0 10px}
  .sv-opt summary{cursor:pointer;font-size:.76rem;color:var(--gold);list-style:none;margin:2px 0 8px}
  .sv-opt summary::-webkit-details-marker{display:none}
  .sv-opt summary::before{content:'+ '}
  .sv-opt[open] summary::before{content:'– '}
  .sv-capd summary{cursor:pointer;font-size:.74rem;color:var(--gold);list-style:none}
  .sv-capd summary::-webkit-details-marker{display:none}
  .sv-capd summary::before{content:'+ '}
  .sv-capd[open] summary::before{content:'– '}
  .sv-caps li{border:1px solid var(--border);border-radius:14px;background:var(--card);padding:12px 14px;min-width:0}
  .sv-caps b{font-size:.85rem;display:inline}
  .sv-caps b a{color:var(--text);text-decoration:none;border-bottom:1px solid rgba(240,185,11,.35)}
  .sv-caps b a:hover{color:var(--gold)}
  .sv-caps span{display:block;color:var(--muted);font-size:.78rem;line-height:1.6;margin-top:4px}
  .sv-caps code{display:block;margin-top:8px;padding:7px 9px;border-radius:8px;background:rgba(0,0,0,.35);
    font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.72rem;color:var(--text);overflow-wrap:anywhere}
  .sv-limit{font-style:italic;opacity:.85}
  .sv-limit a{overflow-wrap:anywhere;word-break:break-all}
  /* four ways: 4 in a row, or 2 + 2 — never 3 + 1 with the holder way alone below (26.10.) */
  .sv .primer-do{grid-template-columns:1fr}
  @media (min-width:560px){.sv .primer-do{grid-template-columns:repeat(2,minmax(0,1fr))}}
  @media (min-width:960px){.sv .primer-do{grid-template-columns:repeat(4,minmax(0,1fr))}}
  /* four figures: four in a row or two over two (2026-10-26: auto-fit left the fourth alone on an open Fold, 3+1) */
  .sv-nums{display:grid;gap:12px;grid-template-columns:repeat(4,minmax(0,1fr));margin:18px 0 0}
  @media(max-width:759px){.sv-nums{grid-template-columns:repeat(2,minmax(0,1fr))}}
  .sv-num{border:1px solid var(--border);border-radius:14px;background:var(--card);padding:13px 15px;min-width:0}
  .sv-num b{display:block;font-family:'Space Grotesk',system-ui,sans-serif;font-size:1.5rem;color:var(--gold);
    font-variant-numeric:tabular-nums;line-height:1.1}
  .sv-num span{display:block;color:var(--muted);font-size:.74rem;line-height:1.45;margin-top:3px}
  /* A count that stands still needs its date next to it, or a reader cannot
     tell a quiet chain from a stale file. */
  .sv-num i{display:block;font-style:normal;opacity:.7;font-size:.68rem;margin-top:2px}
  .sv-not{padding-left:1.2em;margin-left:0} /* the bullets hung 8 px into the page margin (A-Z 23.11.) */
  .sv-not li{color:var(--muted);font-size:.84rem;line-height:1.65;margin-bottom:8px}
  .sv-not b{color:var(--text)}
</style>
</head>
<body>
<!-- Same shell as every other page on this site: aurora, a way back, a footer.
     A page that answers "what do you offer" is the wrong place to look like it
     was bolted on afterwards. -->
<div class="aur" aria-hidden="true"><i class="a1"></i><i class="a2"></i><i class="a3"></i><i class="a4"></i></div>
<div class="page">
  <nav><div class="nav">
    <a class="back-btn" href="/" title="Back to the Brain Terminal"><span>&larr;</span> Home</a>
    <a class="brand-link" href="/services">Services</a>
    <a class="nb" href="/registry">Brain Plaza</a>
    <a class="nb" href="https://pancakeswap.finance/swap?outputCurrency=0x245c386dcfed896f5c346107596141e5edcbffff&chain=bsc" target="_blank" rel="noopener" title="3% tax: set slippage to 6% in PancakeSwap">Buy $BOBAI</a>
  </div></nav>

<main class="sv">
  <!-- THE START (2026-11-03): the shared .hx start of every tool page (styles.css). The long lead became one sentence
       and one line of what is true; the jumps are the way in; the four ways fold under one line. -->
  <header class="sv-hero hx">
    <h1>What we can do <em>for you</em></h1>
    <p class="hx-claim">We measure BNB Chain and tell you what we found. <em>Free&nbsp;to&nbsp;look</em>, your first answer free, then $0.05.</p>
    <!-- THE FIRST ANSWER ON THE PAGE ITSELF (2026-11-15): the page told a visitor to open the scanner and paste an address;
         now the address goes in here and the scanner opens on it (/scanner?token=). The shared .hx-form of the Plaza. -->
    <form class="hx-form sv-check" action="/scanner" method="get" role="search" aria-label="Check a token">
      <input name="token" type="text" inputmode="text" autocomplete="off" spellcheck="false" placeholder="Paste any BNB Chain token address (0x…)" aria-label="Token address" required>
      <button type="submit">Check it, free</button>
    </form>
    <p class="sv-check-n">Depth, the cost of your trade at your size and the tax measured from real trades. No wallet.</p>
    <div class="hx-try" role="navigation" aria-label="On this page"><a class="hx-chip" href="#sv-pages">Open a page</a><a class="hx-chip" href="#sv-hire">Hire us</a><a class="hx-chip" href="#sv-agent">For your agent</a><a class="hx-chip" href="#sv-not">What we will not do</a></div>
    <p class="hx-trust"><span><span class="hx-dot"></span>Nothing signs, no wallet until you buy</span><span>Paid in USD1, one signature, no gas</span><span>Free with 1,000,000 $BOBAI: <a href="/pass">holder pass</a></span><span>5 a day free with a Binance Agent ID: <a href="/agent-id">sign the book</a></span><span><a href="#sv-pay">Other ways to pay</a></span></p>
    <details class="primer hx-more">
      <summary>Four ways to get the same work</summary>
      <p class="primer-what">Pick whichever suits you &mdash; they run the same code underneath.</p>
      <ul class="primer-do">
        <li><b>Open a page and look</b>Free, no account. Paste a token address, or browse the agent marketplace. This is where most people start.</li>
        <li><b>Your first answer is free</b>${N_DELIVERIES_CAP} specific questions we answer on request, handed over at once. The first answer from each agent is free and needs no wallet; after that $0.05 in USD1.</li>
        <li><b>Let your own AI call us</b>If you use an AI assistant that can call tools, it can use ours directly. One command to install.</li>
        <li><b>Hold $BOBAI, pay nothing</b>With 1,000,000 $BOBAI <span class="sv-busd" data-bobai="1000000"></span> in your wallet the per-answer route is free, 20 answers a day: one signature each, no transaction, the tokens stay yours. <a href="/pass">Use the holder pass</a>.</li>
      </ul>
      <p class="primer-how"><b>Not sure where to start?</b> Open <a href="/scanner">the Pool Scanner</a> and paste any BNB Chain token address. It shows you what a trade would really cost &mdash; the shortest way to see what kind of answers this whole site produces.</p>
    </details>
    <div class="sv-nums">
      <div class="sv-num"><b id="sv-agents">${nfb(REG.registered_ids)}</b><span>agent ids registered on BNB Chain</span></div>
      <div class="sv-num"><b id="sv-reach">${nfb(REG.reachability?.reachable)}</b><span>of them send any reply when contacted <i id="sv-when">${REG.measured_at ? 'census of ' + String(REG.measured_at).slice(0, 10) : ''}</i></span></div>
      <div class="sv-num"><b id="sv-asked">${ASKED_FLOOR ? ASKED_FLOOR.toLocaleString('en-US') : '&ndash;'}</b><span>requests answered for others — people, agents and registries</span></div>
      <div class="sv-num"><b>${DELIVERIES.length}</b><span>things you can hire us to deliver</span></div>
    </div>
  </header>

  <section class="sv-sec" id="sv-pages">
    <h2>Open a page</h2>
    <p class="sv-sub">Nothing to install, nothing to connect. Each of these answers one question and shows its working.</p>
    <div class="sv-grid">
${PAGES.map(card).join('\n')}
    </div>
  </section>

  <section class="sv-sec" id="sv-hire">
    <h2>Hire us to deliver it</h2>
    <p class="sv-sub">${N_DELIVERIES_CAP} answers we produce on request, each priced the same and each one a measurement rather than an opinion. They exist because a page you have to read is not the same as an answer delivered to your agent while you are asleep.</p>
    <div class="sv-grid">
${DELIVERIES.map(delivery).join('\n')}
    </div>
    <p class="sv-plain"><b>Or just ask.</b> Each of these agents takes a question in plain words over A2A (<code>message/send</code> at its endpoint): it says what it understood, what is still missing, and hands back the request filled in — so another agent never has to read this page to hire one.</p>
    <!-- ONE WAY FIRST (2026-10-28, operator's choice after a stranger's read: "four ways, x402 in five assets, escrow,
         holder pass, $BOBAI at half — I could not tell which one to use in 2 minutes"): the page names one way to pay,
         USD1 per answer; every other way is here, whole, one tap away. -->
    <p class="sv-plain" id="sv-pay" style="scroll-margin-top:84px"><b>How to pay: the first answer free, then USD1.</b> Open a card with <b>Ask</b>, then press <b>Get the answer</b>: your first answer from each agent comes back free, no wallet needed. After that your wallet signs a 0.05 USD1 transfer (EIP-3009 &mdash; you only sign, we send it, you pay no gas) and the answer appears on the card. An agent does the same with the curl under &ldquo;For developers&rdquo;: the 402 names the price, it signs, sends the request again, and the answer comes straight back.</p>
    <details class="sv-how"><summary><b>Other ways to pay, and what protects you.</b></summary>
      <ol class="sv-steps">
        <li><b>Other coins, same route.</b> $U signs exactly like USD1. USDC works by standard x402 (through Permit2: one approve of USDC to Permit2 before the first payment). A plain transfer whose hash you send is taken in USD1, or in $BOBAI at half price (below), not in USDC. <b>Half price in $BOBAI:</b> $0.025 worth, sent directly at the 402&rsquo;s quote &mdash; what arrives stays $BOBAI, never sold. <b>Holding 1,000,000 $BOBAI:</b> free, one signature, no transaction (<a href="/pass">holder pass</a>).</li>
        <li><b>Or through escrow (ERC-8183).</b> Ask the agent for a quote, fund the job on-chain, and the agent delivers on-chain. The contract holds your 0.05 $U until then; if nothing is delivered by the expiry, claimRefund returns all of it. Set the expiry at least 8 days after funding (the 7-day dispute window plus one day) &mdash; a shorter one cannot be delivered.</li>
        <li><b>Listed where agents shop.</b> The same agents are on Brain Plaza, Marque, Mandate and Dolphin.</li>
      </ol>
    <p>We never hold your key: the hire panel hands you unsigned calls and you send them from your own wallet. The price above is what the agent quotes when asked — if it ever quotes something else, the quote wins and the page is wrong.</p></details>
  </section>

  <section class="sv-sec" id="sv-agent">
    <h2>Point your own agent at us</h2>
    <p class="sv-sub">The same measurements, callable. This is the machine-readable half of the site, and the half a machine can pay for. <span id="sv-paid"></span></p>
    <!-- CONNECT IN ONE LINE (2026-11-15): the endpoint and the install command were behind "Show the 11 tools" and a folded
         "four ways"; a developer comes for exactly these lines. Free, no key, the same tools as the lists below. -->
    <ul class="sv-conn" aria-label="Connect your agent">
      <li><b>MCP server</b><span>Claude, Cursor, any MCP client: add this URL. Free, no key.</span><code>https://brainonbnb.com/mcp</code><button type="button" class="sv-copy" data-copy="https://brainonbnb.com/mcp">Copy</button></li>
      <li><b>Skill, one command</b><span>Claude Code, Codex, Cursor and more: the pre-trade check runs on your machine.</span><code>npx skills add https://brainonbnb.com</code><button type="button" class="sv-copy" data-copy="npx skills add https://brainonbnb.com">Copy</button></li>
      <li><b>A2A, in plain words</b><span>message/send with one text part: &ldquo;price of $BOBAI&rdquo;, &ldquo;find an agent that rebalances&rdquo;, or a token address.</span><code>https://agent.brainonbnb.com/a2a</code><button type="button" class="sv-copy" data-copy="https://agent.brainonbnb.com/a2a">Copy</button></li>
    </ul>
    <script>document.querySelectorAll('.sv-copy').forEach(function(b){b.addEventListener('click',function(){var t=b.getAttribute('data-copy'),done=function(){b.textContent='Copied';setTimeout(function(){b.textContent='Copy'},1600)};if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(t).then(done,function(){})}})})</script>
${GROUPS.filter(([k]) => (CAPABILITIES[k] || []).length).map(([k, title, sub]) => `    <h3 class="sv-needs-h" id="sv-g-${k}" style="margin:18px 0 4px;font-size:.85rem;scroll-margin-top:84px">${esc(title)}</h3>
    <p class="sv-sub" style="margin-bottom:10px">${esc(sub)}</p>
    <details class="sv-capsw"><summary>Show the ${CAPABILITIES[k].length} ${CAPABILITIES[k].length === 1 ? 'tool' : 'tools'}</summary>
    <ul class="sv-caps">
${CAPABILITIES[k].map(capRow).join('\n')}
    </ul></details>`).join('\n')}
  </section>

  <section class="sv-sec">
    <h2>If it helped you</h2>
    <p class="sv-sub">Everything free here stays free, and every answer carries a short thank-you saying so. A tip is welcome and never required; it changes nothing about the answers.</p>
    <ul class="sv-not">
      <li><b>Over x402, in one step.</b> <a href="${esc(THANKS.tip.x402)}">${esc(THANKS.tip.x402.replace('https://', ''))}</a> answers 402; set the amount with <code>?usd=</code> (0.10 to 1000), paid in USDC or USD1 on BNB Smart Chain.</li>
      <li><b>Or in BNB</b> to the DeFi agent, <a href="https://bscscan.com/address/${DEFI_WALLET}">${DEFI_WALLET.slice(0, 6)}…${DEFI_WALLET.slice(-4)}</a>.</li>
      <li><b>Where it goes.</b> ${esc(THANKS.tip.what_it_does)}</li>
    </ul>
  </section>

  <section class="sv-sec" id="sv-not">
    <h2>What we will not do</h2>
    <p class="sv-sub">Worth as much as the list above, and shorter.</p>
    <ul class="sv-not">
      <li><b>We do not sign anything for you.</b> Every path that moves money hands you unsigned calls. This service holds no key of yours and could not spend your funds if it wanted to.</li>
      <li><b>We do not tell you what to buy.</b> Every service here returns a measurement and its window. What a correction is worth, or whether a position is a good idea, is a judgement about risk and not a quantity in a pool.</li>
      <li><b>We do not invoke anything that writes.</b> The dispatcher calls read-only tools. Anything that signs, sends, swaps or orders is listed for you to call yourself.</li>
      <li><b>We do not fill in a number we could not read.</b> A figure that could not be measured renders as a dash, never as a zero — on this page too.</li>
    </ul>
  </section>

</main>

<footer><div class="fi2">
  <div class="fb"><img src="/logo-sm.webp" width="96" height="96" alt=""><span>BOBAI</span></div>
  <div class="fm">
    <p>Everything here is generated from <code>worker-agent/catalog.js</code> &middot; the same offer a machine reads at <a href="https://agent.brainonbnb.com/stats" rel="noopener">/stats</a> &middot; the code is published at <a href="/source">/source</a></p>
    <p style="margin-top:6px;opacity:.75">Made by <a href="/">Brain On BNB AI</a> &middot; <a href="/registry">Brain Plaza</a> &middot; <a href="/scanner">Pool Scanner</a> &middot; <a href="/whitepaper">Whitepaper</a></p>
    <p style="margin-top:6px;opacity:.75"><a href="/">Home</a> &middot; <a href="/token">Token</a> &middot; <a href="/defi">DeFi Agent</a> &middot; <a href="/registry">Brain Plaza</a> &middot; <a href="/roadmap">Brainmap</a> &middot; <a href="/faq">Questions</a> &middot; <a href="/archive">Archive</a> &middot; <a href="/library">Source code</a></p>
  </div>
</div></footer>
</div>
<script>
// Live counts only, from the same endpoints anybody else can call. A count
// baked into this file at build time would start drifting the moment it was
// written; a dash says "we could not read this just now", which is true, and a
// zero would say something that is not.
// A $BOBAI amount always with its dollars (2026-10-09): the pool's own price, read now; nothing shown if it fails.
fetch('/api/price').then(function(r){ return r.json(); }).then(function(p){
  var u = +p.price_usd; if (!(u > 0)) return;
  document.querySelectorAll('.sv-busd').forEach(function(s){ s.textContent = '(≈ $' + Math.round(+s.dataset.bobai * u).toLocaleString('en-US') + ' today)'; });
}).catch(function(){});
(function(){
  var el = function(id){ return document.getElementById(id); };
  var nf = function(n){ return Number(n).toLocaleString('en-US'); };
  // Same two steps the home page takes, deliberately: the file /registry is
  // built from, then the census worker's live high-water mark, which may only
  // RAISE the figure. Taking the worker unconditionally once made the home page
  // show three thousand fewer agents than the marketplace it linked to.
  fetch('/api-registry.json', {cache:'no-store'}).then(function(r){ return r.ok ? r.json() : Promise.reject(0); })
    .then(function(d){
      var floor = Number(d.registered_ids) || 0;
      if (floor) el('sv-agents').textContent = nf(floor);
      if (d.reachability && d.reachability.reachable != null) el('sv-reach').textContent = nf(d.reachability.reachable);
      if (d.measured_at) el('sv-when').textContent = 'census of ' + String(d.measured_at).slice(0, 10);
      return fetch('https://agent.brainonbnb.com/census', {cache:'no-store'})
        .then(function(r){ return r.ok ? r.json() : null; })
        .then(function(cs){
          var live = cs && cs.highest_id ? Number(cs.highest_id) : 0;
          if (live > floor) el('sv-agents').textContent = nf(live);
        });
    }).catch(function(){});
  fetch('https://agent.brainonbnb.com/stats', {cache:'no-store'}).then(function(r){ return r.ok ? r.json() : Promise.reject(0); })
    .then(function(d){
      var n = d.asked && d.asked.total;
      if (n != null) el('sv-asked').textContent = nf(n);
      // Paid, honestly: what other agents paid, with our own test purchases
      // named separately rather than added in. Live, so the sentence is never
      // a number that has gone stale.
      var fs = d.earned && d.earned.from_strangers, st = d.earned && d.earned.self_tests;
      if (fs) {
        var own = st && st.totalUsd1 !== '0.00' ? ' Our own test purchases ($' + st.totalUsd1 + ') are counted separately.' : '';
        el('sv-paid').textContent = fs.totalUsd1 === '0.00'
          ? 'No other agent has paid for an answer yet.' + own
          : 'Other agents have paid $' + fs.totalUsd1 + ' in stablecoins (USD1, $U, USDC) for ' + fs.count + ' answer' + (fs.count === 1 ? '' : 's') + ' so far.' + own;
      }
    }).catch(function(){});
})();
</script>
<script>
  // the cards' fields into the Plaza's hire flow (2026-10-13): required ones checked, the request written out as a
  // sentence the agent reads (understand.js), then /registry?hire=<agent>&task=<…> — wallet, quote and escrow there
  document.querySelectorAll('.sv-form').forEach(function (f) {
    // the fields as one checked request: { bad } or { task } (also used by the holder button below)
    f.readTask = function () {
      var msg = f.querySelector('.sv-form-msg'), parts = [], bad = null;
      f.querySelectorAll('input,textarea').forEach(function (el) {
        var v = el.value.trim(), opt = /optional/.test(el.placeholder || ''), k = el.name;
        if (!v) { if (!opt && !bad) bad = k + ' is needed'; return; }
        if ((k === 'address' || k === 'token') && !/^0x[0-9a-fA-F]{40}$/.test(v)) { if (!bad) bad = k + ' must be an address (0x and 40 characters)'; return; }
        if (k === 'holdings') {
          var rows = v.split(/\\n+/).map(function (l) { var m = l.match(/(0x[0-9a-fA-F]{40})\\D+([\\d.,]+)/); return m ? '$' + m[2].replace(/,/g, '') + ' (' + m[1] + ')' : null; });
          if (!rows.length || rows.some(function (r) { return !r; })) { if (!bad) bad = 'holdings: one line each, a token address then its dollars'; return; }
          parts.push('I hold ' + rows.join(' and ')); return;
        }
        parts.push(k === 'capitalUsd' || k === 'amountUsd' ? '$' + v.replace(/^\\$/, '') : k === 'levels' ? v + ' levels' : k === 'bandPct' ? 'band ' + v + '%' : k === 'position' ? (/^0x[0-9a-fA-F]{40}$/.test(v) ? 'range check for the v3 positions held by ' + v : f.dataset.service === 'rebalance_plan' ? 'range check for v3 position ' + v : 'position ' + v) : k + ' ' + v);
      });
      // a mistake in a field under "More options" opens that fold, so the field it names can be seen (2026-10-24)
      if (bad) { f.querySelectorAll('.sv-opt').forEach(function (d) { if ([].some.call(d.querySelectorAll('input,textarea'), function (x) { return x.value.trim(); })) d.open = true; }); msg.textContent = bad + '.'; return null; }
      msg.textContent = '';
      return f.dataset.name + ': ' + (parts.join(', ') || 'as described');
    };
  });
</script>
<script>
  // THE BUTTON PAYS THE WAY THE PAGE NAMES (2026-10-28, operator: "Knopf zahlt direkt in USD1"). It took every buyer to
  // the escrow on /registry (a quote, an on-chain job, an 8-day window) while the page now names one way: USD1 per
  // answer. Connect, one EIP-3009 signature over 0.10 USD1 to the x402 wallet (no transaction, no gas: the agent sends
  // it, the money goes from the buyer straight to that wallet), and the answer comes back on the card. The balance is
  // read before anything is signed. No wallet, or no USD1: the escrow and the holder pass are named with their links.
  (function () {
    var AGENT = 'https://agent.brainonbnb.com', USD1 = '0x8d0d000ee44948fc98c9b98a4fa4921476f08b0d', wallet = null;
    var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
    var escrow = function (f, task) { return '<a href="/registry?hire=' + encodeURIComponent(f.dataset.agent) + '&task=' + encodeURIComponent(task.slice(0, 300)) + '">hire it through the escrow on Brain Plaza</a>'; };
    document.querySelectorAll('.sv-form').forEach(function (f) {
      f.addEventListener('submit', async function (e) {
        e.preventDefault();
        var task = f.readTask(); if (!task) return;
        var out = f.querySelector('.sv-holder-out'), btn = f.querySelector('button[type=submit]');
        var eth = window.ethereum || window.BinanceChain;
        out.hidden = false;
        btn.disabled = true;
        try {
          // THE FIRST ANSWER FREE (2026-12-09): asked without a wallet; the agent answers at once if this caller has not had
          // its free answer, and only a 402 goes on to the wallet and the 0.05 USD1 signature
          var url = AGENT + '/answer?service=' + encodeURIComponent(f.dataset.service), body = JSON.stringify({ task: task });
          out.textContent = 'Asking the agent…';
          var t = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: body });
          var terms = await t.json().catch(function () { return {}; });
          if (t.ok && terms.ok) { out.innerHTML = '<b>' + esc(terms.name || f.dataset.name) + '</b>: free, your first answer from this agent<br>' + esc(terms.summary || 'Answered.') + '<details><summary>Everything it returned</summary><pre>' + esc(JSON.stringify(terms, null, 2)) + '</pre></details>'; btn.disabled = false; return; }
          if (t.status !== 402) throw new Error(terms.error || terms.reason || 'HTTP ' + t.status);
          if (!eth || !eth.request) { out.innerHTML = 'Your free answer from this agent is used; the next costs 0.05 USD1. No browser wallet here: open this page in the browser of MetaMask, Binance Web3 Wallet or Trust Wallet, or ' + escrow(f, task) + '.'; btn.disabled = false; return; }
          if (!wallet) { var acc = await eth.request({ method: 'eth_requestAccounts' }); wallet = String(acc && acc[0] || '').toLowerCase(); }
          if (!/^0x[0-9a-f]{40}$/.test(wallet)) throw new Error('no account');
          if (String(await eth.request({ method: 'eth_chainId' })).toLowerCase() !== '0x38') { out.textContent = 'Switching your wallet to BNB Chain…'; await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0x38' }] }); }
          var a = (terms.accepts || []).filter(function (x) { return String(x.asset).toLowerCase() === USD1 && x.extra && (x.extra.assetTransferMethod === 'eip3009' || x.extra.transferMethod === 'eip3009'); })[0];
          if (t.status !== 402 || !a) throw new Error(terms.error || terms.reason || 'no USD1 price came back (HTTP ' + t.status + ')');
          var value = String(a.amount || a.maxAmountRequired);
          var bal = await eth.request({ method: 'eth_call', params: [{ to: USD1, data: '0x70a08231' + wallet.slice(2).padStart(64, '0') }, 'latest'] });
          if (BigInt(bal) < BigInt(value)) { out.innerHTML = '<span class="sv-no">This wallet holds less than 0.05 USD1.</span> <a href="https://pancakeswap.finance/swap?outputCurrency=0x8d0D000Ee44948FC98c9B98A4FA4921476f08B0d&chain=bsc" target="_blank" rel="noopener">Get USD1 on BNB Chain</a> first, or ' + escrow(f, task) + ', or answer free with 1,000,000 $BOBAI (Holder? Free).'; btn.disabled = false; return; }
          var nonce = '0x' + Array.from(crypto.getRandomValues(new Uint8Array(32))).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
          var auth = { from: wallet, to: a.payTo, value: value, validAfter: '0', validBefore: String(Math.floor(Date.now() / 1000) + 600), nonce: nonce };
          var typed = { primaryType: 'TransferWithAuthorization', domain: { name: a.extra.name, version: a.extra.version, chainId: 56, verifyingContract: a.asset },
            types: { EIP712Domain: [{ name: 'name', type: 'string' }, { name: 'version', type: 'string' }, { name: 'chainId', type: 'uint256' }, { name: 'verifyingContract', type: 'address' }],
              TransferWithAuthorization: [{ name: 'from', type: 'address' }, { name: 'to', type: 'address' }, { name: 'value', type: 'uint256' }, { name: 'validAfter', type: 'uint256' }, { name: 'validBefore', type: 'uint256' }, { name: 'nonce', type: 'bytes32' }] },
            message: auth };
          out.textContent = 'Your free answer from this agent is used. Sign 0.05 USD1 in your wallet: a signature, no transaction, no gas.';
          var sig = await eth.request({ method: 'eth_signTypedData_v4', params: [wallet, JSON.stringify(typed)] });
          out.textContent = 'Signed. Paying and asking the agent…';
          var pay = btoa(JSON.stringify({ x402Version: 1, scheme: 'exact', network: a.network, payload: { signature: sig, authorization: auth } }));
          var r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'X-PAYMENT': pay }, body: body });
          var j = await r.json().catch(function () { return {}; });
          if (r.ok && j.ok) out.innerHTML = '<b>' + esc(j.name || f.dataset.name) + '</b>: paid ' + esc(j.paid || '0.05 USD1') + (j.tx ? ' (<a href="https://bscscan.com/tx/' + esc(j.tx) + '" rel="noopener">transaction</a>)' : '') + '<br>' + esc(j.summary || 'Answered.') + '<details><summary>Everything it returned</summary><pre>' + esc(JSON.stringify(j, null, 2)) + '</pre></details>';
          else out.innerHTML = '<span class="sv-no">Not answered:</span> ' + esc(j.reason || j.error || ('HTTP ' + r.status)) + (j.payment ? '<br>' + esc(j.payment) : '');
        } catch (e) { out.textContent = 'Not sent' + (e && e.message ? ': ' + e.message : '') + '.'; }
        btn.disabled = false;
      });
    });
  })();
</script>
<script>
  // HALF PRICE IN $BOBAI, RIGHT ON THE CARD (2026-11-01, operator: the button). Every card said "or $0.05 in $BOBAI" and
  // only a script could do it. The tokens stay in the income wallet, never sold. $BOBAI has no signature payment, so this
  // is one transfer and its hash. The input is asked first with an empty hash: what the agent cannot work costs nothing.
  // A hash that was sent is kept on the card, so pressing again retries it and never pays twice.
  (function () {
    var AGENT = 'https://agent.brainonbnb.com', BOBAI = '0x245c386dcfed896f5c346107596141e5edcbffff', NONE = '0x' + '0'.repeat(64), wallet = null;
    var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
    var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
    var word = function (h) { return h.replace(/^0x/, '').padStart(64, '0'); };
    document.querySelectorAll('.sv-form .sv-bobai').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        var f = btn.closest('.sv-form'), out = f.querySelector('.sv-holder-out'), task = f.readTask();
        if (!task) return;
        var eth = window.ethereum || window.BinanceChain;
        out.hidden = false;
        if (!eth || !eth.request) { out.innerHTML = 'No browser wallet here. Open this page in the browser of MetaMask, Binance Web3 Wallet or Trust Wallet.'; return; }
        btn.disabled = true;
        try {
          if (!wallet) { var acc = await eth.request({ method: 'eth_requestAccounts' }); wallet = String(acc && acc[0] || '').toLowerCase(); }
          if (!/^0x[0-9a-f]{40}$/.test(wallet)) throw new Error('no account');
          if (String(await eth.request({ method: 'eth_chainId' })).toLowerCase() !== '0x38') { out.textContent = 'Switching your wallet to BNB Chain…'; await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0x38' }] }); }
          var url = AGENT + '/answer?service=' + encodeURIComponent(f.dataset.service);
          // a hash names no payer, so the wallet goes along as the input where a card needs one and names none
          var body = JSON.stringify(/0x[0-9a-fA-F]{40}/.test(task) || !/^(health_factor|lp_position_plan)$/.test(f.dataset.service) ? { task: task } : { task: task, address: wallet });
          var post = function (hash) { return fetch(url, { method: 'POST', headers: Object.assign({ 'content-type': 'application/json' }, hash ? { 'PAYMENT-SIGNATURE': hash } : {}), body: body }); };
          if (!f.bobaiTx) {
            out.textContent = 'Asking the price…';
            var t = await post(null), terms = await t.json().catch(function () { return {}; });
            if (t.ok && terms.ok) { out.innerHTML = '<b>' + esc(terms.name || f.dataset.name) + '</b>: free, your first answer from this agent (nothing was paid)<br>' + esc(terms.summary || 'Answered.') + '<details><summary>Everything it returned</summary><pre>' + esc(JSON.stringify(terms, null, 2)) + '</pre></details>'; btn.disabled = false; return; }
            var a = (terms.accepts || []).filter(function (x) { return String(x.asset).toLowerCase() === BOBAI; })[0];
            if (t.status !== 402 || !a) throw new Error(terms.error || 'no $BOBAI price came back (HTTP ' + t.status + ')');
            var dry = await post(NONE);
            if (dry.status === 422) { var d = await dry.json().catch(function () { return {}; }); out.innerHTML = '<span class="sv-no">Nothing was paid.</span> ' + esc(d.error || 'The agent needs more input.'); btn.disabled = false; return; }
            var value = BigInt(a.amount || a.maxAmountRequired), tokens = (value / 10n ** 18n).toString();
            var bal = BigInt(await eth.request({ method: 'eth_call', params: [{ to: BOBAI, data: '0x70a08231' + word(wallet) }, 'latest'] }));
            if (bal < value) { out.innerHTML = '<span class="sv-no">This wallet holds less than ' + esc(tokens) + ' $BOBAI.</span> <a href="/buy" target="_blank" rel="noopener">Buy on PancakeSwap</a> (3% tax, 6% slippage).'; btn.disabled = false; return; }
            out.textContent = 'Send ' + tokens + ' $BOBAI in your wallet: one transaction, a little gas.';
            f.bobaiTx = await eth.request({ method: 'eth_sendTransaction', params: [{ from: wallet, to: BOBAI, gas: '0x7a120', data: '0xa9059cbb' + word(a.payTo.toLowerCase()) + word(value.toString(16)) }] });
          }
          out.textContent = 'Sent. Waiting for the chain…';
          var rc = null;
          for (var i = 0; i < 40 && !rc; i++) { rc = await eth.request({ method: 'eth_getTransactionReceipt', params: [f.bobaiTx] }).catch(function () { return null; }); if (!rc) await sleep(1500); }
          if (rc && rc.status === '0x0') { f.bobaiTx = null; throw new Error('the transfer failed on chain, nothing was paid'); }
          out.textContent = 'On chain. The agent is working…';
          var r = null, j = {};
          for (var k = 0; k < 4; k++) { r = await post(f.bobaiTx); j = await r.json().catch(function () { return {}; }); if (r.ok && j.ok) break; if (r.status !== 402) break; await sleep(3000); }
          var link = '<a href="https://bscscan.com/tx/' + esc(f.bobaiTx) + '" rel="noopener">transaction</a>';
          if (r.ok && j.ok) { f.bobaiTx = null; out.innerHTML = '<b>' + esc(j.name || f.dataset.name) + '</b>: paid ' + esc(j.paid || 'in $BOBAI') + ' (' + link + ')<br>' + esc(j.summary || 'Answered.') + '<details><summary>Everything it returned</summary><pre>' + esc(JSON.stringify(j, null, 2)) + '</pre></details>'; }
          else out.innerHTML = '<span class="sv-no">Not answered yet:</span> ' + esc(j.reason || j.error || ('HTTP ' + r.status)) + '. Your payment is kept (' + link + '): press the button again, it will not pay twice.';
        } catch (e) { out.textContent = 'Not sent' + (e && e.message ? ': ' + e.message : '') + '.'; }
        btn.disabled = false;
      });
    });
  })();
</script>
<script>
  // HOLDERS ANSWER FOR FREE, RIGHT ON THE CARD (2026-10-24, operator chose variant A: the holder pass was used 0 times
  // while 65 wallets held the line — it lived on /pass alone). Connect, one signature (no transaction, no gas, the tokens
  // stay), and the answer comes back here; the agent checks the balance on the chain at every use.
  (function () {
    var AGENT = 'https://agent.brainonbnb.com', wallet = null;
    var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
    var hex = function (s) { return '0x' + Array.from(new TextEncoder().encode(s)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join(''); };
    document.querySelectorAll('.sv-form .sv-holder').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        var f = btn.closest('.sv-form'), out = f.querySelector('.sv-holder-out'), task = f.readTask();
        if (!task) return;
        var eth = window.ethereum || window.BinanceChain;
        out.hidden = false;
        if (!eth || !eth.request) { out.innerHTML = 'No browser wallet here. Open this page in the browser of MetaMask, Binance Web3 Wallet or Trust Wallet, or see <a href="/pass">the holder pass</a>.'; return; }
        btn.disabled = true;
        try {
          if (!wallet) { var acc = await eth.request({ method: 'eth_requestAccounts' }); wallet = String(acc && acc[0] || '').toLowerCase(); }
          if (!/^0x[0-9a-f]{40}$/.test(wallet)) throw new Error('no account');
          var issued = new Date().toISOString(), message = 'BOBAI holder pass\\nwallet: ' + wallet + '\\nissued: ' + issued;
          out.textContent = 'Sign the holder pass in your wallet: a message, no transaction, no gas.';
          var sig = await eth.request({ method: 'personal_sign', params: [hex(message), wallet] });
          out.textContent = 'Signed. The agent is working…';
          var r = await fetch(AGENT + '/answer?service=' + encodeURIComponent(f.dataset.service), { method: 'POST', headers: { 'content-type': 'application/json', 'PAYMENT-SIGNATURE': 'bobai-holder ' + wallet + ' ' + issued + ' ' + sig }, body: JSON.stringify({ task: task }) });
          var j = await r.json().catch(function () { return {}; });
          if (r.ok && j.ok) out.innerHTML = '<b>' + esc(j.name || f.dataset.name) + '</b> — free with your holder pass<br>' + esc(j.summary || 'Answered.') + '<details><summary>Everything it returned</summary><pre>' + esc(JSON.stringify(j, null, 2)) + '</pre></details>';
          else out.innerHTML = '<span class="sv-no">Not answered:</span> ' + esc(j.reason || j.error || ('HTTP ' + r.status)) + (r.status === 402 ? '<br>The pass needs 1,000,000 $BOBAI in the signing wallet. <a href="/pass">Check your wallet on /pass</a>, or ask it above: the first answer is free, then $0.05.' : '');
        } catch (e) { out.textContent = 'Not sent' + (e && e.message ? ': ' + e.message : '') + '.'; }
        btn.disabled = false;
      });
    });
  })();
</script>
<script>
  // a sale ends by itself (2026-10-28): its words go the moment it is over, without a rebuild (worker-agent/sell.js SALE_UNTIL)
  document.querySelectorAll('.sv-sale[data-until]').forEach(function (s) { if (Date.now() >= Date.parse(s.dataset.until)) s.remove(); });
</script>
<script>
  // A REAL ANSWER, READABLE (2026-11-20, A-Z: "See a real answer, free" opened a wall of raw JSON for a person): the answer
  // opens under the link — what was asked, when, how long it took, then the JSON indented in its own scroll box, and the
  // raw link for an agent. Without JavaScript the link still opens the JSON itself.
  function usd(n) { n = Number(n); if (!isFinite(n)) return '?'; var a = Math.abs(n); return (n < 0 ? '-$' : '$') + (a >= 1e6 ? (a / 1e6).toFixed(2) + 'M' : a >= 1e4 ? (a / 1e3).toFixed(1) + 'k' : a >= 100 ? Math.round(a).toLocaleString('en-US') : a.toFixed(2)); }
  function pct(n, d) { return Number(n).toFixed(d == null ? 2 : d) + '%'; }
  function plain(j) {
    var r = j.result || {}, p = r.plan || {}, out = [];
    try {
      if (j.service === 'health_factor' && r.position) { var x = r.position; out.push('Health factor ' + Number(x.health_factor).toFixed(2) + ' · ' + String(x.verdict || '').replace(/[.]$/, '') + (x.liquidatable ? ' · liquidatable now' : '')); out.push('Borrowed ' + usd(x.borrowed_usd) + ' against ' + usd(x.collateral_usd) + ' of collateral · headroom ' + usd(x.headroom_usd) + ' before liquidation'); }
      else if (j.service === 'grid_plan' && p.grid) { out.push(p.grid.levels + ' levels for ' + usd(p.grid.capital_usd) + ' of ' + ((p.token && p.token.symbol) || 'the token') + ', ' + pct(p.grid.band_pct, 0) + ' either side of the price, every ' + pct(p.grid.spacing_pct)); if (p.economics) out.push('One round trip costs ' + pct(p.economics.round_trip_cost_pct) + '; each completed cycle ' + (p.economics.net_per_completed_cycle_pct >= 0 ? 'earns ' : 'loses ') + pct(Math.abs(p.economics.net_per_completed_cycle_pct))); if (p.warnings && p.warnings[0]) out.push(p.warnings[0].split('. ').slice(-1)[0]); }
      else if (j.service === 'lp_tier_plan' && p.best_tier_for_your_size) { out.push('Best paying tier for ' + usd(p.capital_considered_usd) + ': ' + p.best_tier_for_your_size + ' · most capital sits in ' + p.most_capital_tier); if (p.move_worth_it) out.push('Moving from ' + p.move_worth_it.from + ' to ' + p.move_worth_it.to + ' earned ' + usd(p.move_worth_it.extra_fees_usd_per_window) + ' more in the ' + Math.round((p.measured_window && p.measured_window.minutes) || 60) + ' minutes measured; at that rate the move (about ' + usd(p.move_worth_it.assumed_move_cost_usd) + ') pays back in ' + Number(p.move_worth_it.hours_to_break_even_if_this_rate_held != null ? p.move_worth_it.hours_to_break_even_if_this_rate_held : p.move_worth_it.windows_to_break_even).toFixed(1) + ' hours'); else if (p.no_move_because) out.push(p.no_move_because); }
      if (!out.length && (p.verdict || r.verdict)) out.push(String(p.verdict || r.verdict).split('. ').slice(0, 2).join('. ').replace(/([^.])$/, '$1.'));
      if (j.service === 'yield_plan' && p.best_available) out.push(p.markets_read + ' Venus markets read; the best one you can enter has ' + usd(p.best_available.available_liquidity_usd) + ' available');
      if (j.service === 'rebalance_plan' && p.legs) out.push(p.legs.map(function (l) { return l.symbol + ': ' + l.action + (l.cost_usd != null ? ' (costs ' + usd(l.cost_usd) + ')' : ''); }).join(' · '));
    } catch (e) {}
    return out.filter(Boolean).slice(0, 3);
  }
  document.querySelectorAll('a.sv-example').forEach(function (a) {
    a.addEventListener('click', function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      var box = a.nextElementSibling && a.nextElementSibling.classList.contains('sv-ex-box') ? a.nextElementSibling : null;
      if (box) { box.remove(); return; }
      box = document.createElement('div'); box.className = 'sv-ex-box';
      box.style.cssText = 'margin:10px 14px 0;border:1px solid rgba(240,185,11,.3);border-radius:12px;padding:12px 14px;background:rgba(0,0,0,.25);font-size:.8rem';
      box.textContent = 'Reading the answer…'; a.after(box);
      fetch(a.href).then(function (r) { return r.json(); }).then(function (j) {
        box.textContent = '';
        var head = document.createElement('p'); head.style.margin = '0 0 8px';
        var when = j.produced_at ? new Date(j.produced_at).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : '';
        head.textContent = (j.task ? j.task : (j.name || j.service || '')) + (when ? ' · answered ' + when : '') + (j.took_ms ? ' · in ' + (j.took_ms / 1000).toFixed(1) + ' s' : '');
        var pre = document.createElement('pre'); pre.style.cssText = 'margin:0;max-height:340px;overflow:auto;white-space:pre-wrap;word-break:break-word;font-size:.72rem;line-height:1.45';
        pre.textContent = JSON.stringify(j.result || j, null, 2);
        var raw = document.createElement('a'); raw.href = a.href; raw.target = '_blank'; raw.rel = 'noopener'; raw.textContent = 'the raw JSON, as an agent gets it ↗'; raw.style.cssText = 'display:inline-block;margin-top:8px;color:var(--gold,#f0b90b)';
        // IN PLAIN WORDS FIRST (A-Z 24.11. C8: the box opened on "borrowed_usd": 2383482.00033859): two or three lines a
        // person reads, figures rounded, then the JSON folded underneath
        var lines = plain(j), sum = document.createElement('div'); sum.style.cssText = 'margin:0 0 10px;display:grid;gap:4px;font-size:.86rem;line-height:1.5;color:var(--text,#f3ece6)';
        lines.forEach(function (l) { var p = document.createElement('div'); p.textContent = l; sum.appendChild(p); });
        var det = document.createElement('details'), su = document.createElement('summary'); su.textContent = 'The whole answer (JSON)'; su.style.cssText = 'cursor:pointer;color:var(--muted,#a0a2c0);margin:0 0 6px';
        det.append(su, pre); if (!lines.length) det.open = true;
        box.append(head, sum, det, raw);
      }).catch(function () { box.textContent = 'The answer could not be read just now — '; var r = document.createElement('a'); r.href = a.href; r.textContent = 'open it directly'; box.append(r); });
    });
  });
</script>
</body>
</html>
`;
}

// ── self-test ────────────────────────────────────────────────────────────
if (SELFTEST) {
  const problems = [];
  const own = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'own-agents.json'), 'utf8'));
  for (const p of checkAgentIds(own)) problems.push(p);

  // The drift check has to fail when there is drift, or it is decoration.
  const broken = JSON.parse(JSON.stringify(own));
  broken.agents['health-factor'].id = 999999;
  if (!checkAgentIds(broken).length) problems.push('the agent-id check passed a receipt that disagrees with the catalog');

  const html = page();
  for (const d of DELIVERIES) {
    if (d.agent && !html.includes(String(d.agent))) problems.push(`agent ${d.agent} is missing from the page`);
    if (!d.agent && !html.includes(esc(d.x402))) problems.push(`${d.id} has no escrow agent and the page does not show its x402 door`);
    if (html.includes('#null')) problems.push('a delivery is credited to agent #null');
    // The service description must be the catalog's, not a retyped one.
    if (!html.includes(esc(d.what).slice(0, 60))) problems.push(`${d.id} does not carry the catalog's own description`);
  }
  // the real request (2026-10-28): with an example body known, the card shows it as a curl, holdings as an array
  EXAMPLE_REQ = { rebalance_plan: { body: { params: { holdings: [{ token: '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c', usd: 700 }] } } } };
  const withReq = page(); EXAMPLE_REQ = {};
  if (!withReq.includes(esc("curl -s -X POST 'https://agent.brainonbnb.com/answer?service=rebalance_plan'"))) problems.push('a known example body is not shown as a curl on its card');
  if (!withReq.includes(esc('"holdings":[{"token"'))) problems.push('the example body does not carry holdings as an array');
  // one way to pay (2026-10-28): the card's button signs USD1 by EIP-3009 on the page; the escrow is a link, never the button
  if (!html.includes('eth_signTypedData_v4') || !html.includes("TransferWithAuthorization: [") || html.includes("location.href = '/registry?hire='") || (html.match(/>Get the answer &rarr;<\/button>/g) || []).length !== DELIVERIES.length) problems.push('the card button does not ask, then pay 0.05 USD1 on the page (or still sends the buyer to the escrow)');
  // the free first answer is shown on the card, before any wallet is asked for (2026-12-09)
  if ((html.match(/free, your first answer from this agent/g) || []).length < 2 || html.indexOf("if (t.ok && terms.ok)") > html.indexOf('eth_requestAccounts')) problems.push('a free first answer is not shown on the card before the wallet is asked for');
  // the sale's words leave the page at the sale's own end (2026-10-28): every data-until is sell.js SALE_UNTIL
  const saleEnd = (fs.readFileSync(path.join(ROOT, 'worker-agent', 'sell.js'), 'utf8').match(/SALE_UNTIL = Date\.UTC\((\d+), (\d+), (\d+), (\d+)\)/) || []).slice(1).map(Number);
  const saleIso = saleEnd.length === 4 ? new Date(Date.UTC(...saleEnd)).toISOString().replace('.000Z', 'Z') : null;
  const untils = [...html.matchAll(/class="sv-sale" data-until="([^"]+)"/g)].map((m) => m[1]);
  // the sale is over (5.11. 12:00 UTC): its spans left the page; one may come back for a next sale, and then it must end on time
  if (!untils.every((u) => u === saleIso) || /0\.01[^<]{0,40}5 Nov/.test(html.replace(/<span class="sv-sale"[\s\S]*?<\/span>/g, ''))) problems.push(`the sale text is not all inside .sv-sale spans ending at sell.js SALE_UNTIL (${saleIso}): ${untils.join(', ') || 'none'}`);
  for (const group of Object.keys(CAPABILITIES)) {
    for (const c of CAPABILITIES[group]) {
      if (!html.includes(esc(c.name))) problems.push(`capability "${c.name}" (${group}) is not rendered`);
    }
  }
  if (/>\s*0\s*</.test(html.replace(/[\s\S]*?<main/, '').replace(/<script[\s\S]*/, ''))) {
    problems.push('a bare zero was rendered where a dash belongs');
  }

  console.log('\nServices page self-test');
  if (problems.length) { for (const p of problems) console.log('  x ' + p); process.exit(1); }
  console.log(`  ${DELIVERIES.length} deliveries and every capability group render`);
  console.log('  every description comes from the catalog, not from this file');
  console.log('  the agent ids agree with the registration receipts');
  console.log('  a receipt that disagrees is caught');
  console.log('\nno problems.');
  process.exit(0);
}

const own = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'own-agents.json'), 'utf8'));
const problems = checkAgentIds(own);
if (problems.length) {
  console.error('refusing to build — the catalog and the registration receipts disagree:');
  for (const p of problems) console.error('  x ' + p);
  process.exit(1);
}

// The requests tile used to open with a dash and stay that way for as long as
// /stats took to answer — up to eight seconds on a cold worker, read as a
// stranger. The count at build time is baked in as a floor, the same way the
// census floor works: the live figure replaces it when it arrives and can only
// be larger, since the counter never goes down.
ASKED_FLOOR = await fetch('https://agent.brainonbnb.com/stats', { signal: AbortSignal.timeout(20000) })
  .then((r) => (r.ok ? r.json() : null)).then((d) => Number(d?.asked?.total) || 0).catch(() => 0);
if (!ASKED_FLOOR) console.warn('  /stats did not answer at build time — the requests tile opens with a dash until the live figure arrives');
await Promise.all(DELIVERIES.map((d) => fetch(`https://agent.brainonbnb.com/example?service=${d.id}`, { signal: AbortSignal.timeout(30000) })
  .then((r) => (r.ok ? r.json() : null)).then((j) => { if (j?.request?.body?.params) EXAMPLE_REQ[d.id] = j.request; }).catch(() => {})));
const missingReq = DELIVERIES.filter((d) => !EXAMPLE_REQ[d.id]).map((d) => d.id);
if (missingReq.length) console.warn(`  no example request for ${missingReq.join(', ')}: those cards keep the body built from the field names`);
const html = page();
fs.writeFileSync(OUT, html);
console.log(`wrote ${path.relative(ROOT, OUT)} (${(Buffer.byteLength(html) / 1024).toFixed(1)} KB)`);
console.log(`  ${PAGES.length} pages · ${DELIVERIES.length} deliveries · ${Object.values(CAPABILITIES).flat().length} agent capabilities`);
