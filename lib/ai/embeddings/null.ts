import type { EmbeddingProvider } from "./provider";

export class NullEmbeddingProvider implements EmbeddingProvider {
  readonly model = "null";
  readonly dims = 0;

  async embed(_text: string): Promise<Float32Array | null> {
    return null;
  }
}
