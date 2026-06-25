"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Card } from "@/app/components/Card";
import { SelectField, TextField } from "@/app/components/Field";
import { getJSON } from "@/lib/client";
import { MARKETS, STRATEGY_TYPES } from "@/lib/types";

interface ActionRow {
  id: string;
  asset?: { name: string; ticker?: string | null; market: string } | null;
  market: string;
  actionType: string;
  strategyType: string;
  time: string;
  review: { id: string } | null;
  tags: { name: string }[];
}

const ALL = "ALL";

const marketOptions = [
  { value: ALL, label: "All markets" },
  ...MARKETS.map((m) => ({ value: m, label: m })),
];

const strategyOptions = [
  { value: ALL, label: "All strategies" },
  ...STRATEGY_TYPES.map((s) => ({ value: s, label: s })),
];

const reviewedOptions = [
  { value: ALL, label: "Any" },
  { value: "true", label: "Reviewed" },
  { value: "false", label: "Pending" },
];

export default function ActionsPage() {
  const [actions, setActions] = useState<ActionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [market, setMarket] = useState(ALL);
  const [strategyType, setStrategyType] = useState(ALL);
  const [reviewed, setReviewed] = useState(ALL);
  const [q, setQ] = useState("");

  useEffect(() => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (market !== ALL) params.set("market", market);
    if (strategyType !== ALL) params.set("strategyType", strategyType);
    if (reviewed !== ALL) params.set("reviewed", reviewed);
    if (q.trim()) params.set("q", q.trim());
    const url = `/api/actions${params.toString() ? `?${params}` : ""}`;
    getJSON<ActionRow[]>(url)
      .then(setActions)
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, [market, strategyType, reviewed, q]);

  return (
    <div
      style={{
        maxWidth: 900,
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
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <h1 style={{ fontSize: "1.375rem", fontWeight: 700 }}>Actions</h1>
        <Link
          href="/actions/new"
          style={{
            background: "var(--accent)",
            color: "#fff",
            textDecoration: "none",
            padding: "0.45rem 1.1rem",
            borderRadius: 6,
            fontSize: "0.875rem",
            fontWeight: 600,
          }}
        >
          + Record action
        </Link>
      </div>

      {/* Filters */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr 1fr 2fr",
          gap: "0.75rem",
        }}
      >
        <SelectField
          label="Market"
          value={market}
          onChange={setMarket}
          options={marketOptions}
        />
        <SelectField
          label="Strategy"
          value={strategyType}
          onChange={setStrategyType}
          options={strategyOptions}
        />
        <SelectField
          label="Reviewed"
          value={reviewed}
          onChange={setReviewed}
          options={reviewedOptions}
        />
        <TextField
          label="Search"
          value={q}
          onChange={setQ}
          placeholder="asset, ticker, keyword…"
        />
      </div>

      {/* List */}
      {loading && (
        <p style={{ color: "var(--muted)", fontSize: "0.9rem" }}>Loading…</p>
      )}
      {error && (
        <p style={{ color: "var(--red)", fontSize: "0.9rem" }}>
          Error: {error}
        </p>
      )}
      {!loading && !error && actions.length === 0 && (
        <div
          style={{
            textAlign: "center",
            padding: "3rem 1rem",
            color: "var(--muted)",
          }}
        >
          <p style={{ fontSize: "1rem" }}>No actions recorded yet.</p>
          <p style={{ marginTop: "0.5rem", fontSize: "0.875rem" }}>
            <Link
              href="/actions/new"
              style={{ color: "var(--accent)", textDecoration: "none" }}
            >
              Record your first action →
            </Link>
          </p>
        </div>
      )}
      {!loading &&
        !error &&
        actions.map((a) => (
          <Link
            key={a.id}
            href={`/actions/${a.id}`}
            style={{ textDecoration: "none", color: "inherit" }}
          >
            <Card>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: "1rem",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "0.25rem",
                  }}
                >
                  <span style={{ fontWeight: 600, fontSize: "1rem" }}>
                    {a.asset?.name}
                    {a.asset?.ticker && (
                      <span
                        style={{
                          fontFamily: "monospace",
                          color: "var(--muted)",
                          marginLeft: "0.5rem",
                          fontSize: "0.875rem",
                        }}
                      >
                        {a.asset.ticker}
                      </span>
                    )}
                  </span>
                  <span
                    style={{ color: "var(--muted)", fontSize: "0.8125rem" }}
                  >
                    {a.actionType} · {a.strategyType} · {a.market}
                  </span>
                </div>
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "flex-end",
                    gap: "0.35rem",
                    flexShrink: 0,
                  }}
                >
                  <span
                    style={{
                      fontSize: "0.75rem",
                      fontWeight: 600,
                      padding: "0.2rem 0.5rem",
                      borderRadius: 4,
                      background: a.review
                        ? "rgba(63,185,80,0.15)"
                        : "rgba(210,153,34,0.15)",
                      color: a.review ? "var(--green)" : "var(--yellow)",
                    }}
                  >
                    {a.review ? "reviewed ✓" : "pending"}
                  </span>
                  <span
                    style={{
                      color: "var(--muted)",
                      fontSize: "0.8rem",
                      fontFamily: "monospace",
                    }}
                  >
                    {new Date(a.time).toLocaleDateString()}
                  </span>
                </div>
              </div>
            </Card>
          </Link>
        ))}
    </div>
  );
}
