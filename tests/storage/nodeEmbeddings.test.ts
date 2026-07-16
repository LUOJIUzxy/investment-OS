import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import {
  upsertEmbedding,
  getEmbedding,
  getAllEmbeddings,
  deleteEmbedding,
  cosineSimilarity,
} from "@/lib/storage/nodeEmbeddings";

beforeEach(async () => {
  await prisma.nodeEmbedding.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("NodeEmbedding table", () => {
  it("exists and accepts a row", async () => {
    const vec = new Float32Array([0.1, 0.2, 0.3]);
    const row = await prisma.nodeEmbedding.create({
      data: {
        nodeType: "INSIGHT",
        nodeId: "test-1",
        vector: Buffer.from(vec.buffer),
        contentHash: "abc123",
        model: "test-model",
        dims: 3,
      },
    });
    expect(row.nodeType).toBe("INSIGHT");
    expect(row.nodeId).toBe("test-1");
    expect(row.contentHash).toBe("abc123");
  });

  it("enforces unique (nodeType, nodeId)", async () => {
    const data = {
      nodeType: "INSIGHT",
      nodeId: "dup-1",
      vector: Buffer.from(new Float32Array([0.1]).buffer),
      contentHash: "hash1",
      model: "m",
      dims: 1,
    };
    await prisma.nodeEmbedding.create({ data });
    await expect(prisma.nodeEmbedding.create({ data })).rejects.toThrow();
  });
});

describe("upsertEmbedding + getEmbedding", () => {
  it("creates a new row and reads back the Float32Array", async () => {
    const vec = new Float32Array([0.5, -0.3, 0.8]);
    await upsertEmbedding("INSIGHT", "i1", vec, "h1", "model-a", 3);
    const result = await getEmbedding("INSIGHT", "i1");
    expect(result).not.toBeNull();
    expect(result!.contentHash).toBe("h1");
    expect(result!.vector.length).toBe(3);
    expect(result!.vector[0]).toBeCloseTo(0.5);
    expect(result!.vector[1]).toBeCloseTo(-0.3);
    expect(result!.vector[2]).toBeCloseTo(0.8);
  });

  it("upserts (overwrites) on same nodeType+nodeId", async () => {
    const vec1 = new Float32Array([0.1]);
    const vec2 = new Float32Array([0.9]);
    await upsertEmbedding("INSIGHT", "upd-1", vec1, "h1", "m", 1);
    await upsertEmbedding("INSIGHT", "upd-1", vec2, "h2", "m", 1);
    const result = await getEmbedding("INSIGHT", "upd-1");
    expect(result!.vector[0]).toBeCloseTo(0.9);
    expect(result!.contentHash).toBe("h2");
  });

  it("getEmbedding returns null when not found", async () => {
    expect(await getEmbedding("INSIGHT", "missing")).toBeNull();
  });
});

describe("getAllEmbeddings", () => {
  it("returns all rows when no filter", async () => {
    await upsertEmbedding("INSIGHT", "a", new Float32Array([1]), "h", "m", 1);
    await upsertEmbedding("PRINCIPLE", "b", new Float32Array([2]), "h", "m", 1);
    const all = await getAllEmbeddings();
    expect(all.length).toBe(2);
  });

  it("filters by nodeTypes when provided", async () => {
    await upsertEmbedding("INSIGHT", "x", new Float32Array([1]), "h", "m", 1);
    await upsertEmbedding("PRINCIPLE", "y", new Float32Array([2]), "h", "m", 1);
    const filtered = await getAllEmbeddings(["PRINCIPLE"]);
    expect(filtered.length).toBe(1);
    expect(filtered[0].nodeType).toBe("PRINCIPLE");
  });
});

describe("deleteEmbedding", () => {
  it("removes the row", async () => {
    await upsertEmbedding("SKILL", "s1", new Float32Array([0.1]), "h", "m", 1);
    await deleteEmbedding("SKILL", "s1");
    expect(await getEmbedding("SKILL", "s1")).toBeNull();
  });

  it("is a no-op when the row does not exist", async () => {
    await expect(deleteEmbedding("SKILL", "ghost")).resolves.not.toThrow();
  });
});

describe("cosineSimilarity", () => {
  it("returns 1 for identical vectors", () => {
    const v = new Float32Array([1, 0, 0]);
    expect(cosineSimilarity(v, v)).toBeCloseTo(1.0);
  });

  it("returns 0 for orthogonal vectors", () => {
    expect(
      cosineSimilarity(new Float32Array([1, 0]), new Float32Array([0, 1])),
    ).toBeCloseTo(0.0);
  });

  it("returns -1 for opposite vectors", () => {
    expect(
      cosineSimilarity(new Float32Array([1, 0]), new Float32Array([-1, 0])),
    ).toBeCloseTo(-1.0);
  });

  it("returns 0 for zero vectors", () => {
    expect(
      cosineSimilarity(new Float32Array([0, 0]), new Float32Array([1, 0])),
    ).toBe(0);
  });
});
