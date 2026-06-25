import { describe, it, expect } from "vitest";
import { FallbackProvider } from "@/lib/ai/fallback";

const ai = new FallbackProvider();

describe("FallbackProvider.summarizeJournal", () => {
  it("summarizes a journal into themes + skill suggestions", async () => {
    const r = await ai.summarizeJournal({
      title: "Week 26",
      marketView: "AI valuations stretched",
      mistakesThisWeek: "chased a breakout",
      lessonsThisWeek: "wait for pullback",
    } as any);
    expect(Array.isArray(r.themes)).toBe(true);
    expect(r.themes.length).toBeGreaterThan(0);
    // A theme must be derived from the actual marketView input, not hardcoded.
    expect(r.themes.some((t) => /AI valuations/i.test(t))).toBe(true);
    expect(Array.isArray(r.linkedSkillSuggestions)).toBe(true);
  });

  it("handles an empty-ish entry without crashing", async () => {
    const r = await ai.summarizeJournal({ title: "Quiet week" } as any);
    expect(Array.isArray(r.themes)).toBe(true);
  });

  it("returns linkedSkillSuggestions derived from mistakes and lessons", async () => {
    const r = await ai.summarizeJournal({
      title: "Week 30",
      mistakesThisWeek: "chased the uranium breakout late",
      lessonsThisWeek: "hold through earnings if thesis intact",
    });
    expect(r.linkedSkillSuggestions.length).toBeGreaterThan(0);
    // Should not be generic platitudes
    const joined = r.linkedSkillSuggestions.join(" ").toLowerCase();
    expect(joined).not.toContain("buy");
    expect(joined).not.toContain("sell");
    // A suggestion must carry a distinctive fragment of the actual input through.
    expect(joined).toContain("uranium breakout");
  });

  it("caps themes at 5 when many fields are populated", async () => {
    const r = await ai.summarizeJournal({
      title: "Busy week",
      marketView: "rates rising fast globally",
      macroThoughts: "inflation persisting in services sector",
      sectorThoughts: "energy sector rotation underway",
      newIdeas: "uranium plays emerging as nuclear gains traction",
    });
    expect(r.themes.length).toBeLessThanOrEqual(5);
    expect(r.themes.length).toBeGreaterThan(0);
  });
});
