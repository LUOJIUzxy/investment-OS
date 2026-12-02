// @vitest-environment node
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  reviewPrompt,
  parseFindings,
  cluster,
  vote,
  voteClusters,
  groupPrompt,
  parseGroups,
  aggregatorPrompt,
  score,
  runCommittee,
  type ReviewRun,
  type Truth,
  type Decoy,
} from "./committee";
import { A1, A2, B1, AGGREGATED, GROUPS } from "./fixtures/runs";

const fixtures = path.resolve("labs/review-committee/fixtures");
const code = readFileSync(path.join(fixtures, "transfer.ts.txt"), "utf8");
const { bugs: truth } = JSON.parse(readFileSync(path.join(fixtures, "transfer.truth.json"), "utf8")) as {
  bugs: Truth[];
};

const runs: ReviewRun[] = [
  { reviewer: "A-1", model: "model-a", findings: parseFindings(A1) },
  { reviewer: "A-2", model: "model-a", findings: parseFindings(A2) },
  { reviewer: "B-1", model: "model-b", findings: parseFindings(B1) },
];

describe("reviewPrompt", () => {
  it("numbers the lines so findings can cite them", () => {
    const prompt = reviewPrompt("const a = 1;\nconst b = 2;");

    expect(prompt).toContain("1 | const a = 1;\n2 | const b = 2;");
    expect(prompt).toContain('[{"line": <number>, "title": "<one sentence>", "detail": "<optional>"}]');
  });
});

describe("parseFindings", () => {
  it("reads a fenced block, an array inside prose, and a bare array", () => {
    expect(parseFindings(A1).map((f) => f.line)).toEqual([8, 6, 11, 25]);
    expect(parseFindings(A2).map((f) => f.line)).toEqual([8, 12, 6, 17]);
    expect(parseFindings(B1).map((f) => f.line)).toEqual([8, 25, 4, 19]);
    expect(parseFindings(A1)[0]).toEqual({
      line: 8,
      title: "Exact-balance transfer is rejected",
      detail: "Uses > where >= is needed.",
    });
  });

  it("accepts an empty list as 'nothing found'", () => {
    expect(parseFindings("No problems. []")).toEqual([]);
  });

  it("drops entries without a usable line or title", () => {
    const text = '[{"line": 3, "title": "ok"}, {"line": "x", "title": "bad line"}, {"line": 4}, {"line": 0, "title": "zero"}]';

    expect(parseFindings(text)).toEqual([{ line: 3, title: "ok" }]);
  });

  it("throws when the answer holds no list at all, instead of reading it as no findings", () => {
    expect(() => parseFindings("The code looks fine to me.")).toThrow("No JSON array in the reviewer's answer");
  });
});

describe("cluster", () => {
  it("groups findings from different runs that point within one line of each other", () => {
    const groups = cluster(runs);

    expect(groups.map((g) => [g.line, g.reviewers, g.models])).toEqual([
      [4, ["B-1"], ["model-b"]],
      [6, ["A-1", "A-2"], ["model-a"]],
      [8, ["A-1", "A-2", "B-1"], ["model-a", "model-b"]],
      [11, ["A-1", "A-2"], ["model-a"]],
      [17, ["A-2"], ["model-a"]],
      [19, ["B-1"], ["model-b"]],
      [25, ["A-1", "B-1"], ["model-a", "model-b"]],
    ]);
  });

  it("merges two different findings when the window is wide enough to span them", () => {
    // Lines 4 and 6 are different problems; so are 17 and 19.
    expect(cluster(runs, 2).map((g) => g.line)).toEqual([4, 8, 11, 17, 25]);
  });

  it("counts a reviewer once even if it flags the same place twice", () => {
    const twice: ReviewRun[] = [
      { reviewer: "A-1", model: "model-a", findings: [{ line: 8, title: "x" }, { line: 9, title: "y" }] },
    ];

    expect(cluster(twice)).toHaveLength(1);
    expect(cluster(twice)[0].reviewers).toEqual(["A-1"]);
  });
});

describe("vote", () => {
  it("keeps what at least two runs flagged", () => {
    const kept = vote(runs);

    expect(kept.map((f) => [f.line, f.votes])).toEqual([
      [6, 2],
      [8, 3],
      [11, 2],
      [25, 2],
    ]);
    expect(kept[1].title).toBe("Exact-balance transfer is rejected");
  });

  it("lets through a doubtful finding that one model made twice, and drops true ones made once", () => {
    const result = score(vote(runs), truth);

    expect(result.falsePositives.map((f) => f.line)).toEqual([6]);
    expect(result.missed).toEqual(["day-of-week", "self-transfer"]);
    expect(result).toMatchObject({ precision: 0.75, recall: 0.6 });
  });

  it("can demand agreement between different models, which trades recall for precision", () => {
    const kept = vote(runs, { distinctModels: true });
    const result = score(kept, truth);

    expect(kept.map((f) => f.line)).toEqual([8, 25]);
    expect(result).toMatchObject({ precision: 1, recall: 0.4 });
  });
});

describe("score", () => {
  it("counts two findings about the same bug once and does not call the second a false positive", () => {
    const result = score(
      [
        { line: 11, title: "not atomic" },
        { line: 12, title: "no transaction" },
      ],
      truth,
    );

    expect(result.truePositives).toEqual(["saves-not-atomic"]);
    expect(result.falsePositives).toEqual([]);
    expect(result.precision).toBe(1);
  });

  it("scores an empty list as precision 1, recall 0", () => {
    expect(score([], truth)).toMatchObject({ precision: 1, recall: 0, missed: truth.map((t) => t.id) });
  });

  it("credits a finding to the bug it describes, not to the bug on the nearest line", () => {
    // From a live run: the atomicity bug (lines 11-12) cited at line 9, which
    // is one line from the balance check on line 8.
    const result = score(
      [
        {
          line: 9,
          title: "The read-modify-write on balances is not atomic, so concurrent transfers can cause lost updates or overdrafts.",
        },
      ],
      truth,
    );

    expect(result.truePositives).toEqual(["saves-not-atomic"]);
  });

  it("does not credit a finding that sits next to a bug but is about something else", () => {
    const result = score([{ line: 7, title: "Zero-amount transfers are rejected" }], truth);

    expect(result.truePositives).toEqual([]);
    expect(result.falsePositives).toHaveLength(1);
  });

  it("does not credit the right words on a line far from the bug", () => {
    expect(score([{ line: 20, title: "not atomic" }], truth).truePositives).toEqual([]);
  });

  it("names the decoys a list fell for", () => {
    const decoys: Decoy[] = [{ id: "fine-loop", lines: [15], snippet: "", what: "Looks wrong, is right." }];
    const result = score(
      [
        { line: 15, title: "Loop bound is off by one" },
        { line: 21, title: "Something else" },
      ],
      truth,
      { decoys },
    );

    expect(result.decoys).toEqual(["fine-loop"]);
    expect(result.falsePositives).toHaveLength(2);
  });
});

describe("score, where a decoy sits next to a bug", () => {
  const bug: Truth = { id: "start-wrong", lines: [10], snippet: "", keywords: ["month"], what: "" };
  const decoys: Decoy[] = [{ id: "end-right", lines: [13], snippet: "", what: "" }];

  it("counts a finding on the decoy's own line as the decoy, even if it uses the bug's words", () => {
    const result = score([{ line: 13, title: "The month is off by one here too" }], [bug], { decoys });

    expect(result.truePositives).toEqual([]);
    expect(result.decoys).toEqual(["end-right"]);
  });

  it("still credits the bug when the finding is on the bug's own line", () => {
    const result = score([{ line: 10, title: "The month is off by one" }], [bug], { decoys });

    expect(result.truePositives).toEqual(["start-wrong"]);
    expect(result.decoys).toEqual([]);
  });

  it("credits a line shared by a bug and a decoy to the bug when the words fit, and to the decoy when they do not", () => {
    const shared: Decoy[] = [{ id: "same-line", lines: [10], snippet: "", what: "" }];

    expect(score([{ line: 10, title: "wrong month" }], [bug], { decoys: shared }).truePositives).toEqual(["start-wrong"]);
    expect(score([{ line: 10, title: "this looks arbitrary" }], [bug], { decoys: shared }).decoys).toEqual(["same-line"]);
  });
});

describe("groups made by a model", () => {
  it("shows every finding under an id that says which reviewer made it", () => {
    const prompt = groupPrompt(code, runs);

    expect(prompt).toContain("1.1 (line 8): Exact-balance transfer is rejected");
    expect(prompt).toContain("3.3 (line 4): Self-transfer loads the same account twice and creates money");
    expect(prompt).toContain('[["1.1", "2.3"], ["1.2"]]');
  });

  it("turns the model's answer into the same kind of group the line matcher makes", () => {
    const groups = parseGroups(GROUPS, runs);

    expect(groups.map((g) => [g.line, g.reviewers])).toEqual([
      [4, ["B-1"]],
      [6, ["A-1", "A-2"]],
      [8, ["A-1", "A-2", "B-1"]],
      [11, ["A-1", "A-2"]],
      [17, ["A-2"]],
      [19, ["B-1"]],
      [25, ["A-1", "B-1"]],
    ]);
    expect(voteClusters(groups).map((f) => f.line)).toEqual([6, 8, 11, 25]);
    expect(voteClusters(groups, { distinctModels: true }).map((f) => f.line)).toEqual([8, 25]);
  });

  it("keeps every finding exactly once whatever the model answers", () => {
    // 9.9 does not exist, 1.1 is listed twice, and most ids are left out.
    const groups = parseGroups('[["1.1", "2.1", "9.9"], ["1.1", "3.1"]]', runs);

    const lines = groups.flatMap((g) => g.findings.map((f) => f.line)).sort((a, b) => a - b);
    expect(lines).toEqual([4, 6, 6, 8, 8, 8, 11, 12, 17, 19, 25, 25]);
    expect(groups.find((g) => g.reviewers.length === 2)!.reviewers).toEqual(["A-1", "A-2"]);
  });

  it("throws when the answer holds no list of groups", () => {
    expect(() => parseGroups("They all look different to me.", runs)).toThrow("No list of groups in the answer");
  });
});

describe("the aggregator", () => {
  it("is shown the code and every run's findings, labelled by reviewer but not by model", () => {
    const prompt = aggregatorPrompt(code, runs);

    expect(prompt).toContain("8 |   if (from.balance > amount) {");
    expect(prompt).toContain("Reviewer 1:\n- line 8: Exact-balance transfer is rejected");
    expect(prompt).toContain("Reviewer 3:\n- line 8: Balance comparison should be >=");
    expect(prompt).not.toContain("model-a");
  });
});

describe("runCommittee", () => {
  it("asks every reviewer the same prompt and merges the answers both ways", async () => {
    const prompts: string[] = [];
    const reviewer = (name: string, model: string, answer: string) => ({
      name,
      model,
      ask: async (prompt: string) => {
        prompts.push(prompt);
        return answer;
      },
    });
    let aggregatorSaw = "";

    const result = await runCommittee({
      code,
      truth,
      reviewers: [reviewer("A-1", "model-a", A1), reviewer("A-2", "model-a", A2), reviewer("B-1", "model-b", B1)],
      aggregator: async (prompt) => {
        aggregatorSaw = prompt;
        return AGGREGATED;
      },
      grouper: async () => GROUPS,
    });

    expect(prompts).toHaveLength(3);
    expect(new Set(prompts).size).toBe(1);
    expect(result.scores.find((s) => s.method === "vote by line, 2 models")!.lines).toEqual([8, 25]);
    expect(aggregatorSaw).toBe(aggregatorPrompt(code, result.runs));
    expect(result.runs).toEqual(runs);
    expect(result.scores.map((s) => [s.method, s.kept, s.precision, s.recall])).toEqual([
      ["A-1 alone", 4, 0.75, 0.6],
      ["A-2 alone", 4, 0.75, 0.6],
      ["B-1 alone", 4, 0.75, 0.6],
      ["vote by line, 2 of 3", 4, 0.75, 0.6],
      ["vote by line, 2 models", 2, 1, 0.4],
      ["vote on model groups, 2 of 3", 4, 0.75, 0.6],
      ["vote on model groups, 2 models", 2, 1, 0.4],
      // The aggregator's answer here is canned, so this row checks the
      // plumbing and says nothing about how a real aggregator would do.
      ["aggregator", 6, 0.83, 1],
    ]);
  });

  it("keeps going when one reviewer's answer cannot be read, and says which", async () => {
    const result = await runCommittee({
      code,
      truth,
      reviewers: [
        { name: "A-1", model: "model-a", ask: async () => A1 },
        { name: "A-2", model: "model-a", ask: async () => "Looks good to me!" },
        { name: "B-1", model: "model-b", ask: async () => B1 },
      ],
      aggregator: async () => "[]",
    });

    expect(result.runs.map((r) => r.reviewer)).toEqual(["A-1", "B-1"]);
    expect(result.unreadable).toEqual(["A-2"]);
  });

  it("leaves out the model-group rows when no grouper is given or its answer cannot be read", async () => {
    const base = {
      code,
      truth,
      reviewers: [{ name: "A-1", model: "model-a", ask: async () => A1 }],
      aggregator: async () => "[]",
    };

    const without = await runCommittee(base);
    const unreadable = await runCommittee({ ...base, grouper: async () => "no idea" });

    expect(without.scores.map((s) => s.method)).toEqual(["A-1 alone", "vote by line, 2 of 1", "vote by line, 2 models", "aggregator"]);
    expect(unreadable.scores.map((s) => s.method)).toEqual(without.scores.map((s) => s.method));
    expect(unreadable.groupingError).toBe("No list of groups in the answer");
  });

  it("keeps the other reviews when one reviewer's call fails, and reports the error", async () => {
    const result = await runCommittee({
      code,
      truth,
      reviewers: [
        { name: "A-1", model: "model-a", ask: async () => A1 },
        { name: "A-2", model: "model-a", ask: async () => A2 },
        {
          name: "B-1",
          model: "model-b",
          ask: async () => {
            throw new Error("401 bad key");
          },
        },
      ],
      aggregator: async () => "[]",
    });

    expect(result.runs.map((r) => r.reviewer)).toEqual(["A-1", "A-2"]);
    expect(result.failed).toEqual([{ reviewer: "B-1", error: "401 bad key" }]);
    expect(result.unreadable).toEqual([]);
  });
});

describe("the recorded live run on the long fixture", () => {
  // Findings from one real run (two Haiku reviews, one Sonnet, Haiku as
  // aggregator), saved so the numbers in the README can be recomputed.
  const recorded = JSON.parse(readFileSync(path.join(fixtures, "engine.run-2026-12-02.json"), "utf8")) as {
    runs: ReviewRun[];
    aggregated: ReviewRun["findings"];
  };
  const key = JSON.parse(readFileSync(path.join(fixtures, "engine.truth.json"), "utf8")) as {
    bugs: Truth[];
    decoys: Decoy[];
  };
  const scored = (findings: ReviewRun["findings"]) => {
    const s = score(findings, key.bugs, { decoys: key.decoys });
    return [findings.length, s.precision, s.recall, s.missed, s.decoys];
  };

  it("scores each review, each vote by line and the aggregator as recorded", () => {
    expect(recorded.runs.map((r) => scored(r.findings))).toEqual([
      [11, 1, 0.73, ["limit-inverted", "release-in-finally", "dedupe-by-order", "plan-overspend"], []],
      [13, 1, 0.87, ["sort-in-place", "release-in-finally"], []],
      [13, 1, 0.87, ["sell-cost-basis", "ttl-units"], []],
    ]);
    expect(scored(vote(recorded.runs))).toEqual([14, 1, 0.93, ["release-in-finally"], []]);
    expect(scored(vote(recorded.runs, { distinctModels: true }))).toEqual([
      11,
      1,
      0.73,
      ["release-in-finally", "sell-cost-basis", "ttl-units", "history-order"],
      [],
    ]);
    expect(scored(recorded.aggregated)).toEqual([15, 1, 1, [], []]);
  });
});
