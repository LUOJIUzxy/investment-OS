"use client";
import React, { Suspense, useEffect, useState } from "react";
import { useRouter, useParams, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Card } from "@/app/components/Card";
import { TextField, TextArea, SelectField } from "@/app/components/Field";
import { getJSON, postJSON } from "@/lib/client";

// ── Types ────────────────────────────────────────────────────────────────────

interface Asset {
  name: string;
  ticker?: string | null;
  market: string;
}

interface ReviewData {
  id: string;
  actionId: string;
  actualOutcome?: string | null;
  priceMovement?: string | null;
  thesisCorrect?: boolean | null;
  whatWentRight?: string | null;
  whatWentWrong?: string | null;
  behavioralMistakes?: string | null;
  externalFactors?: string | null;
  couldBeBetter?: string | null;
  lesson?: string | null;
  score?: number | null;
  shouldBecomeSkill?: boolean | null;
}

interface ActionData {
  id: string;
  market: string;
  actionType: string;
  strategyType: string;
  time: string;
  reason?: string | null;
  expectedOutcome?: string | null;
  asset: Asset | null;
  tags: { id: string; name: string }[];
  review: ReviewData | null;
}

interface AssistResult {
  mismatches: string[];
  insights: string[];
  suggestedLesson: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function thesisToSelect(v: boolean | null | undefined): string {
  if (v === true) return "yes";
  if (v === false) return "no";
  return "unknown";
}

function selectToThesis(v: string): boolean | undefined {
  if (v === "yes") return true;
  if (v === "no") return false;
  return undefined;
}

const thesisOptions = [
  { value: "unknown", label: "— unknown —" },
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
];

const scoreOptions = [
  { value: "", label: "— select —" },
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => ({
    value: String(n),
    label: String(n),
  })),
];

// ── Component ─────────────────────────────────────────────────────────────────

function ReviewForm() {
  const router = useRouter();
  const params = useParams();
  const sp = useSearchParams();
  const actionId = params?.actionId as string;

  // ── Loading state ────────────────────────────────────────────────────────
  const [action, setAction] = useState<ActionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  // ── Review form fields ───────────────────────────────────────────────────
  const [actualOutcome, setActualOutcome] = useState("");
  const [priceMovement, setPriceMovement] = useState("");
  const [thesisCorrect, setThesisCorrect] = useState("unknown");
  const [whatWentRight, setWhatWentRight] = useState("");
  const [whatWentWrong, setWhatWentWrong] = useState("");
  const [behavioralMistakes, setBehavioralMistakes] = useState("");
  const [externalFactors, setExternalFactors] = useState("");
  const [couldBeBetter, setCouldBeBetter] = useState("");
  const [lesson, setLesson] = useState("");
  const [score, setScore] = useState("");
  const [shouldBecomeSkill, setShouldBecomeSkill] = useState(false);

  // ── Submit state ─────────────────────────────────────────────────────────
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  // ── Assist / compare state ───────────────────────────────────────────────
  const [comparing, setComparing] = useState(false);
  const [compareError, setCompareError] = useState("");
  const [assistResult, setAssistResult] = useState<AssistResult | null>(null);

  // ── Load action on mount ─────────────────────────────────────────────────
  useEffect(() => {
    if (!actionId) return;
    getJSON<ActionData>(`/api/actions/${actionId}`)
      .then((data) => {
        setAction(data);
        // Prefill if a review already exists
        const r = data.review;
        if (r) {
          setActualOutcome(r.actualOutcome ?? "");
          setPriceMovement(r.priceMovement ?? "");
          setThesisCorrect(thesisToSelect(r.thesisCorrect));
          setWhatWentRight(r.whatWentRight ?? "");
          setWhatWentWrong(r.whatWentWrong ?? "");
          setBehavioralMistakes(r.behavioralMistakes ?? "");
          setExternalFactors(r.externalFactors ?? "");
          setCouldBeBetter(r.couldBeBetter ?? "");
          setLesson(r.lesson ?? "");
          setScore(r.score != null ? String(r.score) : "");
          setShouldBecomeSkill(r.shouldBecomeSkill ?? false);
        } else {
          // No existing review: prefill from distilled-candidate query params
          // (AD-7). Unknown params are ignored.
          if (sp.get("lesson")) setLesson(sp.get("lesson") as string);
          if (sp.get("whatWentWrong"))
            setWhatWentWrong(sp.get("whatWentWrong") as string);
          if (sp.get("behavioralMistakes"))
            setBehavioralMistakes(sp.get("behavioralMistakes") as string);
        }
      })
      .catch((err: unknown) => {
        setLoadError(
          err instanceof Error ? err.message : "Failed to load action",
        );
      })
      .finally(() => setLoading(false));
  }, [actionId]);

  // ── Current form values as review payload ────────────────────────────────
  function buildReviewPayload() {
    return {
      actionId,
      ...(actualOutcome.trim() ? { actualOutcome: actualOutcome.trim() } : {}),
      ...(priceMovement.trim() ? { priceMovement: priceMovement.trim() } : {}),
      ...(thesisCorrect !== "unknown"
        ? { thesisCorrect: selectToThesis(thesisCorrect) }
        : {}),
      ...(whatWentRight.trim() ? { whatWentRight: whatWentRight.trim() } : {}),
      ...(whatWentWrong.trim() ? { whatWentWrong: whatWentWrong.trim() } : {}),
      ...(behavioralMistakes.trim()
        ? { behavioralMistakes: behavioralMistakes.trim() }
        : {}),
      ...(externalFactors.trim()
        ? { externalFactors: externalFactors.trim() }
        : {}),
      ...(couldBeBetter.trim() ? { couldBeBetter: couldBeBetter.trim() } : {}),
      ...(lesson.trim() ? { lesson: lesson.trim() } : {}),
      ...(score ? { score: parseInt(score, 10) } : {}),
      // Always send the boolean so unchecking on an edit clears a stored `true`.
      shouldBecomeSkill,
    };
  }

  // ── "Compare with original" handler ──────────────────────────────────────
  async function handleCompare() {
    setComparing(true);
    setAssistResult(null);
    setCompareError("");
    try {
      const result = await postJSON<AssistResult>("/api/reviews/assist", {
        action,
        review: buildReviewPayload(),
      });
      setAssistResult(result);
    } catch (err: unknown) {
      setCompareError(
        err instanceof Error ? err.message : "Could not fetch comparison",
      );
    } finally {
      setComparing(false);
    }
  }

  // ── Submit handler ────────────────────────────────────────────────────────
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError("");
    setSubmitting(true);
    try {
      await postJSON("/api/reviews", buildReviewPayload());
      router.push(`/actions/${actionId}`);
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : "Unexpected error");
      setSubmitting(false);
    }
  }

  // ── Render ────────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div
        style={{
          maxWidth: 760,
          margin: "0 auto",
          padding: "2rem 1.5rem",
          color: "var(--muted)",
        }}
      >
        Loading…
      </div>
    );
  }

  if (loadError) {
    return (
      <div
        style={{
          maxWidth: 760,
          margin: "0 auto",
          padding: "2rem 1.5rem",
          color: "var(--red)",
        }}
      >
        {loadError}
      </div>
    );
  }

  const asset = action?.asset;
  const isEdit = !!action?.review;

  return (
    <div
      style={{
        maxWidth: 760,
        margin: "0 auto",
        padding: "2rem 1.5rem",
        display: "flex",
        flexDirection: "column",
        gap: "1.5rem",
      }}
    >
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
        <div>
          <h1 style={{ fontSize: "1.375rem", fontWeight: 700 }}>
            {isEdit ? "Edit Review" : "Review Action"}
          </h1>
          {asset && (
            <p
              style={{
                color: "var(--muted)",
                fontSize: "0.875rem",
                marginTop: "0.25rem",
              }}
            >
              {asset.name}
              {asset.ticker && (
                <span style={{ fontFamily: "monospace", marginLeft: "0.4rem" }}>
                  {asset.ticker}
                </span>
              )}
              {" · "}
              {action?.actionType} · {action?.strategyType} · {action?.market}
            </p>
          )}
        </div>
      </div>

      {/* Original action context — render whenever there's any context to show */}
      {action &&
        (action.reason || action.expectedOutcome || action.tags.length > 0) && (
          <Card title="Original record context">
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "0.75rem",
              }}
            >
              {action.reason && (
                <div>
                  <span
                    style={{
                      color: "var(--muted)",
                      fontSize: "0.8rem",
                      fontWeight: 500,
                      letterSpacing: "0.02em",
                    }}
                  >
                    Reason
                  </span>
                  <p style={{ fontSize: "0.9rem", marginTop: "0.25rem" }}>
                    {action.reason}
                  </p>
                </div>
              )}
              {action.expectedOutcome && (
                <div>
                  <span
                    style={{
                      color: "var(--muted)",
                      fontSize: "0.8rem",
                      fontWeight: 500,
                      letterSpacing: "0.02em",
                    }}
                  >
                    Expected Outcome
                  </span>
                  <p style={{ fontSize: "0.9rem", marginTop: "0.25rem" }}>
                    {action.expectedOutcome}
                  </p>
                </div>
              )}
              {action.tags.length > 0 && (
                <div>
                  <span
                    style={{
                      color: "var(--muted)",
                      fontSize: "0.8rem",
                      fontWeight: 500,
                      letterSpacing: "0.02em",
                    }}
                  >
                    Tags
                  </span>
                  <p style={{ fontSize: "0.9rem", marginTop: "0.25rem" }}>
                    {action.tags.map((t) => t.name).join(", ")}
                  </p>
                </div>
              )}
            </div>
          </Card>
        )}

      {/* Review form */}
      <form
        onSubmit={handleSubmit}
        style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}
      >
        <Card title="Outcome">
          <div
            style={{ display: "flex", flexDirection: "column", gap: "1rem" }}
          >
            <TextArea
              label="Actual Outcome"
              value={actualOutcome}
              onChange={setActualOutcome}
              placeholder="What actually happened?"
              rows={3}
            />
            <TextField
              label="Price Movement"
              value={priceMovement}
              onChange={setPriceMovement}
              placeholder="e.g. +12%, -8%, flat"
            />
            <SelectField
              label="Thesis Correct"
              value={thesisCorrect}
              onChange={setThesisCorrect}
              options={thesisOptions}
            />
          </div>
        </Card>

        <Card title="Analysis">
          <div
            style={{ display: "flex", flexDirection: "column", gap: "1rem" }}
          >
            <TextArea
              label="What Went Right"
              value={whatWentRight}
              onChange={setWhatWentRight}
              placeholder="What worked well?"
              rows={2}
            />
            <TextArea
              label="What Went Wrong"
              value={whatWentWrong}
              onChange={setWhatWentWrong}
              placeholder="What didn't work?"
              rows={2}
            />
            <TextArea
              label="Behavioral Mistakes"
              value={behavioralMistakes}
              onChange={setBehavioralMistakes}
              placeholder="Any cognitive biases or emotional errors?"
              rows={2}
            />
            <TextArea
              label="External Factors"
              value={externalFactors}
              onChange={setExternalFactors}
              placeholder="Market events, macro conditions, etc."
              rows={2}
            />
            <TextArea
              label="Could Be Better"
              value={couldBeBetter}
              onChange={setCouldBeBetter}
              placeholder="What would you do differently?"
              rows={2}
            />
          </div>
        </Card>

        <Card title="Learning">
          <div
            style={{ display: "flex", flexDirection: "column", gap: "1rem" }}
          >
            <TextArea
              label="Lesson"
              value={lesson}
              onChange={setLesson}
              placeholder="Key takeaway from this action"
              rows={3}
            />
            <SelectField
              label="Score (1–10)"
              id="score"
              value={score}
              onChange={setScore}
              options={scoreOptions}
              hint="Overall quality of the trade decision"
            />
            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: "0.6rem",
                fontSize: "0.875rem",
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                id="make-this-a-skill"
                checked={shouldBecomeSkill}
                onChange={(e) => setShouldBecomeSkill(e.target.checked)}
                style={{ width: 16, height: 16, cursor: "pointer" }}
                aria-label="Make This a Skill"
              />
              <span style={{ color: "var(--muted)", fontWeight: 500 }}>
                Make This a Skill
              </span>
            </label>
          </div>
        </Card>

        {/* Compare with original */}
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <button
            type="button"
            onClick={handleCompare}
            disabled={comparing}
            style={{
              background: "transparent",
              border: "1px solid rgba(255,255,255,0.15)",
              color: "var(--muted)",
              borderRadius: 6,
              padding: "0.45rem 1rem",
              fontSize: "0.875rem",
              cursor: comparing ? "not-allowed" : "pointer",
            }}
          >
            {comparing ? "Comparing…" : "Compare with original"}
          </button>
          <span style={{ color: "var(--muted)", fontSize: "0.8rem" }}>
            Spot expectation-vs-reality gaps without blocking your submit
          </span>
        </div>

        {compareError && (
          <p style={{ color: "var(--red)", fontSize: "0.8125rem" }}>
            {compareError}
          </p>
        )}

        {assistResult && (
          <Card title="Comparison">
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "1rem",
              }}
            >
              {assistResult.mismatches.length > 0 && (
                <div>
                  <p
                    style={{
                      color: "var(--muted)",
                      fontSize: "0.8rem",
                      fontWeight: 600,
                      letterSpacing: "0.04em",
                      textTransform: "uppercase",
                      marginBottom: "0.5rem",
                    }}
                  >
                    Mismatches
                  </p>
                  <ul
                    style={{
                      paddingLeft: "1.25rem",
                      display: "flex",
                      flexDirection: "column",
                      gap: "0.35rem",
                    }}
                  >
                    {assistResult.mismatches.map((m, i) => (
                      <li
                        key={i}
                        style={{ color: "var(--yellow)", fontSize: "0.9rem" }}
                      >
                        {m}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {assistResult.insights.length > 0 && (
                <div>
                  <p
                    style={{
                      color: "var(--muted)",
                      fontSize: "0.8rem",
                      fontWeight: 600,
                      letterSpacing: "0.04em",
                      textTransform: "uppercase",
                      marginBottom: "0.5rem",
                    }}
                  >
                    Insights
                  </p>
                  <ul
                    style={{
                      paddingLeft: "1.25rem",
                      display: "flex",
                      flexDirection: "column",
                      gap: "0.35rem",
                    }}
                  >
                    {assistResult.insights.map((ins, i) => (
                      <li
                        key={i}
                        style={{ color: "var(--text)", fontSize: "0.9rem" }}
                      >
                        {ins}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {assistResult.suggestedLesson && (
                <div>
                  <p
                    style={{
                      color: "var(--muted)",
                      fontSize: "0.8rem",
                      fontWeight: 600,
                      letterSpacing: "0.04em",
                      textTransform: "uppercase",
                      marginBottom: "0.5rem",
                    }}
                  >
                    Suggested Lesson
                  </p>
                  <p style={{ fontSize: "0.9rem" }}>
                    {assistResult.suggestedLesson}
                  </p>
                </div>
              )}
            </div>
          </Card>
        )}

        {submitError && (
          <p style={{ color: "var(--red)", fontSize: "0.875rem" }}>
            {submitError}
          </p>
        )}

        <div
          style={{
            display: "flex",
            gap: "0.75rem",
            alignItems: "center",
            flexWrap: "wrap",
          }}
        >
          <button
            type="submit"
            disabled={submitting}
            style={{
              background: "var(--accent)",
              color: "#fff",
              border: "none",
              borderRadius: 6,
              padding: "0.55rem 1.5rem",
              fontSize: "0.9375rem",
              fontWeight: 600,
              cursor: submitting ? "not-allowed" : "pointer",
              opacity: submitting ? 0.7 : 1,
            }}
          >
            {submitting ? "Saving…" : "Save Review"}
          </button>

          {/* Always offer the skill link, regardless of the checkbox state. */}
          <Link
            href={`/skills/new?fromAction=${actionId}`}
            style={{
              background: "transparent",
              border: "1px solid rgba(255,255,255,0.15)",
              color: "var(--muted)",
              textDecoration: "none",
              padding: "0.5rem 1.1rem",
              borderRadius: 6,
              fontSize: "0.875rem",
            }}
          >
            Make this a skill →
          </Link>

          <Link
            href={`/actions/${actionId}`}
            style={{
              color: "var(--muted)",
              textDecoration: "none",
              fontSize: "0.875rem",
              padding: "0.5rem 0.75rem",
            }}
          >
            ← Back to action
          </Link>
        </div>
      </form>
    </div>
  );
}

export default function ReviewPage() {
  return (
    <Suspense fallback={<div style={{ padding: "1.5rem" }}>Loading…</div>}>
      <ReviewForm />
    </Suspense>
  );
}
