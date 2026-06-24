import { getProvider } from "@/lib/ai";
import { readJsonBody } from "@/lib/api/json";

export async function POST(req: Request) {
  const body = await readJsonBody(req);
  if (!body.ok) {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const result = await getProvider().completeRecord(body.data as object);
  return Response.json(result);
}
