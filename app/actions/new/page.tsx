"use client";
import React, { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Card } from "@/app/components/Card";
import { TextField, TextArea, SelectField } from "@/app/components/Field";
import { postJSON } from "@/lib/client";
import { MARKETS, ACTION_TYPES, STRATEGY_TYPES } from "@/lib/types";

const marketOptions = MARKETS.map((m) => ({ value: m, label: m }));
const actionTypeOptions = ACTION_TYPES.map((t) => ({ value: t, label: t }));
const strategyTypeOptions = STRATEGY_TYPES.map((s) => ({ value: s, label: s }));
const confidenceOptions = [
  { value: "", label: "— select —" },
  ...([1, 2, 3, 4, 5] as const).map((n) => ({
    value: String(n),
    label: String(n),
  })),
];

function nowIso() {
  const d = new Date();
  d.setSeconds(0, 0);
  return d.toISOString().slice(0, 16);
}

interface CompleteResult {
  followUpQuestions: string[];
  summary: string;
}

function ActionNewForm() {
  const router = useRouter();
  // Prefill from query params (e.g. distilled Action candidate, AD-7). Unknown
  // params are ignored; an out-of-enum value falls back to the default.
  const sp = useSearchParams();
  const pick = <T extends readonly string[]>(
    key: string,
    allowed: T,
    fallback: string,
  ) => {
    const v = sp.get(key);
    return v && (allowed as readonly string[]).includes(v) ? v : fallback;
  };
  const conversationId = sp.get("conversationId");

  // Required fields
  const [assetName, setAssetName] = useState(sp.get("assetName") ?? "");
  const [market, setMarket] = useState<string>(
    pick("market", MARKETS, MARKETS[0]),
  );
  const [actionType, setActionType] = useState<string>(
    pick("actionType", ACTION_TYPES, ACTION_TYPES[0]),
  );
  const [strategyType, setStrategyType] = useState<string>(
    pick("strategyType", STRATEGY_TYPES, STRATEGY_TYPES[0]),
  );
  const [time, setTime] = useState(nowIso());

  // Optional fields
  const [ticker, setTicker] = useState("");
  const [positionSize, setPositionSize] = useState("");
  const [entryPrice, setEntryPrice] = useState("");
  const [targetPrice, setTargetPrice] = useState("");
  const [reason, setReason] = useState("");
  const [marketContext, setMarketContext] = useState("");
  const [emotionalState, setEmotionalState] = useState("");
  const [expectedOutcome, setExpectedOutcome] = useState("");
  const [stopLoss, setStopLoss] = useState("");
  const [takeProfit, setTakeProfit] = useState("");
  const [confidence, setConfidence] = useState("");
  const [notes, setNotes] = useState(
    conversationId ? "Recorded from a Discuss conversation." : "",
  );
  const [tags, setTags] = useState("");

  // UI state
  const [assetNameError, setAssetNameError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [completing, setCompleting] = useState(false);
  const [completeError, setCompleteError] = useState("");
  const [completeResult, setCompleteResult] = useState<CompleteResult | null>(
    null,
  );

  function buildBody() {
    return {
      assetName: assetName.trim(),
      ...(ticker.trim() ? { ticker: ticker.trim() } : {}),
      market,
      actionType,
      strategyType,
      time: new Date(time).toISOString(),
      ...(positionSize.trim() ? { positionSize: positionSize.trim() } : {}),
      ...(entryPrice.trim() ? { entryPrice: parseFloat(entryPrice) } : {}),
      ...(targetPrice.trim() ? { targetPrice: parseFloat(targetPrice) } : {}),
      ...(reason.trim() ? { reason: reason.trim() } : {}),
      ...(marketContext.trim() ? { marketContext: marketContext.trim() } : {}),
      ...(emotionalState.trim()
        ? { emotionalState: emotionalState.trim() }
        : {}),
      ...(expectedOutcome.trim()
        ? { expectedOutcome: expectedOutcome.trim() }
        : {}),
      ...(stopLoss.trim() ? { stopLoss: stopLoss.trim() } : {}),
      ...(takeProfit.trim() ? { takeProfit: takeProfit.trim() } : {}),
      ...(confidence ? { confidence: parseInt(confidence, 10) } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      ...(tags.trim()
        ? {
            tags: tags
              .split(",")
              .map((t) => t.trim())
              .filter(Boolean),
          }
        : {}),
    };
  }

  async function handleHelpComplete() {
    setCompleting(true);
    setCompleteResult(null);
    setCompleteError("");
    try {
      const result = await postJSON<CompleteResult>(
        "/api/actions/complete",
        buildBody(),
      );
      setCompleteResult(result);
    } catch (err: unknown) {
      // non-blocking: surface feedback but never prevent submit
      setCompleteError(
        err instanceof Error ? err.message : "Could not fetch coaching prompts",
      );
    } finally {
      setCompleting(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError("");

    if (!assetName.trim()) {
      setAssetNameError("Asset name is required.");
      return;
    }
    setAssetNameError("");

    setSubmitting(true);
    try {
      const action = await postJSON<{ id: string }>(
        "/api/actions",
        buildBody(),
      );
      router.push(`/actions/${action.id}`);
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
        <h1 style={{ fontSize: "1.375rem", fontWeight: 700 }}>Record Action</h1>
      </div>

      <form
        onSubmit={handleSubmit}
        style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}
      >
        <Card title="Core details">
          <div
            style={{ display: "flex", flexDirection: "column", gap: "1rem" }}
          >
            <div>
              <TextField
                label="Asset Name"
                value={assetName}
                onChange={(v) => {
                  setAssetName(v);
                  if (v.trim()) setAssetNameError("");
                }}
                placeholder="e.g. Tesla, BTC, SPY"
              />
              {assetNameError && (
                <p
                  style={{
                    color: "var(--red)",
                    fontSize: "0.8125rem",
                    marginTop: "0.25rem",
                  }}
                >
                  {assetNameError}
                </p>
              )}
            </div>

            <TextField
              label="Ticker"
              value={ticker}
              onChange={setTicker}
              placeholder="e.g. TSLA"
            />

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr 1fr",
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
                label="Action Type"
                value={actionType}
                onChange={setActionType}
                options={actionTypeOptions}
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
              label="Time"
              type="datetime-local"
              value={time}
              onChange={setTime}
              required
            />
          </div>
        </Card>

        <Card title="Position details">
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr 1fr",
              gap: "0.75rem",
            }}
          >
            <TextField
              label="Position Size"
              value={positionSize}
              onChange={setPositionSize}
              placeholder="e.g. 10%"
            />
            <TextField
              label="Entry Price"
              type="number"
              value={entryPrice}
              onChange={setEntryPrice}
              placeholder="e.g. 250.00"
            />
            <TextField
              label="Target Price"
              type="number"
              value={targetPrice}
              onChange={setTargetPrice}
              placeholder="e.g. 300.00"
            />
            <TextField
              label="Stop Loss"
              value={stopLoss}
              onChange={setStopLoss}
              placeholder="e.g. 220"
            />
            <TextField
              label="Take Profit"
              value={takeProfit}
              onChange={setTakeProfit}
              placeholder="e.g. 310"
            />
            <SelectField
              label="Confidence"
              value={confidence}
              onChange={setConfidence}
              options={confidenceOptions}
              hint="1 (low) – 5 (high)"
            />
          </div>
        </Card>

        <Card title="Context & reasoning">
          <div
            style={{ display: "flex", flexDirection: "column", gap: "1rem" }}
          >
            <TextArea
              label="Reason"
              value={reason}
              onChange={setReason}
              placeholder="Why are you taking this action?"
              rows={3}
            />
            <TextArea
              label="Market Context"
              value={marketContext}
              onChange={setMarketContext}
              placeholder="What's happening in the market?"
              rows={2}
            />
            <TextArea
              label="Expected Outcome"
              value={expectedOutcome}
              onChange={setExpectedOutcome}
              placeholder="What do you expect to happen?"
              rows={2}
            />
            <TextField
              label="Emotional State"
              value={emotionalState}
              onChange={setEmotionalState}
              placeholder="e.g. calm, anxious, FOMO"
            />
            <TextArea
              label="Notes"
              value={notes}
              onChange={setNotes}
              placeholder="Any additional notes"
              rows={2}
            />
            <TextField
              label="Tags"
              value={tags}
              onChange={setTags}
              placeholder="Comma-separated, e.g. earnings, breakout"
              hint="Separate tags with commas"
            />
          </div>
        </Card>

        {/* AI coaching */}
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <button
            type="button"
            onClick={handleHelpComplete}
            disabled={completing}
            style={{
              background: "transparent",
              border: "1px solid rgba(255,255,255,0.15)",
              color: "var(--muted)",
              borderRadius: 6,
              padding: "0.45rem 1rem",
              fontSize: "0.875rem",
              cursor: completing ? "not-allowed" : "pointer",
            }}
          >
            {completing ? "Thinking…" : "Help me complete"}
          </button>
          <span style={{ color: "var(--muted)", fontSize: "0.8rem" }}>
            Get AI coaching prompts without blocking your submit
          </span>
        </div>

        {completeError && (
          <p style={{ color: "var(--red)", fontSize: "0.8125rem" }}>
            {completeError}
          </p>
        )}

        {completeResult && (
          <Card title="Coaching prompts">
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "0.75rem",
              }}
            >
              {completeResult.summary && (
                <p style={{ color: "var(--muted)", fontSize: "0.875rem" }}>
                  {completeResult.summary}
                </p>
              )}
              {completeResult.followUpQuestions.length > 0 && (
                <ul
                  style={{
                    paddingLeft: "1.25rem",
                    display: "flex",
                    flexDirection: "column",
                    gap: "0.4rem",
                  }}
                >
                  {completeResult.followUpQuestions.map((q, i) => (
                    <li
                      key={i}
                      style={{ color: "var(--text)", fontSize: "0.9rem" }}
                    >
                      {q}
                    </li>
                  ))}
                </ul>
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
            {submitting ? "Saving…" : "Record Action"}
          </button>
        </div>
      </form>
    </div>
  );
}

export default function ActionNewPage() {
  return (
    <Suspense fallback={<div style={{ padding: "1.5rem" }}>Loading…</div>}>
      <ActionNewForm />
    </Suspense>
  );
}
