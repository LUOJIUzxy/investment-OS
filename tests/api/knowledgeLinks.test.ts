import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { GET, POST } from "@/app/api/knowledge-links/route";
import { createInsight } from "@/lib/storage/insights";
import { createPrinciple } from "@/lib/storage/principles";

function jsonReq(method: string, body: unknown): Request {
  return new Request("http://test/api/knowledge-links", {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(async () => {
  await prisma.knowledgeLink.deleteMany();
  await prisma.investmentInsight.deleteMany();
  await prisma.investmentPrinciple.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("/api/knowledge-links", () => {
  it("POST creates a legal edge", async () => {
    const res = await POST(
      jsonReq("POST", {
        sourceType: "INSIGHT",
        sourceId: "i1",
        targetType: "PRINCIPLE",
        targetId: "p1",
        relationType: "SUPPORTS",
      }),
    );
    expect(res.status).toBe(200);
    const link = await res.json();
    expect(link.relationType).toBe("SUPPORTS");
  });

  it("POST rejects an invalid body with 400", async () => {
    const res = await POST(jsonReq("POST", { sourceType: "INSIGHT" }));
    expect(res.status).toBe(400);
  });

  it("POST rejects an illegal edge triple with 400", async () => {
    const res = await POST(
      jsonReq("POST", {
        sourceType: "CONVERSATION",
        sourceId: "c1",
        targetType: "SKILL",
        targetId: "s1",
        relationType: "IMPLEMENTS",
      }),
    );
    expect(res.status).toBe(400);
  });

  it("GET hydrates related nodes with labels and direction", async () => {
    const insight = await createInsight({
      title: "Discipline compounds returns",
      content: "...",
      source: "MANUAL",
      status: "DRAFT",
    });
    const principle = await createPrinciple({
      title: "Protect the Compounding Process",
      content: "...",
      status: "CONFIRMED",
    });
    await POST(
      jsonReq("POST", {
        sourceType: "INSIGHT",
        sourceId: insight.id,
        targetType: "PRINCIPLE",
        targetId: principle.id,
        relationType: "SUPPORTS",
      }),
    );
    const res = await GET(
      new Request(
        `http://test/api/knowledge-links?type=INSIGHT&id=${insight.id}`,
      ),
    );
    expect(res.status).toBe(200);
    const related = await res.json();
    expect(related).toHaveLength(1);
    expect(related[0].direction).toBe("out");
    expect(related[0].node.type).toBe("PRINCIPLE");
    expect(related[0].node.label).toBe("Protect the Compounding Process");
  });

  it("GET requires type and id", async () => {
    const res = await GET(new Request("http://test/api/knowledge-links"));
    expect(res.status).toBe(400);
  });
});
