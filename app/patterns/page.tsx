"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Card } from "@/app/components/Card";
import { TrafficLight } from "@/app/components/TrafficLight";
import type { TrafficLightValue } from "@/app/components/TrafficLight";
import { getJSON, postJSON } from "@/lib/client";

interface RelatedAction {
  id: string;
  asset?: { name: string; ticker?: string | null } | null;
}

interface MistakePattern {
  id: string;
  key: string;
  name: string;
  description?: string | null;
  severity: "LOW" | "MEDIUM" | "HIGH";
  occurrenceCount: number;
  cumulativeImpact: number;
  lastSeen?: string | null;
  relatedActions: RelatedAction[];
  createdAt: string;
  updatedAt: string;
}

function severityToLight(severity: string): TrafficLightValue {
  if (severity === "HIGH") return "RED";
  if (severity === "MEDIUM") return "YELLOW";
  return "GREEN";
}

// cumulativeImpact is a unitless severity magnitude (summed from parsed
// price-movement magnitudes), not a currency. Render it as a plain number.
function formatImpact(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1000) return `${(abs / 1000).toFixed(1)}k`;
  return abs.toFixed(abs < 10 && abs % 1 !== 0 ? 1 : 0);
}

function formatDate(iso?: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return "—";
  }
}

export default function PatternsPage() {
  const [patterns, setPatterns] = useState<MistakePattern[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [recomputing, setRecomputing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recomputeError, setRecomputeError] = useState<string | null>(null);

  useEffect(() => {
    getJSON<MistakePattern[]>("/api/patterns")
      .then((data) => {
        setPatterns(data);
        setLoading(false);
      })
      .catch((err: Error) => {
        setError(err.message);
        setLoading(false);
      });
  }, []);

  async function handleRecompute() {
    setRecomputing(true);
    setRecomputeError(null);
    try {
      const updated = await postJSON<MistakePattern[]>("/api/patterns", {});
      setPatterns(updated);
    } catch (err: unknown) {
      setRecomputeError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setRecomputing(false);
    }
  }

  return (
    <main
      style={{
        maxWidth: 900,
        margin: "0 auto",
        padding: "2rem 1.5rem",
        display: "flex",
        flexDirection: "column",
        gap: "1.5rem",
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
        }}
      >
        <div>
          <h1
            style={{
              fontSize: "1.5rem",
              fontWeight: 700,
              color: "var(--text)",
              marginBottom: "0.25rem",
            }}
          >
            Behavioral Patterns
          </h1>
          <p style={{ color: "var(--muted)", fontSize: "0.875rem" }}>
            Recurring decision tendencies identified from your reviewed actions,
            ranked by frequency and impact.
          </p>
        </div>

        <button
          onClick={handleRecompute}
          disabled={recomputing || loading}
          style={{
            background: "var(--accent)",
            color: "#fff",
            border: "none",
            borderRadius: 6,
            padding: "0.5rem 1rem",
            fontSize: "0.875rem",
            fontWeight: 600,
            cursor: recomputing || loading ? "not-allowed" : "pointer",
            opacity: recomputing || loading ? 0.7 : 1,
            flexShrink: 0,
            marginTop: "0.25rem",
          }}
        >
          {recomputing ? "Recomputing…" : "Recompute (with AI suggestions)"}
        </button>
      </div>

      {recomputeError && (
        <p
          role="alert"
          style={{
            color: "var(--red, #e05c5c)",
            fontSize: "0.875rem",
            padding: "0.5rem 0.75rem",
            background: "rgba(224,92,92,0.08)",
            border: "1px solid rgba(224,92,92,0.25)",
            borderRadius: 6,
          }}
        >
          Recompute failed: {recomputeError}
        </p>
      )}

      {loading && (
        <p style={{ color: "var(--muted)", fontSize: "0.875rem" }}>
          Loading patterns…
        </p>
      )}

      {error && !loading && (
        <p
          role="alert"
          style={{
            color: "var(--red, #e05c5c)",
            fontSize: "0.875rem",
          }}
        >
          {error}
        </p>
      )}

      {!loading && !error && patterns !== null && patterns.length === 0 && (
        <Card>
          <p style={{ color: "var(--muted)", fontSize: "0.875rem" }}>
            No recurring patterns detected yet — they appear as you review more
            actions.
          </p>
        </Card>
      )}

      {!loading && !error && patterns && patterns.length > 0 && (
        <div
          style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}
        >
          {patterns.map((pattern, idx) => (
            <Link
              key={pattern.id}
              href={`/patterns/${pattern.id}`}
              style={{
                display: "block",
                textDecoration: "none",
                color: "inherit",
              }}
            >
              <Card>
                {/* Pattern header */}
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: "0.75rem",
                    flexWrap: "wrap",
                    gap: "0.5rem",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "0.75rem",
                    }}
                  >
                    <span
                      style={{
                        color: "var(--muted)",
                        fontSize: "0.8rem",
                        fontWeight: 600,
                        minWidth: "1.5rem",
                      }}
                    >
                      #{idx + 1}
                    </span>
                    <h2
                      style={{
                        fontSize: "1rem",
                        fontWeight: 700,
                        color: "var(--text)",
                        margin: 0,
                      }}
                    >
                      {pattern.name}
                    </h2>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      gap: "1rem",
                      fontSize: "0.8125rem",
                      color: "var(--muted)",
                      flexShrink: 0,
                    }}
                  >
                    <span>
                      <strong style={{ color: "var(--text)" }}>
                        {pattern.occurrenceCount}
                      </strong>
                      × occurrences
                    </span>
                    <span>
                      Impact:{" "}
                      <strong style={{ color: "var(--text)" }}>
                        {formatImpact(pattern.cumulativeImpact)}
                      </strong>
                    </span>
                    <span>Last seen: {formatDate(pattern.lastSeen)}</span>
                  </div>
                </div>

                {/* Severity indicator */}
                <div style={{ marginBottom: "0.75rem" }}>
                  <TrafficLight
                    light={severityToLight(pattern.severity)}
                    caption={`Severity: ${pattern.severity}`}
                  />
                </div>

                {/* Description */}
                {pattern.description && (
                  <p
                    style={{
                      color: "var(--muted)",
                      fontSize: "0.875rem",
                      marginBottom: "0.75rem",
                      lineHeight: 1.5,
                    }}
                  >
                    {pattern.description}
                  </p>
                )}

                {/* Related actions */}
                {pattern.relatedActions &&
                  pattern.relatedActions.length > 0 && (
                    <div>
                      <p
                        style={{
                          color: "var(--muted)",
                          fontSize: "0.75rem",
                          fontWeight: 600,
                          letterSpacing: "0.04em",
                          textTransform: "uppercase",
                          marginBottom: "0.4rem",
                        }}
                      >
                        Related Actions
                      </p>
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          gap: "0.4rem",
                        }}
                      >
                        {pattern.relatedActions.map((action) => (
                          <Link
                            key={action.id}
                            href={`/actions/${action.id}`}
                            style={{
                              fontSize: "0.8125rem",
                              color: "var(--accent)",
                              textDecoration: "none",
                              padding: "0.2rem 0.5rem",
                              border: "1px solid rgba(255,255,255,0.12)",
                              borderRadius: 4,
                              background: "rgba(255,255,255,0.03)",
                            }}
                          >
                            {action.asset?.name
                              ? `${action.asset.name}${action.asset.ticker ? ` (${action.asset.ticker})` : ""}`
                              : action.id}
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}
              </Card>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
