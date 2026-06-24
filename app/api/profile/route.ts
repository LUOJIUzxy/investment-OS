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
  const { displayName, methodologyNotes, riskTolerance } = body.data as {
    displayName?: string;
    methodologyNotes?: string;
    riskTolerance?: string;
  };
  const profile = await updateProfile({
    displayName,
    methodologyNotes,
    riskTolerance,
  });
  return Response.json(profile);
}
