import { search } from "@/lib/search";
import type { SearchQuery } from "@/lib/search";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);

  const q = searchParams.get("q") ?? undefined;
  const market = searchParams.get("market") ?? undefined;
  const strategyType = searchParams.get("strategyType") ?? undefined;
  const dateFrom = searchParams.get("dateFrom") ?? undefined;
  const dateTo = searchParams.get("dateTo") ?? undefined;
  const mistakePatternKey = searchParams.get("mistakePatternKey") ?? undefined;

  // Comma-split arrays
  const tagsParam = searchParams.get("tags");
  const tags = tagsParam ? tagsParam.split(",").filter(Boolean) : undefined;

  const typesParam = searchParams.get("types");
  const types = typesParam
    ? (typesParam.split(",").filter(Boolean) as ("action" | "skill")[])
    : undefined;

  // Numeric fields
  const minScore = searchParams.get("minScore")
    ? Number(searchParams.get("minScore"))
    : undefined;
  const maxScore = searchParams.get("maxScore")
    ? Number(searchParams.get("maxScore"))
    : undefined;
  const minConfidence = searchParams.get("minConfidence")
    ? Number(searchParams.get("minConfidence"))
    : undefined;

  // Boolean fields
  const thesisCorrectParam = searchParams.get("thesisCorrect");
  const thesisCorrect =
    thesisCorrectParam === "true"
      ? true
      : thesisCorrectParam === "false"
        ? false
        : undefined;

  const query: SearchQuery = {
    q,
    market,
    strategyType,
    tags,
    dateFrom,
    dateTo,
    minScore,
    maxScore,
    thesisCorrect,
    minConfidence,
    mistakePatternKey,
    types,
  };

  const results = await search(query);
  return Response.json(results);
}
