// Writes dashboard/api-agent-index.json from the published census (dashboard/api-agents.json): the agent charts a
// search engine may keep. The Plaza publish (erc8004-publish.mjs) writes the same file with every run; this is for the
// day the rule changes between two runs.   node scripts/build-agent-index.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { agentIndexFile } from '../shared/agent-index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const census = JSON.parse(fs.readFileSync(path.join(ROOT, 'dashboard', 'api-agents.json'), 'utf8'));
const out = agentIndexFile(census.agents, census.measured_at);
if (out.count < 50 || out.count > out.answered * 0.6) { console.error(`refused: ${out.count} of ${out.answered} would be indexable — outside what the rule gives on a whole census`); process.exit(1); }
fs.writeFileSync(path.join(ROOT, 'dashboard', 'api-agent-index.json'), JSON.stringify(out) + '\n');
console.log(`${out.count} of ${out.answered} agent charts may be indexed (measured ${out.measured_at})`);
