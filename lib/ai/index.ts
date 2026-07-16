import { FallbackProvider } from "./fallback";
import { AnthropicProvider } from "./anthropic";
import { OpenAIProvider } from "./openai";
import { getAIConfig, providerForModel } from "./config";
import type { AIProvider } from "./provider";

export async function getProvider(): Promise<AIProvider> {
  const config = await getAIConfig();
  const provider = providerForModel(config.selectedModel);
  if (provider === "openai" && config.openaiApiKey) {
    return new OpenAIProvider(config.selectedModel, config.openaiApiKey);
  }
  if (provider === "anthropic" && config.anthropicApiKey) {
    return new AnthropicProvider(config.selectedModel, config.anthropicApiKey);
  }
  return new FallbackProvider();
}

export type { AIProvider } from "./provider";
