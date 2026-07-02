"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { getJSON } from "@/lib/client";
import { Card } from "@/app/components/Card";
import { TrafficLight } from "@/app/components/TrafficLight";
import type { TrafficLightValue } from "@/app/components/TrafficLight";
import KnowledgeNeighborhood from "@/app/components/KnowledgeNeighborhood";

interface MistakePattern {
  id: string;
  key: string;
  name: string;
  description?: string | null;
  severity: "LOW" | "MEDIUM" | "HIGH";
  occurrenceCount: number;
  cumulativeImpact: number;
  lastSeen?: string | null;
  confidenceScore?: number | null;
  confidenceReason?: string | null;
  deprecatedAt?: string | null;
  deprecatedReason?: string | null;
  createdAt: string;
  updatedAt: string;
}

function severityToLight(severity: string): TrafficLightValue {
  if (severity === "HIGH") return "RED";
  if (severity === "MEDIUM") return "YELLOW";
  return "GREEN";
}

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

export default function PatternDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [pattern, setPattern] = useState<MistakePattern | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    getJSON<MistakePattern>(`/api/patterns/${id}`)
      .then(setPattern)
      .catch((e: Error) => setError(e.message));
  }, [id]);

  if (error)
    return (
      <main style={{ padding: "1.5rem" }}>
        <p role="alert" style={{ color: "var(--red)" }}>
          {error}
        </p>
      </main>
    );
  if (!pattern) return <main style={{ padding: "1.5rem" }}>Loading…</main>;

  const isDeprecated = pattern.deprecatedAt != null;

  return (
    <main
      style={{
        maxWidth: 860,
        margin: "0 auto",
        padding: "2rem 1.5rem",
        display: "flex",
        flexDirection: "column",
        gap: "1.5rem",
      }}
    >
      {/* Back navigation */}
      <Link
        href="/patterns"
        style={{
          color: "var(--muted)",
          fontSize: "0.875rem",
          textDecoration: "none",
        }}
      >
        ← Behavioral Patterns
      </Link>

      {/* Deprecation notice — rendered outside the dimmed wrapper so it's always legible */}
      {isDeprecated && (
        <p
          style={{
            fontSize: "0.75rem",
            color: "var(--muted)",
            fontStyle: "italic",
          }}
        >
          Deprecated
          {pattern.deprecatedReason ? ` — ${pattern.deprecatedReason}` : ""}
        </p>
      )}

      {/* Main content: deemphasized when deprecated */}
      <div style={{ opacity: isDeprecated ? 0.6 : 1 }}>
        <Card>
          {/* Header: name + key stats */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              flexWrap: "wrap",
              gap: "0.5rem",
              marginBottom: "0.75rem",
            }}
          >
            <h1
              style={{
                fontSize: "1.3rem",
                fontWeight: 700,
                color: "var(--text)",
                margin: 0,
              }}
            >
              {pattern.name}
            </h1>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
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
              {pattern.confidenceScore != null && (
                <span>
                  Confidence:{" "}
                  <strong style={{ color: "var(--text)" }}>
                    {pattern.confidenceScore}/100
                  </strong>
                </span>
              )}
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
                lineHeight: 1.5,
                marginBottom: 0,
              }}
            >
              {pattern.description}
            </p>
          )}
        </Card>

        {/* Knowledge graph relationships */}
        <div style={{ marginTop: "1.25rem" }}>
          <KnowledgeNeighborhood type="MISTAKE_PATTERN" id={id} />
        </div>
      </div>
    </main>
  );
}
