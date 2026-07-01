import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { POST as insightsPOST } from "@/app/api/insights/route";
import { POST as skillsPOST } from "@/app/api/skills/route";
import { getLinksFor } from "@/lib/storage/knowledgeLinks";

function req(url: string, body: unknown): Request {
  return new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}
beforeEach(async () => {
  await prisma.knowledgeLink.deleteMany();
  await prisma.investmentInsight.deleteMany();
  await prisma.investmentSkill.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("create routes create relationship edges via createLink (not arrays)", () => {
  it("POST /api/insights with conversationId creates the CONVERSATION PRODUCED INSIGHT edge", async () => {
    const res = await insightsPOST(
      req("http://test/api/insights", {
        title: "T",
        content: "c",
        source: "CONVERSATION",
        conversationId: "conv-1",
      }),
    );
    expect(res.status).toBe(200);
    const insight = await res.json();
    const links = await getLinksFor("INSIGHT", insight.id);
    expect(
      links.some(
        (l) =>
          l.sourceType === "CONVERSATION" &&
          l.sourceId === "conv-1" &&
          l.relationType === "PRODUCED",
      ),
    ).toBe(true);
  });

  it("POST /api/skills with relatedCaseIds creates SKILL RELATED_TO ACTION edges", async () => {
    const res = await skillsPOST(
      req("http://test/api/skills", {
        name: "S",
        market: "US_STOCKS",
        strategyType: "LONG_TERM_VALUE",
        relatedCaseIds: ["act-1"],
      }),
    );
    expect(res.status).toBe(200);
    const skill = await res.json();
    const links = await getLinksFor("SKILL", skill.id);
    expect(
      links.some(
        (l) =>
          l.targetType === "ACTION" &&
          l.targetId === "act-1" &&
          l.relationType === "RELATED_TO",
      ),
    ).toBe(true);
  });
});
