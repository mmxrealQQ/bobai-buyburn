// WHAT WE MEASURED ABOUT ONE AGENT, AS SENTENCES (2026-12-15).
//
// /agent/<id> is the page most visitors from outside open first (19 of 45 on 15.12.) and the one Bing and Google
// fetch. Its HTML carried one sentence: the agent's own description and the score. Everything we measure — the daily
// pulse, the score part by part, the paid jobs — was drawn by the page's script from /chart/<id>, so a search engine
// that does not run it, and every agent reading the page without a browser, got the agent's words and none of ours.
//
// These are the same figures the script draws, read from the same chart record, as plain sentences. Plain text: the
// caller escapes them. Only what the record holds is said; a part that is missing is left out, never guessed.
const day = (s) => String(s || '').slice(0, 10);
const ms = (n) => (n < 1000 ? `${n} ms` : `${(n / 1000).toFixed(1)} s`);
const short = (a) => `${String(a).slice(0, 6)}…${String(a).slice(-4)}`;

export function agentFacts(c) {
  if (!c || typeof c !== 'object') return [];
  const out = [];
  const p = c.pulse, p30 = p && p.last_30d;
  if (p30 && p30.days_measured > 0 && p30.uptime_pct != null) {
    out.push(`Daily pulse: it answered on ${p30.uptime_pct}% of ${p30.days_measured} measured days (30-day window)`
      + `${p30.median_ms != null ? `, in ${ms(p30.median_ms)} at the median` : ''}.`
      + `${p.since ? ` We ask once a day, since ${day(p.since)}.` : ''}`);
  }
  const st = c.state;
  if (st && (st.state === 'up' || st.state === 'down')) out.push(`Now: ${st.state}${st.at ? `, since ${day(st.at)}` : ''}.`);
  const parts = c.evidence && Array.isArray(c.evidence.parts) ? c.evidence.parts.filter((x) => x && x.part && x.max > 0) : [];
  if (parts.length) out.push(`The score, part by part: ${parts.map((x) => `${x.part} ${x.points} of ${x.max}${x.basis ? ` (${x.basis})` : ''}`).join('; ')}.`);
  const speaks = Array.isArray(c.speaks) ? c.speaks.filter((s) => typeof s === 'string' && /^[a-z0-9 .-]{1,12}$/i.test(s)) : [];
  const nT = Array.isArray(c.tools) ? c.tools.length : 0, nS = Array.isArray(c.skills) ? c.skills.length : 0;
  if (speaks.length || nT || nS) {
    const has = [nT ? `${nT} tool${nT === 1 ? '' : 's'}` : '', nS ? `${nS} skill${nS === 1 ? '' : 's'}` : ''].filter(Boolean).join(' and ');
    out.push(`${speaks.length ? `Speaks ${speaks.map((s) => s.toUpperCase()).join(', ')}` : 'It'}${has ? `${speaks.length ? ' and' : ''} names ${has}` : ''}.`);
  }
  if (/^0x[0-9a-fA-F]{40}$/.test(String(c.owner || ''))) out.push(`Registered on the ERC-8004 identity registry of BNB Smart Chain, owned by ${short(c.owner)}.`);
  return out;
}
