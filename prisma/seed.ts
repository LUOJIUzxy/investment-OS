import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  // Principle seed — independent idempotency so it lands on a fresh OR already-seeded dev DB.
  const principleCount = await prisma.investmentPrinciple.count();
  if (principleCount === 0) {
    await prisma.investmentPrinciple.create({
      data: {
        title: "Protect the Compounding Process",
        content:
          "Long-term wealth depends on the continuity of a disciplined process. One speculative, gambling-like decision can interrupt compounding and reset the game. Before any decision that feels speculative, ask whether it preserves or interrupts the compounding process.",
        status: "CONFIRMED",
        confidenceScore: 80,
        confidenceReason:
          "Recurring across reflections; the user's central guardrail.",
      },
    });
    console.log(
      "Seed: InvestmentPrinciple 'Protect the Compounding Process' created.",
    );
  }

  // Idempotent: skip if any action already exists
  const count = await prisma.investmentAction.count();
  if (count > 0) {
    console.log("Seed skipped: data already exists.");
    return;
  }

  const asset = await prisma.asset.create({
    data: {
      name: "Apple Inc.",
      ticker: "AAPL",
      market: "US_STOCKS",
    },
  });

  await prisma.investmentAction.create({
    data: {
      assetId: asset.id,
      market: "US_STOCKS",
      actionType: "BUY",
      strategyType: "LONG_TERM_VALUE",
      time: new Date("2025-01-15T09:30:00Z"),
      entryPrice: 230.5,
      targetPrice: 260.0,
      positionSize: "5%",
      reason: "Strong earnings momentum and AI integration roadmap.",
      confidence: 4,
    },
  });

  console.log("Seed complete: demo Asset + Action created.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
