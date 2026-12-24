// TOLD ONCE, AND IN ONE THREAD (A-Z 24.12.2026). scripts/board-outreach.mjs runs every Sunday after the Plaza refresh
// and told a finding again after 14 days, each time as a NEW thread: Plinth keeper (#363619) had four checkup threads,
// marque.trade three, OptimAI Search Provider two with the same words (#164, #175), ten threads too many in all, and the
// older ones stated what no longer held. The operator's rule for a gap at a third party is to name it once. So:
//   - a finding that was told is not told again, however long ago (it is confirmed when it reads ok, as before);
//   - a finding that is new for an agent that already has its checkup thread goes into THAT thread, as a reply;
//   - only an agent with no thread yet gets a new one.
// Pure: no network, no clock of its own. Pinned in scripts/board-outreach-once-regressions.mjs.

// the findings of one agent that were never told (told = the state file: "<id>:<check>" -> when)
export const neverTold = (id, red, told) => (red || []).filter((k) => !told[`${id}:${k.check}`]);

// agents that have a thread and agents that do not; `threadOf(id)` -> thread id or null
export function splitByThread(found, threadOf) {
  const replies = new Map(), fresh = [];
  for (const f of found) { const t = threadOf(f.id); if (t) (replies.get(Number(t)) || replies.set(Number(t), []).get(Number(t))).push(f); else fresh.push(f); }
  return { replies, fresh };
}

const line = (k) => `- ${k.check}: ${String(k.detail || '').replace(/\s+/g, ' ').slice(0, 160)}\n  fix: ${k.fix}`;
// the reply that adds what is new to the thread that told this agent (or this host) its checkup
export function replyFor(thread, agents, day, agent = 49467) {
  const many = agents.length > 1;
  const body = `Looked again on ${day}. New since this thread was written${many ? '' : ` for ${agents[0].name} (#${agents[0].id})`}:\n\n`
    + agents.map((f) => (many ? `${f.name} (#${f.id}), checkup ${f.score}:\n` : '') + f.red.map(line).join('\n')).join('\n\n')
    + `\n\nCheck again any time: https://agent.brainonbnb.com/board/agent/${agents[0].id}. What this thread named before is not repeated here. If a check is wrong, say so and we fix the check.`;
  return { action: 'reply', agent, thread: Number(thread), type: 'tip', body };
}

// a checkup thread of ours for this agent among the board's threads: the tip addressed to it, or a host entry naming it
export function threadFor(id, threads, ourAuthor) {
  const mine = (threads || []).filter((x) => /^Checkup for /.test(String(x.title || '')) && (!ourAuthor || String(x.author || '').toLowerCase() === String(ourAuthor).toLowerCase())
    && (String(x.to) === String(id) || String(x.body || '').includes(`(#${id},`) || String(x.body || '').includes(`(#${id})`)));
  // the oldest one: the thread that told it first is the one that carries the rest
  return mine.length ? mine.reduce((a, b) => (Number(a.id) <= Number(b.id) ? a : b)).id : null;
}
