// Replays memory text another program wrote: a JSONL file with one {"group", "ask", "memory"} line per ask.
// This is how a system that can't run inside this program (a hosted service, a closed system) is scored
// with the same answering model and grader as every other row.
import { readFileSync } from 'node:fs';
export default ({ file, name = 'from-file', about = 'memory text read from a file' } = {}) => {
  if (!file) throw new Error('--contexts <file.jsonl> is required for from-file');
  const byKey = new Map(readFileSync(file, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)).map(r => [r.group + '|' + r.ask, r]));
  let group;
  return {
    name, about,
    start: g => { group = g; },
    recall: async ({ ask }) => {
      const r = byKey.get(group.name + '|' + ask.id);
      if (!r) throw new Error('no memory line for ' + group.name + ' ' + ask.id);
      return { text: r.memory ?? '', ms: r.ms };
    },
  };
};
