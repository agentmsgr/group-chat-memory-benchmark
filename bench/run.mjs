// Runs one memory system over the groups and grades every answer.
//
//   node bench/run.mjs --system keyword
//   node bench/run.mjs --system whole-chat --model claude-code --concurrency 6
//   node bench/run.mjs --system from-file --contexts my-system.jsonl --name my-system
//   node bench/run.mjs --system ./path/to/your-system.mjs
//
// Options: --groups a,b (name prefixes)  --data <folder of group .json files>  --model claude-code|anthropic|openai
//          --model-name <id>  --grader-name <id> (another model of the same kind grades; default: the answering model)  --label <text>  --contexts <file>  --name <row name>  --concurrency <n>  --dry (no model calls)
// Results go to results/<name>/<label>.jsonl, one line per ask; a run that stops can be started again and resumes.
import { mkdirSync, existsSync, readFileSync, appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { ROOT, args, loadGroups, walk, nameOf, line, tokens, pool } from './lib.mjs';
import { makeModel, ANSWER_SYSTEM, answerUser, GRADE_SYSTEM, gradeUser, ADMITS_SYSTEM, admitsUser } from './models.mjs';
import { scorecard } from './score.mjs';

const sysArg = args.opt('system', 'keyword');
const sysPath = /[./]/.test(sysArg) ? pathToFileURL(resolve(sysArg)).href : new URL(`./systems/${sysArg}.mjs`, import.meta.url).href;
const make = (await import(sysPath)).default;
const system = make({ file: args.opt('contexts'), name: args.opt('name'), about: args.opt('about') });
const rowName = args.opt('name', system.name);
const groups = loadGroups(args.opt('data') ? resolve(args.opt('data')) + '/' : undefined, args.opt('groups')?.split(','));
const dry = args.flag('dry');
const model = dry ? null : makeModel(args.opt('model', 'claude-code'), args.opt('model-name'));
const grader = dry || !args.opt('grader-name') ? model : makeModel(args.opt('model', 'claude-code'), args.opt('grader-name'));
const label = args.opt('label', (model?.name ?? 'dry').replace(/[^\w.-]+/g, '_'));
const outDir = `${ROOT}results/${rowName}/`, outFile = `${outDir}${label}.jsonl`;
mkdirSync(outDir, { recursive: true });
const done = new Set(existsSync(outFile) ? readFileSync(outFile, 'utf8').split('\n').filter(Boolean).map(l => { const r = JSON.parse(l); return r.group + '|' + r.ask; }) : []);

// 1. Memory: feed each group to the system in chat order and collect what it hands over at every ask (local, no model calls).
const jobs = [];
for (const group of groups) {
  await system.start?.(group);
  let fed = 0;
  for (const { ask, before, recent } of walk(group)) {
    while (fed < before.length) { const m = before[fed++]; await system.add?.(m); }
    const item = ask.part === 'light' ? null : ask; // a light ask is an owner message that needs no memory: nothing to grade
    const agent = nameOf(group, ask.agent);
    const t0 = performance.now();
    const got = await system.recall({ question: ask.question, agent, ask, recent, group });
    const memory = typeof got === 'string' ? got : got?.text ?? '';
    const ms = Math.round(typeof got === 'object' && got?.ms != null ? got.ms : performance.now() - t0);
    if (done.has(group.name + '|' + ask.id)) continue;
    jobs.push({ group, ask, item, agent, recent, memory, ms });
  }
}
console.log(`${rowName}: ${jobs.length} asks to run over ${groups.length} groups${done.size ? ` (${done.size} already done)` : ''}${model ? `, model ${model.name}` : ', dry run'}`);

// 2. Answers and grades (light asks have nothing to answer: only the memory size counts).
let cost = 0, n = 0;
await pool(jobs, +args.opt('concurrency', 6), async j => {
  const { group, ask, item } = j;
  const row = { system: rowName, group: group.name, role: group.role, ask: ask.id, part: ask.part, kind: ask.kind, agent: j.agent,
    memTokens: tokens(j.memory), memChars: j.memory.length, recallMs: j.ms };
  if (item && !dry) {
    const recent = j.recent.map(m => line(group, m)).join('\n');
    const a = await model.chat(ANSWER_SYSTEM(j.agent), answerUser(recent, j.memory, item.question));
    const g = item.part === 'admits'
      ? await grader.chat(ADMITS_SYSTEM, admitsUser(item.question, a.text))
      : await grader.chat(GRADE_SYSTEM, gradeUser(item.question, item.answer, item.stale, a.text));
    cost += a.cost + g.cost;
    const w = g.text.toUpperCase();
    row.grade = item.part === 'admits' ? (w.includes('DECLINED') ? 'declined' : 'asserted')
      : w.includes('CORRECT') ? 'right' : w.includes('STALE') ? 'stale' : w.includes('DECLINED') ? 'declined' : 'wrong';
    Object.assign(row, { q: item.question, gold: item.answer, stale: item.stale ?? null, answer: a.text, answerModel: a.model, ...(grader === model ? {} : { graderModel: g.model }),
      graderSaid: g.text.trim().slice(0, 40), costUsd: +((a.cost || 0) + (g.cost || 0)).toFixed(5) });
  }
  appendFileSync(outFile, JSON.stringify(row) + '\n');
  if (++n % 25 === 0) console.log(`  ${n}/${jobs.length}${cost ? `  about $${cost.toFixed(2)} at list price` : ''}`);
});

console.log(`\nwrote ${outFile}${cost ? `  (this run about $${cost.toFixed(2)} at list price)` : ''}\n`);
console.log(scorecard(readFileSync(outFile, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)), { title: `${rowName}  ${label}` }));
