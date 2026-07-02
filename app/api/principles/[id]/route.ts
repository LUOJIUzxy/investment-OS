import {
  getPrinciple,
  revisePrinciple,
  updatePrincipleMeta,
  getPrincipleSuccessors,
} from "@/lib/storage/principles";
import { readJsonBody } from "@/lib/api/json";
import { PrincipleInput, PRINCIPLE_STATUSES } from "@/lib/types";
import { Prisma } from "@prisma/client";
import { z } from "zod";

const PrincipleMetaPatch = z
  .object({
    confidenceScore: z.number().int().min(0).max(100),
    confidenceReason: z.string(),
    status: z.enum(PRINCIPLE_STATUSES),
    deprecatedReason: z.string(),
  })
  .partial();

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const [principle, nextVersions] = await Promise.all([
    getPrinciple(id),
    getPrincipleSuccessors(id),
  ]);
  if (!principle) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json({ ...principle, nextVersions });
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
  const parsed = PrincipleInput.safeParse(body.data);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.message }, { status: 400 });
  }
  try {
    const principle = await revisePrinciple(id, parsed.data);
    return Response.json(principle);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Revise failed";
    if (e instanceof Error && e.message.toLowerCase().includes("not found")) {
      return Response.json({ error: msg }, { status: 404 });
    }
    return Response.json({ error: msg }, { status: 500 });
  }
}

export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const body = await readJsonBody(req);
  if (!body.ok) {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = PrincipleMetaPatch.safeParse(body.data);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.message }, { status: 400 });
  }
  try {
    return Response.json(await updatePrincipleMeta(id, parsed.data));
  } catch (e) {
    if (
      e instanceof Prisma.PrismaClientKnownRequestError &&
      e.code === "P2025"
    ) {
      return Response.json({ error: "Not found" }, { status: 404 });
    }
    return Response.json({ error: "Update failed" }, { status: 400 });
  }
}
