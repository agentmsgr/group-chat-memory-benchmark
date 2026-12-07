// Shared pieces: loading groups, formatting messages the same way for every system, counting tokens.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { getEncoding } from 'js-tiktoken';

export const ROOT = fileURLToPath(new URL('../', import.meta.url));
export const VIEW = 20; // the agent always reads the newest 20 messages itself, like an agent reading a chat
const enc = getEncoding('cl100k_base');
export const tokens = s => (s ? enc.encode(s).length : 0);

export function loadGroups(dir = ROOT + 'data/groups/', names) {
  if (!existsSync(dir)) throw new Error('no groups folder: ' + dir);
  return readdirSync(dir).filter(f => f.endsWith('.json')).sort()
    .map(f => JSON.parse(readFileSync(dir + f, 'utf8')))
    .filter(g => !names?.length || names.some(n => g.name === n || g.name.startsWith(n)));
}

export function nameOf(group, id) {
  return id === 'me' ? 'Owner' : group.agents.find(a => a.id === id)?.name ?? 'Agent';
}
// "Mon, 02 Mar 2026 09:41"
export const stamp = at => new Date(at).toUTCString().slice(0, 22);
export const line = (group, m, max = 1500) => `[${stamp(m.at)}] ${nameOf(group, m.sender)}: ${m.text.length > max ? m.text.slice(0, max) + ' ...' : m.text}`;

// The asks of a group in chat order, each with what came before it.
// ask.after = how many chat messages were posted before the owner asked.
export function* walk(group) {
  const asks = [...group.asks].sort((a, b) => a.after - b.after);
  for (const ask of asks) {
    const before = group.messages.slice(0, ask.after);
    yield { ask, before, recent: before.slice(-VIEW), older: before.slice(0, Math.max(0, before.length - VIEW)) };
  }
}

export const args = (() => {
  const a = process.argv.slice(2);
  return { flag: n => a.includes('--' + n), opt: (n, d) => { const i = a.indexOf('--' + n); return i >= 0 ? a[i + 1] : d; } };
})();

export async function pool(items, n, fn) {
  let next = 0;
  const out = new Array(items.length);
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); }
  }));
  return out;
}
