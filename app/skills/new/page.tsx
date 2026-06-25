"use client";
import React, { useEffect, useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Card } from "@/app/components/Card";
import {
  SkillFields,
  SkillFormState,
  emptySkillFormState,
  buildSkillPayload,
} from "@/app/skills/SkillFields";
import { postJSON } from "@/lib/client";

function SkillNewForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const fromAction = searchParams.get("fromAction");

  const [state, setState] = useState<SkillFormState>(emptySkillFormState());
  const [nameError, setNameError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState("");
  const [draftedFrom, setDraftedFrom] = useState<string | null>(null);

  function patch(p: Partial<SkillFormState>) {
    setState((prev) => ({ ...prev, ...p }));
  }

  // On mount: if ?fromAction is present, call extract API and prefill
  useEffect(() => {
    if (!fromAction) return;
    setExtracting(true);
    setExtractError("");
    postJSON<Record<string, unknown>>("/api/skills/extract", {
      actionId: fromAction,
    })
      .then((draft) => {
        const relatedIds = Array.isArray(draft.relatedCaseIds)
          ? (draft.relatedCaseIds as string[]).join(", ")
          : fromAction;
        setState({
          name: String(draft.name ?? ""),
          market: String(draft.market ?? "A_SHARES"),
          strategyType: String(draft.strategyType ?? "LONG_TERM_VALUE"),
          scenario: String(draft.scenario ?? ""),
          triggerConditions: String(draft.triggerConditions ?? ""),
          positiveExample: String(draft.positiveExample ?? ""),
          negativeExample: String(draft.negativeExample ?? ""),
          executionRule: String(draft.executionRule ?? ""),
          riskWarning: String(draft.riskWarning ?? ""),
          invalidationCondition: String(draft.invalidationCondition ?? ""),
          relatedCaseIds: relatedIds,
          confidence: draft.confidence != null ? String(draft.confidence) : "",
        });
        setDraftedFrom(fromAction);
      })
      .catch((err: unknown) => {
        setExtractError(
          err instanceof Error ? err.message : "Could not extract draft",
        );
      })
      .finally(() => setExtracting(false));
  }, [fromAction]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError("");

    if (!state.name.trim()) {
      setNameError("Name is required.");
      return;
    }
    setNameError("");

    setSubmitting(true);
    try {
      const skill = await postJSON<{ id: string }>(
        "/api/skills",
        buildSkillPayload(state),
      );
      router.push(`/skills/${skill.id}`);
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : "Unexpected error");
      setSubmitting(false);
    }
  }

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
      <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
        <h1 style={{ fontSize: "1.375rem", fontWeight: 700 }}>New Skill</h1>
      </div>

      {extracting && (
        <p style={{ color: "var(--muted)", fontSize: "0.875rem" }}>
          Extracting draft from action…
        </p>
      )}

      {extractError && (
        <p style={{ color: "var(--red)", fontSize: "0.8125rem" }}>
          {extractError}
        </p>
      )}

      {draftedFrom && (
        <p style={{ color: "var(--muted)", fontSize: "0.875rem" }}>
          Drafted from case {draftedFrom} — edit before saving.
        </p>
      )}

      <form
        onSubmit={handleSubmit}
        style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}
      >
        <Card title="Skill details">
          <div
            style={{ display: "flex", flexDirection: "column", gap: "1rem" }}
          >
            <SkillFields state={state} onChange={patch} />
            {nameError && (
              <p
                style={{
                  color: "var(--red)",
                  fontSize: "0.8125rem",
                  marginTop: "0.25rem",
                }}
              >
                {nameError}
              </p>
            )}
          </div>
        </Card>

        {submitError && (
          <p style={{ color: "var(--red)", fontSize: "0.875rem" }}>
            {submitError}
          </p>
        )}

        <div
          style={{
            display: "flex",
            gap: "0.75rem",
            justifyContent: "flex-end",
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
            {submitting ? "Saving…" : "Save Skill"}
          </button>
        </div>
      </form>
    </div>
  );
}

export default function SkillNewPage() {
  return (
    <Suspense fallback={<div style={{ padding: "2rem" }}>Loading…</div>}>
      <SkillNewForm />
    </Suspense>
  );
}
