"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Card } from "@/app/components/Card";
import { TrafficLight } from "@/app/components/TrafficLight";
import type { TrafficLightValue } from "@/app/components/TrafficLight";
import { getJSON } from "@/lib/client";

interface DecisionCheckRow {
  id: string;
  createdAt: string;
  market: string;
  strategyType: string;
  assetName?: string | null;
  trafficLight: string;
  recommendation: string;
  classification: string;
  rationalityScore: number;
  summary?: string | null;
}

function isTrafficLight(v: string): v is TrafficLightValue {
  return v === "GREEN" || v === "YELLOW" || v === "RED";
}

function formatDate(iso: string) {
  try {
    return new Date(iso).toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export default function DecisionCheckHistoryPage() {
  const [rows, setRows] = useState<DecisionCheckRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    getJSON<DecisionCheckRow[]>("/api/decision-checks")
      .then(setRows)
      .catch((err: unknown) => {
        setLoadError(
          err instanceof Error ? err.message : "Failed to load history",
        );
      })
      .finally(() => setLoading(false));
  }, []);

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
            Decision Check History
          </h1>
          <p
            style={{
              color: "var(--muted)",
              fontSize: "0.875rem",
              marginTop: "0.25rem",
            }}
          >
            Past rationality checks — not buy/sell advice.
          </p>
        </div>
        <Link
          href="/decision-check"
          style={{
            color: "var(--accent)",
            fontSize: "0.875rem",
            textDecoration: "none",
          }}
        >
          + New Check
        </Link>
      </div>

      {rows.length === 0 ? (
        <Card>
          <div
            style={{
              textAlign: "center",
              padding: "2rem 0",
              color: "var(--muted)",
            }}
          >
            <p style={{ fontSize: "0.9375rem", marginBottom: "0.75rem" }}>
              No decision checks yet.
            </p>
            <Link
              href="/decision-check"
              style={{ color: "var(--accent)", textDecoration: "none" }}
            >
              Run your first check →
            </Link>
          </div>
        </Card>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          {rows.map((row) => {
            const light = isTrafficLight(row.trafficLight)
              ? row.trafficLight
              : "YELLOW";

            return (
              <Card key={row.id}>
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "0.75rem",
                  }}
                >
                  {/* Top row: date + asset info */}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "0.75rem",
                      flexWrap: "wrap",
                    }}
                  >
                    <div>
                      <p
                        style={{
                          color: "var(--muted)",
                          fontSize: "0.8125rem",
                        }}
                      >
                        {formatDate(row.createdAt)}
                      </p>
                      <p
                        style={{
                          fontSize: "0.9375rem",
                          fontWeight: 600,
                          marginTop: "0.15rem",
                        }}
                      >
                        {row.assetName ?? "—"}
                        <span
                          style={{
                            color: "var(--muted)",
                            fontWeight: 400,
                            fontSize: "0.875rem",
                            marginLeft: "0.5rem",
                          }}
                        >
                          {row.market} · {row.strategyType}
                        </span>
                      </p>
                    </div>
                    <div
                      style={{
                        color: "var(--muted)",
                        fontSize: "0.875rem",
                        textAlign: "right",
                      }}
                    >
                      <span>Score: </span>
                      <strong style={{ color: "var(--text)" }}>
                        {row.rationalityScore}/10
                      </strong>
                    </div>
                  </div>

                  {/* Traffic light indicator (compact) */}
                  <TrafficLight
                    light={light}
                    recommendation={row.recommendation}
                  />

                  {/* Summary preview */}
                  {row.summary && (
                    <p
                      style={{
                        color: "var(--muted)",
                        fontSize: "0.875rem",
                        lineHeight: 1.5,
                      }}
                    >
                      {row.summary}
                    </p>
                  )}

                  {/* Classification + link */}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "0.5rem",
                    }}
                  >
                    <span
                      style={{
                        color: "var(--muted)",
                        fontSize: "0.8125rem",
                        letterSpacing: "0.03em",
                      }}
                    >
                      {row.classification}
                    </span>
                    <Link
                      href={`/decision-check/${row.id}`}
                      style={{
                        color: "var(--accent)",
                        fontSize: "0.875rem",
                        textDecoration: "none",
                      }}
                    >
                      View report →
                    </Link>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
