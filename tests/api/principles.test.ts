import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { GET, POST } from "@/app/api/principles/route";
import {
  GET as byIdGET,
  POST as byIdPOST,
} from "@/app/api/principles/[id]/route";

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

const params = (id: string) => ({ params: Promise.resolve({ id }) });

describe("/api/principles/[id] — version chain (C2)", () => {
  beforeEach(async () => {
    await prisma.investmentPrinciple.deleteMany();
  });

  it("GET by-id includes nextVersions — 3-chain: viewing v1 returns v2 as immediate successor", async () => {
    // Create v1
    const v1 = await (
      await POST(
        jsonReq("POST", {
          title: "Principle v1",
          content: "c1",
          status: "DRAFT",
        }),
      )
    ).json();

    // Revise v1 → v2
    const v2 = await (
      await byIdPOST(
        jsonReq("POST", {
          title: "Principle v2",
          content: "c2",
          status: "DRAFT",
        }),
        params(v1.id),
      )
    ).json();

    // Revise v2 → v3 (v2 is now superseded, not in current-only list)
    await byIdPOST(
      jsonReq("POST", {
        title: "Principle v3",
        content: "c3",
        status: "DRAFT",
      }),
      params(v2.id),
    );

    // GET v1 — nextVersions must include v2 even though v2 is superseded
    const res = await byIdGET(
      new Request("http://test/api/principles/x"),
      params(v1.id),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Array.isArray(body.nextVersions)).toBe(true);
    expect(body.nextVersions).toHaveLength(1);
    expect(body.nextVersions[0].id).toBe(v2.id);
    expect(body.nextVersions[0].version).toBe(2);
    expect(body.nextVersions[0].title).toBe("Principle v2");
  });
});
