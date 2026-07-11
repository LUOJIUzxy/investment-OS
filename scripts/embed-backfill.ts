#!/usr/bin/env tsx
/**
 * scripts/embed-backfill.ts
 *
 * Usage: npm run db:embed
 *
 * For each current, non-deprecated Insight / Principle / Skill / MistakePattern / Action:
 *   - Compute contentHash of the node's text
 *   - If no NodeEmbedding exists or the hash is stale → embed and upsert
 * Also deletes NodeEmbedding rows for non-current (superseded) nodes.
 */
import { PrismaClient } from "@prisma/client";
import { createHash } from "node:crypto";
import { TransformersEmbeddingProvider } from "../lib/ai/embeddings/transformers";
import {
  upsertEmbedding,
  getEmbedding,
  deleteEmbedding,
} from "../lib/storage/nodeEmbeddings";

const prisma = new PrismaClient();

function hash(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 16);
}

async function backfill() {
  const provider = new TransformersEmbeddingProvider();
  console.log(`Using model: ${provider.model} (${provider.dims} dims)`);

  let embedded = 0;
  let skipped = 0;
  let pruned = 0;

  // --- INSIGHTS ---
  const allInsights = await prisma.investmentInsight.findMany({
    orderBy: { updatedAt: "desc" },
  });
  const supersededInsightIds = new Set(
    allInsights
      .filter((r) => r.previousVersionId !== null)
      .map((r) => r.previousVersionId!),
  );
  for (const r of allInsights) {
    const isCurrent = !supersededInsightIds.has(r.id);
    const isDeprecated = r.status === "DEPRECATED" || r.deprecatedAt != null;
    if (!isCurrent || isDeprecated) {
      const existing = await getEmbedding("INSIGHT", r.id);
      if (existing) {
        await deleteEmbedding("INSIGHT", r.id);
        pruned++;
      }
      continue;
    }
    const text = `${r.title}\n${r.content}`;
    const h = hash(text);
    const existing = await getEmbedding("INSIGHT", r.id);
    if (existing?.contentHash === h) {
      skipped++;
      continue;
    }
    const vec = await provider.embed(text);
    if (vec) {
      await upsertEmbedding(
        "INSIGHT",
        r.id,
        vec,
        h,
        provider.model,
        provider.dims,
      );
      embedded++;
    }
  }

  // --- PRINCIPLES ---
  const allPrinciples = await prisma.investmentPrinciple.findMany({
    orderBy: { updatedAt: "desc" },
  });
  const supersededPrincipleIds = new Set(
    allPrinciples
      .filter((r) => r.previousVersionId !== null)
      .map((r) => r.previousVersionId!),
  );
  for (const r of allPrinciples) {
    const isCurrent = !supersededPrincipleIds.has(r.id);
    const isDeprecated = r.status === "DEPRECATED" || r.deprecatedAt != null;
    if (!isCurrent || isDeprecated) {
      const existing = await getEmbedding("PRINCIPLE", r.id);
      if (existing) {
        await deleteEmbedding("PRINCIPLE", r.id);
        pruned++;
      }
      continue;
    }
    const text = `${r.title}\n${r.content}`;
    const h = hash(text);
    const existing = await getEmbedding("PRINCIPLE", r.id);
    if (existing?.contentHash === h) {
      skipped++;
      continue;
    }
    const vec = await provider.embed(text);
    if (vec) {
      await upsertEmbedding(
        "PRINCIPLE",
        r.id,
        vec,
        h,
        provider.model,
        provider.dims,
      );
      embedded++;
    }
  }

  // --- SKILLS ---
  const allSkills = await prisma.investmentSkill.findMany({
    orderBy: { updatedAt: "desc" },
  });
  const supersededSkillIds = new Set(
    allSkills
      .filter((r) => r.previousVersionId !== null)
      .map((r) => r.previousVersionId!),
  );
  for (const r of allSkills) {
    const isCurrent = !supersededSkillIds.has(r.id);
    const isDeprecated = r.deprecatedAt != null;
    if (!isCurrent || isDeprecated) {
      const existing = await getEmbedding("SKILL", r.id);
      if (existing) {
        await deleteEmbedding("SKILL", r.id);
        pruned++;
      }
      continue;
    }
    const text = [r.name, r.scenario, r.executionRule, r.triggerConditions]
      .filter(Boolean)
      .join("\n");
    if (!text) {
      skipped++;
      continue;
    }
    const h = hash(text);
    const existing = await getEmbedding("SKILL", r.id);
    if (existing?.contentHash === h) {
      skipped++;
      continue;
    }
    const vec = await provider.embed(text);
    if (vec) {
      await upsertEmbedding(
        "SKILL",
        r.id,
        vec,
        h,
        provider.model,
        provider.dims,
      );
      embedded++;
    }
  }

  // --- MISTAKE PATTERNS ---
  const patterns = await prisma.mistakePattern.findMany();
  for (const r of patterns) {
    if (r.deprecatedAt != null) {
      const existing = await getEmbedding("MISTAKE_PATTERN", r.id);
      if (existing) {
        await deleteEmbedding("MISTAKE_PATTERN", r.id);
        pruned++;
      }
      continue;
    }
    const text = [r.name, r.description].filter(Boolean).join("\n");
    if (!text) {
      skipped++;
      continue;
    }
    const h = hash(text);
    const existing = await getEmbedding("MISTAKE_PATTERN", r.id);
    if (existing?.contentHash === h) {
      skipped++;
      continue;
    }
    const vec = await provider.embed(text);
    if (vec) {
      await upsertEmbedding(
        "MISTAKE_PATTERN",
        r.id,
        vec,
        h,
        provider.model,
        provider.dims,
      );
      embedded++;
    }
  }

  // --- ACTIONS ---
  const actions = await prisma.investmentAction.findMany();
  for (const r of actions) {
    const text = [r.reason, r.marketContext, r.notes, r.expectedOutcome]
      .filter(Boolean)
      .join("\n");
    if (!text) {
      skipped++;
      continue;
    }
    const h = hash(text);
    const existing = await getEmbedding("ACTION", r.id);
    if (existing?.contentHash === h) {
      skipped++;
      continue;
    }
    const vec = await provider.embed(text);
    if (vec) {
      await upsertEmbedding(
        "ACTION",
        r.id,
        vec,
        h,
        provider.model,
        provider.dims,
      );
      embedded++;
    }
  }

  console.log(
    `\nDone. embedded=${embedded} skipped=${skipped} pruned=${pruned}`,
  );
  await prisma.$disconnect();
}

backfill().catch((e) => {
  console.error(e);
  process.exit(1);
});
