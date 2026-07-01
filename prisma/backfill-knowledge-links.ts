// One-time backfill of pre-existing rows into KnowledgeLink (AD-17). New writes
// dual-write their edges at write time, so this is only for rows that predate
// dual-write / for a re-sync.
//
// CAVEAT — mapping change: edges written under an OLD field→edge mapping (e.g.
// the conversation edge before it moved to CONVERSATION PRODUCED INSIGHT) have a
// different unique key and are NOT overwritten — re-running backfill leaves both,
// so a neighbor renders twice. Clear the table first before re-running after a
// mapping change:  npx prisma db execute --stdin <<< "DELETE FROM KnowledgeLink;"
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
