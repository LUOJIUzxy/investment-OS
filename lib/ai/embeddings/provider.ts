export interface EmbeddingProvider {
  embed(text: string): Promise<Float32Array | null>;
  readonly model: string;
  readonly dims: number;
}
