import DiscussClient from "./DiscussClient";

// Read ANTHROPIC_API_KEY at request time, not build time (AD-5 gating must
// reflect the running environment, not a baked-in static prerender).
export const dynamic = "force-dynamic";

/**
 * /discuss — Discuss with Agent (primary entry point). Server component reads
 * the key on the server (AD-5) and hands the client a `chatEnabled` flag so the
 * composer can proactively disable sending + show a notice when no key is set.
 */
export default function DiscussPage() {
  const chatEnabled = Boolean(process.env.ANTHROPIC_API_KEY);
  return <DiscussClient chatEnabled={chatEnabled} />;
}
