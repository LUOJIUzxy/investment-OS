import { prisma } from "@/lib/storage/prisma";

export interface AIConfig {
  anthropicApiKey: string | null;
  openaiApiKey: string | null;
  selectedModel: string;
}

export interface ModelOption {
  id: string;
  label: string;
  provider: "anthropic" | "openai";
}

export const MODEL_CATALOG: ModelOption[] = [
  { id: "claude-opus-4-8", label: "Claude Opus 4.8", provider: "anthropic" },
  {
    id: "claude-sonnet-4-6",
    label: "Claude Sonnet 4.6",
    provider: "anthropic",
  },
  {
    id: "claude-haiku-4-5-20251001",
    label: "Claude Haiku 4.5",
    provider: "anthropic",
  },
  { id: "gpt-4o", label: "GPT-4o", provider: "openai" },
  { id: "gpt-4o-mini", label: "GPT-4o mini", provider: "openai" },
  { id: "o3", label: "o3", provider: "openai" },
  { id: "o4-mini", label: "o4-mini", provider: "openai" },
  { id: "gpt-5.5", label: "GPT-5.5", provider: "openai" },
  { id: "gpt-5.6", label: "GPT-5.6", provider: "openai" },
];

export function providerForModel(model: string): "anthropic" | "openai" {
  const found = MODEL_CATALOG.find((m) => m.id === model);
  if (found) return found.provider;
  if (
    model.startsWith("gpt-") ||
    model.startsWith("o1") ||
    model.startsWith("o3") ||
    model.startsWith("o4")
  )
    return "openai";
  return "anthropic";
}

/**
 * Returns the effective AI config: DB row first, env vars as fallback.
 * DB takes priority so that UI-configured keys override env vars.
 */
export async function getAIConfig(): Promise<AIConfig> {
  const row = await prisma.aiConfig.findUnique({ where: { id: "singleton" } });
  return {
    anthropicApiKey:
      row?.anthropicApiKey ?? process.env.ANTHROPIC_API_KEY ?? null,
    openaiApiKey: row?.openaiApiKey ?? process.env.OPENAI_API_KEY ?? null,
    selectedModel:
      row?.selectedModel ?? process.env.AI_MODEL ?? "claude-opus-4-8",
  };
}

export async function setAIConfig(
  patch: Partial<
    Pick<AIConfig, "anthropicApiKey" | "openaiApiKey" | "selectedModel">
  >,
): Promise<void> {
  await prisma.aiConfig.upsert({
    where: { id: "singleton" },
    create: { id: "singleton", ...patch },
    update: patch,
  });
}
