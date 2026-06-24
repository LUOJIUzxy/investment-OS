"use client";
import React, { useState } from "react";
import Link from "next/link";
import { Card } from "@/app/components/Card";
import { TextField, TextArea, SelectField } from "@/app/components/Field";
import { TrafficLight } from "@/app/components/TrafficLight";
import { postJSON } from "@/lib/client";
import { MARKETS, STRATEGY_TYPES } from "@/lib/types";
import type { DecisionReport } from "@/lib/types";

const marketOptions = MARKETS.map((m) => ({ value: m, label: m }));
const strategyTypeOptions = STRATEGY_TYPES.map((s) => ({ value: s, label: s }));

/** Turn the API's SNAKE_CASE recommendation into human-readable text. */
function humanizeRecommendation(rec: string): string {
  return rec.replace(/_/g, " ");
}

interface CheckResult {
  id: string;
  report: DecisionReport;
}

function StringList({ items }: { items: string[] }) {
  if (items.length === 0) {
    return <p style={{ color: "var(--muted)", fontSize: "0.875rem" }}>None</p>;
  }
  return (
    <ul
      style={{
        paddingLeft: "1.25rem",
        display: "flex",
        flexDirection: "column",
        gap: "0.35rem",
      }}
    >
      {items.map((item, i) => (
        <li key={i} style={{ color: "var(--text)", fontSize: "0.9rem" }}>
          {item}
        </li>
      ))}
    </ul>
  );
}

function ReportView({ result }: { result: CheckResult }) {
  const { report } = result;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
      {/* Traffic-light banner */}
      <TrafficLight
        light={report.trafficLight}
        recommendation={humanizeRecommendation(report.recommendation)}
      />

      {/* Summary */}
      <Card title="Summary">
        <p style={{ fontSize: "0.9rem", color: "var(--text)" }}>
          {report.summary}
        </p>
      </Card>

      {/* Rationality score + classification */}
      <div
        style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}
      >
        <Card title="Rationality score">
          <p
            style={{
              fontSize: "1.5rem",
              fontWeight: 700,
              color: "var(--text)",
            }}
          >
            {report.rationalityScore}
            <span
              style={{
                fontSize: "1rem",
                color: "var(--muted)",
                fontWeight: 400,
              }}
            >
              {" "}
              / 10
            </span>
          </p>
        </Card>
        <Card title="Classification">
          <p
            style={{
              fontSize: "1rem",
              fontWeight: 600,
              color: "var(--text)",
              letterSpacing: "0.02em",
            }}
          >
            {report.classification}
          </p>
        </Card>
      </div>

      {/* Risk flags */}
      <Card title="Risk flags">
        <StringList items={report.riskFlags} />
      </Card>

      {/* Missing assumptions */}
      <Card title="Missing assumptions">
        <StringList items={report.missingAssumptions} />
      </Card>

      {/* Suggested questions */}
      <Card title="Questions to answer before acting">
        <StringList items={report.suggestedQuestions} />
      </Card>

      {/* Similar past cases */}
      <Card title="Similar past cases">
        {report.similarCaseIds.length === 0 ? (
          <p style={{ color: "var(--muted)", fontSize: "0.875rem" }}>
            No similar past cases found.
          </p>
        ) : (
          <ul
            style={{
              paddingLeft: "1.25rem",
              display: "flex",
              flexDirection: "column",
              gap: "0.35rem",
            }}
          >
            {report.similarCaseIds.map((id) => (
              <li key={id} style={{ fontSize: "0.9rem" }}>
                <Link
                  href={`/actions/${id}`}
                  style={{ color: "var(--accent)", textDecoration: "none" }}
                >
                  {id}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Relevant skills */}
      <Card title="Relevant skills">
        {report.relevantSkillIds.length === 0 ? (
          <p style={{ color: "var(--muted)", fontSize: "0.875rem" }}>
            No relevant skills found.
          </p>
        ) : (
          <ul
            style={{
              paddingLeft: "1.25rem",
              display: "flex",
              flexDirection: "column",
              gap: "0.35rem",
            }}
          >
            {report.relevantSkillIds.map((id) => (
              <li key={id} style={{ fontSize: "0.9rem" }}>
                <Link
                  href={`/skills/${id}`}
                  style={{ color: "var(--accent)", textDecoration: "none" }}
                >
                  {id}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Matched failure patterns — V1.5 full UI; list ids for now */}
      <Card title="Matched failure patterns">
        {report.matchedPatternIds.length === 0 ? (
          <p style={{ color: "var(--muted)", fontSize: "0.875rem" }}>
            No matched failure patterns.
          </p>
        ) : (
          <>
            <p
              style={{
                color: "var(--muted)",
                fontSize: "0.8125rem",
                marginBottom: "0.5rem",
              }}
            >
              {report.matchedPatternIds.length} pattern
              {report.matchedPatternIds.length !== 1 ? "s" : ""} matched.
              Detailed pattern UI arrives in V1.5.
            </p>
            <ul
              style={{
                paddingLeft: "1.25rem",
                display: "flex",
                flexDirection: "column",
                gap: "0.35rem",
              }}
            >
              {report.matchedPatternIds.map((id) => (
                <li
                  key={id}
                  style={{ color: "var(--muted)", fontSize: "0.875rem" }}
                >
                  {id}
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      {/* History link */}
      <div style={{ paddingTop: "0.5rem" }}>
        <Link
          href="/decision-check/history"
          style={{
            color: "var(--muted)",
            fontSize: "0.875rem",
            textDecoration: "none",
          }}
        >
          ← View past decision checks
        </Link>
      </div>
    </div>
  );
}

export default function DecisionCheckPage() {
  // Form fields
  const [assetName, setAssetName] = useState("");
  const [market, setMarket] = useState<string>(MARKETS[0]);
  const [strategyType, setStrategyType] = useState<string>(STRATEGY_TYPES[0]);
  const [positionSize, setPositionSize] = useState("");
  const [thesis, setThesis] = useState("");
  const [stopLoss, setStopLoss] = useState("");
  const [invalidation, setInvalidation] = useState("");
  const [exitPlan, setExitPlan] = useState("");
  const [emotionalState, setEmotionalState] = useState("");
  const [rawInput, setRawInput] = useState("");

  // UI state
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [result, setResult] = useState<CheckResult | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError("");
    setResult(null);
    setSubmitting(true);

    try {
      const body: Record<string, string> = { market, strategyType };
      if (assetName.trim()) body.assetName = assetName.trim();
      if (positionSize.trim()) body.positionSize = positionSize.trim();
      if (thesis.trim()) body.thesis = thesis.trim();
      if (stopLoss.trim()) body.stopLoss = stopLoss.trim();
      if (invalidation.trim()) body.invalidation = invalidation.trim();
      if (exitPlan.trim()) body.exitPlan = exitPlan.trim();
      if (emotionalState.trim()) body.emotionalState = emotionalState.trim();
      if (rawInput.trim()) body.rawInput = rawInput.trim();

      const data = await postJSON<CheckResult>("/api/decision-checks", body);
      setResult(data);
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : "Unexpected error");
    } finally {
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
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "1rem",
        }}
      >
        <div>
          <h1 style={{ fontSize: "1.375rem", fontWeight: 700 }}>
            Decision Check
          </h1>
          <p
            style={{
              color: "var(--muted)",
              fontSize: "0.875rem",
              marginTop: "0.25rem",
            }}
          >
            Pre-trade rationality check — not buy/sell advice.
          </p>
        </div>
        <Link
          href="/decision-check/history"
          style={{
            color: "var(--muted)",
            fontSize: "0.875rem",
            textDecoration: "none",
          }}
        >
          History →
        </Link>
      </div>

      {!result && (
        <form
          onSubmit={handleSubmit}
          style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}
        >
          <Card title="Trade context">
            <div
              style={{ display: "flex", flexDirection: "column", gap: "1rem" }}
            >
              <TextField
                label="Asset Name"
                value={assetName}
                onChange={setAssetName}
                placeholder="e.g. Tesla, BTC, SPY"
              />
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: "0.75rem",
                }}
              >
                <SelectField
                  label="Market"
                  value={market}
                  onChange={setMarket}
                  options={marketOptions}
                  required
                />
                <SelectField
                  label="Strategy Type"
                  value={strategyType}
                  onChange={setStrategyType}
                  options={strategyTypeOptions}
                  required
                />
              </div>
              <TextField
                label="Position Size"
                value={positionSize}
                onChange={setPositionSize}
                placeholder="e.g. 10%"
              />
            </div>
          </Card>

          <Card title="Thesis & risk plan">
            <div
              style={{ display: "flex", flexDirection: "column", gap: "1rem" }}
            >
              <TextArea
                label="Thesis"
                value={thesis}
                onChange={setThesis}
                placeholder="Why are you considering this trade?"
                rows={3}
              />
              <TextField
                label="Stop Loss"
                value={stopLoss}
                onChange={setStopLoss}
                placeholder="e.g. $220 or -8%"
              />
              <TextField
                label="Invalidation"
                value={invalidation}
                onChange={setInvalidation}
                placeholder="What would invalidate your thesis?"
              />
              <TextArea
                label="Exit Plan"
                value={exitPlan}
                onChange={setExitPlan}
                placeholder="How and when will you exit?"
                rows={2}
              />
            </div>
          </Card>

          <Card title="Emotional check-in">
            <TextField
              label="Emotional State"
              value={emotionalState}
              onChange={setEmotionalState}
              placeholder="e.g. calm, anxious, FOMO, revenge-trading"
            />
          </Card>

          <Card title="Free-form input (optional)">
            <TextArea
              label="Raw Input"
              value={rawInput}
              onChange={setRawInput}
              placeholder="Describe the trade in your own words — the AI will parse the rest."
              rows={4}
            />
          </Card>

          {submitError && (
            <p style={{ color: "var(--red)", fontSize: "0.875rem" }}>
              {submitError}
            </p>
          )}

          <div
            style={{ display: "flex", gap: "0.75rem", alignItems: "center" }}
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
              {submitting ? "Checking…" : "Check Decision"}
            </button>
          </div>
        </form>
      )}

      {result && <ReportView result={result} />}

      {result && (
        <div style={{ paddingTop: "0.5rem" }}>
          <button
            type="button"
            onClick={() => {
              setResult(null);
              setSubmitError("");
            }}
            style={{
              background: "transparent",
              border: "1px solid rgba(255,255,255,0.15)",
              color: "var(--muted)",
              borderRadius: 6,
              padding: "0.45rem 1rem",
              fontSize: "0.875rem",
              cursor: "pointer",
            }}
          >
            ← Check another decision
          </button>
        </div>
      )}
    </div>
  );
}
