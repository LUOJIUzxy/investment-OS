import { listSkills, createSkill } from "@/lib/storage/skills";
import { SkillDraft } from "@/lib/types";
import { z } from "zod";

const SkillCreate = SkillDraft.extend({
  evolutionNotes: z.string().optional(),
});

export async function GET(_req: Request) {
  const skills = await listSkills();
  return Response.json(skills);
}

export async function POST(req: Request) {
  const body = await req.json();
  const parsed = SkillCreate.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.message }, { status: 400 });
  }
  const skill = await createSkill(parsed.data);
  return Response.json(skill);
}
