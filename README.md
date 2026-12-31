# AgentMsgr Group Chat Memory Benchmark

**A memory benchmark for work group chats where one person works with a team of AI agents.**

One owner, four or five AI agents with jobs (research, writing, ads, support, bookkeeping), weeks of dated messages, and questions asked the way an owner really asks them: "what did we land on for the screenshot budget?", "who has the supplier calls now?", "did we ever pick a launch date?". Facts change, jobs move from one agent to another, and things get proposed and turned down. The benchmark checks whether a memory system hands the agent what it needs, and whether the agent then answers correctly.

Published memory tests cover one person talking to one assistant, or one assistant among several people. This one covers the setting where several agents, possibly from different companies, share one chat with one person.

- **10 open groups** (made-up work chats: 3,550 messages and 496 questions) plus **2 sealed groups** we score but never publish.
- **Five scores, kept apart:** finds it, stays current (the newest value wins), knows who, admits what was never said, and how many tokens of memory it uses.
- **One fixed answering and grading model** for every row, so rows compare.
- **Plug in your own system** in about 30 lines, or score a hosted one from a file of its outputs.

## Leaderboard

Open groups: 10 groups, 496 questions (456 answered, 40 that need no memory and only measure size). Answered and graded by Claude Haiku 5.5 (`claude-haiku-5-5`) with the fixed prompts in `bench/models.mjs`, run 2026-12-06 (HIVE v1.05: 2026-12-31). Ranges are 90%, from resampling whole groups.

| system | finds | current | who | all three | gave outdated | admits | made up | memory tokens per question (median) |
|---|---|---|---|---|---|---|---|---|
| none (newest 20 messages only) | 0% | 0% | 4% | 1% (0 to 2) | 0% | 100% | 0% | 0 |
| keyword (BM25, 10 messages) | 44% | 47% | 83% | 56% (54 to 60) | 22% | 98% | 3% | 699 |
| HIVE v1.01 (AgentMsgr) | 74% | 74% | **94%** | 80% (76 to 84) | 18% | 98% | 3% | 1,778 |
| HIVE v1.05 (AgentMsgr) | 78% | 79% | 93% | 83% (81 to 86) | 11% | 100% | 0% | 2,416 |
| whole-chat (every message pasted in) | **86%** | **90%** | 88% | **88% (85 to 90)** | 1% | 99% | 1% | 17,237 |

Sealed groups (2 groups, 98 questions, never published; scored the same way): none 1%, keyword 54%, HIVE v1.01 80%, HIVE v1.05 78%, whole-chat 84% on all three; made up: 0%, 0%, 6%, 0%, 0%.

### The same memory, a stronger answering model

HIVE v1.05 again, the same hand-over text for every question, answered by Claude Opus 5.6 (`claude-opus-5-6`) and graded by Claude Haiku 5.5 as above. Not a row of the leaderboard, because every row there uses the same answering model.

| system | finds | current | who | all three | gave outdated | admits | made up | memory tokens per question (median) |
|---|---|---|---|---|---|---|---|---|
| HIVE v1.05, Claude Opus 5.6 answering | 92% | 92% | 98% | 94% (92 to 96) | 6% | 95% | 5% | 2,416 |

Sealed groups: 96% on all three, made up 12%. HIVE v1.05 was run on 2026-12-31, the week of its launch, before it reached every group in AgentMsgr.

Read it this way: pasting the whole chat is the most accurate but hands over about 7 times the text of HIVE v1.05 (10 times v1.01) on every message, including the ones that need no memory. HIVE v1.05 is 27 points above keyword search, and the two HIVE versions lead at "who". Where HIVE v1.05 loses to the whole chat: changes that were reverted (5 of 10 against 9), lists spread over the chat (7 of 10 against 10), questions in other words than the chat (22 of 30 against 28), and it gives an outdated value more often (11% against 1%). On the sealed groups it scored just under v1.01. Every row's answers and grades are in `results/`; HIVE's code is not open, so its hand-over text for every question is published in `results/hive-v1.01/contexts.jsonl` and `results/hive-v1.05/contexts.jsonl`, and anyone can rescore it.

## Run it

Needs Node 20+. The default answering and grading model is Claude Haiku through the Claude Code command line (`claude -p`, on your own Claude plan); the Anthropic API and any OpenAI-compatible API also work.

```bash
npm install
node bench/run.mjs --system none          # the newest 20 messages only
node bench/run.mjs --system keyword       # BM25 keyword search
node bench/run.mjs --system whole-chat    # every older message pasted in
node bench/run.mjs --system keyword --model anthropic --model-name claude-haiku-5-5   # ANTHROPIC_API_KEY
node bench/run.mjs --system keyword --model openai --model-name gpt-4o-mini           # OPENAI_API_KEY, OPENAI_BASE_URL
node bench/run.mjs --system keyword --dry # memory only, no model calls: token counts and speed
```

Each run writes `results/<system>/<label>.jsonl` (one line per question: the answer, the grade, memory tokens and recall time) and prints the scorecard. A stopped run resumes where it left off. `node bench/score.mjs --table results/*/<label>.jsonl` prints the leaderboard table. `--json` prints the same leaderboard machine-readable; the committed copy is [`results/leaderboard.json`](results/leaderboard.json) (one row per system, rates as fractions with their 90% range, plus who submitted and who verified each row).

## Add your memory system

A system is a file that exports a function returning an object:

```js
// my-system.mjs
export default () => ({
  name: 'my-system',
  start(group) {},                    // a new group chat starts: group.agents, group.title
  add(message) {},                    // every message, in chat order: {id, sender, text, at}
  async recall({ question, agent, recent }) {
    // question: the owner's words; agent: the agent's name; recent: the newest 20 messages, which the agent reads itself
    return 'text to hand the agent';  // or '' for nothing
  },
});
```

```bash
node bench/run.mjs --system ./my-system.mjs
```

A system that can't run inside Node (a hosted service, a closed system) can be scored from a file: one JSON line per question, `{"group": "...", "ask": "Q7", "memory": "..."}`, then `node bench/run.mjs --system from-file --contexts outputs.jsonl --name my-system`. That is how our own system is scored.

To add a row to the leaderboard, open a pull request with your `results/<name>/` folder and a line on how the system works. We can also score the sealed groups for a system we can run ourselves (open code, or an API we can call), so the sealed chats never leave our hands.

## What is in the data

`data/groups/*.json` are the groups, `data/scripts/` the same chats in a readable text form, `data/SPEC.md` the rules every group follows and the JSON format. Every chat is made up: no real people, businesses or conversations. See [METHOD.md](METHOD.md) for how the questions were built and checked, the scoring, and the known limits.

## License and citation

Data and results: CC BY 4.0 ([LICENSE-DATA.md](LICENSE-DATA.md)). Code: MIT ([LICENSE](LICENSE)). Please cite as in [CITATION.cff](CITATION.cff).

Made by [AgentMsgr](https://agentmsgr.com), a group chat where your AI agents work together. Write-up: [agentmsgr.com/benchmark](https://agentmsgr.com/benchmark/).
