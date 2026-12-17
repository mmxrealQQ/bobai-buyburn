#!/usr/bin/env node
// PRIVATE READ FOR AGENTS, held offline (2026-12-17): skills/bsc-pool-depth/scripts/private.mjs runs one of the skill's
// scripts with every read sent through the Nym mixnet. What must never slip:
//   1  no tunnel package: nothing is read, the script is not started, exit 3
//   2  the tunnel does not come up: the same
//   3  the far side still sees this machine's address: the same
//   4  the route is proven: the script runs, every read it makes goes through the tunnel, the process opens no
//      connection to a host it reads, stdout is the script's own output and the report is one line on stderr
//   5  a leak is a connection straight to a host that was read through the tunnel, and nothing else (both ways)
// The tunnel here is a stand-in package in a temp folder and the echo a server on 127.0.0.1: nothing leaves the
// machine. The real thing was run by hand on 17.12. (CAKE and BOBAI, 73 and 43 reads, no leak).
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http';
import { spawn } from 'node:child_process';
import { leaksOf, median, NYM_OWN } from '../skills/bsc-pool-depth/scripts/private-lib.mjs';
const ROOT = path.resolve(import.meta.dirname, '..'), RUN = path.join(ROOT, 'skills', 'bsc-pool-depth', 'scripts', 'private.mjs');
let pass = 0, fail = 0; const is = (what, ok, more = '') => { console.log((ok ? 'PASS  ' : 'FAIL  ') + what + (more && !ok ? ' — ' + more : '')); ok ? pass++ : fail++; };
const src = fs.readFileSync(RUN, 'utf8');

// the echo, on this machine: what a direct request sees
const echo = http.createServer((q, s) => { s.end('ip=203.0.113.9\nloc=XX\n'); }); await new Promise((r) => echo.listen(0, '127.0.0.1', r));
const ECHO = `http://127.0.0.1:${echo.address().port}/trace`;

// a stand-in for the two Nym packages: comes up, fails, or shows the same address, as FAKE_MODE says; every read it
// carries is written to FAKE_LOG
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-private-'));
const put = (rel, text) => { const f = path.join(dir, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
put('node_modules/@nymproject/mix-fetch/package.json', '{"name":"@nymproject/mix-fetch","version":"0.0.0","type":"module","main":"dist/index.js"}');
put('node_modules/@nymproject/mix-fetch/dist/index.js', 'export const standIn = true;\n');
put('node_modules/@nymproject/mix-fetch/dist/request.js', `export const pickSignal = (input, init) => init && init.signal;
export const toMixRequest = async (input, init) => ({ url: String(input && input.url ? input.url : input), init: { method: (init && init.method) || 'GET' } });
export const toResponse = (raw) => new Response(raw);
export const withSignal = (work) => work;\n`);
put('node_modules/@nymproject/mix-tunnel/package.json', '{"name":"@nymproject/mix-tunnel","version":"0.0.0","type":"module","main":"dist/node/node.js","exports":{".":{"node":"./dist/node/node.js","default":"./dist/node/node.js"}}}');
put('node_modules/@nymproject/mix-tunnel/dist/node/node.js', `import fs from 'node:fs';
const mode = process.env.FAKE_MODE || 'ok';
console.log('[smolmix] starting tunnel...');                         // the real package prints its progress like this
export const getMixTunnel = async () => ({
  setupMixTunnel: async (opts) => { fs.appendFileSync(process.env.FAKE_LOG, 'SETUP ' + JSON.stringify(opts) + '\\n'); if (mode === 'down') throw new Error('tunnel error: no exit answered'); },
  mixFetch: async (url) => { if (String(url).includes('/trace')) return 'ip=' + (mode === 'same' ? '203.0.113.9' : '198.51.100.7') + '\\nloc=T1\\n';
    fs.appendFileSync(process.env.FAKE_LOG, 'READ ' + new URL(url).host + '\\n'); return '{"stand-in":"no chain here"}'; },
  disconnectMixTunnel: async () => {},
});\n`);
const run = (mode, cwd, extra = []) => new Promise((res) => {
  const log = path.join(dir, 'log-' + mode + '-' + Math.random().toString(36).slice(2, 7) + '.txt'); fs.writeFileSync(log, '');
  const p = spawn(process.execPath, [RUN, '--echo=' + ECHO, ...extra, 'scan', '0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82'], { cwd, env: { ...process.env, FAKE_MODE: mode, FAKE_LOG: log, NYM_MIX_FETCH_DIR: '' } });
  let out = '', err = ''; p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (err += d));
  const kill = setTimeout(() => p.kill(), 110000);
  p.on('close', (code) => { clearTimeout(kill); const lines = fs.readFileSync(log, 'utf8').split('\n').filter(Boolean);
    let rep = null; try { rep = JSON.parse(err.split('\n').find((l) => l.startsWith('{"private_read"')) || 'null'); } catch { rep = null; }
    res({ code, out, err, rep, reads: lines.filter((l) => l.startsWith('READ ')).map((l) => l.slice(5)), setups: lines.filter((l) => l.startsWith('SETUP ')).length }); });
});

const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-private-none-'));
const none = await run('ok', empty);
is('1 the tunnel package is not installed: exit 3, nothing on stdout, the install line on stderr', none.code === 3 && none.out === '' && /NOT PRIVATE, nothing was read/.test(none.err) && /npm install @nymproject\/mix-fetch@3\.1\.2/.test(none.err), JSON.stringify({ code: none.code, out: none.out.slice(0, 80), err: none.err.slice(0, 160) }));
const down = await run('down', dir);
is('2 the tunnel does not come up: three tries, then exit 3; the script was not started and no read was carried', down.code === 3 && down.out === '' && down.setups === 3 && down.reads.length === 0 && /NOT PRIVATE, nothing was read/.test(down.err) && down.rep && down.rep.private_read === false && down.rep.leaks.length === 0, JSON.stringify({ code: down.code, setups: down.setups, reads: down.reads.length, rep: down.rep }));
const same = await run('same', dir);
is('3 the far side still sees this machine\'s address: not private, exit 3, no read', same.code === 3 && same.out === '' && same.reads.length === 0 && /own address/.test(same.err), JSON.stringify({ code: same.code, reads: same.reads.length, err: same.err.slice(0, 200) }));
const ok = await run('ok', dir);
const rpcHosts = [...new Set(ok.reads)];
is('4 the route is proven: the script runs and its reads go through the tunnel', ok.rep && ok.rep.private_read === true && ok.rep.exit && ok.rep.exit.ip === '198.51.100.7' && ok.reads.length >= 2 && rpcHosts.some((h) => /publicnode|bnbchain|defibit|blastapi|pocket/.test(h)), JSON.stringify({ code: ok.code, reads: ok.reads.length, hosts: rpcHosts.slice(0, 4), rep: ok.rep && ok.rep.exit }));
is('4b the process opened a connection to the echo alone: none to a host it read, and the report says no leak', ok.rep && ok.rep.connections_opened.every((s) => s.startsWith('127.0.0.1:')) && ok.rep.leaks.length === 0 && Object.values(ok.rep.hosts).every((h) => h.route === 'mixnet'), JSON.stringify(ok.rep && { opened: ok.rep.connections_opened, leaks: ok.rep.leaks }));
is('4c stdout carries nothing of the tunnel: its progress lines are on stderr', !/smolmix/.test(ok.out) && /\[smolmix\] starting tunnel/.test(ok.err) && /private read: on, the far side sees 198\.51\.100\.7/.test(ok.err), JSON.stringify({ out: ok.out.slice(0, 120) }));
is('4d the exit code is the script\'s own (the stand-in chain answers nothing, so the scan fails: 1), not 3 or 4', ok.code === 1, String(ok.code));
is('4e every tunnel comes to its gateway under a name of its own, and is told to leave an exit that does not answer', /clientId: 'bsc-pool-depth-' \+ process\.pid \+ '-' \+ n/.test(src) && /iprAttemptTimeoutMs: 8000, iprMaxAttempts: 5/.test(src));

// THE LEAK RULE, both ways
is('5 a connection straight to a host that was read through the tunnel is a leak', leaksOf(['brainonbnb.com:443', 'bsc.publicnode.com:443', 'gw.example:9001'], ['bsc.publicnode.com', 'api.gopluslabs.io'], 'brainonbnb.com').join() === 'bsc.publicnode.com:443');
is('5b the echo, the gateway and Nym\'s directory are none; nor is a routed host nobody connected to', leaksOf(['brainonbnb.com:443', 'validator.nymtech.net:443', 'gw.example:9001'], ['bsc.publicnode.com', 'brainonbnb.com'], 'brainonbnb.com').length === 0 && NYM_OWN.test('validator.nymtech.net') && !NYM_OWN.test('bsc.publicnode.com') && !NYM_OWN.test('nymtech.net.evil.example'));
is('5c median of an empty list is null, of three values the middle one', median([]) === null && median([9, 1, 5]) === 5);

// THE DOOR IN THE SOURCE
const door = src.indexOf('globalThis.fetch = function'), started = src.indexOf("await import(pathToFileURL(path.join(HERE, name + '.mjs')).href)");
is('6 the door is in place before the script is loaded, and the only direct requests are the echo and Nym\'s own directory', door > 0 && started > door && (src.match(/\bdirect\(/g) || []).length === 2 && /mine = traceOf\(await \(await direct\(ECHO/.test(src) && /if \(NYM_OWN\.test\(u\.host\)\) \{[^}]*return direct\(input, init\); \}/.test(src));
is('6b only the skill\'s own scripts can be run, by name', /const SCRIPTS = \['scan', 'preflight', 'route', 'tiers', 'ranges'\];/.test(src) && /if \(!SCRIPTS\.includes\(name\)\) stop\(2/.test(src));

echo.close(); fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(empty, { recursive: true, force: true });
console.log(`\nskill-private-regressions: ${fail ? fail + ' FAIL' : 'all ' + pass + ' pass'}`);
process.exit(fail ? 1 : 0);
