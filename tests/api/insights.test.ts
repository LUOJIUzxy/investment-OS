import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { GET as listGET, POST as createPOST } from "@/app/api/insights/route";
import {
  GET as byIdGET,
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

beforeEach(async () => {
  await prisma.investmentInsight.deleteMany();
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
});
