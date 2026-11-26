import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createInsight, getInsight } from "@/lib/storage/insights";
import { createConversation, appendMessage } from "@/lib/storage/conversations";
import { getLinksFor } from "@/lib/storage/knowledgeLinks";
import { POST } from "@/app/api/knowledge-updates/route";

const QUOTE = "speculation interrupts my compounding";

/** A stored conversation in which the investor said QUOTE. */
async function conversationWithQuote() {
  const c = await createConversation();
  await appendMessage(c.id, {
    role: "USER",
    content: `I learned that ${QUOTE} every time.`,
  });
  return c.id;
}

function req(body: unknown): Request {
  return new Request("http://test/api/knowledge-updates", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}
beforeEach(async () => {
  await prisma.knowledgeLink.deleteMany();
  await prisma.investmentInsight.deleteMany();
  await prisma.conversationMessage.deleteMany();
  await prisma.conversation.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("POST /api/knowledge-updates", () => {
  it("applies an APPEND and returns 200 (AD-23: new version, original unchanged)", async () => {
    const ins = await createInsight({
      title: "T",
      content: "base",
      source: "MANUAL",
      status: "DRAFT",
    });
    const res = await POST(
      req({
        targetType: "INSIGHT",
        targetId: ins.id,
        updateType: "APPEND",
        proposedChange: "more",
        conversationId: await conversationWithQuote(),
        evidence: QUOTE,
      }),
    );
    expect(res.status).toBe(200);
    // AD-23: original is NOT mutated; a new version row carries the appended content
    expect((await getInsight(ins.id))?.content).toBe("base");
    const newVersion = await prisma.investmentInsight.findFirst({
      where: { previousVersionId: ins.id },
    });
    expect(newVersion?.content).toContain("more");
  });

  it("rejects an invalid body with 400", async () => {
    const res = await POST(req({ targetType: "INSIGHT" }));
    expect(res.status).toBe(400);
  });

  it("rejects an unsupported op with 400", async () => {
    const res = await POST(
      req({
        targetType: "SKILL",
        targetId: "s1",
        updateType: "REVISE",
        proposedChange: "x",
        conversationId: await conversationWithQuote(),
        evidence: QUOTE,
      }),
    );
    expect(res.status).toBe(400);
  });

  it("refuses an update whose quote is not in the conversation, and writes nothing", async () => {
    const ins = await createInsight({
      title: "T",
      content: "base",
      source: "MANUAL",
      status: "DRAFT",
    });
    const res = await POST(
      req({
        targetType: "INSIGHT",
        targetId: ins.id,
        updateType: "APPEND",
        proposedChange: "more",
        conversationId: await conversationWithQuote(),
        evidence: "I always wait for a pullback before buying",
      }),
    );
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({
      error: "unverified",
      note: "The quote does not appear in the conversation.",
    });
    expect(await prisma.investmentInsight.count()).toBe(1);
    expect(await prisma.knowledgeLink.count()).toBe(0);
  });

  it("refuses an update that comes with no quote", async () => {
    const ins = await createInsight({
      title: "T",
      content: "base",
      source: "MANUAL",
      status: "DRAFT",
    });
    const res = await POST(
      req({
        targetType: "INSIGHT",
        targetId: ins.id,
        updateType: "CONFIRM",
        proposedChange: "held up",
        conversationId: await conversationWithQuote(),
      }),
    );
    expect(res.status).toBe(422);
    expect((await getInsight(ins.id))?.status).toBe("DRAFT");
  });

  it("stores the verified quote on the provenance edge", async () => {
    const ins = await createInsight({
      title: "T",
      content: "base",
      source: "MANUAL",
      status: "DRAFT",
    });
    const conversationId = await conversationWithQuote();
    const res = await POST(
      req({
        targetType: "INSIGHT",
        targetId: ins.id,
        updateType: "CONFIRM",
        proposedChange: "held up",
        reason: "The investor restated it.",
        conversationId,
        evidence: QUOTE,
      }),
    );
    expect(res.status).toBe(200);
    const links = await getLinksFor("INSIGHT", ins.id);
    expect(links).toHaveLength(1);
    expect(links[0].sourceId).toBe(conversationId);
    expect(links[0].reason).toBe(
      'The investor restated it. Evidence: "speculation interrupts my compounding"',
    );
  });
});
