import { NullEmbeddingProvider } from "./null";
export type { EmbeddingProvider } from "./provider";

export function getEmbeddingProvider() {
  // Task 3 updates the default branch to TransformersEmbeddingProvider.
  if (process.env.EMBEDDING_PROVIDER === "none") {
    return new NullEmbeddingProvider();
  }
  return new NullEmbeddingProvider(); // replaced in Task 3
}
