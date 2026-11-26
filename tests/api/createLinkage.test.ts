import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { POST as insightsPOST } from "@/app/api/insights/route";
import { POST as skillsPOST } from "@/app/api/skills/route";
import { POST as skillRevisePOST } from "@/app/api/skills/[id]/route";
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
    // A conversation-sourced insight is only saved with a quote the investor
    // wrote in that conversation, so the conversation has to exist.
    await prisma.conversationMessage.deleteMany();
    await prisma.conversation.deleteMany();
    const conversation = await prisma.conversation.create({ data: {} });
    await prisma.conversationMessage.create({
      data: {
        conversationId: conversation.id,
        role: "USER",
        content: "One speculative bet resets the whole game for me.",
      },
    });
    const res = await insightsPOST(
      req("http://test/api/insights", {
        title: "T",
        content: "c",
        source: "CONVERSATION",
        conversationId: conversation.id,
        evidence: "One speculative bet resets the whole game",
      }),
    );
    expect(res.status).toBe(200);
    const insight = await res.json();
    const links = await getLinksFor("INSIGHT", insight.id);
    expect(
      links.some(
        (l) =>
          l.sourceType === "CONVERSATION" &&
          l.sourceId === conversation.id &&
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

  it("POST /api/skills/[id] (revise) with relatedCaseIds persists the case edge on the new version", async () => {
    const base = await (
      await skillsPOST(
        req("http://test/api/skills", {
          name: "S",
          market: "US_STOCKS",
          strategyType: "LONG_TERM_VALUE",
        }),
      )
    ).json();
    const reviseRes = await skillRevisePOST(
      req(`http://test/api/skills/${base.id}`, {
        name: "S v2",
        market: "US_STOCKS",
        strategyType: "LONG_TERM_VALUE",
        relatedCaseIds: ["act-9"],
      }),
      { params: Promise.resolve({ id: base.id }) },
    );
    expect(reviseRes.status).toBe(200);
    const v2 = await reviseRes.json();
    const links = await getLinksFor("SKILL", v2.id);
    expect(
      links.some(
        (l) =>
          l.targetType === "ACTION" &&
          l.targetId === "act-9" &&
          l.relationType === "RELATED_TO",
      ),
    ).toBe(true);
  });
});
