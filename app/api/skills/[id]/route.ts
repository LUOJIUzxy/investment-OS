import {
  getSkill,
  reviseSkill,
  getSkillSuccessors,
} from "@/lib/storage/skills";
import { readJsonBody } from "@/lib/api/json";
import { createLink } from "@/lib/storage/knowledgeLinks";
import { SkillDraft } from "@/lib/types";
import { z } from "zod";

const SkillRevise = SkillDraft.extend({
  evolutionNotes: z.string().optional(),
});

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const [skill, nextVersions] = await Promise.all([
    getSkill(id),
    getSkillSuccessors(id),
  ]);
  if (!skill) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json({ ...skill, nextVersions });
}

export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const body = await readJsonBody(req);
  if (!body.ok) {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = SkillRevise.safeParse(body.data);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.message }, { status: 400 });
  }
  const skill = await reviseSkill(id, parsed.data);

  // Case-provenance intent (AD-22, mirrors POST /api/skills): `relatedCaseIds`
  // is a body param, not an entity field — create SKILL RELATED_TO ACTION edges
  // for the NEW version so cases typed in the evolve form persist. Additive
  // alongside reviseSkill's carry-forward of the prior version's edges.
  const raw = body.data as { relatedCaseIds?: unknown };
  const relatedCaseIds = Array.isArray(raw.relatedCaseIds)
    ? (raw.relatedCaseIds as unknown[])
    : [];
  for (const caseId of relatedCaseIds) {
    if (typeof caseId === "string") {
      await createLink({
        sourceType: "SKILL",
        sourceId: skill.id,
        targetType: "ACTION",
        targetId: caseId,
        relationType: "RELATED_TO",
      });
    }
  }

  return Response.json(skill);
}
