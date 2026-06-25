/**
 * tests/api/patterns.test.ts — Task 6: Pattern Engine API tests
 *
 * TDD: write tests first, then implement.
 * Uses FallbackProvider (no ANTHROPIC_API_KEY set) so AI path returns [].
 *
 * Coverage:
 * 1. POST /api/reviews hook fires recomputePatterns → MistakePattern row exists
 * 2. GET /api/patterns returns ranked rows including relatedActions
 * 3. POST /api/patterns recomputes (withAi:true but FallbackProvider → no AI patterns), returns array
 */

import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";

// ---- Route handlers (imported directly) ----
import { POST as actionsPOST } from "@/app/api/actions/route";
import { POST as reviewsPOST } from "@/app/api/reviews/route";
import {
  GET as patternsGET,
  POST as patternsPOST,
} from "@/app/api/patterns/route";

// ---- Helpers ----
function makeRequest(url: string, method: string, body?: unknown): Request {
  return new Request(`http://localhost${url}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
}

// ── test setup ────────────────────────────────────────────────────────────────

beforeEach(async () => {
  // Delete in FK-safe order: reviews → actions → assets → mistakePattern
  await prisma.investmentReview.deleteMany();
  await prisma.investmentAction.deleteMany();
  await prisma.asset.deleteMany();
  await prisma.mistakePattern.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("POST /api/reviews → review hook fires recomputePatterns", () => {
  it("creates a mistakePattern row after posting a FOMO failed-thesis review", async () => {
    // 1. Create a FOMO, short-term, failed-thesis action
    const actionRes = await actionsPOST(
      makeRequest("/api/actions", "POST", {
        assetName: "FOMO_COIN",
        market: "WEB3",
        actionType: "BUY",
        strategyType: "SHORT_TERM_SENTIMENT",
        time: new Date().toISOString(),
        emotionalState: "fomo, very excited",
      }),
    );
    expect(actionRes.status).toBe(200);
    const action = await actionRes.json();
    expect(action.id).toBeTruthy();

    // 2. POST a review with thesisCorrect: false to trigger fomo_chasing rule
    const reviewRes = await reviewsPOST(
      makeRequest("/api/reviews", "POST", {
        actionId: action.id,
        thesisCorrect: false,
        score: 3,
        priceMovement: "-12%",
        whatWentWrong: "Chased momentum without thesis",
        lesson: "Never enter on FOMO alone",
      }),
    );
    expect(reviewRes.status).toBe(200);
    const review = await reviewRes.json();
    expect(review.actionId).toBe(action.id);

    // 3. The hook in the reviews route must have fired recomputePatterns synchronously
    //    — so a mistakePattern row for fomo_chasing should now exist
    const fomoPattern = await prisma.mistakePattern.findUnique({
      where: { key: "fomo_chasing" },
    });
    expect(fomoPattern).not.toBeNull();
    expect(fomoPattern!.occurrenceCount).toBe(1);
  });
});

describe("GET /api/patterns", () => {
  it("returns an empty array when no patterns exist", async () => {
    const res = await patternsGET(makeRequest("/api/patterns", "GET"));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data)).toBe(true);
    expect(data).toHaveLength(0);
  });

  it("returns ranked patterns with relatedActions after a FOMO action+review", async () => {
    // Seed a FOMO action + review via routes
    const actionRes = await actionsPOST(
      makeRequest("/api/actions", "POST", {
        assetName: "RANK_COIN",
        market: "WEB3",
        actionType: "BUY",
        strategyType: "SHORT_TERM_SENTIMENT",
        time: new Date().toISOString(),
        emotionalState: "excited, chasing fomo",
      }),
    );
    const action = await actionRes.json();

    await reviewsPOST(
      makeRequest("/api/reviews", "POST", {
        actionId: action.id,
        thesisCorrect: false,
        score: 2,
        priceMovement: "-8%",
      }),
    );

    const res = await patternsGET(makeRequest("/api/patterns", "GET"));
    expect(res.status).toBe(200);
    const patterns = await res.json();

    expect(Array.isArray(patterns)).toBe(true);
    expect(patterns.length).toBeGreaterThan(0);

    const fomo = patterns.find(
      (p: { key: string }) => p.key === "fomo_chasing",
    );
    expect(fomo).toBeDefined();
    expect(fomo.occurrenceCount).toBe(1);
    // relatedActions must be included
    expect(Array.isArray(fomo.relatedActions)).toBe(true);
    expect(fomo.relatedActions.length).toBeGreaterThan(0);

    // Verify ranking: occurrenceCount desc (all have 1 here, but no errors)
    for (let i = 0; i < patterns.length - 1; i++) {
      const curr = patterns[i];
      const next = patterns[i + 1];
      // occurrenceCount should be non-increasing
      expect(curr.occurrenceCount).toBeGreaterThanOrEqual(next.occurrenceCount);
    }
  });
});

describe("POST /api/patterns", () => {
  it("recomputes without error and returns array (FallbackProvider → no AI patterns)", async () => {
    // Seed some data so there's something to recompute
    const actionRes = await actionsPOST(
      makeRequest("/api/actions", "POST", {
        assetName: "TEST_ASSET",
        market: "US_STOCKS",
        actionType: "BUY",
        strategyType: "SHORT_TERM_SENTIMENT",
        time: new Date().toISOString(),
        emotionalState: "fomo",
      }),
    );
    const action = await actionRes.json();

    await reviewsPOST(
      makeRequest("/api/reviews", "POST", {
        actionId: action.id,
        thesisCorrect: false,
        score: 3,
      }),
    );

    // POST /api/patterns triggers withAi:true recompute
    const res = await patternsPOST(makeRequest("/api/patterns", "POST"));
    expect(res.status).toBe(200);
    const patterns = await res.json();

    expect(Array.isArray(patterns)).toBe(true);
    // FallbackProvider returns [] for suggestPatterns, so only deterministic patterns
    // fomo_chasing should exist from the deterministic pass
    const fomo = patterns.find(
      (p: { key: string }) => p.key === "fomo_chasing",
    );
    expect(fomo).toBeDefined();
    // No ai_ prefixed patterns with FallbackProvider
    const aiPatterns = patterns.filter((p: { key: string }) =>
      p.key.startsWith("ai_"),
    );
    expect(aiPatterns).toHaveLength(0);
  });

  it("returns ranked list sorted by occurrenceCount desc after POST recompute", async () => {
    // Create two FOMO actions to get occurrenceCount=2, and one overconfidence action
    for (const assetName of ["ASSET_A", "ASSET_B"]) {
      const actionRes = await actionsPOST(
        makeRequest("/api/actions", "POST", {
          assetName,
          market: "US_STOCKS",
          actionType: "BUY",
          strategyType: "SHORT_TERM_SENTIMENT",
          time: new Date().toISOString(),
          emotionalState: "fomo, chasing",
          confidence: 5,
        }),
      );
      const action = await actionRes.json();
      await reviewsPOST(
        makeRequest("/api/reviews", "POST", {
          actionId: action.id,
          thesisCorrect: false,
          score: 2,
        }),
      );
    }

    const res = await patternsPOST(makeRequest("/api/patterns", "POST"));
    expect(res.status).toBe(200);
    const patterns = await res.json();

    expect(Array.isArray(patterns)).toBe(true);
    // All patterns returned should have relatedActions
    for (const p of patterns) {
      expect(Array.isArray(p.relatedActions)).toBe(true);
    }
    // fomo_chasing has occurrenceCount=2, overconfidence_after_wins=2 too
    // Just check no errors and ranking order
    for (let i = 0; i < patterns.length - 1; i++) {
      const curr = patterns[i];
      const next = patterns[i + 1];
      expect(curr.occurrenceCount).toBeGreaterThanOrEqual(next.occurrenceCount);
    }
  });
});
