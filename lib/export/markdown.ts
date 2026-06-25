/**
 * lib/export/markdown.ts
 * Pure Markdown/Obsidian export functions + vault-zip builder.
 */

import JSZip from "jszip";
import { prisma } from "@/lib/storage/prisma";
import { listActions } from "@/lib/storage/actions";
import { listSkills } from "@/lib/storage/skills";
import { listJournals } from "@/lib/storage/journal";

// ── Types (minimal shapes from Prisma) ────────────────────────────────────────

type TagLike = { name: string };
type AssetLike = { name: string; ticker?: string | null; market: string };
type ReviewLike = {
  id: string;
  actualOutcome?: string | null;
  priceMovement?: string | null;
  thesisCorrect?: boolean | null;
  whatWentRight?: string | null;
  whatWentWrong?: string | null;
  behavioralMistakes?: string | null;
  externalFactors?: string | null;
  couldBeBetter?: string | null;
  lesson?: string | null;
  score?: number | null;
  shouldBecomeSkill?: boolean;
  createdAt: Date;
};
type ActionLike = {
  id: string;
  asset: AssetLike;
  market: string;
  actionType: string;
  strategyType: string;
  time: Date;
  positionSize?: string | null;
  entryPrice?: number | null;
  targetPrice?: number | null;
  reason?: string | null;
  marketContext?: string | null;
  emotionalState?: string | null;
  expectedOutcome?: string | null;
  stopLoss?: string | null;
  takeProfit?: string | null;
  confidence?: number | null;
  notes?: string | null;
  tags: TagLike[];
  review?: ReviewLike | null;
};
type SkillLike = {
  id: string;
  name: string;
  market: string;
  strategyType: string;
  scenario?: string | null;
  triggerConditions?: string | null;
  positiveExample?: string | null;
  negativeExample?: string | null;
  executionRule?: string | null;
  riskWarning?: string | null;
  invalidationCondition?: string | null;
  confidence?: number | null;
  version: number;
  evolutionNotes?: string | null;
  tags: TagLike[];
  createdAt: Date;
  updatedAt: Date;
};
type JournalLike = {
  id: string;
  title: string;
  date: Date;
  marketView?: string | null;
  macroThoughts?: string | null;
  sectorThoughts?: string | null;
  mistakesThisWeek?: string | null;
  lessonsThisWeek?: string | null;
  newIdeas?: string | null;
  tags: TagLike[];
  createdAt: Date;
};
type PatternLike = {
  id: string;
  key: string;
  name: string;
  description?: string | null;
  severity: string;
  occurrenceCount: number;
  cumulativeImpact: number;
  lastSeen?: Date | null;
  relatedActions: { id: string }[];
  createdAt: Date;
};

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Emit a single YAML scalar, quoting + escaping when necessary so the result is
 * always valid single-line YAML (safe to import into Obsidian).
 *
 * Quoting is required when the value contains any structurally-significant
 * character (`:` `"` `#` newline/CR), starts with a YAML indicator
 * (`#[]{}>|*&!?` or a leading space), or has leading/trailing whitespace.
 * When quoting, escapes are applied in order:
 *   backslash → `\\`, double-quote → `\"`, newline → `\n`, CR → `\r`, tab → `\t`.
 * The newline becomes the literal two-char escape `\n`, keeping the scalar on
 * one line.
 */
function yamlScalar(value: string): string {
  const needsQuote =
    /[:"#\n\r\t]/.test(value) ||
    /^[#[\]{}>|*&!?\s]/.test(value) ||
    /\s$/.test(value) ||
    value === "";
  if (!needsQuote) return value;
  const escaped = value
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\n/g, "\\n")
    .replace(/\r/g, "\\r")
    .replace(/\t/g, "\\t");
  return `"${escaped}"`;
}

/** Produce a YAML frontmatter block. Only non-null/undefined values are emitted. */
function frontmatter(fields: Record<string, unknown>): string {
  const lines: string[] = ["---"];
  for (const [k, v] of Object.entries(fields)) {
    if (v === null || v === undefined) continue;
    if (typeof v === "string") {
      lines.push(`${k}: ${yamlScalar(v)}`);
    } else if (Array.isArray(v)) {
      if (v.length === 0) continue;
      // Inline (flow) sequence; each item escaped + quoted as a YAML scalar.
      lines.push(`${k}: [${v.map((s) => yamlScalar(String(s))).join(", ")}]`);
    } else {
      lines.push(`${k}: ${v}`);
    }
  }
  lines.push("---");
  return lines.join("\n");
}

/** Emit a `## Section` only when the value is non-null/non-empty. */
function section(heading: string, content: string | null | undefined): string {
  if (!content) return "";
  return `\n## ${heading}\n\n${content}\n`;
}

/**
 * Convert a string to a filesystem-safe slug.
 * e.g. "Week 3 — 2026" → "week-3-2026"
 */
export function toSlug(str: string): string {
  return str
    .toLowerCase()
    .replace(/[^\w\s-]/g, "") // remove non-word chars except hyphen
    .replace(/\s+/g, "-") // spaces → hyphen
    .replace(/-+/g, "-") // collapse multiple hyphens
    .replace(/^-|-$/g, ""); // trim leading/trailing hyphens
}

/** Dedupe slugs within a folder by appending -2, -3... */
function dedupeSlug(slug: string, seen: Set<string>): string {
  if (!seen.has(slug)) {
    seen.add(slug);
    return slug;
  }
  let n = 2;
  while (seen.has(`${slug}-${n}`)) n++;
  const unique = `${slug}-${n}`;
  seen.add(unique);
  return unique;
}

// ── Pure per-entity markdown functions ───────────────────────────────────────

export function actionToMarkdown(a: ActionLike): string {
  const tags = a.tags.map((t) => t.name);
  const fm = frontmatter({
    id: a.id,
    type: "action",
    asset: a.asset.name,
    ticker: a.asset.ticker,
    market: a.market,
    actionType: a.actionType,
    strategyType: a.strategyType,
    time: a.time.toISOString(),
    positionSize: a.positionSize,
    entryPrice: a.entryPrice,
    targetPrice: a.targetPrice,
    confidence: a.confidence,
    stopLoss: a.stopLoss,
    takeProfit: a.takeProfit,
    emotionalState: a.emotionalState,
    tags: tags.length ? tags : undefined,
  });

  const title = `# ${a.asset.name} — ${a.actionType} (${a.time.toISOString().slice(0, 10)})`;

  return (
    [
      fm,
      "",
      title,
      section("Reason", a.reason),
      section("Market Context", a.marketContext),
      section("Expected Outcome", a.expectedOutcome),
      section("Notes", a.notes),
    ]
      .join("")
      .trimEnd() + "\n"
  );
}

export function reviewToMarkdown(r: ReviewLike, action: ActionLike): string {
  const fm = frontmatter({
    id: r.id,
    type: "review",
    actionId: action.id,
    asset: action.asset.name,
    thesisCorrect: r.thesisCorrect,
    score: r.score,
    priceMovement: r.priceMovement,
    actualOutcome: r.actualOutcome,
    shouldBecomeSkill: r.shouldBecomeSkill,
    createdAt: r.createdAt.toISOString(),
  });

  const title = `# Review — ${action.asset.name} ${action.actionType} (${action.time.toISOString().slice(0, 10)})`;

  return (
    [
      fm,
      "",
      title,
      section("What Went Right", r.whatWentRight),
      section("What Went Wrong", r.whatWentWrong),
      section("Behavioral Mistakes", r.behavioralMistakes),
      section("External Factors", r.externalFactors),
      section("Could Be Better", r.couldBeBetter),
      section("Lesson", r.lesson),
    ]
      .join("")
      .trimEnd() + "\n"
  );
}

export function skillToMarkdown(s: SkillLike): string {
  const tags = s.tags.map((t) => t.name);
  const fm = frontmatter({
    id: s.id,
    type: "skill",
    name: s.name,
    market: s.market,
    strategyType: s.strategyType,
    confidence: s.confidence,
    version: s.version,
    tags: tags.length ? tags : undefined,
    updatedAt: s.updatedAt.toISOString(),
  });

  const title = `# ${s.name}`;

  return (
    [
      fm,
      "",
      title,
      section("Scenario", s.scenario),
      section("Trigger Conditions", s.triggerConditions),
      section("Execution Rule", s.executionRule),
      section("Risk Warning", s.riskWarning),
      section("Positive Example", s.positiveExample),
      section("Negative Example", s.negativeExample),
      section("Invalidation Condition", s.invalidationCondition),
      section("Evolution Notes", s.evolutionNotes),
    ]
      .join("")
      .trimEnd() + "\n"
  );
}

export function journalToMarkdown(j: JournalLike): string {
  const tags = j.tags.map((t) => t.name);
  const fm = frontmatter({
    id: j.id,
    type: "journal",
    title: j.title,
    date: j.date.toISOString().slice(0, 10),
    tags: tags.length ? tags : undefined,
    createdAt: j.createdAt.toISOString(),
  });

  const title = `# ${j.title}`;

  return (
    [
      fm,
      "",
      title,
      section("Market View", j.marketView),
      section("Macro Thoughts", j.macroThoughts),
      section("Sector Thoughts", j.sectorThoughts),
      section("Mistakes This Week", j.mistakesThisWeek),
      section("Lessons This Week", j.lessonsThisWeek),
      section("New Ideas", j.newIdeas),
    ]
      .join("")
      .trimEnd() + "\n"
  );
}

export function patternToMarkdown(p: PatternLike): string {
  const fm = frontmatter({
    id: p.id,
    type: "pattern",
    key: p.key,
    name: p.name,
    severity: p.severity,
    occurrenceCount: p.occurrenceCount,
    cumulativeImpact: p.cumulativeImpact,
    lastSeen: p.lastSeen ? p.lastSeen.toISOString() : undefined,
    relatedActionCount: p.relatedActions.length,
    createdAt: p.createdAt.toISOString(),
  });

  const title = `# ${p.name}`;

  return (
    [fm, "", title, section("Description", p.description)].join("").trimEnd() +
    "\n"
  );
}

// ── buildSingleDocument ───────────────────────────────────────────────────────

export type ExportType = "action" | "review" | "skill" | "journal" | "pattern";

export async function buildSingleDocument(
  type?: ExportType | "all",
): Promise<string> {
  const parts: string[] = [];
  const include = (t: ExportType) => !type || type === "all" || type === t;

  // Reviews live on the action record, so we co-fetch actions whenever either
  // actions or reviews are requested, then emit each section from that one list.
  if (include("action") || include("review")) {
    const actions = await listActions();
    if (include("action") && actions.length) {
      parts.push("# Actions\n");
      for (const a of actions) {
        parts.push(actionToMarkdown(a as any));
        parts.push("\n---\n");
      }
    }
    if (include("review") && actions.length) {
      const reviewed = actions.filter((a) => a.review);
      if (reviewed.length) {
        parts.push("# Reviews\n");
        for (const a of reviewed) {
          parts.push(reviewToMarkdown(a.review as any, a as any));
          parts.push("\n---\n");
        }
      }
    }
  }

  if (include("skill")) {
    const skills = await listSkills();
    if (skills.length) {
      parts.push("# Skills\n");
      for (const s of skills) {
        parts.push(skillToMarkdown(s as any));
        parts.push("\n---\n");
      }
    }
  }

  if (include("journal")) {
    const journals = await listJournals();
    if (journals.length) {
      parts.push("# Journal\n");
      for (const j of journals) {
        parts.push(journalToMarkdown(j as any));
        parts.push("\n---\n");
      }
    }
  }

  if (include("pattern")) {
    const patterns = await prisma.mistakePattern.findMany({
      include: { relatedActions: true },
      orderBy: { occurrenceCount: "desc" },
    });
    if (patterns.length) {
      parts.push("# Patterns\n");
      for (const p of patterns) {
        parts.push(patternToMarkdown(p as any));
        parts.push("\n---\n");
      }
    }
  }

  return parts.join("\n").trim() + "\n";
}

// ── buildVaultZip ─────────────────────────────────────────────────────────────

export async function buildVaultZip(): Promise<Uint8Array> {
  const zip = new JSZip();

  // Slug registries per folder (for deduplication)
  const seenActions = new Set<string>();
  const seenReviews = new Set<string>();
  const seenSkills = new Set<string>();
  const seenJournals = new Set<string>();
  const seenPatterns = new Set<string>();

  // Actions + Reviews
  const actions = await listActions();
  for (const a of actions) {
    const base = toSlug(`${a.asset.name}-${a.time.toISOString().slice(0, 10)}`);
    const slug = dedupeSlug(base, seenActions);
    zip.file(`Actions/${slug}.md`, actionToMarkdown(a as any));

    if (a.review) {
      const rBase = toSlug(
        `review-${a.asset.name}-${a.time.toISOString().slice(0, 10)}`,
      );
      const rSlug = dedupeSlug(rBase, seenReviews);
      zip.file(
        `Reviews/${rSlug}.md`,
        reviewToMarkdown(a.review as any, a as any),
      );
    }
  }

  // Skills
  const skills = await listSkills();
  for (const s of skills) {
    const slug = dedupeSlug(toSlug(s.name), seenSkills);
    zip.file(`Skills/${slug}.md`, skillToMarkdown(s as any));
  }

  // Journals
  const journals = await listJournals();
  for (const j of journals) {
    const slug = dedupeSlug(toSlug(j.title), seenJournals);
    zip.file(`Journal/${slug}.md`, journalToMarkdown(j as any));
  }

  // Patterns
  const patterns = await prisma.mistakePattern.findMany({
    include: { relatedActions: true },
    orderBy: { occurrenceCount: "desc" },
  });
  for (const p of patterns) {
    const slug = dedupeSlug(toSlug(p.name), seenPatterns);
    zip.file(`Patterns/${slug}.md`, patternToMarkdown(p as any));
  }

  const buffer = await zip.generateAsync({ type: "uint8array" });
  return buffer;
}
