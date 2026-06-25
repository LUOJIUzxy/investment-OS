import { prisma } from "./prisma";
import type { ReviewInputT } from "@/lib/types";

export function upsertReview(input: ReviewInputT) {
  const { actionId, ...rest } = input;
  return prisma.investmentReview.upsert({
    where: { actionId },
    update: rest,
    create: { actionId, ...rest },
  });
}

export function getReviewByAction(actionId: string) {
  return prisma.investmentReview.findUnique({ where: { actionId } });
}
