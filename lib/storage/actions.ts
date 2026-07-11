import { prisma } from "./prisma";
import type { ActionInputT } from "@/lib/types";
import { syncEmbedding } from "./embeddingSync";

const include = { asset: true, tags: true, review: true } as const;

async function resolveAsset(input: ActionInputT) {
  if (input.ticker) {
    return prisma.asset.upsert({
      where: { ticker_market: { ticker: input.ticker, market: input.market } },
      update: { name: input.assetName },
      create: {
        name: input.assetName,
        ticker: input.ticker,
        market: input.market,
      },
    });
  }
  const existing = await prisma.asset.findFirst({
    where: { name: input.assetName, market: input.market, ticker: null },
  });
  return (
    existing ??
    prisma.asset.create({
      data: { name: input.assetName, market: input.market },
    })
  );
}

function tagConnect(tags?: string[]) {
  return (tags ?? []).map((name) => ({ where: { name }, create: { name } }));
}

export async function createAction(input: ActionInputT) {
  const asset = await resolveAsset(input);
  const row = await prisma.investmentAction.create({
    data: {
      assetId: asset.id,
      market: input.market,
      actionType: input.actionType,
      strategyType: input.strategyType,
      time: new Date(input.time),
      positionSize: input.positionSize,
      entryPrice: input.entryPrice,
      targetPrice: input.targetPrice,
      reason: input.reason,
      marketContext: input.marketContext,
      emotionalState: input.emotionalState,
      expectedOutcome: input.expectedOutcome,
      stopLoss: input.stopLoss,
      takeProfit: input.takeProfit,
      confidence: input.confidence,
      notes: input.notes,
      tags: { connectOrCreate: tagConnect(input.tags) },
    },
    include,
  });
  const text = [
    input.reason,
    input.marketContext,
    input.notes,
    input.expectedOutcome,
  ]
    .filter(Boolean)
    .join("\n");
  if (text) await syncEmbedding("ACTION", row.id, text).catch(() => {});
  return row;
}

export function getAction(id: string) {
  return prisma.investmentAction.findUnique({ where: { id }, include });
}

export interface ActionFilter {
  market?: string;
  strategyType?: string;
  reviewed?: boolean;
  q?: string;
}

export async function listActions(filter: ActionFilter = {}) {
  return prisma.investmentAction.findMany({
    where: {
      market: filter.market,
      strategyType: filter.strategyType,
      review:
        filter.reviewed === undefined
          ? undefined
          : filter.reviewed
            ? { isNot: null }
            : { is: null },
      ...(filter.q
        ? {
            OR: [
              { reason: { contains: filter.q } },
              { notes: { contains: filter.q } },
              { asset: { name: { contains: filter.q } } },
            ],
          }
        : {}),
    },
    include,
    orderBy: { time: "desc" },
  });
}

export function updateAction(id: string, data: Record<string, unknown>) {
  return prisma.investmentAction.update({ where: { id }, data, include });
}
