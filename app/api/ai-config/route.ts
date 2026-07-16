import { getAIConfig, setAIConfig, MODEL_CATALOG } from "@/lib/ai/config";
import { readJsonBody } from "@/lib/api/json";

export async function GET() {
  const config = await getAIConfig();
  return Response.json({
    selectedModel: config.selectedModel,
    anthropicApiKey: config.anthropicApiKey,
    openaiApiKey: config.openaiApiKey,
    models: MODEL_CATALOG,
  });
}

export async function PATCH(req: Request) {
  const body = await readJsonBody(req);
  if (!body.ok)
    return Response.json({ error: "Invalid JSON" }, { status: 400 });

  const raw = body.data as Record<string, unknown>;
  const patch: Partial<{
    anthropicApiKey: string | null;
    openaiApiKey: string | null;
    selectedModel: string;
  }> = {};

  if (typeof raw.selectedModel === "string")
    patch.selectedModel = raw.selectedModel;
  if ("anthropicApiKey" in raw) {
    patch.anthropicApiKey =
      typeof raw.anthropicApiKey === "string" && raw.anthropicApiKey
        ? raw.anthropicApiKey
        : null;
  }
  if ("openaiApiKey" in raw) {
    patch.openaiApiKey =
      typeof raw.openaiApiKey === "string" && raw.openaiApiKey
        ? raw.openaiApiKey
        : null;
  }

  await setAIConfig(patch);
  return Response.json({ ok: true });
}
