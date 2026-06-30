import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { GET, POST } from "@/app/api/principles/route";

function jsonReq(method: string, body: unknown): Request {
  return new Request("http://test/api/principles", {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(async () => {
  await prisma.investmentPrinciple.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("/api/principles", () => {
  it("POST creates a principle and returns it", async () => {
    const res = await POST(
      jsonReq("POST", {
        title: "Protect the Compounding Process",
        content: "One speculative decision can interrupt compounding.",
        status: "CONFIRMED",
        confidenceScore: 80,
      }),
    );
    expect(res.status).toBe(200);
    const created = await res.json();
    expect(created.id).toBeTruthy();
    expect(created.title).toBe("Protect the Compounding Process");
    expect(created.confidenceScore).toBe(80);
  });

  it("POST rejects an invalid body with 400", async () => {
    const res = await POST(jsonReq("POST", { content: "no title" }));
    expect(res.status).toBe(400);
  });

  it("GET lists principles, filtered by status", async () => {
    await POST(
      jsonReq("POST", { title: "Draft P", content: "c", status: "DRAFT" }),
    );
    await POST(
      jsonReq("POST", {
        title: "Confirmed P",
        content: "c",
        status: "CONFIRMED",
      }),
    );
    const res = await GET(
      new Request("http://test/api/principles?status=CONFIRMED"),
    );
    expect(res.status).toBe(200);
    const list = await res.json();
    expect(list.map((p: { title: string }) => p.title)).toEqual([
      "Confirmed P",
    ]);
  });

  it("GET treats a blank ?status= as no filter (returns all)", async () => {
    await POST(
      jsonReq("POST", { title: "Draft P", content: "c", status: "DRAFT" }),
    );
    await POST(
      jsonReq("POST", {
        title: "Confirmed P",
        content: "c",
        status: "CONFIRMED",
      }),
    );
    const res = await GET(new Request("http://test/api/principles?status="));
    expect(res.status).toBe(200);
    const list = await res.json();
    expect(list.length).toBe(2);
  });
});
