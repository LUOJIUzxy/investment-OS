import { getJournal, updateJournal } from "@/lib/storage/journal";
import { readJsonBody } from "@/lib/api/json";

// Scalar journal columns a client is allowed to patch. Unknown keys are dropped
// so arbitrary input can never reach Prisma's update() and trigger a 500.
const PATCHABLE_JOURNAL_FIELDS = new Set([
  "title",
  "date",
  "marketView",
  "macroThoughts",
  "sectorThoughts",
  "mistakesThisWeek",
  "lessonsThisWeek",
  "newIdeas",
]);

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const journal = await getJournal(id);
  if (!journal) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json(journal);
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
  const raw = body.data;
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return Response.json(
      { error: "Body must be a JSON object" },
      { status: 400 },
    );
  }
  // Whitelist known fields; coerce `date` from an ISO string to a Date.
  const data: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!PATCHABLE_JOURNAL_FIELDS.has(key)) continue;
    data[key] =
      key === "date" && typeof value === "string" ? new Date(value) : value;
  }
  try {
    const journal = await updateJournal(id, data);
    return Response.json(journal);
  } catch {
    return Response.json({ error: "Invalid update payload" }, { status: 400 });
  }
}
