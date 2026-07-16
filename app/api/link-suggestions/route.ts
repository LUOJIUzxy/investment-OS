import { prisma } from "@/lib/storage/prisma";
import { suggestLinksForNode } from "@/lib/embeddings/suggestLinks";

async function hydrateLabelForNode(
  nodeType: string,
  nodeId: string,
): Promise<string | null> {
  if (nodeType === "INSIGHT") {
    const r = await prisma.investmentInsight.findUnique({
      where: { id: nodeId },
      select: { title: true },
    });
    return r?.title ?? null;
  }
  if (nodeType === "PRINCIPLE") {
    const r = await prisma.investmentPrinciple.findUnique({
      where: { id: nodeId },
      select: { title: true },
    });
    return r?.title ?? null;
  }
  if (nodeType === "SKILL") {
    const r = await prisma.investmentSkill.findUnique({
      where: { id: nodeId },
      select: { name: true },
    });
    return r?.name ?? null;
  }
  if (nodeType === "MISTAKE_PATTERN") {
    const r = await prisma.mistakePattern.findUnique({
      where: { id: nodeId },
      select: { name: true },
    });
    return r?.name ?? null;
  }
  return null;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const type = searchParams.get("type");
  const id = searchParams.get("id");
  if (!type || !id) {
    return Response.json(
      { error: "type and id are required" },
      { status: 400 },
    );
  }
  const suggestions = await suggestLinksForNode(type, id);
  const hydrated = await Promise.all(
    suggestions.map(async (s) => ({
      ...s,
      label: (await hydrateLabelForNode(s.nodeType, s.nodeId)) ?? s.nodeId,
    })),
  );
  return Response.json(hydrated);
}
