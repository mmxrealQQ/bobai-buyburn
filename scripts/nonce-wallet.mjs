#!/usr/bin/env node
// A throwaway wallet for the nonce measurement (scripts/nonce-measure.mjs), made on this machine.
// The key goes straight into .env (gitignored) and is never printed; only the address is.
//
//   node scripts/nonce-wallet.mjs        -> writes NONCE_TEST_PRIVATE_KEY + NONCE_TEST_ADDRESS into .env, prints the address
//
// Send it about 0.0005 BNB on BNB Chain; the whole measurement spends ~0.00001 BNB of gas.
import fs from 'node:fs';
import path from 'node:path';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';

const ENV = path.resolve(import.meta.dirname, '..', '.env');
const env = fs.existsSync(ENV) ? fs.readFileSync(ENV, 'utf8') : '';
const have = env.match(/^NONCE_TEST_ADDRESS=(0x[0-9a-fA-F]{40})$/m);
if (/^NONCE_TEST_PRIVATE_KEY=/m.test(env)) {
  console.log('A test wallet is already in .env:', have ? have[1] : '(address line missing)');
  process.exit(0);
}
const key = generatePrivateKey();
const addr = privateKeyToAccount(key).address;
fs.appendFileSync(ENV, (env && !env.endsWith('\n') ? '\n' : '')
  + '# throwaway wallet for the nonce library measurement (1 Dec 2026): holds only test gas\n'
  + `NONCE_TEST_PRIVATE_KEY=${key}\nNONCE_TEST_ADDRESS=${addr}\n`);
console.log('Test wallet written to .env (the key is not shown).');
console.log('Address:', addr);
console.log('Send it about 0.0005 BNB on BNB Chain, then: node --env-file=.env scripts/nonce-measure.mjs');
