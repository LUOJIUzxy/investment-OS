import type { EmbeddingProvider } from "./provider";

const MODEL = "Xenova/all-MiniLM-L6-v2";
const DIMS = 384;

// Lazy singleton: the pipeline is loaded once and reused.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let _pipe: Promise<any> | null = null;

async function getPipe() {
  if (!_pipe) {
    const { pipeline } = await import("@huggingface/transformers");
    _pipe = pipeline("feature-extraction", MODEL);
  }
  return _pipe;
}

export class TransformersEmbeddingProvider implements EmbeddingProvider {
  readonly model = MODEL;
  readonly dims = DIMS;

  async embed(text: string): Promise<Float32Array | null> {
    try {
      const pipe = await getPipe();
      const output = await pipe(text, { pooling: "mean", normalize: true });
      const data = output.data;
      return data instanceof Float32Array ? data : new Float32Array(data);
    } catch {
      return null;
    }
  }
}
