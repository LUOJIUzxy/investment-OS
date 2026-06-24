import { describe, it, expect, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
describe("prisma", () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });
  it("connects and counts assets", async () => {
    const n = await prisma.asset.count();
    expect(typeof n).toBe("number");
  });
});
