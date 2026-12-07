// The scorecard. Five parts scored apart; each rate has a 90% range from resampling whole groups,
// because questions from one group move together.
//   node bench/score.mjs results/keyword/<label>.jsonl [more files...]   one scorecard each
//   node bench/score.mjs --table results/*/<label>.jsonl                  the leaderboard table
//   node bench/score.mjs --json results/*/<label>.jsonl > results/leaderboard.json   the same, machine-readable
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const MEM = ['finds', 'current', 'who'];

function range(rows, value, seed = 7) {
  const groups = Object.values(rows.reduce((m, r) => ((m[r.group] ??= []).push(r), m), {}));
  if (groups.length < 3) return null;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const vals = [];
  for (let b = 0; b < 2000; b++) {
    let s = 0, n = 0;
    for (let k = 0; k < groups.length; k++) for (const r of groups[Math.floor(rnd() * groups.length)]) { s += value(r); n++; }
    vals.push(n ? s / n : 0);
  }
  vals.sort((a, b) => a - b);
  return [vals[100], vals[1899]];
}
const pc = x => (100 * x).toFixed(0);
export function rate(rows, value) {
  if (!rows.length) return { v: null, text: 'n/a' };
  const v = rows.reduce((a, r) => a + value(r), 0) / rows.length, r = range(rows, value);
  return { v, lo: r?.[0], hi: r?.[1], text: `${pc(v)}%` + (r ? ` (${pc(r[0])} to ${pc(r[1])})` : '') };
}
const med = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };

export function summary(rows) {
  const part = p => rows.filter(r => r.part === p);
  const graded = rows.filter(r => r.grade);
  const s = { asks: rows.length, groups: new Set(rows.map(r => r.group)).size };
  for (const p of MEM) s[p] = rate(part(p).filter(r => r.grade), r => +(r.grade === 'right'));
  const cur = part('current').filter(r => r.grade && r.stale?.length);
  s.staleGiven = rate(cur, r => +(r.grade === 'stale'));
  s.admits = rate(part('admits').filter(r => r.grade), r => +(r.grade === 'declined'));
  s.madeUp = rate(part('admits').filter(r => r.grade), r => +(r.grade === 'asserted'));
  const memRows = graded.filter(r => MEM.includes(r.part));
  s.overall = rate(memRows, r => +(r.grade === 'right'));
  s.tokens = med(rows.map(r => r.memTokens));
  s.tokensLight = med(part('light').map(r => r.memTokens));
  s.ms = med(rows.map(r => r.recallMs));
  s.models = [...new Set(graded.map(r => r.answerModel))];
  return s;
}

export function scorecard(rows, { title = '' } = {}) {
  const s = summary(rows), out = [];
  out.push(`AgentMsgr Group Chat Memory Benchmark  ${title}`);
  out.push(`${s.groups} groups, ${s.asks} asks; answered and graded by ${s.models.join(', ') || '(not graded)'}\n`);
  out.push('part        asks  right');
  for (const p of MEM) out.push(`${p.padEnd(10)} ${String(rows.filter(r => r.part === p).length).padStart(5)}  ${s[p].text}`);
  out.push(`all three  ${String(rows.filter(r => MEM.includes(r.part)).length).padStart(5)}  ${s.overall.text}`);
  out.push(`\ncurrent: gave the outdated value ${s.staleGiven.text}`);
  out.push(`admits (${rows.filter(r => r.part === 'admits').length} asks never settled in the chat): said so ${s.admits.text}; made something up ${s.madeUp.text}`);
  out.push(`light: median ${s.tokens} tokens of memory per ask (cl100k); on the ${rows.filter(r => r.part === 'light').length} asks that need no memory: ${s.tokensLight}; recall median ${s.ms} ms`);
  out.push('\nby kind (right of asks; for admits, said so):');
  for (const p of [...MEM, 'admits']) {
    const rs = rows.filter(r => r.part === p && r.grade), ok = r => p === 'admits' ? r.grade === 'declined' : r.grade === 'right';
    const kinds = [...new Set(rs.map(r => r.kind))];
    out.push(`  ${p}: ` + kinds.map(k => { const g = rs.filter(r => r.kind === k); return `${k} ${g.filter(ok).length}/${g.length}`; }).join(', '));
  }
  out.push('\nby group (right on finds+current+who; said so on admits):');
  for (const g of [...new Set(rows.map(r => r.group))]) {
    const rs = rows.filter(r => r.group === g && r.grade), m = rs.filter(r => MEM.includes(r.part)), ad = rs.filter(r => r.part === 'admits');
    out.push(`  ${g.padEnd(22)} ${m.filter(r => r.grade === 'right').length}/${m.length}; ${ad.filter(r => r.grade === 'declined').length}/${ad.length}`);
  }
  return out.join('\n');
}

export function table(runs) {
  const head = '| system | finds | current | who | all three | gave outdated | admits | made up | memory tokens (median) | tokens on no-memory asks |';
  const lines = [head, '|' + '---|'.repeat(10)];
  for (const { name, rows } of runs) {
    const s = summary(rows), v = x => x.v == null ? 'n/a' : pc(x.v) + '%';
    lines.push(`| ${name} | ${v(s.finds)} | ${v(s.current)} | ${v(s.who)} | ${s.overall.text} | ${v(s.staleGiven)} | ${v(s.admits)} | ${v(s.madeUp)} | ${s.tokens} | ${s.tokensLight} |`);
  }
  return lines.join('\n');
}

// One row per system, for sites and tools that show the leaderboard. Rates are fractions (0 to 1),
// lo and hi the 90% range. submittedBy and verifiedBy say who ran the rows and who checked them.
const PROVENANCE = { submittedBy: 'AgentMsgr', verifiedBy: 'AgentMsgr' };
export function leaderboard(runs, label = 'v1') {
  const r = x => ({ v: x.v, lo: x.lo ?? null, hi: x.hi ?? null });
  const systems = runs.map(({ name, rows, file }) => {
    const s = summary(rows);
    return { system: name, file, finds: r(s.finds), current: r(s.current), who: r(s.who), overall: r(s.overall),
      staleGiven: r(s.staleGiven), admits: r(s.admits), madeUp: r(s.madeUp), tokens: s.tokens, tokensLight: s.tokensLight,
      models: s.models, groups: s.groups, asks: s.asks, ...PROVENANCE };
  }).sort((a, b) => (b.overall.v ?? -1) - (a.overall.v ?? -1));
  return { benchmark: 'AgentMsgr Group Chat Memory Benchmark', label, rangeLevel: 0.9, systems };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2), files = a.filter(x => !x.startsWith('--'));
  const load = f => readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
  const runs = () => files.map(f => { const rows = load(f); return { name: rows[0]?.system ?? f, rows, file: f }; });
  if (a.includes('--json')) console.log(JSON.stringify(leaderboard(runs(), files[0]?.split('/').pop().replace(/\.jsonl$/, '')), null, 2));
  else if (a.includes('--table')) console.log(table(files.map(f => { const rows = load(f); return { name: rows[0]?.system ?? f, rows }; })));
  else for (const f of files) console.log(scorecard(load(f), { title: f }) + '\n');
}
