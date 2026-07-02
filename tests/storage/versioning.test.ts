import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { filterCurrent, carryForwardEdges } from "@/lib/storage/versioning";
import { createLink, getLinksFor } from "@/lib/storage/knowledgeLinks";

beforeEach(async () => {
  await prisma.knowledgeLink.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("filterCurrent", () => {
  it("drops rows that are superseded (their id is another row's previousVersionId)", () => {
    const rows = [
      { id: "v1", previousVersionId: null },
      { id: "v2", previousVersionId: "v1" }, // supersedes v1
      { id: "other", previousVersionId: null },
    ];
    expect(
      filterCurrent(rows)
        .map((r) => r.id)
        .sort(),
    ).toEqual(["other", "v2"]);
  });
  it("keeps all when nothing is superseded", () => {
    const rows = [
      { id: "a", previousVersionId: null },
      { id: "b", previousVersionId: null },
    ];
    expect(filterCurrent(rows)).toHaveLength(2);
  });
});

describe("carryForwardEdges", () => {
  it("copies edges incident to the old version onto the new version, both directions", async () => {
    // old INSIGHT i1: outgoing SUPPORTS→PRINCIPLE p1, incoming PRODUCED from CONVERSATION c1
    await createLink({
      sourceType: "INSIGHT",
      sourceId: "i1",
      targetType: "PRINCIPLE",
      targetId: "p1",
      relationType: "SUPPORTS",
    });
    await createLink({
      sourceType: "CONVERSATION",
      sourceId: "c1",
      targetType: "INSIGHT",
      targetId: "i1",
      relationType: "PRODUCED",
    });

    await carryForwardEdges("INSIGHT", "i1", "i2");

    const links = await getLinksFor("INSIGHT", "i2");
    expect(
      links.some(
        (l) =>
          l.sourceType === "INSIGHT" &&
          l.sourceId === "i2" &&
          l.targetType === "PRINCIPLE" &&
          l.targetId === "p1" &&
          l.relationType === "SUPPORTS",
      ),
    ).toBe(true);
    expect(
      links.some(
        (l) =>
          l.sourceType === "CONVERSATION" &&
          l.sourceId === "c1" &&
          l.targetType === "INSIGHT" &&
          l.targetId === "i2" &&
          l.relationType === "PRODUCED",
      ),
    ).toBe(true);
    // old version keeps its edges (immutable, AD-16d)
    expect((await getLinksFor("INSIGHT", "i1")).length).toBe(2);
  });

  it("preserves reason and confidenceScore on the carried-forward edge (C1)", async () => {
    await createLink({
      sourceType: "INSIGHT",
      sourceId: "i1",
      targetType: "PRINCIPLE",
      targetId: "p1",
      relationType: "SUPPORTS",
      reason: "Empirical evidence from 2025",
      confidenceScore: 75,
    });

    await carryForwardEdges("INSIGHT", "i1", "i2");

    const links = await getLinksFor("INSIGHT", "i2");
    const carried = links.find(
      (l) => l.sourceId === "i2" && l.targetId === "p1",
    );
    expect(carried).toBeDefined();
    expect(carried!.reason).toBe("Empirical evidence from 2025");
    expect(carried!.confidenceScore).toBe(75);
  });
});
