import { getProvider } from "@/lib/ai";
import { readJsonBody } from "@/lib/api/json";
import type { ActionInputT } from "@/lib/types";

export async function POST(req: Request) {
  const body = await readJsonBody(req);
  if (!body.ok) {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const provider = await getProvider();
  const result = await provider.completeRecord(
    body.data as Partial<ActionInputT>,
  );
  return Response.json(result);
}
