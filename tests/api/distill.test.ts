import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";

// The real provider unless a test swaps in a scripted one.
const scripted = vi.hoisted(() => ({ result: null as unknown }));
vi.mock("@/lib/ai", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/ai")>();
  return {
    ...real,
    getProvider: async () =>
      scripted.result
        ? { distillConversation: async () => scripted.result }
        : real.getProvider(),
  };
});

import { prisma } from "@/lib/storage/prisma";
import { createConversation, appendMessage } from "@/lib/storage/conversations";
import { POST as distillPOST } from "@/app/api/distill/route";
import { DistillResultSchema } from "@/lib/ai/provider";

function jsonReq(body: unknown) {
  return new Request("http://localhost/api/distill", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(async () => {
  scripted.result = null;
  await prisma.conversationMessage.deleteMany();
  await prisma.investmentInsight.deleteMany();
  await prisma.conversation.deleteMany();
  await prisma.tag.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("POST /api/distill", () => {
  it("returns a schema-valid result and persists nothing (AD-6)", async () => {
    const c = await createConversation();
    await appendMessage(c.id, {
      role: "USER",
      content:
        "I finally understand that a single speculative gambling mistake can interrupt my whole compounding process and reset the game.",
    });
    const res = await distillPOST(jsonReq({ conversationId: c.id }));
    expect(res.status).toBe(200);
    const data = await res.json();
    const { truncated, ...result } = data;
    expect(typeof truncated).toBe("boolean");
    expect(DistillResultSchema.safeParse(result).success).toBe(true);
    // Nothing persisted by distillation.
    expect(await prisma.investmentInsight.count()).toBe(0);
  });

  it("marks each insight and update as verified only when its quote is in the conversation", async () => {
    const c = await createConversation();
    await appendMessage(c.id, {
      role: "USER",
      content: "I keep buying after a vertical move because of fomo.",
    });
    scripted.result = {
      conversationSummary: "s",
      insights: [
        { title: "Real", content: "c", evidence: "buying after a vertical move" },
        { title: "Invented", content: "c", evidence: "I always wait for a pullback" },
      ],
      skills: [],
      journals: [],
      mistakePatterns: [],
      actions: [],
      reviews: [],
      suggestedLinks: [],
      updatesToExistingKnowledge: [
        {
          targetType: "INSIGHT",
          targetId: "i1",
          updateType: "CONFIRM",
          proposedChange: "held up",
          reason: "r",
        },
      ],
    };

    const data = await (await distillPOST(jsonReq({ conversationId: c.id }))).json();

    expect(data.insights.map((i: { verification: unknown }) => i.verification)).toEqual([
      { verified: true, note: "Quote found in what the investor said." },
      { verified: false, note: "The quote does not appear in the conversation." },
    ]);
    expect(data.updatesToExistingKnowledge[0].verification).toEqual({
      verified: false,
      note: "No supporting quote was given.",
    });
  });

  it("400 on missing conversationId, 404 on unknown conversation", async () => {
    expect((await distillPOST(jsonReq({}))).status).toBe(400);
    expect(
      (await distillPOST(jsonReq({ conversationId: "nope" }))).status,
    ).toBe(404);
  });

  it("400 on a malformed body", async () => {
    const req = new Request("http://localhost/api/distill", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{ broken",
    });
    expect((await distillPOST(req)).status).toBe(400);
  });
});
