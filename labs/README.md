# Labs

Twelve small, self-contained exercises in agent engineering and one set of
reading notes. None of them is
wired into the app; they share only `labs/shared/agent.ts`.

Everything here runs offline. No lab calls a real model: each one runs against
a scripted stand-in that decides from the conversation history alone. The
stand-in and a real model have the same shape (`Model` in
[shared/agent.ts](shared/agent.ts): history in, next turn out), so swapping one
in is a one-function change. Until that is done, these labs show that the
mechanisms work. They do not show how a real model behaves inside them.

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

## Notes from the reading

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
