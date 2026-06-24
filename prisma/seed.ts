import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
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
      market: "US",
    },
  });

  await prisma.investmentAction.create({
    data: {
      assetId: asset.id,
      market: "US",
      actionType: "BUY",
      strategyType: "GROWTH",
      time: new Date("2025-01-15T09:30:00Z"),
      entryPrice: 230.5,
      targetPrice: 260.0,
      positionSize: "5%",
      reason: "Strong earnings momentum and AI integration roadmap.",
      confidence: 75,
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
