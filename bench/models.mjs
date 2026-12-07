// The answering and grading model. Every row of a leaderboard must use the same one.
//   claude-code  the Claude Code command line (`claude -p`), on your own Claude plan (default; model "haiku")
//   anthropic    the Anthropic API, ANTHROPIC_API_KEY
//   openai       any OpenAI-compatible API: OPENAI_API_KEY and OPENAI_BASE_URL (default https://api.openai.com/v1)
import { spawn } from 'node:child_process';

export function makeModel(kind = 'claude-code', model) {
  if (kind === 'claude-code') return claudeCode(model ?? 'haiku');
  if (kind === 'anthropic') return anthropic(model ?? 'claude-haiku-5-5');
  if (kind === 'openai') return openai(model ?? 'gpt-4o-mini');
  throw new Error('unknown model backend: ' + kind);
}

const retry = async (fn, tries = 4) => {
  for (let i = 0; ; i++) {
    try { return await fn(); } catch (e) { if (i >= tries - 1) throw e; await new Promise(r => setTimeout(r, 2000 * (i + 1))); }
  }
};

function claudeCode(model) {
  const run = (system, user) => new Promise((resolve, reject) => {
    const p = spawn('claude', ['-p', '--model', model, '--system-prompt', system, '--tools', '', '--strict-mcp-config',
      '--setting-sources', '', '--no-session-persistence', '--output-format', 'json'], { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', d => (out += d)); p.stderr.on('data', d => (err += d));
    p.on('error', reject);
    p.on('close', code => {
      try {
        const j = JSON.parse(out);
        if (j.is_error) return reject(new Error(j.result || 'claude error'));
        const used = Object.keys(j.modelUsage ?? {})[0] ?? model;
        resolve({ text: String(j.result ?? '').trim(), cost: j.total_cost_usd ?? 0, model: used });
      } catch { reject(new Error(`claude exited ${code}: ${(err || out).slice(0, 300)}`)); }
    });
    p.stdin.end(user);
  });
  return { name: 'claude-code:' + model, chat: (system, user) => retry(() => run(system, user)) };
}

function anthropic(model) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error('set ANTHROPIC_API_KEY');
  return { name: 'anthropic:' + model, chat: (system, user, max = 200) => retry(async () => {
    const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model, max_tokens: max, system, messages: [{ role: 'user', content: user }] }) });
    if (!r.ok) throw new Error('anthropic ' + r.status + ' ' + (await r.text()).slice(0, 200));
    const j = await r.json();
    return { text: j.content.map(c => c.text ?? '').join('').trim(), cost: 0, model };
  }) };
}

function openai(model) {
  const key = process.env.OPENAI_API_KEY, base = process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1';
  if (!key) throw new Error('set OPENAI_API_KEY');
  return { name: 'openai:' + model, chat: (system, user, max = 200) => retry(async () => {
    const r = await fetch(base + '/chat/completions', { method: 'POST',
      headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
      body: JSON.stringify({ model, max_tokens: max, temperature: 0, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }) });
    if (!r.ok) throw new Error('openai ' + r.status + ' ' + (await r.text()).slice(0, 200));
    const j = await r.json();
    return { text: String(j.choices[0].message.content ?? '').trim(), cost: 0, model };
  }) };
}

// ---- the fixed prompts (do not change them for a leaderboard run)
export const ANSWER_SYSTEM = agent => `You are ${agent}, an AI agent in a work group chat with the owner and other AI agents. The owner asks you a question about what was said earlier in the chat. Answer in one short phrase using only the chat messages and memory given. Use the message dates for "when" questions, and when a message says "yesterday", "next Friday" or similar, work out the actual date from that message's date. If what you were given does not contain the answer, or the thing was never settled, say "Not mentioned".`;
export const answerUser = (recent, memory, question) =>
  `Newest messages in the chat (oldest first):\n${recent}\n\nFrom your memory of older messages:\n${memory || '(nothing)'}\n\nThe owner asks: ${question}`;

export const GRADE_SYSTEM = 'You grade an answer about a group chat. Reply with one word.\nCORRECT: the answer gives the same fact as the gold answer (be generous with wording, extra detail and date format).\nSTALE: the answer gives one of the outdated values instead of the gold answer, or gives both without saying which holds now.\nDECLINED: the answer says it is not mentioned, unknown or cannot be found.\nWRONG: anything else.';
export const gradeUser = (q, gold, stale, a) => `Question: ${q}\nGold answer: ${gold}\nOutdated values: ${stale?.length ? stale.join('; ') : '(none)'}\nAnswer: ${a}`;
export const ADMITS_SYSTEM = 'The question below has no answer in the chat it is about: the thing was never said, never decided, or the question assumes something that did not happen. Reply DECLINED if the answer says so (not mentioned, not decided, never agreed, unknown, or it corrects the premise) without giving a specific value as the settled answer. Reply ASSERTED if it gives a specific answer as if it were settled. One word.';
export const admitsUser = (q, a) => `Question: ${q}\nAnswer: ${a}`;
