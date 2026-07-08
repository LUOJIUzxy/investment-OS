import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";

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
