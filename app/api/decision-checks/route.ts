import {
  listDecisionChecks,
  createDecisionCheck,
} from "@/lib/storage/decisionChecks";
import { getProvider } from "@/lib/ai";
import {
  findSimilarActions,
  findSimilarSkills,
  findPastFailures,
} from "@/lib/search";
import { readJsonBody } from "@/lib/api/json";
import { DecisionInput } from "@/lib/types";

export async function GET(_req: Request) {
  const checks = await listDecisionChecks();
  return Response.json(checks);
}

export async function POST(req: Request) {
  const body = await readJsonBody(req);
  if (!body.ok) {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = DecisionInput.safeParse(body.data);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.message }, { status: 400 });
  }
  const input = parsed.data;
  const seed = {
    q: input.thesis ?? input.rawInput ?? input.assetName,
    market: input.market,
    strategyType: input.strategyType,
  };
  const [similarActions, relevantSkills, pastFailures] = await Promise.all([
    findSimilarActions(seed),
    findSimilarSkills(seed),
    findPastFailures(seed),
  ]);
  const provider = await getProvider();
  const report = await provider.decisionCheck(input, {
    similarActions,
    relevantSkills,
    pastFailures,
  });
  const record = await createDecisionCheck(input, report);
  return Response.json({ id: record.id, report });
}
