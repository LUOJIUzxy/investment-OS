/**
 * tests/api/journal.test.ts — Task 3: Journal API routes integration tests
 *
 * Imports route handlers directly and calls with new Request(...).
 * Uses FallbackProvider (no ANTHROPIC_API_KEY set).
 */

import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";

// ---- Route handlers (imported directly) ----
import {
  GET as journalGET,
  POST as journalPOST,
} from "@/app/api/journal/route";
import {
  GET as journalByIdGET,
  PATCH as journalByIdPATCH,
} from "@/app/api/journal/[id]/route";
import { POST as journalSummarizePOST } from "@/app/api/journal/summarize/route";

// ---- Helpers ----
function makeRequest(url: string, method: string, body?: unknown): Request {
  return new Request(`http://localhost${url}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
}

function makeRawRequest(url: string, method: string, rawBody: string): Request {
  return new Request(`http://localhost${url}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: rawBody,
  });
}

const baseJournal = {
  title: "Weekly Reflection",
  date: "2026-06-23T00:00:00.000Z",
  marketView: "Bullish on WEB3",
  macroThoughts: "Rate cuts incoming",
};

beforeEach(async () => {
  await prisma.investmentJournal.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

// ---------------------------------------------------------------------------
// POST /api/journal
// ---------------------------------------------------------------------------
describe("POST /api/journal", () => {
  it("returns 200 + journal json on valid body", async () => {
    const req = makeRequest("/api/journal", "POST", baseJournal);
    const res = await journalPOST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.id).toBeTruthy();
    expect(data.title).toBe("Weekly Reflection");
  });

  it("returns 400 on invalid body (missing title)", async () => {
    const req = makeRequest("/api/journal", "POST", {
      date: "2026-06-23T00:00:00.000Z",
    });
    const res = await journalPOST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBeTruthy();
  });

  it("returns 400 on invalid JSON", async () => {
    const req = makeRawRequest("/api/journal", "POST", "{ not valid json");
    const res = await journalPOST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe("Invalid JSON body");
  });
});

// ---------------------------------------------------------------------------
// GET /api/journal
// ---------------------------------------------------------------------------
describe("GET /api/journal", () => {
  it("returns empty array initially", async () => {
    const req = makeRequest("/api/journal", "GET");
    const res = await journalGET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data)).toBe(true);
    expect(data.length).toBe(0);
  });

  it("returns list of journals after creation", async () => {
    await journalPOST(makeRequest("/api/journal", "POST", baseJournal));
    await journalPOST(
      makeRequest("/api/journal", "POST", {
        title: "Second Entry",
        date: "2026-06-24T00:00:00.000Z",
      }),
    );
    const req = makeRequest("/api/journal", "GET");
    const res = await journalGET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data)).toBe(true);
    expect(data.length).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// GET /api/journal/[id]
// ---------------------------------------------------------------------------
describe("GET /api/journal/[id]", () => {
  it("returns journal by id", async () => {
    const createRes = await journalPOST(
      makeRequest("/api/journal", "POST", baseJournal),
    );
    const created = await createRes.json();
    const req = makeRequest(`/api/journal/${created.id}`, "GET");
    const res = await journalByIdGET(req, {
      params: Promise.resolve({ id: created.id }),
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.id).toBe(created.id);
    expect(data.title).toBe("Weekly Reflection");
  });

  it("returns 404 for unknown id", async () => {
    const req = makeRequest("/api/journal/nonexistent", "GET");
    const res = await journalByIdGET(req, {
      params: Promise.resolve({ id: "nonexistent" }),
    });
    expect(res.status).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// PATCH /api/journal/[id]
// ---------------------------------------------------------------------------
describe("PATCH /api/journal/[id]", () => {
  it("updates journal fields", async () => {
    const createRes = await journalPOST(
      makeRequest("/api/journal", "POST", baseJournal),
    );
    const created = await createRes.json();
    const req = makeRequest(`/api/journal/${created.id}`, "PATCH", {
      title: "Updated Title",
      macroThoughts: "Fed pivot confirmed",
    });
    const res = await journalByIdPATCH(req, {
      params: Promise.resolve({ id: created.id }),
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.title).toBe("Updated Title");
    expect(data.macroThoughts).toBe("Fed pivot confirmed");
  });

  it("ignores unknown fields rather than 500ing", async () => {
    const createRes = await journalPOST(
      makeRequest("/api/journal", "POST", baseJournal),
    );
    const created = await createRes.json();
    const req = makeRequest(`/api/journal/${created.id}`, "PATCH", {
      title: "kept",
      bogusColumn: "dropped",
    });
    const res = await journalByIdPATCH(req, {
      params: Promise.resolve({ id: created.id }),
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.title).toBe("kept");
    expect(data.bogusColumn).toBeUndefined();
  });

  it("returns 400 for malformed JSON", async () => {
    const createRes = await journalPOST(
      makeRequest("/api/journal", "POST", baseJournal),
    );
    const created = await createRes.json();
    const req = makeRawRequest(
      `/api/journal/${created.id}`,
      "PATCH",
      "{ bad json",
    );
    const res = await journalByIdPATCH(req, {
      params: Promise.resolve({ id: created.id }),
    });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe("Invalid JSON body");
  });

  it("returns 400 for a non-object body", async () => {
    const createRes = await journalPOST(
      makeRequest("/api/journal", "POST", baseJournal),
    );
    const created = await createRes.json();
    const req = makeRequest(`/api/journal/${created.id}`, "PATCH", 42 as never);
    const res = await journalByIdPATCH(req, {
      params: Promise.resolve({ id: created.id }),
    });
    expect(res.status).toBe(400);
  });

  it("coerces date string to Date", async () => {
    const createRes = await journalPOST(
      makeRequest("/api/journal", "POST", baseJournal),
    );
    const created = await createRes.json();
    const expectedIso = "2026-06-25T00:00:00.000Z";
    const req = makeRequest(`/api/journal/${created.id}`, "PATCH", {
      date: expectedIso,
    });
    const res = await journalByIdPATCH(req, {
      params: Promise.resolve({ id: created.id }),
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(new Date(data.date).getTime()).toBe(new Date(expectedIso).getTime());
  });
});

// ---------------------------------------------------------------------------
// POST /api/journal/summarize
// ---------------------------------------------------------------------------
describe("POST /api/journal/summarize", () => {
  it("returns { themes, linkedSkillSuggestions } arrays", async () => {
    const req = makeRequest("/api/journal/summarize", "POST", {
      title: "Weekly Reflection",
      marketView: "Bullish on WEB3 this week",
      macroThoughts: "Rate cuts are coming soon",
      sectorThoughts: "Tech sector outperforming",
      mistakesThisWeek: "Entered without stop-loss",
      lessonsThisWeek: "Always define exit before entry",
    });
    const res = await journalSummarizePOST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data.themes)).toBe(true);
    expect(Array.isArray(data.linkedSkillSuggestions)).toBe(true);
  });

  it("returns 400 for invalid JSON", async () => {
    const req = makeRawRequest("/api/journal/summarize", "POST", "{ bad json");
    const res = await journalSummarizePOST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe("Invalid JSON body");
  });

  it("returns 400 (not 500) when body is literal null", async () => {
    const req = makeRawRequest("/api/journal/summarize", "POST", "null");
    const res = await journalSummarizePOST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBeTruthy();
  });
});
