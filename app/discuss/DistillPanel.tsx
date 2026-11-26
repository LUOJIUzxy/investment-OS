"use client";

import { useState } from "react";
import Link from "next/link";
import { postJSON } from "@/lib/client";
import { Card } from "@/app/components/Card";
import { MARKETS, STRATEGY_TYPES } from "@/lib/types";

/** Whether the quote given as evidence was found in the conversation. */
interface Verification {
  verified: boolean;
  note: string;
}
interface InsightDraft {
  title: string;
  content: string;
  confidence?: number;
  evidence?: string;
  verification?: Verification;
}
interface SkillCandidate {
  name: string;
  market?: string;
  strategyType?: string;
  scenario?: string;
  executionRule?: string;
}

const validMarket = (v?: string) =>
  v && (MARKETS as readonly string[]).includes(v) ? v : "OTHER";
const validStrategy = (v?: string) =>
  v && (STRATEGY_TYPES as readonly string[]).includes(v) ? v : "OTHER";
interface JournalDraft {
  title: string;
  marketView?: string;
}
interface PatternDraft {
  key: string;
  name: string;
  description: string;
  severity: string;
}
interface ActionDraft {
  assetName?: string;
  market?: string;
  actionType?: string;
  strategyType?: string;
}
interface ReviewDraft {
  actionId?: string;
  lesson?: string;
}
interface LinkSuggestion {
  sourceType: string;
  sourceId: string;
  targetType: string;
  targetId: string;
  reason: string;
  relationType?: string;
  confidenceScore?: number;
}
interface UpdateSuggestion {
  targetType: string;
  targetId: string;
  updateType: string;
  proposedChange: string;
  reason: string;
  targetTitle?: string;
  confidenceScore?: number;
  evidence?: string;
  verification?: Verification;
}
interface DistillResult {
  conversationSummary: string;
  insights: InsightDraft[];
  skills: SkillCandidate[];
  journals: JournalDraft[];
  mistakePatterns: PatternDraft[];
  actions: ActionDraft[];
  reviews: ReviewDraft[];
  suggestedLinks: LinkSuggestion[];
  updatesToExistingKnowledge: UpdateSuggestion[];
  truncated?: boolean;
}

/** Map a knowledge targetType to its detail route base, when one exists. */
function hrefFor(targetType: string, id: string): string | null {
  const t = targetType.toUpperCase();
  if (t.includes("INSIGHT")) return `/insights/${id}`;
  if (t.includes("SKILL")) return `/skills/${id}`;
  if (t.includes("ACTION")) return `/actions/${id}`;
  return null;
}

export default function DistillPanel({
  conversationId,
}: {
  conversationId: string;
}) {
  const [result, setResult] = useState<DistillResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<Record<string, boolean>>({});

  async function distill() {
    setLoading(true);
    setError("");
    setResult(null);
    setDone({});
    try {
      setResult(
        await postJSON<DistillResult>("/api/distill", { conversationId }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Distillation failed");
    } finally {
      setLoading(false);
    }
  }

  function mark(id: string) {
    setDone((d) => ({ ...d, [id]: true }));
  }

  const isEmpty =
    result !== null &&
    result.insights.length === 0 &&
    result.skills.length === 0 &&
    result.journals.length === 0 &&
    result.mistakePatterns.length === 0 &&
    result.actions.length === 0 &&
    result.reviews.length === 0;

  return (
    <div style={{ marginTop: "0.5rem" }}>
      <button
        onClick={distill}
        disabled={loading}
        style={{
          padding: "0.4rem 0.9rem",
          background: "var(--accent)",
          color: "#fff",
          border: "none",
          borderRadius: 6,
          cursor: "pointer",
        }}
      >
        {loading ? "Distilling…" : "Distill Knowledge"}
      </button>

      {error && (
        <p role="alert" style={{ color: "var(--red)", fontSize: "0.85rem" }}>
          {error}
        </p>
      )}

      {result && (
        <div data-testid="distill-result" style={{ marginTop: "0.75rem" }}>
          <Card title="Conversation summary">
            <p style={{ whiteSpace: "pre-wrap" }}>
              {result.conversationSummary}
            </p>
            {result.truncated && (
              <p style={{ color: "var(--muted)", fontSize: "0.75rem" }}>
                Older messages were not included (window limit).
              </p>
            )}
          </Card>

          {isEmpty && (
            <p style={{ color: "var(--muted)" }}>
              Nothing substantial to distill yet — keep the conversation going.
            </p>
          )}

          {result.insights.map((ins, idx) => (
            <InsightCandidate
              key={`i${idx}`}
              draft={ins}
              done={done[`i${idx}`]}
              conversationId={conversationId}
              onAccepted={() => mark(`i${idx}`)}
            />
          ))}

          {result.skills.map((s, idx) => (
            <Candidate
              key={`s${idx}`}
              title={`Skill: ${s.name}`}
              done={done[`s${idx}`]}
              detail={s.executionRule || s.scenario}
              onAccept={async () => {
                await postJSON("/api/skills", {
                  name: s.name,
                  market: validMarket(s.market),
                  strategyType: validStrategy(s.strategyType),
                  scenario: s.scenario,
                  executionRule: s.executionRule,
                  relatedCaseIds: [],
                });
                mark(`s${idx}`);
              }}
            />
          ))}

          {result.journals.map((j, idx) => (
            <Candidate
              key={`j${idx}`}
              title={`Journal: ${j.title}`}
              done={done[`j${idx}`]}
              detail={j.marketView}
              onAccept={async () => {
                await postJSON("/api/journal", {
                  title: j.title,
                  date: new Date().toISOString(),
                  marketView: j.marketView,
                });
                mark(`j${idx}`);
              }}
            />
          ))}

          {result.mistakePatterns.map((p, idx) => (
            <Card
              key={`p${idx}`}
              title={`Mistake pattern: ${p.name} (${p.severity})`}
            >
              <p style={{ fontSize: "0.85rem" }}>{p.description}</p>
              <p style={{ color: "var(--muted)", fontSize: "0.75rem" }}>
                Recorded automatically as you review losing trades.
              </p>
            </Card>
          ))}

          {result.actions.map((a, idx) => {
            const params = new URLSearchParams({ conversationId });
            if (a.assetName) params.set("assetName", a.assetName);
            if (a.market) params.set("market", a.market);
            if (a.actionType) params.set("actionType", a.actionType);
            if (a.strategyType) params.set("strategyType", a.strategyType);
            return (
              <Card key={`a${idx}`} title="Trade to record">
                <p style={{ fontSize: "0.85rem" }}>
                  {[a.assetName, a.actionType, a.market]
                    .filter(Boolean)
                    .join(" · ") || "An action you mentioned"}
                </p>
                <Link
                  href={`/actions/new?${params.toString()}`}
                  style={{ color: "var(--accent)" }}
                >
                  Open prefilled record form →
                </Link>
              </Card>
            );
          })}

          {result.reviews.map((r, idx) => (
            <Card key={`r${idx}`} title="Review to record">
              {r.actionId ? (
                <Link
                  href={`/reviews/${r.actionId}?conversationId=${conversationId}`}
                  style={{ color: "var(--accent)" }}
                >
                  Open prefilled review form →
                </Link>
              ) : (
                <p style={{ color: "var(--muted)", fontSize: "0.8rem" }}>
                  Reflects a past action — open that action to review it.
                </p>
              )}
            </Card>
          ))}

          {(result.suggestedLinks.length > 0 ||
            result.updatesToExistingKnowledge.length > 0) && (
            <Card title="Suggested links & updates">
              {result.suggestedLinks.map((l, idx) => {
                const href = hrefFor(l.targetType, l.targetId);
                return (
                  <p key={`l${idx}`} style={{ fontSize: "0.8rem" }}>
                    {l.reason}{" "}
                    {href && (
                      <Link href={href} style={{ color: "var(--accent)" }}>
                        view target →
                      </Link>
                    )}{" "}
                    <button
                      type="button"
                      onClick={async () => {
                        await postJSON("/api/knowledge-links", {
                          sourceType: l.sourceType,
                          sourceId: l.sourceId,
                          targetType: l.targetType,
                          targetId: l.targetId,
                          relationType: l.relationType ?? "RELATED_TO",
                          reason: l.reason,
                          confidenceScore: l.confidenceScore,
                        });
                      }}
                    >
                      Save link
                    </button>
                  </p>
                );
              })}
              {result.updatesToExistingKnowledge.map((u, idx) => (
                <UpdateProposal
                  key={`u${idx}`}
                  u={u}
                  conversationId={conversationId}
                  done={done[`u${idx}`]}
                  onDone={() => mark(`u${idx}`)}
                />
              ))}
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * The grounding line under a candidate: the investor quote it rests on when
 * the server found that quote in the conversation, otherwise why it cannot be
 * saved. A candidate with no verification at all counts as unverified.
 */
function VerificationNote({
  evidence,
  verification,
}: {
  evidence?: string;
  verification?: Verification;
}) {
  if (verification?.verified) {
    return (
      <p style={{ fontSize: "0.75rem", color: "var(--muted)", margin: "4px 0" }}>
        Supported by what you said: “{evidence}”
      </p>
    );
  }
  return (
    <p style={{ fontSize: "0.75rem", color: "var(--yellow)", margin: "4px 0" }}>
      Can’t be saved — not verified.{" "}
      {verification?.note ?? "It was not checked against the conversation."}
    </p>
  );
}

function UpdateProposal({
  u,
  conversationId,
  done,
  onDone,
}: {
  u: UpdateSuggestion;
  conversationId: string;
  done?: boolean;
  onDone: () => void;
}) {
  const [change, setChange] = useState(u.proposedChange);
  const [dismissed, setDismissed] = useState(false);
  const [error, setError] = useState("");
  const [applying, setApplying] = useState(false);
  const href = hrefFor(u.targetType, u.targetId);
  if (dismissed || done)
    return (
      <p style={{ fontSize: "0.8rem", color: "var(--muted)" }}>
        {done
          ? `Applied ${u.updateType} to ${u.targetTitle ?? u.targetType}`
          : "Rejected"}
      </p>
    );
  return (
    <div
      style={{
        fontSize: "0.8rem",
        margin: "6px 0",
        borderTop: "1px solid var(--panel)",
        paddingTop: 6,
      }}
    >
      <div style={{ color: "var(--muted)" }}>
        {u.updateType} → {u.targetTitle ?? u.targetType}
        {typeof u.confidenceScore === "number"
          ? ` · ${u.confidenceScore}%`
          : ""}
        {href && (
          <>
            {" "}
            <Link href={href} style={{ color: "var(--accent)" }}>
              view target →
            </Link>
          </>
        )}
      </div>
      <textarea
        aria-label="Proposed change"
        value={change}
        onChange={(e) => setChange(e.target.value)}
        rows={2}
        style={{
          width: "100%",
          marginTop: 4,
          background: "var(--bg)",
          color: "var(--text)",
          border: "1px solid var(--panel)",
          borderRadius: 6,
          padding: "0.3rem",
        }}
      />
      <VerificationNote evidence={u.evidence} verification={u.verification} />
      {error && (
        <p role="alert" style={{ color: "var(--red)" }}>
          {error}
        </p>
      )}
      <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
        <button
          type="button"
          disabled={applying || !u.verification?.verified}
          onClick={async () => {
            setError("");
            setApplying(true);
            try {
              await postJSON("/api/knowledge-updates", {
                targetType: u.targetType,
                targetId: u.targetId,
                updateType: u.updateType,
                proposedChange: change,
                reason: u.reason,
                confidenceScore: u.confidenceScore,
                conversationId,
                evidence: u.evidence, // re-verified by the route before writing
              });
              onDone();
            } catch (e) {
              setError(e instanceof Error ? e.message : "Apply failed");
              setApplying(false);
            }
          }}
        >
          Apply update
        </button>
        <button type="button" onClick={() => setDismissed(true)}>
          Reject
        </button>
      </div>
    </div>
  );
}

function InsightCandidate({
  draft,
  done,
  conversationId,
  onAccepted,
}: {
  draft: InsightDraft;
  done?: boolean;
  conversationId: string;
  onAccepted: () => void;
}) {
  const [title, setTitle] = useState(draft.title);
  const [content, setContent] = useState(draft.content);
  const [discarded, setDiscarded] = useState(false);
  const [error, setError] = useState("");

  if (discarded || done)
    return (
      <Card>
        <span style={{ color: "var(--muted)", fontSize: "0.8rem" }}>
          {done ? `Saved insight: ${title}` : "Discarded"}
        </span>
      </Card>
    );

  async function accept() {
    setError("");
    try {
      await postJSON("/api/insights", {
        title,
        content,
        source: "CONVERSATION",
        conversationId, // route creates CONVERSATION→INSIGHT edge (AD-22)
        evidence: draft.evidence, // re-verified by the route before saving
      });
      onAccepted();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    }
  }

  return (
    <Card title="Insight candidate">
      <input
        aria-label="Insight title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        style={{
          width: "100%",
          background: "var(--bg)",
          color: "var(--text)",
          border: "1px solid var(--panel)",
          borderRadius: 6,
          padding: "0.35rem",
        }}
      />
      <textarea
        aria-label="Insight content"
        value={content}
        onChange={(e) => setContent(e.target.value)}
        rows={3}
        style={{
          width: "100%",
          marginTop: 6,
          background: "var(--bg)",
          color: "var(--text)",
          border: "1px solid var(--panel)",
          borderRadius: 6,
          padding: "0.35rem",
        }}
      />
      <VerificationNote
        evidence={draft.evidence}
        verification={draft.verification}
      />
      {error && (
        <p role="alert" style={{ color: "var(--red)", fontSize: "0.8rem" }}>
          {error}
        </p>
      )}
      <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
        <button
          onClick={accept}
          disabled={!draft.verification?.verified}
          style={{
            padding: "0.3rem 0.8rem",
            background: "var(--green)",
            color: "#fff",
            border: "none",
            borderRadius: 6,
            cursor: draft.verification?.verified ? "pointer" : "not-allowed",
            opacity: draft.verification?.verified ? 1 : 0.5,
          }}
        >
          Accept
        </button>
        <button
          onClick={() => setDiscarded(true)}
          style={{
            padding: "0.3rem 0.8rem",
            background: "var(--panel)",
            color: "var(--text)",
            border: "none",
            borderRadius: 6,
            cursor: "pointer",
          }}
        >
          Discard
        </button>
      </div>
    </Card>
  );
}

function Candidate({
  title,
  detail,
  done,
  onAccept,
}: {
  title: string;
  detail?: string;
  done?: boolean;
  onAccept: () => Promise<void> | void;
}) {
  const [discarded, setDiscarded] = useState(false);
  const [error, setError] = useState("");
  if (discarded || done)
    return (
      <Card>
        <span style={{ color: "var(--muted)", fontSize: "0.8rem" }}>
          {done ? `Saved: ${title}` : "Discarded"}
        </span>
      </Card>
    );
  return (
    <Card title={title}>
      {detail && <p style={{ fontSize: "0.85rem" }}>{detail}</p>}
      {error && (
        <p role="alert" style={{ color: "var(--red)", fontSize: "0.8rem" }}>
          {error}
        </p>
      )}
      <div style={{ display: "flex", gap: 8 }}>
        <button
          onClick={async () => {
            try {
              await onAccept();
            } catch (e) {
              setError(e instanceof Error ? e.message : "Save failed");
            }
          }}
          style={{
            padding: "0.3rem 0.8rem",
            background: "var(--green)",
            color: "#fff",
            border: "none",
            borderRadius: 6,
            cursor: "pointer",
          }}
        >
          Accept
        </button>
        <button
          onClick={() => setDiscarded(true)}
          style={{
            padding: "0.3rem 0.8rem",
            background: "var(--panel)",
            color: "var(--text)",
            border: "none",
            borderRadius: 6,
            cursor: "pointer",
          }}
        >
          Discard
        </button>
      </div>
    </Card>
  );
}
