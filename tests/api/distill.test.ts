import { describe, it, expect, beforeEach, afterAll } from "vitest";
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
