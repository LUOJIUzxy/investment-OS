/**
 * GET /api/export?mode=single|vault&type=all|action|review|skill|journal|pattern
 *
 * mode=single (default) → text/markdown, attachment "investment-os.md"
 * mode=vault            → application/zip, attachment "investment-os-vault.zip"
 *
 * The `type` param scopes single-doc output; vault always exports everything.
 */

import {
  buildSingleDocument,
  buildVaultZip,
  type ExportType,
} from "@/lib/export/markdown";

const VALID_TYPES = new Set([
  "all",
  "action",
  "review",
  "skill",
  "journal",
  "pattern",
]);

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get("mode") ?? "single";
  const typeParam = searchParams.get("type") ?? "all";

  if (!VALID_TYPES.has(typeParam)) {
    return Response.json(
      {
        error: `Invalid type: ${typeParam}. Must be one of: ${[...VALID_TYPES].join(", ")}`,
      },
      { status: 400 },
    );
  }

  if (mode === "vault") {
    // Vault mode intentionally ignores `type` — it always exports the full vault.
    try {
      const bytes = await buildVaultZip();
      return new Response(Buffer.from(bytes), {
        headers: {
          "Content-Type": "application/zip",
          "Content-Disposition":
            'attachment; filename="investment-os-vault.zip"',
        },
      });
    } catch (err) {
      console.error("[export] buildVaultZip failed:", err);
      return Response.json({ error: "Export failed" }, { status: 500 });
    }
  }

  // Default: single document
  try {
    const scopedType =
      typeParam === "all" ? undefined : (typeParam as ExportType);
    const md = await buildSingleDocument(scopedType);
    return new Response(md, {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": 'attachment; filename="investment-os.md"',
      },
    });
  } catch (err) {
    console.error("[export] buildSingleDocument failed:", err);
    return Response.json({ error: "Export failed" }, { status: 500 });
  }
}
