import { getSkill, reviseSkill } from "@/lib/storage/skills";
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
  const skill = await getSkill(id);
  if (!skill) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json(skill);
}

export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const body = await req.json();
  const parsed = SkillRevise.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.message }, { status: 400 });
  }
  const skill = await reviseSkill(id, parsed.data);
  return Response.json(skill);
}
