/**
 * lib/ai/verifyProposal.ts — the check a distilled proposal must pass before it
 * may be written to the knowledge base.
 *
 * A model can produce a plausible insight the investor never expressed. Each
 * insight and update proposal therefore carries `evidence`: a quote from the
 * investor that supports it. This verifier does not ask a model whether the
 * quote is real — it looks it up in the stored conversation. It runs twice:
 * when proposals are shown (so the reviewer sees which are grounded) and again
 * in the write routes (so an unverified proposal cannot be saved by any client).
 */
export interface Verification {
  verified: boolean;
  /** One sentence for the reviewer: why it passed or failed. */
  note: string;
}

/** Quotes shorter than this match too easily to count as support. */
const MIN_QUOTE_LENGTH = 15;

/** Case, spacing and quote style are not differences worth failing on. */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

export function verifyEvidence(
  evidence: string | undefined | null,
  messages: { role: string; content: string }[],
): Verification {
  // Models often wrap the quote in quotation marks or trail an ellipsis.
  const quote = normalize(evidence ?? "").replace(/^["'… ]+|["'… ]+$/g, "");
  if (!quote) {
    return { verified: false, note: "No supporting quote was given." };
  }
  if (quote.length < MIN_QUOTE_LENGTH) {
    return {
      verified: false,
      note: "The supporting quote is too short to check.",
    };
  }
  const saidBy = (role: string) =>
    messages.some((m) => m.role === role && normalize(m.content).includes(quote));
  if (saidBy("USER")) {
    return { verified: true, note: "Quote found in what the investor said." };
  }
  if (saidBy("ASSISTANT")) {
    return {
      verified: false,
      note: "The quote is the coach's words, not the investor's.",
    };
  }
  return {
    verified: false,
    note: "The quote does not appear in the conversation.",
  };
}

/** The text stored on a provenance edge: the stated reason plus the checked quote. */
export function reasonWithEvidence(
  reason: string | undefined,
  evidence: string,
): string {
  return [reason, `Evidence: "${evidence.trim()}"`].filter(Boolean).join(" ");
}
