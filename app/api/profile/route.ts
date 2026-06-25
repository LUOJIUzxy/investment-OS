import { getProfile, updateProfile } from "@/lib/storage/profile";
import { readJsonBody } from "@/lib/api/json";

export async function GET(_req: Request) {
  const profile = await getProfile();
  return Response.json(profile);
}

export async function PATCH(req: Request) {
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
  // Only accept string values for the known fields; ignore everything else so
  // wrong-typed input never reaches Prisma.
  const asString = (v: unknown): string | undefined =>
    typeof v === "string" ? v : undefined;
  const fields = raw as Record<string, unknown>;
  const profile = await updateProfile({
    displayName: asString(fields.displayName),
    methodologyNotes: asString(fields.methodologyNotes),
    riskTolerance: asString(fields.riskTolerance),
  });
  return Response.json(profile);
}
