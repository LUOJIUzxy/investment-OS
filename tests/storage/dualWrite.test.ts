/**
 * AD-22: The array-driven dual-write (AD-17) is retired. Relations are now
 * created exclusively via createLink by the routes after the entity exists.
 * The route-level edge creation is tested in tests/api/createLinkage.test.ts.
 *
 * This file retains the illegal-edge-rejection test (createLink allow-list)
 * which remains valid.
 */
import { describe, it, expect, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createLink } from "@/lib/storage/knowledgeLinks";

afterAll(async () => {
  await prisma.$disconnect();
});

describe("illegal edge rejection still enforced through createLink", () => {
  it("createLink rejects an illegal (source, relation, target) triple", async () => {
    // Confirms that the allow-list is not weakened by the AD-22 changes.
    await expect(
      createLink({
        sourceType: "CONVERSATION",
        sourceId: "c1",
        targetType: "SKILL",
        targetId: "s1",
        relationType: "IMPLEMENTS", // not a legal triple
      }),
    ).rejects.toThrow(/not a legal/i);
  });
});
