import { FallbackProvider } from "./fallback";
import { AnthropicProvider } from "./anthropic";
import type { AIProvider } from "./provider";

export function getProvider(): AIProvider {
  return process.env.ANTHROPIC_API_KEY
    ? new AnthropicProvider()
    : new FallbackProvider();
}

export type { AIProvider } from "./provider";
