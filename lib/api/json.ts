/**
 * lib/api/json.ts — shared request-body parsing helper for route handlers.
 *
 * Guards against malformed JSON so a bad body yields a 400 (via the caller)
 * rather than an unhandled throw → 500.
 */
export async function readJsonBody(
  req: Request,
): Promise<{ ok: true; data: unknown } | { ok: false }> {
  try {
    const data = await req.json();
    return { ok: true, data };
  } catch {
    return { ok: false };
  }
}
