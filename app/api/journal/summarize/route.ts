import { z } from "zod";
import { getProvider } from "@/lib/ai";
import { readJsonBody } from "@/lib/api/json";

// Summarizing a draft is allowed before a title is set, so title is optional;
// this validates that every provided field is a string (wrong types → 400)
// rather than letting them reach the AI provider.
const SummarizeInput = z.object({
  title: z.string().optional(),
  marketView: z.string().optional(),
  macroThoughts: z.string().optional(),
  sectorThoughts: z.string().optional(),
  mistakesThisWeek: z.string().optional(),
  lessonsThisWeek: z.string().optional(),
  newIdeas: z.string().optional(),
});

export async function POST(req: Request) {
  const body = await readJsonBody(req);
  if (!body.ok) {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = SummarizeInput.safeParse(body.data);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.message }, { status: 400 });
  }
  // title is optional in the request (summarizing a draft), but the provider
  // expects a string — fall back to "" (the fallback handles an empty title).
  const provider = await getProvider();
  const result = await provider.summarizeJournal({
    ...parsed.data,
    title: parsed.data.title ?? "",
  });
  return Response.json(result);
}
