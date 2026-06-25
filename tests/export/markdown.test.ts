import { describe, it, expect, beforeEach, afterAll } from "vitest";
import JSZip from "jszip";
import { prisma } from "@/lib/storage/prisma";
import { createAction } from "@/lib/storage/actions";
import { createJournal } from "@/lib/storage/journal";
import {
  actionToMarkdown,
  journalToMarkdown,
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
