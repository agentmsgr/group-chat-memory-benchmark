// Plain keyword search (BM25) over older messages: the 10 best matches for the question, oldest first.
import { line } from '../lib.mjs';
const STOP = new Set('the and for are but not you all any can her was one our out his has had how its may new now old see two who did get got him let put say she too use what when where which why with this that from they them then than were will would could should about there their here have been into just like some more most much very your yours also only over such these those each other after before what does whats whos did didnt dont doesnt we us me my is it in of to on at by be do so if or as an no up a i'.split(' '));
const words = s => (s.toLowerCase().match(/[\p{L}\p{N}$£€]+/gu) || []).map(w => w.replace(/'s$/, '')).filter(w => w.length > 1 && !STOP.has(w));
export default ({ k = 10, maxChars = 1000 } = {}) => {
  let group, docs = [], df = new Map(), total = 0;
  return {
    name: 'keyword', about: `BM25 keyword search, top ${k} older messages, up to ${maxChars} characters each`,
    start: g => { group = g; docs = []; df = new Map(); total = 0; },
    add: m => {
      const w = words(m.text), tf = new Map();
      for (const x of w) tf.set(x, (tf.get(x) ?? 0) + 1);
      for (const x of tf.keys()) df.set(x, (df.get(x) ?? 0) + 1);
      docs.push({ m, tf, len: w.length }); total += w.length;
    },
    recall: async ({ question, recent }) => {
      const inView = new Set(recent.map(m => m.id)), q = [...new Set(words(question))];
      const N = docs.length, avg = total / Math.max(N, 1), k1 = 1.2, b = 0.75;
      const scored = docs.filter(d => !inView.has(d.m.id)).map(d => {
        let s = 0;
        for (const t of q) {
          const f = d.tf.get(t); if (!f) continue;
          const n = df.get(t), idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
          s += idf * f * (k1 + 1) / (f + k1 * (1 - b + b * d.len / avg));
        }
        return { d, s };
      }).filter(x => x.s > 0).sort((a, b) => b.s - a.s).slice(0, k);
      return scored.map(x => x.d).sort((a, b) => a.m.at - b.m.at).map(d => line(group, d.m, maxChars)).join('\n');
    },
  };
};
