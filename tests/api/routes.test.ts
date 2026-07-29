/**
 * tests/api/routes.test.ts — Task 7: API routes integration tests
 *
 * Imports route handlers directly and calls with new Request(...).
 * Uses FallbackProvider (no ANTHROPIC_API_KEY set).
 */

import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";

// ---- Route handlers (imported directly) ----
import {
  GET as actionsGET,
  POST as actionsPOST,
} from "@/app/api/actions/route";
import {
  GET as actionByIdGET,
  PATCH as actionByIdPATCH,
} from "@/app/api/actions/[id]/route";
import { POST as completeActionPOST } from "@/app/api/actions/complete/route";
import { POST as reviewsPOST } from "@/app/api/reviews/route";
import { POST as reviewsAssistPOST } from "@/app/api/reviews/assist/route";
import { GET as skillsGET, POST as skillsPOST } from "@/app/api/skills/route";
import {
  GET as skillByIdGET,
  POST as skillByIdPOST,
} from "@/app/api/skills/[id]/route";
import { POST as extractSkillPOST } from "@/app/api/skills/extract/route";
import {
  GET as decisionChecksGET,
  POST as decisionChecksPOST,
} from "@/app/api/decision-checks/route";
import { GET as searchGET } from "@/app/api/search/route";
import {
  GET as profileGET,
  PATCH as profilePATCH,
} from "@/app/api/profile/route";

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

const baseAction = {
  assetName: "BTC",
  market: "WEB3",
  actionType: "BUY",
  strategyType: "SHORT_TERM_SENTIMENT",
  time: "2026-06-24T00:00:00.000Z",
};

beforeEach(async () => {
  await prisma.knowledgeLink.deleteMany();
  await prisma.investmentReview.deleteMany();
  await prisma.decisionCheck.deleteMany();
  await prisma.investmentAction.deleteMany();
  await prisma.investmentSkill.deleteMany();
  await prisma.asset.deleteMany();
  await prisma.tag.deleteMany();
  await prisma.userProfile.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

// ---------------------------------------------------------------------------
// POST /api/actions
// ---------------------------------------------------------------------------
describe("POST /api/actions", () => {
  it("returns 200 + action json on valid body", async () => {
    const req = makeRequest("/api/actions", "POST", baseAction);
    const res = await actionsPOST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.id).toBeTruthy();
    expect(data.market).toBe("WEB3");
  });

  it("returns 400 on invalid body (missing required fields)", async () => {
    const req = makeRequest("/api/actions", "POST", { assetName: "BTC" });
    const res = await actionsPOST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBeTruthy();
  });

  it("returns 400 on invalid market enum", async () => {
    const req = makeRequest("/api/actions", "POST", {
      ...baseAction,
      market: "FX",
    });
    const res = await actionsPOST(req);
    expect(res.status).toBe(400);
  });

  it("creates INSIGHT PRODUCED ACTION link when insightId provided", async () => {
    const res = await actionsPOST(
      makeRequest("/api/actions", "POST", {
        ...baseAction,
        insightId: "insight-abc",
      }),
    );
    expect(res.status).toBe(200);
    const action = await res.json();

    const links = await prisma.knowledgeLink.findMany({
      where: {
        sourceType: "INSIGHT",
        sourceId: "insight-abc",
        targetType: "ACTION",
        targetId: action.id,
        relationType: "PRODUCED",
      },
    });
    expect(links).toHaveLength(1);
  });

  it("does NOT create a link when insightId is absent", async () => {
    const res = await actionsPOST(
      makeRequest("/api/actions", "POST", baseAction),
    );
    expect(res.status).toBe(200);
    const linkCount = await prisma.knowledgeLink.count();
    expect(linkCount).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// GET /api/actions
// ---------------------------------------------------------------------------
describe("GET /api/actions", () => {
  it("returns empty array initially", async () => {
    const req = makeRequest("/api/actions", "GET");
    const res = await actionsGET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data)).toBe(true);
  });

  it("returns filtered results by market", async () => {
    await actionsPOST(makeRequest("/api/actions", "POST", baseAction));
    await actionsPOST(
      makeRequest("/api/actions", "POST", {
        ...baseAction,
        market: "A_SHARES",
      }),
    );
    const req = makeRequest("/api/actions?market=WEB3", "GET");
    const res = await actionsGET(req);
    const data = await res.json();
    expect(data.length).toBe(1);
    expect(data[0].market).toBe("WEB3");
  });

  it("filters by reviewed=true / reviewed=false", async () => {
    // Seed one reviewed action and one unreviewed action
    const reviewedRes = await actionsPOST(
      makeRequest("/api/actions", "POST", {
        ...baseAction,
        assetName: "REVIEWED",
      }),
    );
    const reviewedAction = await reviewedRes.json();
    await reviewsPOST(
      makeRequest("/api/reviews", "POST", {
        actionId: reviewedAction.id,
        score: 8,
      }),
    );
    await actionsPOST(
      makeRequest("/api/actions", "POST", {
        ...baseAction,
        assetName: "UNREVIEWED",
      }),
    );

    const unreviewedRes = await actionsGET(
      makeRequest("/api/actions?reviewed=false", "GET"),
    );
    const unreviewed = await unreviewedRes.json();
    expect(unreviewed.length).toBe(1);
    expect(unreviewed[0].asset.name).toBe("UNREVIEWED");

    const onlyReviewedRes = await actionsGET(
      makeRequest("/api/actions?reviewed=true", "GET"),
    );
    const onlyReviewed = await onlyReviewedRes.json();
    expect(onlyReviewed.length).toBe(1);
    expect(onlyReviewed[0].asset.name).toBe("REVIEWED");
  });
});

// ---------------------------------------------------------------------------
// Malformed JSON body → 400 (not 500)
// ---------------------------------------------------------------------------
describe("malformed JSON body", () => {
  it("POST /api/actions returns 400 (not 500) for invalid JSON", async () => {
    const req = makeRawRequest("/api/actions", "POST", "{ not valid json");
    const res = await actionsPOST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe("Invalid JSON body");
  });

  it("POST /api/actions/complete returns 400 for invalid JSON", async () => {
    const req = makeRawRequest(
      "/api/actions/complete",
      "POST",
      "not json at all",
    );
    const res = await completeActionPOST(req);
    expect(res.status).toBe(400);
  });

  it("PATCH /api/profile returns 400 for invalid JSON", async () => {
    const req = makeRawRequest("/api/profile", "PATCH", "}{");
    const res = await profilePATCH(req);
    expect(res.status).toBe(400);
  });
});

// ---------------------------------------------------------------------------
// GET /api/actions/[id]
// ---------------------------------------------------------------------------
describe("GET /api/actions/[id]", () => {
  it("returns action by id", async () => {
    const createRes = await actionsPOST(
      makeRequest("/api/actions", "POST", baseAction),
    );
    const created = await createRes.json();
    const req = makeRequest(`/api/actions/${created.id}`, "GET");
    const res = await actionByIdGET(req, {
      params: Promise.resolve({ id: created.id }),
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.id).toBe(created.id);
  });

  it("returns 404 for unknown id", async () => {
    const req = makeRequest("/api/actions/nonexistent", "GET");
    const res = await actionByIdGET(req, {
      params: Promise.resolve({ id: "nonexistent" }),
    });
    expect(res.status).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// PATCH /api/actions/[id]
// ---------------------------------------------------------------------------
describe("PATCH /api/actions/[id]", () => {
  it("updates action fields", async () => {
    const createRes = await actionsPOST(
      makeRequest("/api/actions", "POST", baseAction),
    );
    const created = await createRes.json();
    const req = makeRequest(`/api/actions/${created.id}`, "PATCH", {
      notes: "test note",
    });
    const res = await actionByIdPATCH(req, {
      params: Promise.resolve({ id: created.id }),
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.notes).toBe("test note");
  });

  it("ignores unknown fields rather than 500ing", async () => {
    const createRes = await actionsPOST(
      makeRequest("/api/actions", "POST", baseAction),
    );
    const created = await createRes.json();
    const req = makeRequest(`/api/actions/${created.id}`, "PATCH", {
      notes: "kept",
      bogusColumn: "dropped",
    });
    const res = await actionByIdPATCH(req, {
      params: Promise.resolve({ id: created.id }),
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.notes).toBe("kept");
    expect(data.bogusColumn).toBeUndefined();
  });

  it("returns 400 for a non-object body", async () => {
    const req = makeRequest(`/api/actions/anything`, "PATCH", 42 as never);
    const res = await actionByIdPATCH(req, {
      params: Promise.resolve({ id: "anything" }),
    });
    expect(res.status).toBe(400);
  });
});

// ---------------------------------------------------------------------------
// POST /api/actions/complete
// ---------------------------------------------------------------------------
describe("POST /api/actions/complete", () => {
  it("returns followUpQuestions and summary", async () => {
    const req = makeRequest("/api/actions/complete", "POST", {
      assetName: "ETH",
      market: "WEB3",
    });
    const res = await completeActionPOST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data.followUpQuestions)).toBe(true);
    expect(typeof data.summary).toBe("string");
  });
});

// ---------------------------------------------------------------------------
// POST /api/reviews
// ---------------------------------------------------------------------------
describe("POST /api/reviews", () => {
  it("creates a review for an action", async () => {
    const createRes = await actionsPOST(
      makeRequest("/api/actions", "POST", baseAction),
    );
    const action = await createRes.json();

    const req = makeRequest("/api/reviews", "POST", {
      actionId: action.id,
      score: 7,
      thesisCorrect: true,
    });
    const res = await reviewsPOST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.actionId).toBe(action.id);
    expect(data.score).toBe(7);
  });

  it("returns 400 on missing actionId", async () => {
    const req = makeRequest("/api/reviews", "POST", { score: 7 });
    const res = await reviewsPOST(req);
    expect(res.status).toBe(400);
  });

  it("creates a REVIEW DERIVED_FROM ACTION KnowledgeLink", async () => {
    const actionRes = await actionsPOST(
      makeRequest("/api/actions", "POST", baseAction),
    );
    const action = await actionRes.json();

    const reviewRes = await reviewsPOST(
      makeRequest("/api/reviews", "POST", {
        actionId: action.id,
        score: 7,
        thesisCorrect: true,
        lesson: "disciplined entry",
      }),
    );
    expect(reviewRes.status).toBe(200);
    const review = await reviewRes.json();

    const links = await prisma.knowledgeLink.findMany({
      where: {
        sourceType: "REVIEW",
        sourceId: review.id,
        targetType: "ACTION",
        targetId: action.id,
        relationType: "DERIVED_FROM",
      },
    });
    expect(links).toHaveLength(1);
  });

  it("still returns 200 when the review link is a duplicate (idempotent)", async () => {
    const actionRes = await actionsPOST(
      makeRequest("/api/actions", "POST", baseAction),
    );
    const action = await actionRes.json();
    const body = {
      actionId: action.id,
      score: 7,
      thesisCorrect: true,
      lesson: "first",
    };

    await reviewsPOST(makeRequest("/api/reviews", "POST", body));
    const res2 = await reviewsPOST(makeRequest("/api/reviews", "POST", body));
    expect(res2.status).toBe(200);
  });
});

// ---------------------------------------------------------------------------
// POST /api/reviews/assist
// ---------------------------------------------------------------------------
describe("POST /api/reviews/assist", () => {
  it("returns mismatches, insights, suggestedLesson", async () => {
    const req = makeRequest("/api/reviews/assist", "POST", {
      action: { assetName: "BTC", market: "WEB3", expectedOutcome: "10%" },
      review: { actionId: "x", score: 3, thesisCorrect: false },
    });
    const res = await reviewsAssistPOST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data.mismatches)).toBe(true);
    expect(Array.isArray(data.insights)).toBe(true);
    expect(typeof data.suggestedLesson).toBe("string");
  });

  it("returns 400 when action/review objects are missing", async () => {
    const req = makeRequest("/api/reviews/assist", "POST", {
      action: "not-an-object",
    });
    const res = await reviewsAssistPOST(req);
    expect(res.status).toBe(400);
  });
});

// ---------------------------------------------------------------------------
// GET /api/skills
// ---------------------------------------------------------------------------
describe("GET /api/skills", () => {
  it("returns empty array initially", async () => {
    const req = makeRequest("/api/skills", "GET");
    const res = await skillsGET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// POST /api/skills
// ---------------------------------------------------------------------------
describe("POST /api/skills", () => {
  it("creates a skill", async () => {
    const req = makeRequest("/api/skills", "POST", {
      name: "Test skill",
      market: "WEB3",
      strategyType: "SHORT_TERM_SENTIMENT",
    });
    const res = await skillsPOST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.id).toBeTruthy();
    expect(data.name).toBe("Test skill");
  });

  it("returns 400 on invalid body", async () => {
    const req = makeRequest("/api/skills", "POST", { name: "No market" });
    const res = await skillsPOST(req);
    expect(res.status).toBe(400);
  });
});

// ---------------------------------------------------------------------------
// GET /api/skills/[id]
// ---------------------------------------------------------------------------
describe("GET /api/skills/[id]", () => {
  it("returns skill by id", async () => {
    const createRes = await skillsPOST(
      makeRequest("/api/skills", "POST", {
        name: "Test skill",
        market: "WEB3",
        strategyType: "SHORT_TERM_SENTIMENT",
      }),
    );
    const created = await createRes.json();
    const req = makeRequest(`/api/skills/${created.id}`, "GET");
    const res = await skillByIdGET(req, {
      params: Promise.resolve({ id: created.id }),
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.id).toBe(created.id);
  });

  it("returns 404 for unknown id", async () => {
    const req = makeRequest("/api/skills/nonexistent", "GET");
    const res = await skillByIdGET(req, {
      params: Promise.resolve({ id: "nonexistent" }),
    });
    expect(res.status).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// POST /api/skills/[id] (revise)
// ---------------------------------------------------------------------------
describe("POST /api/skills/[id] (revise)", () => {
  it("creates a new version of a skill", async () => {
    const createRes = await skillsPOST(
      makeRequest("/api/skills", "POST", {
        name: "Skill v1",
        market: "WEB3",
        strategyType: "SHORT_TERM_SENTIMENT",
      }),
    );
    const created = await createRes.json();
    const req = makeRequest(`/api/skills/${created.id}`, "POST", {
      name: "Skill v2",
      market: "WEB3",
      strategyType: "SHORT_TERM_SENTIMENT",
      evolutionNotes: "Updated rule",
    });
    const res = await skillByIdPOST(req, {
      params: Promise.resolve({ id: created.id }),
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.version).toBe(2);
    expect(data.previousVersionId).toBe(created.id);
  });
});

// ---------------------------------------------------------------------------
// GET /api/skills/[id] — nextVersions (version chain, C3)
// ---------------------------------------------------------------------------
describe("GET /api/skills/[id] includes nextVersions in 3-chain", () => {
  it("viewing v1 returns v2 as immediate successor even though v2 is superseded", async () => {
    // Create v1
    const v1 = await (
      await skillsPOST(
        makeRequest("/api/skills", "POST", {
          name: "Skill v1",
          market: "WEB3",
          strategyType: "SHORT_TERM_SENTIMENT",
        }),
      )
    ).json();

    // Revise v1 → v2
    const v2 = await (
      await skillByIdPOST(
        makeRequest(`/api/skills/${v1.id}`, "POST", {
          name: "Skill v2",
          market: "WEB3",
          strategyType: "SHORT_TERM_SENTIMENT",
        }),
        { params: Promise.resolve({ id: v1.id }) },
      )
    ).json();

    // Revise v2 → v3 (v2 is now superseded; not returned by GET /api/skills)
    await skillByIdPOST(
      makeRequest(`/api/skills/${v2.id}`, "POST", {
        name: "Skill v3",
        market: "WEB3",
        strategyType: "SHORT_TERM_SENTIMENT",
      }),
      { params: Promise.resolve({ id: v2.id }) },
    );

    // GET v1 — nextVersions must include v2
    const res = await skillByIdGET(makeRequest(`/api/skills/${v1.id}`, "GET"), {
      params: Promise.resolve({ id: v1.id }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Array.isArray(body.nextVersions)).toBe(true);
    expect(body.nextVersions).toHaveLength(1);
    expect(body.nextVersions[0].id).toBe(v2.id);
    expect(body.nextVersions[0].version).toBe(2);
    expect(body.nextVersions[0].name).toBe("Skill v2");
  });
});

// ---------------------------------------------------------------------------
// POST /api/skills/extract
// ---------------------------------------------------------------------------
describe("POST /api/skills/extract", () => {
  it("returns a SkillDraft without persisting", async () => {
    const createRes = await actionsPOST(
      makeRequest("/api/actions", "POST", baseAction),
    );
    const action = await createRes.json();

    const req = makeRequest("/api/skills/extract", "POST", {
      actionId: action.id,
    });
    const res = await extractSkillPOST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(typeof data.name).toBe("string");
    expect(data.market).toBeTruthy();
    // Verify it was NOT persisted
    const skills = await prisma.investmentSkill.count();
    expect(skills).toBe(0);
  });

  it("returns 404 for unknown actionId", async () => {
    const req = makeRequest("/api/skills/extract", "POST", {
      actionId: "nonexistent",
    });
    const res = await extractSkillPOST(req);
    expect(res.status).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// POST /api/decision-checks
// ---------------------------------------------------------------------------
describe("POST /api/decision-checks", () => {
  it("returns 200 with report containing valid trafficLight and recommendation", async () => {
    const req = makeRequest("/api/decision-checks", "POST", {
      market: "WEB3",
      strategyType: "SHORT_TERM_SENTIMENT",
      thesis: "BTC breakout above 100k",
      stopLoss: "5%",
      invalidation: "Close below 95k",
      exitPlan: "Take profit at 110k",
      positionSize: "5%",
    });
    const res = await decisionChecksPOST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.id).toBeTruthy();
    expect(["GREEN", "YELLOW", "RED"]).toContain(data.report.trafficLight);
    expect([
      "PROCEED_WITH_PLAN",
      "REDUCE_POSITION",
      "WAIT",
      "CLARIFY_THESIS",
      "AVOID_IMPULSIVE_ACTION",
    ]).toContain(data.report.recommendation);
    // Verify it was persisted
    const count = await prisma.decisionCheck.count();
    expect(count).toBe(1);
  });

  it("returns 400 on missing required fields (market/strategyType)", async () => {
    const req = makeRequest("/api/decision-checks", "POST", {
      thesis: "Some idea",
    });
    const res = await decisionChecksPOST(req);
    expect(res.status).toBe(400);
  });
});

// ---------------------------------------------------------------------------
// GET /api/decision-checks
// ---------------------------------------------------------------------------
describe("GET /api/decision-checks", () => {
  it("returns list of decision checks", async () => {
    const req = makeRequest("/api/decision-checks", "GET");
    const res = await decisionChecksGET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// GET /api/search
// ---------------------------------------------------------------------------
describe("GET /api/search", () => {
  it("returns {actions, skills} shape", async () => {
    const req = makeRequest("/api/search?q=BTC", "GET");
    const res = await searchGET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toHaveProperty("actions");
    expect(data).toHaveProperty("skills");
    expect(Array.isArray(data.actions)).toBe(true);
    expect(Array.isArray(data.skills)).toBe(true);
  });

  it("filters by market and strategyType via querystring", async () => {
    await actionsPOST(makeRequest("/api/actions", "POST", baseAction));
    const req = makeRequest(
      "/api/search?market=WEB3&strategyType=SHORT_TERM_SENTIMENT",
      "GET",
    );
    const res = await searchGET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.actions.length).toBeGreaterThan(0);
  });

  it("ignores a non-numeric minScore instead of erroring", async () => {
    const req = makeRequest("/api/search?q=BTC&minScore=abc", "GET");
    const res = await searchGET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data.actions)).toBe(true);
  });

  it("parses tags as comma-split array", async () => {
    const req = makeRequest("/api/search?q=test&tags=ai,crypto", "GET");
    const res = await searchGET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toHaveProperty("actions");
    expect(data).toHaveProperty("skills");
  });
});

// ---------------------------------------------------------------------------
// GET /api/profile
// ---------------------------------------------------------------------------
describe("GET /api/profile", () => {
  it("returns profile (singleton)", async () => {
    const req = makeRequest("/api/profile", "GET");
    const res = await profileGET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.id).toBe("singleton");
  });
});

// ---------------------------------------------------------------------------
// PATCH /api/profile
// ---------------------------------------------------------------------------
describe("PATCH /api/profile", () => {
  it("updates profile fields", async () => {
    const req = makeRequest("/api/profile", "PATCH", {
      displayName: "Investor Joe",
    });
    const res = await profilePATCH(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.displayName).toBe("Investor Joe");
  });
});
