// make-gas-gift-wallet.mjs (2026-11-30, one-off, run by the operator): creates the Agent ID gas gift wallet
// (worker-agent/agent-id-gas.js). Writes GAS_GIFT_PRIVATE_KEY to .env, puts it as a secret on bobai-agent, prints the
// address only. Refuses when the key exists already. node scripts/make-gas-gift-wallet.mjs
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENV = path.join(ROOT, '.env');
const text = fs.readFileSync(ENV, 'utf8');
if (/^GAS_GIFT_PRIVATE_KEY=/m.test(text)) { console.log('GAS_GIFT_PRIVATE_KEY is in .env already - nothing done.'); process.exit(0); }
const key = generatePrivateKey();
fs.appendFileSync(ENV, `${text.endsWith('\n') ? '' : '\n'}# Agent ID gas gift wallet (2026-11-30): 0.0001 BNB once to Agent ID holders without gas; secret on bobai-agent\nGAS_GIFT_PRIVATE_KEY=${key}\n`);
const address = privateKeyToAccount(key).address;
console.log('written to .env, address', address);
const r = spawnSync('npx', ['wrangler', 'secret', 'put', 'GAS_GIFT_PRIVATE_KEY', '--config', path.join(ROOT, 'worker-agent', 'wrangler.toml')], { input: key, stdio: ['pipe', 'inherit', 'inherit'], shell: process.platform === 'win32', cwd: ROOT });
console.log(r.status === 0 ? `secret set on bobai-agent. Gift wallet: ${address}` : `wrangler failed (exit ${r.status}); the key is in .env, set it with: npx wrangler secret put GAS_GIFT_PRIVATE_KEY --config worker-agent/wrangler.toml`);
