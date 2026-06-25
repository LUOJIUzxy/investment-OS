import { getProvider } from "@/lib/ai";
import { readJsonBody } from "@/lib/api/json";
import type { JournalForAI } from "@/lib/ai/provider";

export async function POST(req: Request) {
  const body = await readJsonBody(req);
  if (!body.ok) {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const result = await getProvider().summarizeJournal(
    body.data as JournalForAI,
  );
  return Response.json(result);
}
