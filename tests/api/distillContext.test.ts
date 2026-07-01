import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createInsight } from "@/lib/storage/insights";
import { createPrinciple } from "@/lib/storage/principles";
import { createSkill } from "@/lib/storage/skills";
import { createLink } from "@/lib/storage/knowledgeLinks";

// Capture the context handed to distillConversation.
const distillSpy = vi.fn();
vi.mock("@/lib/ai", () => ({
  getProvider: () => ({
    distillConversation: (conv: unknown, ctx: unknown) => {
      distillSpy(ctx);
      return Promise.resolve({
        conversationSummary: "s",
        insights: [],
        skills: [],
        journals: [],
        mistakePatterns: [],
        actions: [],
        reviews: [],
        suggestedLinks: [],
        updatesToExistingKnowledge: [],
      });
    },
  }),
}));

import { POST } from "@/app/api/distill/route";
import { createConversation, appendMessage } from "@/lib/storage/conversations";

function req(conversationId: string): Request {
  return new Request("http://test/api/distill", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ conversationId }),
  });
}
beforeEach(async () => {
  distillSpy.mockReset();
  await prisma.knowledgeLink.deleteMany();
  await prisma.investmentInsight.deleteMany();
  await prisma.investmentPrinciple.deleteMany();
  await prisma.investmentSkill.deleteMany();
  await prisma.mistakePattern.deleteMany();
  await prisma.conversationMessage.deleteMany();
  await prisma.conversation.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("distill route builds graph-augmented DistillContext", () => {
  it("passes a graph-connected principle in relatedPrinciples", async () => {
    const insight = await createInsight({
      title: "Chasing breakouts burns capital",
      content: "Momentum entries stopped me out.",
      source: "MANUAL",
      status: "GROWING",
    });
    const principle = await createPrinciple({
      title: "Protect the compounding process",
      content: "Avoid irreversible interruptions.",
      status: "CONFIRMED",
    });
    await createLink({
      sourceType: "INSIGHT",
      sourceId: insight.id,
      targetType: "PRINCIPLE",
      targetId: principle.id,
      relationType: "SUPPORTS",
    });
    const convo = await createConversation({});
    await appendMessage(convo.id, {
      role: "USER",
      content: "I keep chasing breakouts and it burns capital",
    });

    const res = await POST(req(convo.id));
    expect(res.status).toBe(200);
    const ctx = distillSpy.mock.calls[0][0] as {
      relatedInsights: { id: string }[];
      relatedPrinciples: { id: string }[];
    };
    expect(ctx.relatedInsights.map((i) => i.id)).toContain(insight.id);
    expect(ctx.relatedPrinciples.map((p) => p.id)).toContain(principle.id); // graph-surfaced
  });

  it("passes graph-connected skill (depth-2) and mistake pattern (depth-1) in context", async () => {
    // Insight keyword-matches; principle is 1 hop (SUPPORTS); skill is 2 hops (IMPLEMENTS→principle);
    // pattern is 1 hop (RELATED_TO from insight).
    const insight = await createInsight({
      title: "Chasing breakouts burns capital",
      content: "Momentum entries stopped me out.",
      source: "MANUAL",
      status: "GROWING",
    });
    const principle = await createPrinciple({
      title: "Protect the compounding process",
      content: "Avoid irreversible interruptions.",
      status: "CONFIRMED",
    });
    const skill = await createSkill({
      name: "Wait for confirmation before entry",
      market: "US_STOCKS",
      strategyType: "OTHER",
      scenario: "Breakout entries requiring volume confirmation.",
      relatedCaseIds: [],
    });
    const pattern = await prisma.mistakePattern.create({
      data: {
        key: "breakout-chase-test",
        name: "Breakout chasing",
        description: "Entering before volume confirms the move.",
      },
    });
    // insight → principle (hop 1 for skill path)
    await createLink({
      sourceType: "INSIGHT",
      sourceId: insight.id,
      targetType: "PRINCIPLE",
      targetId: principle.id,
      relationType: "SUPPORTS",
    });
    // skill → principle (skill reached at hop 2 from insight)
    await createLink({
      sourceType: "SKILL",
      sourceId: skill.id,
      targetType: "PRINCIPLE",
      targetId: principle.id,
      relationType: "IMPLEMENTS",
    });
    // insight → pattern (hop 1, RELATED_TO always legal)
    await createLink({
      sourceType: "INSIGHT",
      sourceId: insight.id,
      targetType: "MISTAKE_PATTERN",
      targetId: pattern.id,
      relationType: "RELATED_TO",
    });

    const convo = await createConversation({});
    await appendMessage(convo.id, {
      role: "USER",
      content: "I keep chasing breakouts and it burns capital",
    });

    const res = await POST(req(convo.id));
    expect(res.status).toBe(200);
    const ctx = distillSpy.mock.calls[0][0] as {
      relatedInsights: { id: string }[];
      relatedPrinciples: { id: string }[];
      relatedSkills: { skill: { id: string } }[];
      relatedPatterns: { id: string }[];
    };
    expect(ctx.relatedInsights.map((i) => i.id)).toContain(insight.id);
    expect(ctx.relatedPrinciples.map((p) => p.id)).toContain(principle.id);
    expect(ctx.relatedSkills.map((s) => s.skill.id)).toContain(skill.id); // depth-2 via principle
    expect(ctx.relatedPatterns.map((p) => p.id)).toContain(pattern.id); // depth-1 via RELATED_TO
  });
});
