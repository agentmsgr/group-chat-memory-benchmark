// The whole chat: every older message is pasted in, in full. Usually the most accurate, and the most tokens.
import { line } from '../lib.mjs';
export default () => {
  let group, seen = [];
  return {
    name: 'whole-chat', about: 'every older message pasted in, in full',
    start: g => { group = g; seen = []; },
    add: m => { seen.push(m); },
    recall: async ({ recent }) => {
      const inView = new Set(recent.map(m => m.id));
      return seen.filter(m => !inView.has(m.id)).map(m => line(group, m, Infinity)).join('\n');
    },
  };
};
