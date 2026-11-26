import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { GET as listGET, POST as createPOST } from "@/app/api/insights/route";
import {
  GET as byIdGET,
  POST as byIdPOST,
  PATCH as byIdPATCH,
  DELETE as byIdDELETE,
} from "@/app/api/insights/[id]/route";

function jsonReq(method: string, body: unknown) {
  return new Request("http://localhost/api/insights", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}
const params = (id: string) => ({ params: Promise.resolve({ id }) });

/** A stored conversation in which the investor said the given sentence. */
async function conversationSaying(content: string) {
  const c = await prisma.conversation.create({ data: {} });
  await prisma.conversationMessage.create({
    data: { conversationId: c.id, role: "USER", content },
  });
  return c.id;
}

beforeEach(async () => {
  await prisma.knowledgeLink.deleteMany();
  await prisma.investmentInsight.deleteMany();
  await prisma.conversationMessage.deleteMany();
  await prisma.conversation.deleteMany();
  await prisma.tag.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("insights API", () => {
  it("creates an insight (defaults status DRAFT)", async () => {
    const res = await createPOST(
      jsonReq("POST", {
        title: "Protect compounding",
        content: "A speculative action can interrupt compounding.",
        source: "CONVERSATION",
      }),
    );
    expect(res.status).toBe(200);
    const created = await res.json();
    expect(created.status).toBe("DRAFT");
  });

  it("saves a distilled insight when its quote is in the conversation, and records the quote as its source", async () => {
    const conversationId = await conversationSaying(
      "One speculative bet resets the whole game for me.",
    );
    const res = await createPOST(
      jsonReq("POST", {
        title: "Protect compounding",
        content: "A speculative action can interrupt compounding.",
        source: "CONVERSATION",
        conversationId,
        evidence: "One speculative bet resets the whole game",
      }),
    );
    expect(res.status).toBe(200);
    const created = await res.json();
    const links = await prisma.knowledgeLink.findMany();
    expect(links).toHaveLength(1);
    expect(links[0]).toMatchObject({
      sourceType: "CONVERSATION",
      sourceId: conversationId,
      targetType: "INSIGHT",
      targetId: created.id,
      relationType: "PRODUCED",
      reason: 'Evidence: "One speculative bet resets the whole game"',
    });
  });

  it("refuses a distilled insight whose quote is not in the conversation, and saves nothing", async () => {
    const conversationId = await conversationSaying(
      "One speculative bet resets the whole game for me.",
    );
    const res = await createPOST(
      jsonReq("POST", {
        title: "Protect compounding",
        content: "A speculative action can interrupt compounding.",
        source: "CONVERSATION",
        conversationId,
        evidence: "I always wait for a pullback before buying",
      }),
    );
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({
      error: "unverified",
      note: "The quote does not appear in the conversation.",
    });
    expect(await prisma.investmentInsight.count()).toBe(0);
    expect(await prisma.knowledgeLink.count()).toBe(0);
  });

  it("rejects an invalid source", async () => {
    const res = await createPOST(
      jsonReq("POST", { title: "T", content: "C", source: "NOPE" }),
    );
    expect(res.status).toBe(400);
  });

  it("filters the list by status", async () => {
    await createPOST(
      jsonReq("POST", {
        title: "A",
        content: "x",
        source: "MANUAL",
        status: "DRAFT",
      }),
    );
    await createPOST(
      jsonReq("POST", {
        title: "B",
        content: "y",
        source: "MANUAL",
        status: "CONFIRMED",
      }),
    );
    const res = await listGET(
      new Request("http://localhost/api/insights?status=CONFIRMED"),
    );
    const list = await res.json();
    expect(list.map((i: { title: string }) => i.title)).toEqual(["B"]);
  });

  it("patches status and deletes", async () => {
    const created = await (
      await createPOST(
        jsonReq("POST", { title: "T", content: "C", source: "MANUAL" }),
      )
    ).json();
    const patched = await (
      await byIdPATCH(
        jsonReq("PATCH", { status: "CONFIRMED" }),
        params(created.id),
      )
    ).json();
    expect(patched.status).toBe("CONFIRMED");

    const del = await byIdDELETE(
      new Request("http://localhost/x", { method: "DELETE" }),
      params(created.id),
    );
    expect(del.status).toBe(200);
    const after = await byIdGET(
      new Request("http://localhost/x"),
      params(created.id),
    );
    expect(after.status).toBe(404);
  });

  it("returns 400 on a malformed POST body", async () => {
    const req = new Request("http://localhost/api/insights", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{ broken",
    });
    expect((await createPOST(req)).status).toBe(400);
  });

  it("returns 404 when patching a non-existent insight", async () => {
    const res = await byIdPATCH(
      jsonReq("PATCH", { status: "CONFIRMED" }),
      params("nonexistent-id-12345"),
    );
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error).toBe("Not found");
  });

  it("GET by-id includes nextVersions — 3-chain: viewing v1 returns v2 as immediate successor (C2)", async () => {
    // Create v1
    const v1 = await (
      await createPOST(
        jsonReq("POST", {
          title: "Insight v1",
          content: "c1",
          source: "MANUAL",
        }),
      )
    ).json();

    // Revise v1 → v2
    const v2 = await (
      await byIdPOST(
        jsonReq("POST", {
          title: "Insight v2",
          content: "c2",
          source: "MANUAL",
        }),
        params(v1.id),
      )
    ).json();

    // Revise v2 → v3 (v2 is now superseded, not in the current-only list)
    await byIdPOST(
      jsonReq("POST", { title: "Insight v3", content: "c3", source: "MANUAL" }),
      params(v2.id),
    );

    // GET v1 — nextVersions must include v2 even though v2 is superseded
    const res = await byIdGET(new Request("http://localhost/x"), params(v1.id));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Array.isArray(body.nextVersions)).toBe(true);
    expect(body.nextVersions).toHaveLength(1);
    expect(body.nextVersions[0].id).toBe(v2.id);
    expect(body.nextVersions[0].version).toBe(2);
    expect(body.nextVersions[0].title).toBe("Insight v2");
  });
});
