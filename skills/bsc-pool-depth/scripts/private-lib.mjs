// What private.mjs decides after a run, kept apart so it can be asked without starting a tunnel.
//
// A LEAK is a connection this process opened straight to a host whose reads were meant to go through the tunnel.
// `opened` are "host:port" strings of every outbound connection, `routed` the hosts read through the tunnel, and the
// echo host is asked directly once on purpose, so it is no leak even when it was also read through the tunnel.
export const hostOf = (s) => String(s).slice(0, String(s).lastIndexOf(':'));
export function leaksOf(opened, routed, echoHost) {
  const set = new Set(routed);
  return [...new Set(opened)].filter((s) => set.has(hostOf(s)) && hostOf(s) !== echoHost);
}
export const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
// Nym's own hosts: the tunnel asks them for the network's gateways while it comes up
export const NYM_OWN = /(^|\.)nymtech\.net$|(^|\.)nym\.com$/;
