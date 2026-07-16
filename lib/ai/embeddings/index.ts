import { NullEmbeddingProvider } from "./null";
import { TransformersEmbeddingProvider } from "./transformers";
export type { EmbeddingProvider } from "./provider";

export function getEmbeddingProvider() {
  if (process.env.EMBEDDING_PROVIDER === "none") {
    return new NullEmbeddingProvider();
  }
  return new TransformersEmbeddingProvider();
}
