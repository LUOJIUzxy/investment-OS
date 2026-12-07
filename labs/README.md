# Labs

Eighteen small, self-contained exercises in agent engineering and one set of
reading notes. None of them is
wired into the app; they share only `labs/shared/agent.ts`.

The tests run offline. No test calls a real model: each lab runs against
a scripted stand-in that decides from the conversation history alone. The
stand-in and a real model have the same shape (`Model` in
[shared/agent.ts](shared/agent.ts): history in, next turn out), so swapping one
in is a one-function change. Until that is done, these labs show that the
mechanisms work. They do not show how a real model behaves inside them.

Two scripts reach outside when you run them by hand, and neither is run by
the tests: [event-cursor/cli.ts](event-cursor/cli.ts) fetches a feed if you
give it a URL, and [review-committee/live.ts](review-committee/live.ts) calls
two real models and spends API credit.
Two more, [topic-segments/record.ts](topic-segments/record.ts) and
[topic-segments/fromDb.ts](topic-segments/fromDb.ts), load the local embedding
model; they make no network call once the weights are cached. `fromDb.ts`
also reads the app's database, read-only.

```bash
npx vitest run labs
```

| Lab | Idea | What it shows | What it does not do |
| --- | --- | --- | --- |
| [pause-resume](pause-resume) | Pause and resume | The agent saves its history to JSON and returns at a slow tool; a second process delivers the result and the run finishes. Tested with two real processes. | Nothing submits or watches the slow job; `onSlowCall` is the hook for that. |
| [router-workers](router-workers) | Router plus workers | One long-running loop starts each request as its own worker. A crash or a hang costs one request. Tested with in-process workers and with real child processes. | In-process workers cannot be killed on timeout, only abandoned. |
| [kill-and-undo](kill-and-undo) | Compensating actions | Every step is journaled with its undo before it runs. A run killed with SIGKILL mid-step is rolled back by the next process, and a rerun applies once. | Undo is only as good as each tool's own `undo`; effects outside the journaled tools are not covered. |
| [pieces-of-the-answer](pieces-of-the-answer) | Pieces of the answer | Four agents, one word each, connected only by send and read. Broadcast takes 12 messages and 3 rounds; a hub takes 6 messages and 4 rounds. | The agents follow fixed protocols. Whether a real model finds a protocol on its own is the actual experiment. |
| [mini-swarm](mini-swarm) | A mini /swarm | A coordinator, two workers and a verifier that talk only through a hash-chained, append-only log. A rejected result is redone; a forged verdict is ignored. | Single process. Two processes appending at once could collide. |
| [find-then-prove](find-then-prove) | Find, then prove | A bug claim is reported only if a test written for it fails on an assertion in a sandboxed process. Of five scripted claims, two are reported and three dropped with reasons. | The sandbox blocks file writes, outside reads and child processes, not the network. A test can still fake a failure on purpose. |
| [pre-tool-hook](pre-tool-hook) | Pre-tool hook | Rules live in `rules.json`. The first time a pending call matches one, the call is held and the model reads the rule instead. | The hook informs and does not forbid: once the rule has been shown, a matching call runs. |
| [untrusted-instructions](untrusted-instructions) | Untrusted instruction files | An `AGENTS.md` or `CLAUDE.md` loads unasked only inside a git repo whose origin is yours. Otherwise it is shown with the reason and needs a yes, remembered per content hash. | The origin comes from `.git/config`, which a crafted folder can fake. |
| [spec-then-proof](spec-then-proof) | Specs separate from proofs | `delete_notes` takes a small spec and a list of ids. A person approves the spec, in a sentence generated from it; code checks the ids against it by dry run, before asking and again before deleting. | One tool, one kind of spec. |
| [meta-server](meta-server) | One meta-server | An MCP server in front of three others that exposes four tools: discover_server, discover_tools, get_tool_schema, invoke_tool. Runs over stdio. | MCP is hand-written here and has not been run against a real client or the official SDK. Token counts are estimates. |
| [script-mode](script-mode) | Script mode | One `run_script` tool runs model-written JavaScript that calls the existing tools. Same answer as 31 tool calls, with one result in context instead of 31. | `vm` in a worker thread is not a security boundary. |
| [code-as-action](code-as-action) | Code as the action | The same idea on a scraping task: one piece of code reads a table from a local HTML page and returns only the answer. | It is not browser-use and drives no browser. See below. |
| [event-cursor](event-cursor) | Cursors | A script polls a feed, keeps the last cursor in a file and starts a turn only for items it has not delivered. The cursor moves after the turn, so a turn that fails gets the same items again. Handles "more waiting", missed events and repeats, and makes a cursor for RSS and GitHub event pages from the newest item's id. Tested with two real processes. | Poll only. It uses the field names of MCP Events' `events/poll` but speaks no MCP: no `events/list`, no push stream, no webhook. |
| [durable-loop](durable-loop) | A tiny durable loop | Each step is a SQLite row of `{messages, pending_tool_intent, tool_result}`: intent written before the tool runs, result after. Killed with SIGKILL at three points and resumed by a new process, a transfer happens once. | The loop cannot tell "the tool ran and the result was lost" from "the tool never ran". It depends on the tool recognising a repeated key, and stops to ask when the tool cannot. Uses Node's built-in SQLite, which prints an experimental warning. |
| [probe-and-verify](probe-and-verify) | Probe and verify | A read-only check before the first model call, and a list of what each tool call really changed, taken from the files. Ten editing tasks under all four combinations; see the numbers below. | The tasks and the stand-in's policy were written for this lab, so the rates describe them and nothing wider. |
| [review-committee](review-committee) | A mini review committee | One review prompt, three runs across two models, merged three ways: a vote with findings matched by line, a vote with findings grouped by a model, and an aggregator. Scored against planted bugs and decoys, which tests prove by running the code. Three live runs are recorded below. | One run per fixture, so the differences are single observations. No reviewer in any run reported a false positive, so nothing here tests what a vote is for: filtering out findings that are wrong. |
| [guarded-tool](guarded-tool) | Rules outside the model | A payment tool behind a guard: denied unless a person approved that exact call (hash of tool name and arguments), one approval per call, and a receipt per request id so a retry returns the receipt instead of paying again. A scripted model that tries six ways round it pays once. | Approves exact calls only, no ranges or limits. The guard directory is protected by the model's file tool being confined, not by the operating system. |
| [topic-segments](topic-segments) | Topic segments (E2Mem) | Cuts a stored conversation where the topic changes, from the similarity of consecutive turns, with no model call. A search can then return the whole exchange a match belongs to instead of a snippet of one message. Measured with the real embedding model on three fixture conversations; see below. | Three made-up conversations and ten questions written to show the case. The variant that works here was chosen on those same conversations. Not run on real conversations and not wired into the coach's search tool. |
| agent-substrate | Agent Substrate | Reading notes only, below. | Nothing was installed or run. |

## Measured here

**Meta-server.** Estimated at four characters per token, from the real
definitions and the real discovery traffic (`compareCosts` in
[meta-server/cost.ts](meta-server/cost.ts)):

| | Tokens |
| --- | --- |
| All 12 tool definitions up front, on every request | 1,145 |
| The four meta-tool definitions, on every request | 390 |
| Discovering one tool (three calls and their results) | 235 |

With only twelve tools behind it, the meta-server stops paying for itself once
a conversation has discovered three tools: 390 + 3 × 235 is about the same as
1,145. The up-front cost grows with every tool added behind the gateway and
the meta-server's fixed cost does not, so the break-even point moves out as the
catalogue grows. Prompt caching changes the price of the up-front tokens but
not their share of the context window.

**Script mode.** For "how many words are in the notes that mention NVDA?" over
30 notes: tool calls took three model turns and put 31 tool results in the
context; the script took two turns and put one result in, under 1% of the
characters. Both made the same 31 calls against the tools.

**Probe and verify.** Ten tasks, each a small edit to one to three config
files, run by one stand-in model under four set-ups
(`compare` in [probe-and-verify/probeVerify.ts](probe-and-verify/probeVerify.ts)).
A run counts as right when the files end up as intended and the agent says
so, or when the task cannot be done and the agent says so having changed
nothing.

| | Right, of 10 | Model calls |
| --- | --- | --- |
| Neither check | 3 | 26 |
| Probe only | 5 | 18 |
| Verify only | 8 | 38 |
| Both | 10 | 30 |

The two checks catch different failures. Without verification, five tasks end
with the agent saying "Done." over files that are wrong: the replace tool
answers "ok" whether it changed three lines or none. Without the probe, two
tasks stop half-way, with the first file edited and the second unwritable.
The probe saves model calls and verification spends them. These numbers come
from tasks chosen to contain those failures, so they show what each check
catches and not how often it would matter on real work.

**Review committee.** There are three fixtures. `transfer` is 29 lines with
five planted bugs. `portfolio` is 126 lines with eight planted bugs and four
decoys (code that looks wrong and is right). `engine` is 396 lines with no
comments, fifteen planted bugs and seven decoys; several of its bugs only show
when two functions are read together. Proof tests
([portfolio](review-committee/fixtures/portfolio.proof.test.ts),
[engine](review-committee/fixtures/engine.proof.test.ts)) run the code and
show each bug misbehaving and each decoy behaving.

A finding is scored as a planted bug when it is within three lines of it and
uses one of that bug's keywords. The keywords are a heuristic, so read the
findings printed by `live.ts` before trusting a score.

*Canned answers (offline).* With the hand-written answers in
[review-committee/fixtures/runs.ts](review-committee/fixtures/runs.ts), each
single review finds 3 of the 5 `transfer` bugs with one false positive. Keeping
what two of three runs flagged gives the same score: it passes a doubtful
finding that one model made in both of its runs and drops two real bugs that
only one run saw. Requiring two different models to agree removes the false
positive and keeps 2 of 5. Those answers were written to show these two
effects; they are not measurements of any model.

*Live, `transfer`, December 2, 2026.* Two runs of `claude-opus-5-5` and one of
`claude-sonnet-5-5`, aggregated by `claude-opus-5-5`: 3,606 input and 2,800
output tokens over four calls. Both models are Anthropic's, because the OpenAI
key in `.env` was rejected, so the reviewers are more alike than the exercise
intends. This run predates the model-grouped vote. Scores are under the
current scoring, recomputed from the recorded findings.

| | Kept | Precision | Recall | Missed |
| --- | --- | --- | --- | --- |
| Opus, run 1 | 5 | 1.00 | 1.00 | |
| Opus, run 2 | 5 | 1.00 | 1.00 | |
| Sonnet | 4 | 1.00 | 0.80 | self-transfer |
| Vote by line, 2 of 3 | 5 | 1.00 | 1.00 | |
| Vote by line, 2 models | 3 | 1.00 | 0.60 | saves-not-atomic, self-transfer |
| Aggregator | 5 | 1.00 | 1.00 | |

Sonnet reported the non-atomic balance update at line 9 and Opus at line 11.
Matching by line put Sonnet's finding in the group for the different bug on
line 8, so the vote that needs two models dropped a finding both models had
made.

*Live, `portfolio`, December 2, 2026.* Two runs of `claude-haiku-5-5` and one
of `claude-sonnet-5-5`; Haiku also did the grouping and the aggregation.
14,179 input and 5,187 output tokens over five calls.

| | Kept | Precision | Recall | Missed |
| --- | --- | --- | --- | --- |
| Haiku, run 1 | 8 | 1.00 | 1.00 | |
| Haiku, run 2 | 8 | 1.00 | 1.00 | |
| Sonnet | 8 | 1.00 | 1.00 | |
| Vote by line, 2 of 3 | 7 | 1.00 | 0.88 | reassigned-parameter |
| Vote by line, 2 models | 7 | 1.00 | 0.88 | reassigned-parameter |
| Vote on model groups, 2 of 3 | 8 | 1.00 | 1.00 | |
| Vote on model groups, 2 models | 8 | 1.00 | 1.00 | |
| Aggregator | 8 | 1.00 | 1.00 | |

Every review found all eight bugs and flagged no decoy, so there was nothing
for a merge to decide. The fixture's comments state what each function should
do, which turns most of its bugs into a mismatch a careful reader can spot.
Voting by line still lost a finding, by merging two different bugs on adjacent
lines (33 and 34) into one.

*Live, `engine`, December 2, 2026.* The same models in the same roles. 36,323
input and 11,230 output tokens over five calls. The findings are saved in
[fixtures/engine.run-2026-12-02.json](review-committee/fixtures/engine.run-2026-12-02.json)
and a test recomputes the single-review, vote-by-line and aggregator rows from
them. The model's grouping was not saved; the two rows that depend on it are
as printed by the run.

| | Kept | Precision | Recall | Missed |
| --- | --- | --- | --- | --- |
| Haiku, run 1 | 11 | 1.00 | 0.73 | limit-inverted, release-in-finally, dedupe-by-order, plan-overspend |
| Haiku, run 2 | 13 | 1.00 | 0.87 | sort-in-place, release-in-finally |
| Sonnet | 13 | 1.00 | 0.87 | sell-cost-basis, ttl-units |
| Vote by line, 2 of 3 | 14 | 1.00 | 0.93 | release-in-finally |
| Vote by line, 2 models | 11 | 1.00 | 0.73 | release-in-finally, sell-cost-basis, ttl-units, history-order |
| Vote on model groups, 2 of 3 | 14 | 1.00 | 0.93 | release-in-finally |
| Vote on model groups, 2 models | 12 | 1.00 | 0.80 | release-in-finally, sell-cost-basis, ttl-units |
| Aggregator | 15 | 1.00 | 1.00 | |

What the three live runs show, and what they do not:

- On `engine` the reviews did differ. No single review found more than 13 of
  the 15 bugs, and the three together found all 15.
- Every merge beat or matched every single review on recall except the vote
  that needs two models. The aggregator kept all 15. The two-of-three vote
  kept 14 and lost the one bug only one reviewer saw: cash released in a
  `finally` block, which is a bug only in the light of another function. A
  vote cannot keep a finding made once, however good it is.
- Requiring two different models to agree was the worst merge here: 0.73
  matched by line and 0.80 on model groups, against 0.87 for two of the three
  single reviews. It dropped two bugs that both Haiku runs found and Sonnet
  missed. With one run of the second model, "two models"
  means "the second model must have found it too".
- None of this tests precision. Across all three runs and nine reviews, no
  reviewer reported a single finding that was wrong, and none of the eleven
  decoys was flagged. A vote exists to filter out wrong findings, and there
  were none to filter. With no false positives, keeping everything is the best
  merge, and that is what the aggregator did. These runs cannot tell an
  aggregator that judges well from one that keeps whatever it is given.
- Matching by line cost a real finding in every run, in three ways: one bug
  cited two lines apart by two models, two different bugs on adjacent lines
  merged into one, and one bug cited at line 374 by one model and line 387 by
  the other. Letting a model do the grouping, with the count still deciding,
  fixed the last two for one more call.
- Nothing in the committee checks a finding. All three `portfolio` reviews
  were right that `sum !== 1` is a floating-point bug, and all three backed it
  with weights that do in fact sum to exactly 1. The aggregator repeated the
  wrong example. On `engine`, one Haiku run said the cache expires quotes
  1000 times too late when it is too early; the vote keeps the wording of
  whichever reviewer it saw first, and here that happened to be the right one.
- The answer key needed a correction after the `engine` run: three findings
  about the price history pointed at a line inside the search loop that the
  key did not list, and were scored as false positives until it did. The
  scores above are after that correction. Scoring by line and keyword is a
  convenience; the findings still have to be read.

Each of these is one run. Reviews vary from run to run (the two Haiku runs on
`engine` missed different bugs), so a different run could order the merges
differently.

**Topic segments.** Three made-up coaching conversations, 27 user turns in
all, with five topic changes marked by hand and ten questions where the word
you would search for is often in a different message from the answer.
Similarities come from `all-MiniLM-L6-v2`, the model the app already runs, and
are saved in [topic-segments/fixtures/similarities.json](topic-segments/fixtures/similarities.json)
so the tests use real numbers.

Where each rule cuts:

| What is embedded for each user turn | Cuts | On a marked change | Changes found, of 5 |
| --- | --- | --- | --- |
| The user turn alone (the paper's rule) | 10 | 4 | 4 |
| The user turn with the replies before and after it | 4 | 4 | 4 |
| The same, with a 120-token window | 5 | 5 | 5 |

What a search returns, and whether the answer is in it:

| Returned for a match | Questions answerable, of 10 | Tokens returned per question |
| --- | --- | --- |
| A snippet of the matching message (the coach's tool today) | 3 | 26 |
| The segment, cut by the paper's rule | 6 | 117 |
| The segment, cut with replies included | 9 | 187 |
| The same, with a 120-token window | 9 | 150 |
| The segment, cut by hand | 9 | 150 |
| Every matching conversation in full | 10 | 376 |

- The paper's rule over-cuts here. It embeds user turns only, and a short
  answer such as "Sell it." or "Yes, twice this year" is far from the turn
  before it even when the topic has not moved. One conversation was cut at
  five of its seven gaps. The paper names this limit itself: cosine similarity
  is coarse. Its benchmark dialogues have longer, self-contained user turns.
- Embedding each user turn together with the coach's lines around it fixed
  that on these conversations. This was tried after seeing the first result,
  on the same three conversations, so it is a lead and not a finding.
- One question is missed by every segment: the bond ladder was changed later
  in the conversation, in a part that does not use the word searched for. A
  segment returns the earlier, superseded decision. Only the whole
  conversation has the current one. Segments make a stale answer easier to
  return with confidence, which is an argument for searching distilled
  knowledge first and raw conversation second.
- The window size is this lab's own choice (256 tokens of user text; the paper
  does not give its value), and it changes the result: at 120 the fifth change
  is found.
- Not checked on real conversations. `fromDb.ts` runs both rules over the
  app's database, but on December 7, 2026 `prisma/dev.db` held one
  conversation with a single user turn, so there was nothing to cut.

## Notes from the reading

### Four papers on agent memory

Read through a fetch agent: roughly the first 40,000 characters of each paper
verbatim and the rest as a summary. All are first versions from December 3-4,
2026, and the figures are the authors' own.

- **[E2Mem](https://arxiv.org/abs/2612.05645).** Cuts a dialogue where the
  similarity of consecutive user turns drops, then has a model write a
  summary, tags and a list of facts for each segment. A new segment whose
  summary is close to an existing entry is merged into it. The cut needs no
  model call and no training. The reinforcement learning trains only the
  memory writer, and with the same 4B model it moves LongMemEval accuracy from
  77.7% to 78.2%. [topic-segments](topic-segments) implements the cut.
- **[Nomi-Mem](https://arxiv.org/abs/2612.06375).** A graph of topics over a
  store of evidence chunks. At read time a query spreads activation over the
  topic graph, and a chunk's score is its dense similarity plus a learned
  share of its topics' activation. No model call at read time. The mutual
  calibration is a training loss that needs labelled evidence, so it is not
  something to copy without a training set.
- **[CORE-MAS](https://arxiv.org/abs/2612.07503).** Chooses which agent in a
  team stores which fact so that tasks survive one agent losing its memory.
  The 13 to 29 point gain is task accuracy on one synthetic procurement
  benchmark, averaged with the no-failure case. From the summarised part of
  the paper: plain placement by access frequency matches or beats it at the
  structural level, and it shows no clear win on LoCoMo or MemoryArena.
- **[DrillMem](https://arxiv.org/abs/2612.06747).** Robot memory in three
  levels per event: a text summary, records with keyframes, and the full
  video. A small model decides whether to open a deeper level, only when a
  needed fact is missing or the robot is stuck, and the planner then runs
  once on the evidence gathered. 67.5% of retrievals stop at the summary. The
  small model is still called up to 25 times a turn, so "one planner call" is
  not one model call.

How the last one maps here: distilled knowledge is the summary level and is
already given to the coach every turn; a snippet from the search tool is a
thin middle level; nothing lets the coach open the full exchange behind a
snippet. Topic segments would be that level.

### MCP Events

Sources: the extension's [overview](https://modelcontextprotocol.io/extensions/events/overview)
and the start of [SEP-3415](https://modelcontextprotocol.io/seps/3415-events-extension.md).
The full specification in the `ext-events` repository was not read, and the
overview says it takes precedence over the SEP.

- The extension is `io.modelcontextprotocol/events`, in beta. Both sides have
  to opt in.
- An event type lists which of three delivery modes it supports: poll, push
  and webhook. None is required.
- **Poll** is `events/poll` with a name, arguments and a cursor. There is no
  subscribe step and the server need keep nothing per client. The result
  carries `events`, `cursor`, `truncated`, `hasMore` and `nextPollMs`.
- The cursor is opaque and issued by the server. The client stores the latest
  one durably and sends it back. A null cursor means "start from now": no
  events, and a fresh cursor.
- When the server cannot serve from a cursor it does not fail. It answers from
  a position it can serve and sets `truncated: true`.
- `hasMore: true` means poll again at once. `nextPollMs` is a suggestion, and
  clients are told to keep a floor under it.
- Delivery is at-least-once if the source is durable and the client resumes
  from its last cursor. Repeats are told apart by `eventId`. Poll and push
  have no acknowledgement: storing the cursor is the acknowledgement.
- **Push** (`events/stream`) is one long-lived request per subscription. Each
  event and each heartbeat carries a cursor, so after a dropped connection the
  client reopens the stream with the last one it saw.
- **Webhook** (`events/subscribe`) adds a callback URL, a client-supplied
  secret and an expiry the client has to refresh. Deliveries are signed with
  HMAC-SHA256. The client passes its last cursor on every refresh, which is
  how a lapsed subscription catches up.

All three modes are the same loop with a different transport: hold a cursor,
resume from it, expect repeats, and treat `truncated` as "go and look". The
lab implements that loop for poll, and saves the cursor only after the turn
has finished.

### The other four picks

No first-hand source was read for these. A web search found no page describing
AgentScope Durable's `pending_tool_intent`, openJiuwen's probe and verify
steps, AWS Greenlight or EBDP, so the labs are built from the exercise
descriptions alone. For the review committee, a search summary of GitHub's
changelog for November 6, 2026 says balanced-effort Copilot reviews use three
reviewer models and a fourth that combines their findings; the page itself was
not read.

### Specs and proofs in AlphaProof's IMO 2024 solutions

Source: DeepMind's [solutions index](https://storage.googleapis.com/deepmind-media/DeepMind.com/Blog/imo-2024-solutions/index.html)
and its Problem 1 page. Only the index and P1 were read; P2 and P6 are assumed
to follow the same layout.

- Each solution is one Lean theorem. The statement was formalized by hand. The
  proof after `:= by` is a long tactic script found by the system.
- For a "find all" problem the answer is part of the statement. P1's theorem is
  a set equality: the hand-written condition on one side, the answer (the even
  integers) on the other. The index says those answers were produced by the
  agent.
- The page ends with the axioms the proof depends on, which are Lean's three
  standard ones.
- So a reader checks one thing: that the short formal statement says what the
  English problem says. The kernel checks that the proof fits the statement. It
  cannot check that the statement is the right one, and the explanatory
  comments in the proof are not checked at all.

The lab copies that division of labour. The person reads a one-sentence spec.
Code checks that the concrete action fits it. The model never writes the
sentence the person reads.

### Uber's gateway

Source: [Designing an MCP gateway](https://www.uber.com/blog/designing-mcp-gateway/),
dated October 1, 2026.

- The post names four tools on a proxy it calls Omni MCP: discover_server,
  discover_tools, get_tool_schema and invoke_tool, described as incremental
  discovery in that order.
- It gives no parameters or return shapes for them and no token measurements.
  The parameters in this lab are its own design, and the numbers above are this
  lab's, not Uber's.
- Things the post describes that this lab leaves out: per-server and per-tool
  access policy, redaction of sensitive data in responses, servers and tools
  that start disabled until their owner enables them, owner approval for any
  change to a tool's description, trimming responses to fields the caller asks
  for, and a CLI mode that writes results to files.

### Agent Substrate

Sources: [ate.dev](https://ate.dev/), its
[architecture page](https://ate.dev/docs/concepts/architecture/) and the
project [README](https://github.com/agent-substrate/substrate). Nothing was
installed.

Agent Substrate runs agent workloads ("actors") on Kubernetes without tying
each one to its own pod. Kubernetes supplies pools of warm worker pods; the
substrate's own control plane decides which actor is on which worker.

Lifecycle of an actor:

| From | To | Trigger |
| --- | --- | --- |
| (none) | SUSPENDED | `CreateActor`. An actor starts suspended. |
| SUSPENDED | RESUMING | `ResumeActor`, either called directly or caused by a request arriving at the gateway. |
| RESUMING | RUNNING | Restore, or first boot, completes. |
| RUNNING | SUSPENDING | `SuspendActor`. |
| SUSPENDING | SUSPENDED | Checkpoint completes. |
| RUNNING or CRASHED | SUSPENDED | `RevertActor`: roll back to the last durable snapshot. |
| any | deleted | `DeleteActor`. |

- **Suspend** checkpoints the sandbox, keeps a copy on the node, uploads the
  snapshot to object storage, then wipes the worker and returns it to its pool.
  How much is captured is set per template: volumes only, plus the root
  filesystem, or plus process memory (the default).
- By default suspend returns once the local checkpoint is written and the
  upload happens afterwards, so a node lost in that window loses state. A
  synchronous mode waits for the upload.
- **Resume** picks a ready worker and restores into it, from the node's local
  copy when there is one, otherwise from object storage. A memory snapshot is
  tied to its template and sandbox runtime version; with no matching worker the
  actor cold-boots from the filesystem snapshot instead.
- **Routing** is by a request header naming the actor. The router asks the
  control plane to resume it if needed, then tunnels to its current worker.
  When the pool is full it holds the request rather than failing it.
- Worker pools and sandbox configuration are Kubernetes resources. Actor
  templates, actors and their assignments are records in the control plane's
  own database.

Open points after reading: the docs say idle actors are suspended but describe
no idle timer; CRASHED appears only under `RevertActor`, with nothing saying
how an actor gets there; and the home page and README give different minimum
Kubernetes versions.

To run it locally the README asks for Go, kubectl and Docker, then a kind
cluster made by a script in the repo.

How this maps to the labs: [pause-resume](pause-resume) is the same lifecycle
for a single agent, with a JSON file as the snapshot and `wake` as the resume.
[router-workers](router-workers) is the routing half without the suspension.

### browser-use 1.0

Not run, and not read first-hand: what follows is from secondary coverage of
the release, so check it against the project's own docs before relying on it.

- 1.0 is reported as a rewrite in which the agent writes Python in a persistent
  session connected to Chrome over the DevTools Protocol, in place of choosing
  from a fixed list of actions.
- It is reported to install as `browser-use==1.0.0` (Python) and to need an API
  key for its default model.

Doing the real exercise needs a Python environment, that package, Chrome, and a
model key. The step that matters is the last one in the brief: read the code
it writes for a small scraping task, and compare it with `SCRAPER` in
[code-as-action/scrape.test.ts](code-as-action/scrape.test.ts).
