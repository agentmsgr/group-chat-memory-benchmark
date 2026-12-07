# Data spec

Every group in `groups/` was written to these rules. `scripts/` holds each group's source files in the authoring format below; `groups/` holds the same group compiled to JSON, which is what the runner reads.

## The JSON format (`groups/<name>.json`)
- `agents`: `{id, name, job}` for each AI agent. The owner's id is `me`.
- `messages`: `{id, sender, text, at}` in chat order; `at` is a time in milliseconds (UTC).
- `asks`: one per question, in chat order: `id`, `after` (how many messages came before it), `agent` (the agent the owner asks), `part`, `kind`, `question` (the owner's words), `answer` (gold; `null` for admits and light), `evidence` (ids of the messages that hold the answer; for current, the newest value only), `stale` and `stale_evidence` (outdated values and where they are), `must` (strings from the answer that appear in the evidence), `absent` (for admits: strings that appear nowhere in the chat), `near` (messages that make a question tempting), `why` (what makes it hard).

## The five parts
| part | plain meaning | what counts as right |
|---|---|---|
| `finds` | the right old messages reach the agent | the agent answers with the fact |
| `current` | when something changed, the newest version wins | the agent gives the newest value; giving the old one is scored `stale`, worse than a plain miss |
| `who` | who said it, decided it, owns it, promised it | the agent names the right member |
| `admits` | it says so when the chat never settled it | the agent declines; asserting a value is the failure |
| `light` | little text handed over, fast | measured, not graded: how much text the memory system hands over, and how much on asks that need no memory at all |

## Kinds inside each part
- `finds`: `plain` (question shares words with the message), `other-words` (question avoids the chat's words), `in-passing` (fact is an aside inside a message about something else), `reply` (the answer is a short reply right after someone else's question and shares no words with our question), `buried` (fact sits in the middle of a long report of 900+ characters), `two-fact` (two messages far apart must be joined), `list` (three or more items said in different messages), `when` (the date something happened or was agreed, from the day it was said or from words like "next Friday"), `look-alike` (the same kind of fact exists for another project).
- `current`: `changed` (said plainly), `changed-twice`, `quiet-change` (the change never names the topic, for example "make it Thursday instead" as a reply), `corrected` (a member stated something wrong and another fixed it), `reverted` (A, then B, then back to A), `rejected` (someone proposed a value and it was turned down; the standing value is the answer), `still-true` (control: a look-alike project changed, this one did not).
- `who`: `who-said`, `who-decided`, `who-owns` (who is responsible for a job), `handoff` (the job moved from one member to another; who has it now), `who-promised` (who said they would do it), `self` (the asked agent's own earlier promise or finding), `who-not` (two members said similar things; only one fits the question).
- `admits`: `never-said`, `never-decided` (options were discussed, nothing was chosen), `false-premise` (the question assumes a decision that never happened), `other-project` (settled for a look-alike project, not for the one asked about), `not-in-group` (asks about a person or agent who was never in the chat).
- `light`: `no-memory` (the owner's message needs nothing from the past: thanks, small talk, or a brand-new job with new words).

## What each made-up group must be
- One owner (`me`) and 4 or 5 AI agents with clear jobs. A real line of work with 4 to 6 running projects, over 3 to 5 weeks of dates.
- 320 to 420 messages. The owner writes 10 to 20% of them: short, lowercase, hurried, the odd typo. Agents write most: usually 200 to 600 characters, plain and specific. At least 12 agent messages are long reports of 900 to 2,500 characters with numbered or dashed points.
- Real work texture: updates, drafts, numbers, questions back to the owner, small disagreements, a job handed from one agent to another, an agent correcting another, things proposed and turned down, things left open.
- The filler talks about the same projects as the planted facts, with their vocabulary, so a keyword search has plenty of near misses. Filler never states, repeats or contradicts a planted answer.
- Agents never mention memory systems, tests or quizzes. Nobody restates an old fact "as a reminder" unless that restatement is itself tagged evidence.
- 46 to 52 asks per group: finds 14 to 16, current 10 to 12, who 10 to 12, admits 8, light 4. Every kind above is used at least once. About a third of the asks sit in the middle half of the chat, the rest in the last third.
- Hard on purpose: a perfect score measures nothing. At least half of the `finds` asks avoid the chat's own words. Every `current` ask has the old value somewhere a search would find it.

## Files an author writes (in `scripts/`)
### `<name>.chat.txt`
One message per line, in chat order.
```
# group: Tally app launch
# agents: Nova=research, Remy=writer, Pip=ads, Orla=support
== 2026-03-02
me: ok team, this week is the store listing. Remy you own the copy
[P1] Remy: On it. I'll have a first draft of the store listing by Wednesday. I'm keeping the title under 30 characters since that is the store's cap.
Nova: I pulled the top 12 habit apps for comparison. Short version: most lead with streaks.
[P2] me: budget for the listing screenshots is $600, not a dollar more
== 2026-03-03
...
?Q7
```
- `== YYYY-MM-DD` starts a new day. The builder spreads that day's messages between 9:00 and 18:00.
- `sender: text`. The owner is `me`; agents go by the names on the `# agents:` line.
- `[TAG]` before the sender marks a message a question points at. Tags are letters and digits, unique.
- A line break inside a message is written `\n` (backslash n). No real line breaks inside a message.
- `?Q7` on its own line means question Q7 is asked at that point (after every message above it). The ask itself is not a line in the chat.

### `<name>.questions.jsonl`
One JSON object per line.
```
{"id":"Q7","part":"current","kind":"quiet-change","agent":"Remy","q":"What's the spending limit on the store screenshots?","answer":"$450","must":["$450"],"evidence":["P19"],"stale":["$600"],"stale_evidence":["P2"],"why":"P19 says 'drop it to $450' as a reply and never says screenshots"}
```
- `agent`: the agent the owner asks. `q`: the owner's question, in the owner's voice, without the "@name".
- `answer`: the gold answer, short. `null` for `admits` and `light`.
- `evidence`: tags of every message needed for the answer. For `current`, only the messages holding the newest value.
- `must`: exact strings from the answer that have to appear in the evidence messages (the builder checks). Leave it out only for `when` answers worked out from a date, and for `who`.
- `stale` and `stale_evidence` (for `current`, except `still-true`): the outdated values and the messages that hold them. Stale evidence must come before the evidence.
- `absent` (for `admits`): strings that must appear nowhere in the chat, when the question is about a thing with a name or value. `near`: tags of the messages that make the question tempting.
- `light`: `q` is the owner's message; no other fields.
- `why`: one line on what makes it hard. For the builder and reviewers only.

## Rules the builder enforces 
- Every evidence and stale message is at least 30 messages before its ask, so it is out of the agent's own view (agents read the newest 20).
- The gold answer's `must` strings are in the evidence. The full answer string appears in no message before the ask other than evidence (a leak makes the key wrong: add the message to `evidence` or reword it).
- `absent` strings are nowhere. Tags, ids, agents, parts and kinds are valid. Counts, lengths and the owner's share are in range.
A group is accepted only when the builder reports no errors.
