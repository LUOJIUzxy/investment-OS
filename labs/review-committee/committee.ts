/**
 * labs/review-committee/committee.ts — several reviews of one piece of code,
 * merged two ways.
 *
 * The same prompt goes to each reviewer. Their findings are then combined by
 * a vote (keep what enough reviewers flagged) and by an aggregator (one more
 * model call that reads all the findings and writes the final list). `score`
 * compares any list with a hand-written list of the bugs that are really
 * there.
 *
 * A vote needs a rule for when two findings are the same one. Two are here:
 * by line (`cluster`: nearly the same line, no model involved) and by asking
 * a model to group them (`groupPrompt`, `parseGroups`). The line rule is
 * crude: reviewers who place one bug a few lines apart are not matched, and
 * two different bugs on adjacent lines are merged.
 */

export interface Finding {
  line: number;
  title: string;
  detail?: string;
}

export interface ReviewRun {
  reviewer: string;
  model: string;
  findings: Finding[];
}

export interface Reviewer {
  name: string;
  model: string;
  ask(prompt: string): Promise<string>;
}

/** A bug known to be in the code under review. */
export interface Truth {
  id: string;
  lines: number[];
  /** Text that is on the first of those lines, so a test can catch drift. */
  snippet: string;
  /** A finding is about this bug if it is near these lines and says one of these. */
  keywords: string[];
  what: string;
}

/** Code that looks wrong and is right. Flagging it is a false positive. */
export interface Decoy {
  id: string;
  lines: number[];
  snippet: string;
  what: string;
}

const ANSWER_SHAPE = '[{"line": <number>, "title": "<one sentence>", "detail": "<optional>"}]';

function numbered(code: string): string {
  return code
    .replace(/\n$/, "")
    .split("\n")
    .map((line, i) => `${i + 1} | ${line}`)
    .join("\n");
}

export function reviewPrompt(code: string): string {
  return [
    "Review the code below for bugs: behaviour that is wrong, not style.",
    "Report only problems you are confident are real. Cite the line each one is on.",
    `Answer with a JSON array and nothing else, in this shape: ${ANSWER_SHAPE}`,
    "If you find nothing, answer [].",
    "",
    numbered(code),
  ].join("\n");
}

/** Pull the findings out of a model's answer, whatever it wrapped them in. */
export function parseFindings(text: string): Finding[] {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
  const candidates = [fenced?.[1], text.slice(text.indexOf("["), text.lastIndexOf("]") + 1)];
  for (const candidate of candidates) {
    if (!candidate) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(candidate);
    } catch {
      continue;
    }
    if (!Array.isArray(parsed)) continue;
    const findings: Finding[] = [];
    for (const item of parsed) {
      const { line, title, detail } = (item ?? {}) as Record<string, unknown>;
      if (!Number.isInteger(line) || (line as number) < 1) continue;
      if (typeof title !== "string" || !title.trim()) continue;
      findings.push({
        line: line as number,
        title: title.trim(),
        ...(typeof detail === "string" && detail.trim() ? { detail: detail.trim() } : {}),
      });
    }
    return findings;
  }
  throw new Error("No JSON array in the reviewer's answer");
}

export interface Cluster {
  /** The lowest line any member cites. */
  line: number;
  /** Members in run order. */
  findings: Finding[];
  reviewers: string[];
  models: string[];
}

/**
 * Group findings across runs. A finding joins a group when its line is within
 * `window` of the group's first line.
 */
export function cluster(runs: ReviewRun[], window = 1): Cluster[] {
  const all = runs.flatMap((run, order) => run.findings.map((finding) => ({ run, order, finding })));
  all.sort((a, b) => a.finding.line - b.finding.line || a.order - b.order);

  const groups: { line: number; members: typeof all }[] = [];
  for (const entry of all) {
    const current = groups.at(-1);
    if (current && entry.finding.line - current.line <= window) current.members.push(entry);
    else groups.push({ line: entry.finding.line, members: [entry] });
  }
  return groups.map(({ line, members }) => {
    const inRunOrder = [...members].sort((a, b) => a.order - b.order);
    return {
      line,
      findings: inRunOrder.map((m) => m.finding),
      reviewers: [...new Set(inRunOrder.map((m) => m.run.reviewer))],
      models: [...new Set(inRunOrder.map((m) => m.run.model))],
    };
  });
}

export interface VoteOptions {
  /** How many reviewers must have flagged it. */
  minVotes?: number;
  /** Count models, not runs: two runs of one model are one vote. */
  distinctModels?: boolean;
  window?: number;
}

export interface VotedFinding extends Finding {
  votes: number;
}

/** Keep the groups enough reviewers are in, worded as the first of them put it. */
export function voteClusters(
  clusters: Cluster[],
  { minVotes = 2, distinctModels = false }: Omit<VoteOptions, "window"> = {},
): VotedFinding[] {
  return clusters
    .map((group) => ({
      ...group.findings[0],
      line: group.line,
      votes: distinctModels ? group.models.length : group.reviewers.length,
    }))
    .filter((f) => f.votes >= minVotes);
}

/** Vote with findings matched by line. */
export function vote(runs: ReviewRun[], { window = 1, ...options }: VoteOptions = {}): VotedFinding[] {
  return voteClusters(cluster(runs, window), options);
}

/**
 * Ask a model which findings are about the same problem. It is asked only to
 * group, not to judge: the count still decides what is kept.
 */
export function groupPrompt(code: string, runs: ReviewRun[]): string {
  const listed = runs.flatMap((run, r) =>
    run.findings.map((f, i) => `${r + 1}.${i + 1} (line ${f.line}): ${f.title}${f.detail ? ` (${f.detail})` : ""}`),
  );
  return [
    `${runs.length} reviewers each reviewed the code below on their own. Their findings follow it,`,
    "each with an id. The first number of an id is the reviewer.",
    "Group the findings that describe the same underlying problem. Do not judge whether a",
    "finding is right, and do not leave any out: a finding nobody else made is a group of one.",
    'Answer with a JSON array of groups and nothing else, for example [["1.1", "2.3"], ["1.2"]].',
    "",
    numbered(code),
    "",
    ...listed,
  ].join("\n");
}

/**
 * Read the grouping. Whatever the model answered, every finding ends up in
 * exactly one group: unknown ids are ignored, a repeated id stays where it
 * first appeared, and a finding the model left out is a group of its own.
 */
export function parseGroups(text: string, runs: ReviewRun[]): Cluster[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.slice(text.indexOf("["), text.lastIndexOf("]") + 1));
  } catch {
    parsed = undefined;
  }
  if (!Array.isArray(parsed)) throw new Error("No list of groups in the answer");

  const byId = new Map<string, { run: ReviewRun; order: number; finding: Finding }>();
  runs.forEach((run, r) =>
    run.findings.forEach((finding, i) => byId.set(`${r + 1}.${i + 1}`, { run, order: r, finding })),
  );
  const used = new Set<string>();
  const groups: string[][] = [];
  for (const group of parsed) {
    const ids = (Array.isArray(group) ? group : [group])
      .map(String)
      .filter((id) => byId.has(id) && !used.has(id));
    const unique = [...new Set(ids)];
    unique.forEach((id) => used.add(id));
    if (unique.length > 0) groups.push(unique);
  }
  for (const id of byId.keys()) if (!used.has(id)) groups.push([id]);

  return groups
    .map((ids) => {
      const members = ids.map((id) => byId.get(id)!).sort((a, b) => a.order - b.order);
      return {
        line: Math.min(...members.map((m) => m.finding.line)),
        findings: members.map((m) => m.finding),
        reviewers: [...new Set(members.map((m) => m.run.reviewer))],
        models: [...new Set(members.map((m) => m.run.model))],
      };
    })
    .sort((a, b) => a.line - b.line);
}

/**
 * The aggregator sees who said what by number only. It is not told which model
 * each reviewer was.
 */
export function aggregatorPrompt(code: string, runs: ReviewRun[]): string {
  const reviews = runs.map((run, i) => {
    const lines = run.findings.map(
      (f) => `- line ${f.line}: ${f.title}${f.detail ? ` (${f.detail})` : ""}`,
    );
    return [`Reviewer ${i + 1}:`, ...(lines.length ? lines : ["- (no findings)"])].join("\n");
  });
  return [
    `${runs.length} reviewers each reviewed the code below on their own. Their findings follow it.`,
    "Write the final list. Merge findings that describe the same problem. Keep a finding only if,",
    "having checked it against the code yourself, you judge it a real bug, whether one reviewer",
    "raised it or all of them.",
    `Answer with a JSON array and nothing else, in this shape: ${ANSWER_SHAPE}`,
    "",
    numbered(code),
    "",
    reviews.join("\n\n"),
  ].join("\n");
}

export interface Score {
  /** Ids of the known bugs the list found. */
  truePositives: string[];
  /** Findings that match no known bug. */
  falsePositives: Finding[];
  /** Ids of the decoys the list flagged. Each is also a false positive. */
  decoys: string[];
  /** Ids of the known bugs the list missed. */
  missed: string[];
  precision: number;
  recall: number;
}

const round = (n: number) => Math.round(n * 100) / 100;

const distance = (line: number, lines: number[]) => Math.min(...lines.map((l) => Math.abs(l - line)));

/**
 * The known bug a finding is about, if any: one within `window` lines whose
 * keywords the finding uses. With several candidates, the one it shares most
 * keywords with wins, then the nearest. Reviewers place the same bug a few
 * lines apart, so the line alone is not enough to tell.
 */
function bugFor(finding: Finding, truth: Truth[], window: number): Truth | undefined {
  const text = `${finding.title} ${finding.detail ?? ""}`.toLowerCase();
  let best: { bug: Truth; hits: number; far: number } | undefined;
  for (const bug of truth) {
    const far = distance(finding.line, bug.lines);
    const hits = bug.keywords.filter((k) => text.includes(k.toLowerCase())).length;
    if (far > window || hits === 0) continue;
    if (!best || hits > best.hits || (hits === best.hits && far < best.far)) best = { bug, hits, far };
  }
  return best?.bug;
}

export function score(
  findings: Finding[],
  truth: Truth[],
  { decoys = [], window = 3 }: { decoys?: Decoy[]; window?: number } = {},
): Score {
  const found = new Set<Truth>();
  const falsePositives: Finding[] = [];
  const fellFor = new Set<string>();
  for (const finding of findings) {
    // A finding on a decoy's own line is about the decoy, unless a bug shares
    // that line and the finding uses the bug's words.
    const onDecoy = decoys.some((d) => d.lines.includes(finding.line));
    const bug = bugFor(finding, truth, 0) ?? (onDecoy ? undefined : bugFor(finding, truth, window));
    if (bug) {
      found.add(bug);
      continue;
    }
    falsePositives.push(finding);
    for (const decoy of decoys) {
      if (distance(finding.line, decoy.lines) <= 1) fellFor.add(decoy.id);
    }
  }
  return {
    truePositives: truth.filter((t) => found.has(t)).map((t) => t.id),
    falsePositives,
    decoys: decoys.filter((d) => fellFor.has(d.id)).map((d) => d.id),
    missed: truth.filter((t) => !found.has(t)).map((t) => t.id),
    precision: findings.length === 0 ? 1 : round((findings.length - falsePositives.length) / findings.length),
    recall: truth.length === 0 ? 1 : round(found.size / truth.length),
  };
}

export interface MethodScore extends Score {
  method: string;
  kept: number;
  /** The lines of the findings this method kept. */
  lines: number[];
}

export interface CommitteeResult {
  runs: ReviewRun[];
  /** Reviewers whose answer held no list. */
  unreadable: string[];
  /** Reviewers whose call threw. */
  failed: { reviewer: string; error: string }[];
  /** Why there are no model-group rows, when a grouper was given. */
  groupingError?: string;
  voted: VotedFinding[];
  votedAcrossModels: VotedFinding[];
  aggregated: Finding[];
  scores: MethodScore[];
}

export async function runCommittee({
  code,
  reviewers,
  aggregator,
  grouper,
  truth,
  decoys = [],
}: {
  code: string;
  reviewers: Reviewer[];
  aggregator: (prompt: string) => Promise<string>;
  /** Optional: a model that groups findings for the second kind of vote. */
  grouper?: (prompt: string) => Promise<string>;
  truth: Truth[];
  decoys?: Decoy[];
}): Promise<CommitteeResult> {
  const prompt = reviewPrompt(code);
  const answers = await Promise.allSettled(reviewers.map((r) => r.ask(prompt)));

  const runs: ReviewRun[] = [];
  const unreadable: string[] = [];
  const failed: { reviewer: string; error: string }[] = [];
  reviewers.forEach((r, i) => {
    const answer = answers[i];
    if (answer.status === "rejected") {
      const reason: unknown = answer.reason;
      failed.push({ reviewer: r.name, error: reason instanceof Error ? reason.message : String(reason) });
      return;
    }
    try {
      runs.push({ reviewer: r.name, model: r.model, findings: parseFindings(answer.value) });
    } catch {
      unreadable.push(r.name);
    }
  });

  const row = (method: string, findings: Finding[]): MethodScore => ({
    method,
    kept: findings.length,
    lines: findings.map((f) => f.line),
    ...score(findings, truth, { decoys }),
  });

  const voted = vote(runs);
  const votedAcrossModels = vote(runs, { distinctModels: true });

  const groupRows: MethodScore[] = [];
  let groupingError: string | undefined;
  if (grouper) {
    try {
      const groups = parseGroups(await grouper(groupPrompt(code, runs)), runs);
      groupRows.push(
        row(`vote on model groups, 2 of ${runs.length}`, voteClusters(groups)),
        row("vote on model groups, 2 models", voteClusters(groups, { distinctModels: true })),
      );
    } catch (e) {
      groupingError = e instanceof Error ? e.message : String(e);
    }
  }

  const aggregated = parseFindings(await aggregator(aggregatorPrompt(code, runs)));

  return {
    runs,
    unreadable,
    failed,
    ...(groupingError ? { groupingError } : {}),
    voted,
    votedAcrossModels,
    aggregated,
    scores: [
      ...runs.map((run) => row(`${run.reviewer} alone`, run.findings)),
      row(`vote by line, 2 of ${runs.length}`, voted),
      row("vote by line, 2 models", votedAcrossModels),
      ...groupRows,
      row("aggregator", aggregated),
    ],
  };
}
