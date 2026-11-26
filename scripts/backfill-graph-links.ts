#!/usr/bin/env tsx
/**
 * scripts/backfill-graph-links.ts
 *
 * Usage: npm run db:backfill-graph-links
 *
 * Seeds KnowledgeLink rows for existing records that were created before
 * write-time link creation was wired (Story G1.1). Safe to re-run: duplicates
 * are detected via the composite unique key and skipped.
 *
 * Covers:
 *   REVIEW DERIVED_FROM ACTION — from InvestmentReview.actionId (non-nullable FK)
 *
 * NOT covered (no recoverable FK exists in the schema):
 *   CONVERSATION PRODUCED INSIGHT — the KnowledgeLink is the sole source of
 *     truth for the conversation<->knowledge link (AD-8); insights carry no
 *     conversationId column. Edges were already created at write time (AD-22)
 *     whenever a conversationId was provided.
 *   INSIGHT SUPPORTS SKILL / INSIGHT PRODUCED ACTION — no FK; these
 *     accumulate going forward via G1.1 write-time wiring.
 */
import { prisma } from "../lib/storage/prisma";
import { createLink } from "../lib/storage/knowledgeLinks";

async function backfill() {
  let created = 0;
  let skipped = 0;

  // --- REVIEW DERIVED_FROM ACTION ---
  const reviews = await prisma.investmentReview.findMany({
    select: { id: true, actionId: true },
  });
  console.log(`Processing ${reviews.length} review(s)…`);
  for (const review of reviews) {
    const existing = await prisma.knowledgeLink.findUnique({
      where: {
        sourceType_sourceId_targetType_targetId_relationType: {
          sourceType: "REVIEW",
          sourceId: review.id,
          targetType: "ACTION",
          targetId: review.actionId,
          relationType: "DERIVED_FROM",
        },
      },
    });
    if (existing) {
      skipped++;
    } else {
      await createLink({
        sourceType: "REVIEW",
        sourceId: review.id,
        targetType: "ACTION",
        targetId: review.actionId,
        relationType: "DERIVED_FROM",
      });
      created++;
    }
  }

  console.log(
    `\nBackfill complete. Created: ${created}, Skipped (already existed): ${skipped}`,
  );
  await prisma.$disconnect();
}

backfill().catch((err) => {
  console.error("Backfill failed:", err);
  process.exit(1);
});
