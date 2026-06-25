"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Card } from "@/app/components/Card";
import { getJSON } from "@/lib/client";

interface Tag {
  id: string;
  name: string;
}

interface Journal {
  id: string;
  title: string;
  date: string;
  marketView?: string | null;
  macroThoughts?: string | null;
  sectorThoughts?: string | null;
  mistakesThisWeek?: string | null;
  lessonsThisWeek?: string | null;
  newIdeas?: string | null;
  tags: Tag[];
}

function snippet(j: Journal): string {
  const field =
    j.marketView ||
    j.macroThoughts ||
    j.sectorThoughts ||
    j.mistakesThisWeek ||
    j.lessonsThisWeek ||
    j.newIdeas;
  if (!field) return "";
  return field.length > 120 ? field.slice(0, 120) + "…" : field;
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export default function JournalListPage() {
  const [journals, setJournals] = useState<Journal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    getJSON<Journal[]>("/api/journal")
      .then(setJournals)
      .catch((err: unknown) =>
        setError(
          err instanceof Error ? err.message : "Failed to load journals",
        ),
      )
      .finally(() => setLoading(false));
  }, []);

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
        <h1 style={{ fontSize: "1.375rem", fontWeight: 700, flex: 1 }}>
          Journal
        </h1>
        <Link
          href="/journal/new"
          style={{
            background: "var(--accent)",
            color: "#fff",
            textDecoration: "none",
            borderRadius: 6,
            padding: "0.45rem 1.1rem",
            fontSize: "0.875rem",
            fontWeight: 600,
          }}
        >
          New entry
        </Link>
      </div>

      {loading && (
        <p style={{ color: "var(--muted)", fontSize: "0.9rem" }}>Loading…</p>
      )}
      {error && (
        <p style={{ color: "var(--red)", fontSize: "0.875rem" }}>{error}</p>
      )}

      {!loading && !error && journals.length === 0 && (
        <Card>
          <p
            style={{
              color: "var(--muted)",
              fontSize: "0.9375rem",
              textAlign: "center",
              padding: "1.5rem 0",
            }}
          >
            No journal entries yet — write your first one.
          </p>
        </Card>
      )}

      {journals.map((j) => (
        <Link
          key={j.id}
          href={`/journal/${j.id}`}
          style={{ textDecoration: "none" }}
        >
          <Card
            style={{
              cursor: "pointer",
              transition: "border-color 0.15s",
            }}
          >
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "0.5rem",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "baseline",
                  gap: "0.75rem",
                }}
              >
                <span
                  style={{
                    fontSize: "1rem",
                    fontWeight: 600,
                    color: "var(--text)",
                  }}
                >
                  {j.title}
                </span>
                <span style={{ fontSize: "0.8125rem", color: "var(--muted)" }}>
                  {formatDate(j.date)}
                </span>
              </div>

              {snippet(j) && (
                <p
                  style={{
                    fontSize: "0.875rem",
                    color: "var(--muted)",
                    margin: 0,
                    lineHeight: 1.5,
                  }}
                >
                  {snippet(j)}
                </p>
              )}

              {j.tags.length > 0 && (
                <div
                  style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}
                >
                  {j.tags.map((t) => (
                    <span
                      key={t.id}
                      style={{
                        fontSize: "0.75rem",
                        background: "rgba(255,255,255,0.07)",
                        borderRadius: 4,
                        padding: "0.2rem 0.5rem",
                        color: "var(--muted)",
                      }}
                    >
                      {t.name}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </Card>
        </Link>
      ))}
    </div>
  );
}
