// THE SCANNER'S OWN POLICY (2026-12-16). Private read needs three things the site's policy refuses, and only the
// scanner gets them: WebAssembly may compile ('wasm-unsafe-eval'), a worker may start from a blob (the tunnel runs in
// one), and the page may open wss: connections (the mixnet names its gateways at run time, so no list can be written)
// and ask Nym's API where the network is. The scanner's line in dashboard/_headers is the site's line put through
// this function; scripts/private-read-regressions.mjs holds the two together.
export function scannerCsp(siteCsp) {
  let csp = String(siteCsp).trim();
  const widen = (dir, add) => { if (!csp.includes(dir + ' ')) throw new Error('directive missing: ' + dir); csp = csp.replace(dir + ' ', () => dir + ' ' + add + ' '); };
  widen("script-src 'self'", "'wasm-unsafe-eval'");
  widen("connect-src 'self'", 'wss: https://validator.nymtech.net');
  return csp + "; worker-src 'self' blob:";
}
export const cspLineOf = (headers, block) => {
  // a path may head more than one block (the scanner has one for its cache rule, one for its policy): look in each
  const lines = String(headers).replace(/\r/g, '').split('\n');
  for (let i = 0; i < lines.length; i++) if (lines[i].trim() === block)
    for (let k = i + 1; k < lines.length && /^\s+\S/.test(lines[k]); k++) if (lines[k].trim().startsWith('Content-Security-Policy:')) return lines[k].trim().slice('Content-Security-Policy:'.length).trim();
  return null;
};
