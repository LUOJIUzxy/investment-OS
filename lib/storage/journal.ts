import { prisma } from "./prisma";
import type { JournalInputT } from "@/lib/types";

const include = { tags: true } as const;

function tagConnect(tags?: string[]) {
  return (tags ?? []).map((name) => ({ where: { name }, create: { name } }));
}

export async function createJournal(input: JournalInputT) {
  const { tags, date, ...rest } = input;
  return prisma.investmentJournal.create({
    data: {
      ...rest,
      date: new Date(date),
      tags: { connectOrCreate: tagConnect(tags) },
    },
    include,
  });
}

export function getJournal(id: string) {
  return prisma.investmentJournal.findUnique({ where: { id }, include });
}

export function listJournals() {
  return prisma.investmentJournal.findMany({
    include,
    orderBy: { date: "desc" },
  });
}

export function updateJournal(id: string, data: Record<string, unknown>) {
  return prisma.investmentJournal.update({ where: { id }, data, include });
}
