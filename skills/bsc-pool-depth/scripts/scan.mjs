#!/usr/bin/env node
// Command-line front end for the pool scan.
//
// Every measurement, guard and caveat lives in scanner-scan.mjs, which is the
// same file the website's MCP tool imports and which sits on top of the same
// chain layer the browser scanner uses. This file only turns an argument into
// an address and a result into stdout.
//
// Both scanner-scan.mjs and scanner-chain.mjs are pulled in at build time from
// the site's own source (see scripts/build-skill.mjs) rather than kept here as
// copies, so a fix to a fee table or an impact formula reaches this skill on
// the next build instead of drifting quietly out of date.
//
// Usage:  node scan.mjs <token-or-pool-address>
//         node scan.mjs https://bscscan.com/token/0x…
import { scan } from './scanner-scan.mjs';
import { secondReadOf } from './scanner-chain.mjs';

const parseInput = (s) => {
  const m = String(s || '').match(/0x[a-fA-F0-9]{40}/);
  return m ? m[0].toLowerCase() : null;
};

const arg = process.argv.slice(2).find((a) => !a.startsWith('--'));
const addr = parseInput(arg);
if (!addr) {
  console.error('Usage: node scan.mjs <bsc-token-or-pool-address>');
  console.error('Accepts a bare address or any BscScan / DexScreener / PancakeSwap link containing one.');
  process.exit(2);
}
try {
  // process.env is passed only so that GOPLUS_APP_KEY / GOPLUS_APP_SECRET are
  // picked up if you have set your own. Nothing is bundled here: the contract
  // properties come back as "unavailable" without a key, because GoPlus's free
  // quota is per IP and a busy one is exhausted before you ask. Everything else
  // this prints is measured on-chain and needs no account at all.
  const answer = await scan(addr, process.env);
  // A SECOND WITNESS (2026-12-19): the scan read from nodes other companies run. The token's supply, this pool and the
  // pool that prices BNB are asked once more at ONE block of BNB Chain's own node (bsc-dataseed.bnbchain.org) and of
  // the scan's node, and `secondRead` says whether the two agree: same, differ or unread. Two or three reads; with
  // private.mjs they travel through the mixnet like every other. --no-second-read leaves it out.
  if (!process.argv.includes('--no-second-read')) answer.secondRead = await secondReadOf(answer);
  console.log(JSON.stringify(answer, null, 2));
} catch (e) {
  console.log(JSON.stringify({
    error: e.headline || 'Scan failed.',
    detail: e.detail || e.message || String(e),
    address: addr,
  }, null, 2));
  process.exit(1);
}
