import { getProvider } from "@/lib/ai";
import { readJsonBody } from "@/lib/api/json";

export async function POST(req: Request) {
  const body = await readJsonBody(req);
  if (!body.ok) {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const { action, review } = body.data as { action: unknown; review: unknown };
  const result = await getProvider().reviewAction(
    action as never,
    review as never,
  );
  return Response.json(result);
}
