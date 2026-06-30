import { backfillKnowledgeLinks } from "@/lib/storage/knowledgeLinks";
import { prisma } from "@/lib/storage/prisma";

backfillKnowledgeLinks()
  .then((n) =>
    console.log(`Backfill complete: ${n} KnowledgeLink edge(s) created.`),
  )
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
