import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createAction, listActions, getAction } from "@/lib/storage/actions";
import { upsertReview } from "@/lib/storage/reviews";
import { createSkill, reviseSkill, getSkill } from "@/lib/storage/skills";
import { parseIds, stringifyIds } from "@/lib/storage/json";

beforeEach(async () => {
  await prisma.investmentReview.deleteMany();
  await prisma.decisionCheck.deleteMany();
  await prisma.investmentAction.deleteMany();
  await prisma.investmentSkill.deleteMany();
  await prisma.asset.deleteMany();
  await prisma.tag.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

it("round-trips id arrays", () => {
  expect(parseIds(stringifyIds(["a", "b"]))).toEqual(["a", "b"]);
  expect(parseIds("not-json")).toEqual([]);
});

it("creates an action with asset + tags", async () => {
  const a = await createAction({
    assetName: "NVDA",
    ticker: "NVDA",
    market: "US_STOCKS",
    actionType: "BUY",
    strategyType: "LONG_TERM_VALUE",
    time: new Date().toISOString(),
    tags: ["ai", "semis"],
  } as any);
  const got = await getAction(a.id);
  expect(got?.asset.ticker).toBe("NVDA");
  expect(got?.tags.map((t: any) => t.name).sort()).toEqual(["ai", "semis"]);
});

it("dedupes asset by ticker+market", async () => {
  await createAction({
    assetName: "Nvidia",
    ticker: "NVDA",
    market: "US_STOCKS",
    actionType: "BUY",
    strategyType: "LONG_TERM_VALUE",
    time: new Date().toISOString(),
  } as any);
  await createAction({
    assetName: "NVDA",
    ticker: "NVDA",
    market: "US_STOCKS",
    actionType: "SELL",
    strategyType: "LONG_TERM_VALUE",
    time: new Date().toISOString(),
  } as any);
  expect(await prisma.asset.count()).toBe(1);
  expect((await listActions()).length).toBe(2);
});

it("upserts a review once per action", async () => {
  const a = await createAction({
    assetName: "BTC",
    market: "WEB3",
    actionType: "BUY",
    strategyType: "SHORT_TERM_SENTIMENT",
    time: new Date().toISOString(),
  } as any);
  await upsertReview({ actionId: a.id, score: 7, thesisCorrect: true });
  await upsertReview({ actionId: a.id, score: 5 });
  expect(await prisma.investmentReview.count()).toBe(1);
  const r = await prisma.investmentReview.findUnique({
    where: { actionId: a.id },
  });
  expect(r?.score).toBe(5);
});

it("revises a skill into a new version", async () => {
  const s = await createSkill({
    name: "Do not chase",
    market: "A_SHARES",
    strategyType: "SHORT_TERM_SENTIMENT",
    relatedCaseIds: [],
  });
  const v2 = await reviseSkill(s.id, {
    name: "Do not chase after a high-volume breakout day",
    market: "A_SHARES",
    strategyType: "SHORT_TERM_SENTIMENT",
    relatedCaseIds: [],
  });
  expect(v2.version).toBe(2);
  expect(v2.previousVersionId).toBe(s.id);
});

it("reviseSkill throws when previous skill does not exist", async () => {
  await expect(
    reviseSkill("nonexistent-id", {
      name: "Some skill",
      market: "US_STOCKS",
      strategyType: "LONG_TERM_VALUE",
      relatedCaseIds: [],
    }),
  ).rejects.toThrow("Cannot revise: skill nonexistent-id not found");
});
