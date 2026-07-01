import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createInsight, getInsight } from "@/lib/storage/insights";
import { POST } from "@/app/api/knowledge-updates/route";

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
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("POST /api/knowledge-updates", () => {
  it("applies an APPEND and returns 200", async () => {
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
        conversationId: "c1",
      }),
    );
    expect(res.status).toBe(200);
    expect((await getInsight(ins.id))?.content).toContain("more");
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
        conversationId: "c1",
      }),
    );
    expect(res.status).toBe(400);
  });
});
