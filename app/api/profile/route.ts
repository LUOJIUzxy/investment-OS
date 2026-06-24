import { getProfile, updateProfile } from "@/lib/storage/profile";

export async function GET(_req: Request) {
  const profile = await getProfile();
  return Response.json(profile);
}

export async function PATCH(req: Request) {
  const body = await req.json();
  const { displayName, methodologyNotes, riskTolerance } = body;
  const profile = await updateProfile({
    displayName,
    methodologyNotes,
    riskTolerance,
  });
  return Response.json(profile);
}
