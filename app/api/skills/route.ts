import { listSkills, createSkill } from "@/lib/storage/skills";
import { createLink } from "@/lib/storage/knowledgeLinks";
import { readJsonBody } from "@/lib/api/json";
import { SkillDraft } from "@/lib/types";
import { z } from "zod";

const SkillCreate = SkillDraft.extend({
  evolutionNotes: z.string().optional(),
});

export async function GET(_req: Request) {
  const skills = await listSkills();
  return Response.json(skills);
}

/** POST /api/skills — create a skill.
 * Accepts optional `relatedCaseIds: string[]` in the body (not an entity field);
 * creates SKILL→ACTION RELATED_TO edges via createLink for each id (AD-22). */
export async function POST(req: Request) {
  const body = await readJsonBody(req);
  if (!body.ok) {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const raw = body.data as Record<string, unknown>;
  const parsed = SkillCreate.safeParse(raw);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.message }, { status: 400 });
  }
  const skill = await createSkill(parsed.data);

  // Create SKILL→ACTION RELATED_TO edges for each relatedCaseId (AD-22).
  const relatedCaseIds = Array.isArray(raw.relatedCaseIds)
    ? (raw.relatedCaseIds as unknown[])
    : [];
  for (const id of relatedCaseIds) {
    if (typeof id === "string") {
      await createLink({
        sourceType: "SKILL",
        sourceId: skill.id,
        targetType: "ACTION",
        targetId: id,
        relationType: "RELATED_TO",
      });
    }
  }

  return Response.json(skill);
}
