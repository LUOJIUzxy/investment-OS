import { prisma } from "./prisma";

export function getProfile() {
  return prisma.userProfile.upsert({
    where: { id: "singleton" },
    update: {},
    create: { id: "singleton" },
  });
}

export function updateProfile(data: {
  displayName?: string;
  methodologyNotes?: string;
  riskTolerance?: string;
}) {
  return prisma.userProfile.upsert({
    where: { id: "singleton" },
    update: data,
    create: { id: "singleton", ...data },
  });
}
