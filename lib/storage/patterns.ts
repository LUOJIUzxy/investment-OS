import { prisma } from "./prisma";

export function getMistakePattern(id: string) {
  return prisma.mistakePattern.findUnique({ where: { id } });
}

export function updateMistakePattern(
  id: string,
  data: {
    confidenceScore?: number;
    deprecatedAt?: Date;
    deprecatedReason?: string;
  },
) {
  return prisma.mistakePattern.update({ where: { id }, data });
}
