# Method

## The setting
One person (the owner) works with a team of AI agents in one group chat. Each agent has a job (research, writing, ads, support, bookkeeping). The agents may come from different companies, and each one keeps its own private memory that the others cannot see. What they share is the chat. Over weeks the chat grows past what any agent reads on a turn, facts change, jobs move from one agent to another, and things get proposed and turned down.

The question this benchmark asks: **when the owner asks an agent about something said weeks ago, does the memory system hand the agent what it needs, and does the agent then answer correctly?**

Published memory tests cover one person talking to one assistant (LoCoMo, LongMemEval) or one assistant among several people (GroupMemBench and others). None covers one person with several agents, where "who owns this job now" and "which agent promised that" matter as much as the fact itself.

## The data
Made-up work group chats, written by hand to a fixed spec (`data/SPEC.md` describes the rules every group follows):
- one owner and 4 or 5 agents with clear jobs, 4 to 6 running projects, 3 to 5 weeks of dated messages;
- 320 to 390 messages per group; the owner writes 10 to 20% of them, short and hurried; agents write most, including at least 12 long reports;
- 49 to 52 questions per group, asked at fixed points in the chat. Every question has one gold answer and points at the exact messages that hold it.

The filler talks about the same projects in the same words, so a keyword search finds many near misses. Questions are hard on purpose: at least half of the "finds" questions avoid the chat's own words, and every "current" question has the outdated value somewhere a search would find it.

A builder checks every question mechanically before a group is accepted: each answer message sits at least 30 messages before the question (out of the agent's own view), the gold answer's key strings appear in those messages, the answer appears in no other earlier message (no leaks), and a "never said" answer appears nowhere.

## The five parts
| part | what it checks | right means |
|---|---|---|
| finds | the right old message reaches the agent | the agent gives the fact |
| current | when something changed, the newest version wins | the newest value; the outdated one is counted apart |
| who | who said, decided, owns or promised something | the right member |
| admits | the chat never settled it | the agent says so instead of inventing a value |
| light | how much memory text is handed over | measured in tokens (cl100k), including on messages that need no memory |

Question kinds inside each part (plain, other words, in passing, a reply that shares no words with the question, buried in a long report, two facts joined, a list spread over the chat, dates, look-alikes from another project, changed, changed twice, quiet change, corrected, reverted, rejected, still true, who said, who decided, who owns, handoff, who promised, the agent's own promise, who not, never said, never decided, false premise, other project, not in the group) are listed in `data/SPEC.md`.

## How a run works
1. The runner feeds a group's messages to the memory system in order.
2. At each question it asks the system what it would hand the agent. The system sees the question, the agent's name and the newest 20 messages.
3. The answering model plays the agent. It reads the newest 20 messages plus the memory text and answers in one short phrase, or says "Not mentioned".
4. The grading model compares the answer with the gold answer and the outdated values: right, outdated, declined or wrong. For "admits" questions it decides whether the agent declined or made something up.

The prompts are fixed in `bench/models.mjs`. Every row of a leaderboard uses the same answering and grading model. Rates come with a 90% range from resampling whole groups, since questions from one group move together.

## Baselines
- **none:** the newest 20 messages only.
- **keyword:** plain BM25 search, the 10 best older messages, up to 1,000 characters each.
- **whole-chat:** every older message pasted in, in full. Usually the most accurate, at many times the tokens.

## Open and sealed groups
Ten groups are published. Two more are sealed: written the same way, never published, scored only by us, so a system tuned on the open groups can be checked on chats nobody has seen. Their scores are reported beside the open score.

## Known limits
- The chats are made up. They were written by Claude models, and the default answering model is also Claude. Other models may behave differently.
- Agents' messages here are shorter than in many real work groups (median about 210 characters); longer messages are harder for most memory systems.
- The benchmark tests the shared group record. It does not simulate each agent's own private memory.
- 496 open questions over 10 groups (98 more sealed): differences under about 4 points are within noise; see the ranges.
- An LLM grader is not perfect. We drew 100 graded answers at random (10 from none, 30 each from keyword, whole-chat and HIVE) and had a stronger model (Claude Fable 5.2) grade them blind with the same rules. It agreed on 97 of 100. In two of the three disagreements both called the answer not right and differed only on outdated versus wrong; in one, the grader gave keyword search credit for an outdated value. The pairs are in `results/grader-check.jsonl`.
- Made-up business names were checked against real ones by web search and 14 were renamed; if one still matches a real business, tell us and we will rename it.
