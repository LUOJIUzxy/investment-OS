import { listJournals, createJournal } from "@/lib/storage/journal";
import { readJsonBody } from "@/lib/api/json";
import { JournalInput } from "@/lib/types";

export async function GET(_req: Request) {
  const journals = await listJournals();
  return Response.json(journals);
}

export async function POST(req: Request) {
  const body = await readJsonBody(req);
  if (!body.ok) {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = JournalInput.safeParse(body.data);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.message }, { status: 400 });
  }
  const journal = await createJournal(parsed.data);
  return Response.json(journal);
}
