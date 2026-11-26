import { FallbackProvider } from "./fallback";
import { AnthropicProvider } from "./anthropic";
import { OpenAIProvider } from "./openai";
import { getAIConfig, providerForModel } from "./config";
import type { AIProvider } from "./provider";
import { traced, tracingEnabled } from "./tracing";

/**
 * With tracing on, each provider method (completeRecord, reviewAction, the
 * distill calls and so on) becomes a run named after the method, with its
 * model call nested underneath. With tracing off this is the provider itself.
 */
function withTracing(provider: AIProvider): AIProvider {
  if (!tracingEnabled()) return provider;
  return new Proxy(provider, {
    get(target, prop, receiver) {
      const value: unknown = Reflect.get(target, prop, receiver);
      if (typeof value !== "function" || typeof prop !== "string") return value;
      return traced(prop, "chain", (...args: unknown[]) =>
        Promise.resolve(value.apply(target, args)),
      );
    },
  });
}

export async function getProvider(): Promise<AIProvider> {
  const config = await getAIConfig();
  const provider = providerForModel(config.selectedModel);
  if (provider === "openai" && config.openaiApiKey) {
    return withTracing(
      new OpenAIProvider(config.selectedModel, config.openaiApiKey),
    );
  }
  if (provider === "anthropic" && config.anthropicApiKey) {
    return withTracing(
      new AnthropicProvider(config.selectedModel, config.anthropicApiKey),
    );
  }
  return new FallbackProvider();
}

export type { AIProvider } from "./provider";
