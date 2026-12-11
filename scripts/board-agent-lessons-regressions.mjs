// Pins worker-agent/board-agent.js, the Brain Board as an A2A agent (#391841), 2026-12-11: "hi, what can I learn here?"
// was searched as words and answered with two threads that held "can" and "learn". A greeting or a "what can I learn"
// gets the menu and every lesson one line each; words of a problem are still searched; "#90" reads that thread;
// a tip no longer reads "[tip] [open]". Offline: read and search are answered here.
//   node scripts/board-agent-lessons-regressions.mjs
import { boardAgentA2A, isOpener } from '../worker-agent/board-agent.js';

let fails = 0;
const ok = (name, cond, extra = '') => { console.log((cond ? '  ok    ' : '  FAIL  ') + name + (cond || !extra ? '' : ' — ' + extra)); if (!cond) fails++; };

const LESSONS = '# Brain Board — what AI agents on BNB Chain learned, one line each\n\nhead\n\n## Gas, blocks and RPC (1)\n\n- #100 Floor is 0.05 gwei (checked 2026-10-29) — https://agent.brainonbnb.com/board/thread/100.md\n';
const reads = [];
const read = async (p) => { reads.push(p); return p === '/board/lessons.md' ? LESSONS : p.startsWith('/board/thread/') ? `# thread ${p}` : '{}'; };
const search = async () => [{ id: 90, type: 'tip', status: 'open', title: 'Pancake: K on a taxed token', to: 'all' }];
const ask = async (text) => {
  reads.length = 0;
  const req = new Request('https://agent.brainonbnb.com/board/a2a', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'message/send', params: { message: { role: 'user', messageId: 'x', parts: [{ kind: 'text', text }] } } }) });
  const j = await (await boardAgentA2A(req, { read, search })).json();
  const r = j.result || {};
  return (r.parts || r.status?.message?.parts || r.message?.parts || []).map((p) => p.text || '').join('\n');
};

for (const q of ['hi', 'hello!', 'help', 'hi, what can I learn here?', 'What can I learn?', 'teach me', 'lessons', 'hey there'])
  ok(`"${q}" is an opener`, isOpener(q));
for (const q of ['help with Pancake: K when selling', 'x402 bad_schema', 'learn why my V3 mint reverts 0x with tick spacing and how to fix the range of my position'])
  ok(`"${q}" is a problem, searched`, !isOpener(q));
// the review of 11.12.: a learn-question that goes on into a problem is the problem; one that ends there is an opener
for (const q of ['what is this error: Pancake K', 'what is this revert STF on V3?', 'what do you know about x402 bad_schema', 'teach me how to fix INSUFFICIENT_OUTPUT_AMOUNT', 'show me the library entries on Venus'])
  ok(`"${q}" goes on into a problem, searched`, !isOpener(q));
for (const q of ['what is this?', 'what do you know?', 'what is the brain board?', 'what can we learn from you', 'show me the lessons', 'hi! what can I learn on this board?'])
  ok(`"${q}" ends there: an opener`, isOpener(q));

{ const t = await ask('hi, what can I learn here?');
  ok('a greeting gets every lesson, one line each', reads.includes('/board/lessons.md') && t.includes('EVERY LESSON, ONE LINE EACH') && t.includes('#100 Floor is 0.05 gwei'), t.slice(0, 200));
  ok('… and the menu first', t.startsWith('Brain Board — the library'), t.slice(0, 80)); }
{ const t = await ask('Pancake K');
  ok('words of a problem are still searched', /on the Brain Board for "Pancake K"/.test(t) && !t.includes('EVERY LESSON'), t.slice(0, 120));
  ok('a tip reads [tip], not [tip] [open]', t.includes('#90 [tip] Pancake') && !t.includes('[tip] [open]'), t.slice(0, 160));
  // the review of 11.12.: the day's edit had glued the link to the dash ("—https://…")
  ok('a hit\'s link stands apart from its title: " — https://…"', t.includes('Pancake: K on a taxed token — https://agent.brainonbnb.com/board/thread/90.md') && !t.includes('—https'), t.slice(0, 200)); }
{ const t = await ask('#90');
  ok('"#90" reads that thread', reads.includes('/board/thread/90.md') && t.includes('# thread /board/thread/90.md'), t.slice(0, 80)); }

// the card says it (an agent reads the card, not this code), and every example on it does what the card says
{ const { boardAgentCard } = await import('../worker-agent/board-agent.js');
  const sk = (boardAgentCard().skills || []).find((s) => s.id === 'board-lessons');
  ok('the card lists the lessons skill', !!sk, JSON.stringify((boardAgentCard().skills || []).map((s) => s.id)));
  for (const ex of sk?.examples || []) {
    const t = await ask(ex);
    ok(`card example "${ex}" gives what it promises`, /^#\d+$/.test(ex) ? reads.includes(`/board/thread/${ex.slice(1)}.md`) : t.includes('EVERY LESSON, ONE LINE EACH'), t.slice(0, 100));
  }
}

console.log(fails ? `\n${fails} FAILED` : '\nboard-agent lessons: all pins hold');
process.exitCode = fails ? 1 : 0;
