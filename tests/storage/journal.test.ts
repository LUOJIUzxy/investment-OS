import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import {
  createJournal,
  getJournal,
  listJournals,
  updateJournal,
} from "@/lib/storage/journal";

beforeEach(async () => {
  await prisma.investmentJournal.deleteMany();
  await prisma.tag.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

it("creates a journal with tags", async () => {
  const j = await createJournal({
    title: "Week 26",
    date: new Date().toISOString(),
    marketView: "AI stretched",
    tags: ["macro", "ai"],
  } as any);
  const got = await getJournal(j.id);
  expect(got?.title).toBe("Week 26");
  expect(got?.tags.map((t: any) => t.name).sort()).toEqual(["ai", "macro"]);
});

it("lists journals newest first", async () => {
  await createJournal({
    title: "Older",
    date: "2026-01-01T00:00:00.000Z",
  } as any);
  await createJournal({
    title: "Newer",
    date: "2026-06-01T00:00:00.000Z",
  } as any);
  const list = await listJournals();
  expect(list[0].title).toBe("Newer");
});

it("updates a journal", async () => {
  const j = await createJournal({
    title: "Draft",
    date: new Date().toISOString(),
  } as any);
  const u = await updateJournal(j.id, { lessonsThisWeek: "size down on FOMO" });
  expect(u.lessonsThisWeek).toBe("size down on FOMO");
});
