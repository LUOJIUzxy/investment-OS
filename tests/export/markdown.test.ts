import { describe, it, expect, beforeEach, afterAll } from "vitest";
import JSZip from "jszip";
import { prisma } from "@/lib/storage/prisma";
import { createAction, getAction } from "@/lib/storage/actions";
import { createJournal } from "@/lib/storage/journal";
import { createSkill } from "@/lib/storage/skills";
import { upsertReview } from "@/lib/storage/reviews";
import {
  actionToMarkdown,
  reviewToMarkdown,
  skillToMarkdown,
  journalToMarkdown,
  patternToMarkdown,
  buildVaultZip,
} from "@/lib/export/markdown";

// ── helpers ───────────────────────────────────────────────────────────────────

async function seedAction() {
  return createAction({
    assetName: "Tesla",
    ticker: "TSLA",
    market: "US_STOCKS",
    actionType: "BUY",
    strategyType: "LONG_TERM_VALUE",
    time: new Date("2026-01-15T10:00:00Z").toISOString(),
    reason: "Strong EV market position",
    marketContext: "Bullish macro",
    tags: ["ev", "tech"],
  } as any);
}

async function seedJournal() {
  return createJournal({
    title: "Week 3 2026",
    date: new Date("2026-01-15T00:00:00Z").toISOString(),
    marketView: "Overall cautiously bullish with tech leading",
    macroThoughts: "Fed hold expected",
    tags: ["macro"],
  } as any);
}

/** Seed an action plus an attached review; returns the action *with* review. */
async function seedActionWithReview() {
  const action = await seedAction();
  await upsertReview({
    actionId: action.id,
    thesisCorrect: false,
    score: 4,
    whatWentWrong: "Sized in too early before confirmation",
    lesson: "Wait for the breakout to hold before entering",
  } as any);
  // Re-fetch so the action carries its review relation.
  return (await getAction(action.id))!;
}

async function seedSkill() {
  return createSkill({
    name: "Wait for breakout confirmation",
    market: "US_STOCKS",
    strategyType: "SHORT_TERM_SENTIMENT",
    scenario: "Breakout day on high volume",
    executionRule: "Only enter after price holds above the breakout level",
    relatedCaseIds: [],
  } as any);
}

async function seedPattern() {
  return prisma.mistakePattern.create({
    data: {
      key: "fomo_chasing",
      name: "FOMO Chasing",
      description: "Entering positions late out of fear of missing out",
      severity: "HIGH",
      occurrenceCount: 3,
      cumulativeImpact: 15,
    },
  });
}

// ── test setup ────────────────────────────────────────────────────────────────

beforeEach(async () => {
  await prisma.investmentReview.deleteMany();
  await prisma.mistakePattern.deleteMany();
  await prisma.investmentAction.deleteMany();
  await prisma.investmentSkill.deleteMany();
  await prisma.investmentJournal.deleteMany();
  await prisma.asset.deleteMany();
  await prisma.tag.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

// ── pure function tests ───────────────────────────────────────────────────────

describe("actionToMarkdown", () => {
  it("includes the asset name in the output", async () => {
    const action = await seedAction();
    const md = actionToMarkdown(action as any);
    expect(md).toContain("Tesla");
  });

  it("includes frontmatter with type: action", async () => {
    const action = await seedAction();
    const md = actionToMarkdown(action as any);
    expect(md).toMatch(/^---\n/);
    expect(md).toContain("type: action");
  });

  it("includes the action id in frontmatter", async () => {
    const action = await seedAction();
    const md = actionToMarkdown(action as any);
    expect(md).toContain(`id: ${action.id}`);
  });

  it("includes a ## Reason section when reason is present", async () => {
    const action = await seedAction();
    const md = actionToMarkdown(action as any);
    expect(md).toContain("## Reason");
    expect(md).toContain("Strong EV market position");
  });

  it("terminates frontmatter on its own line (no '---# Title' gluing)", async () => {
    const action = await seedAction();
    const md = actionToMarkdown(action as any);
    // The closing fence must never be glued to the title.
    expect(md).not.toMatch(/---#/);
    const lines = md.split("\n");
    // Exactly two fence lines, each a bare "---".
    const fenceIdxs = lines
      .map((l, i) => (l === "---" ? i : -1))
      .filter((i) => i >= 0);
    expect(fenceIdxs.length).toBe(2);
    // The H1 title appears strictly after the closing fence line.
    const titleIdx = lines.findIndex((l) => l.startsWith("# "));
    expect(titleIdx).toBeGreaterThan(fenceIdxs[1]);
  });

  it("omits empty/null optional fields gracefully", async () => {
    const minimalAction = await createAction({
      assetName: "BTC",
      market: "WEB3",
      actionType: "BUY",
      strategyType: "SHORT_TERM_SENTIMENT",
      time: new Date().toISOString(),
    } as any);
    const md = actionToMarkdown(minimalAction as any);
    expect(md).not.toContain("undefined");
    expect(md).not.toContain("null");
  });

  it("emits valid single-line YAML for a scalar containing a colon and a newline", async () => {
    const action = await createAction({
      assetName: "NVDA",
      ticker: "NVDA",
      market: "US_STOCKS",
      actionType: "BUY",
      strategyType: "SHORT_TERM_SENTIMENT",
      time: new Date("2026-01-15T10:00:00Z").toISOString(),
      emotionalState: "feeling anxious:\nmarket dropping",
    } as any);
    const md = actionToMarkdown(action as any);

    // Isolate the frontmatter block.
    const fmMatch = md.match(/^---\n([\s\S]*?)\n---/);
    expect(fmMatch).not.toBeNull();
    const fm = fmMatch![1];

    // The emotionalState line must be fully double-quoted with the newline
    // rendered as the literal escape \n (NOT a raw line break), so it stays
    // on ONE physical line.
    const esLine = fm.split("\n").find((l) => l.startsWith("emotionalState:"));
    expect(esLine).toBeDefined();
    expect(esLine).toBe('emotionalState: "feeling anxious:\\nmarket dropping"');
    // And the raw newline must NOT appear inside the frontmatter value.
    expect(fm).not.toContain("feeling anxious:\nmarket dropping");
  });
});

describe("reviewToMarkdown", () => {
  it("includes frontmatter type: review with the actionId", async () => {
    const action = await seedActionWithReview();
    const md = reviewToMarkdown(action.review as any, action as any);
    expect(md).toMatch(/^---\n/);
    expect(md).toContain("type: review");
    expect(md).toContain(`actionId: ${action.id}`);
  });

  it("renders ## sections for whatWentWrong and lesson", async () => {
    const action = await seedActionWithReview();
    const md = reviewToMarkdown(action.review as any, action as any);
    expect(md).toContain("## What Went Wrong");
    expect(md).toContain("Sized in too early before confirmation");
    expect(md).toContain("## Lesson");
    expect(md).toContain("Wait for the breakout to hold before entering");
  });
});

describe("skillToMarkdown", () => {
  it("includes frontmatter type: skill", async () => {
    const skill = await seedSkill();
    const md = skillToMarkdown(skill as any);
    expect(md).toMatch(/^---\n/);
    expect(md).toContain("type: skill");
    expect(md).toContain("Wait for breakout confirmation");
  });

  it("renders a ## Execution Rule section", async () => {
    const skill = await seedSkill();
    const md = skillToMarkdown(skill as any);
    expect(md).toContain("## Execution Rule");
    expect(md).toContain(
      "Only enter after price holds above the breakout level",
    );
  });
});

describe("patternToMarkdown", () => {
  it("includes frontmatter type: pattern with key and severity", async () => {
    const pattern = await seedPattern();
    const md = patternToMarkdown({
      ...pattern,
      relatedActions: [],
    } as any);
    expect(md).toMatch(/^---\n/);
    expect(md).toContain("type: pattern");
    expect(md).toContain("key: fomo_chasing");
    expect(md).toContain("severity: HIGH");
  });

  it("renders a ## Description section", async () => {
    const pattern = await seedPattern();
    const md = patternToMarkdown({
      ...pattern,
      relatedActions: [],
    } as any);
    expect(md).toContain("## Description");
    expect(md).toContain("Entering positions late out of fear of missing out");
  });
});

describe("journalToMarkdown", () => {
  it("includes the journal title", async () => {
    const journal = await seedJournal();
    const md = journalToMarkdown(journal as any);
    expect(md).toContain("Week 3 2026");
  });

  it("includes a ## Market View section when marketView is present", async () => {
    const journal = await seedJournal();
    const md = journalToMarkdown(journal as any);
    expect(md).toContain("## Market View");
    expect(md).toContain("Overall cautiously bullish with tech leading");
  });

  it("includes frontmatter with type: journal", async () => {
    const journal = await seedJournal();
    const md = journalToMarkdown(journal as any);
    expect(md).toMatch(/^---\n/);
    expect(md).toContain("type: journal");
  });

  it("omits Market View section when marketView is null/absent", async () => {
    const journal = await createJournal({
      title: "Empty Week",
      date: new Date().toISOString(),
    } as any);
    const md = journalToMarkdown(journal as any);
    expect(md).not.toContain("## Market View");
  });
});

// ── buildVaultZip integration test ───────────────────────────────────────────

describe("buildVaultZip", () => {
  it("returns bytes and contains Actions/ and Journal/ entries", async () => {
    await seedAction();
    await seedJournal();

    const bytes = await buildVaultZip();
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.length).toBeGreaterThan(0);

    const zip = await JSZip.loadAsync(bytes);
    const fileNames = Object.keys(zip.files);

    const hasAction = fileNames.some((f) => f.startsWith("Actions/"));
    const hasJournal = fileNames.some((f) => f.startsWith("Journal/"));
    expect(hasAction).toBe(true);
    expect(hasJournal).toBe(true);
  });

  it("contains Reviews/, Skills/, and Patterns/ entries when those are seeded", async () => {
    await seedActionWithReview(); // creates an action + review
    await seedSkill();
    await seedPattern();

    const bytes = await buildVaultZip();
    const zip = await JSZip.loadAsync(bytes);
    // Exclude JSZip synthetic directory entries.
    const fileNames = Object.keys(zip.files).filter((f) => !zip.files[f].dir);

    expect(fileNames.some((f) => f.startsWith("Reviews/"))).toBe(true);
    expect(fileNames.some((f) => f.startsWith("Skills/"))).toBe(true);
    expect(fileNames.some((f) => f.startsWith("Patterns/"))).toBe(true);
  });

  it("slugged filenames end with .md", async () => {
    await seedAction();
    const bytes = await buildVaultZip();
    const zip = await JSZip.loadAsync(bytes);
    // Exclude JSZip directory entries (dir === true)
    const actionFiles = Object.keys(zip.files).filter(
      (f) => f.startsWith("Actions/") && !zip.files[f].dir,
    );
    expect(actionFiles.length).toBeGreaterThan(0);
    for (const f of actionFiles) {
      expect(f).toMatch(/\.md$/);
    }
  });

  it("dedupes colliding slugs with -2, -3 suffixes", async () => {
    // Create two journals with the same title (same slug)
    await createJournal({
      title: "Same Title",
      date: new Date("2026-01-15T00:00:00Z").toISOString(),
    } as any);
    await createJournal({
      title: "Same Title",
      date: new Date("2026-01-16T00:00:00Z").toISOString(),
    } as any);

    const bytes = await buildVaultZip();
    const zip = await JSZip.loadAsync(bytes);
    // Exclude JSZip directory entries (dir === true)
    const journalFiles = Object.keys(zip.files).filter(
      (f) => f.startsWith("Journal/") && !zip.files[f].dir,
    );
    expect(journalFiles.length).toBe(2);
    // One should have -2 suffix
    expect(journalFiles.some((f) => f.includes("-2"))).toBe(true);
  });
});
