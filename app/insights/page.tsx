"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { getJSON } from "@/lib/client";
import { Card } from "@/app/components/Card";
import { SelectField, TextField } from "@/app/components/Field";
import { INSIGHT_SOURCES, INSIGHT_STATUSES } from "@/lib/types";

interface Insight {
  id: string;
  title: string;
  source: string;
  status: string;
  confidence: number | null;
  updatedAt: string;
  tags: { name: string }[];
}

const ANY = "ANY";

export default function InsightsPage() {
  const [items, setItems] = useState<Insight[]>([]);
  const [status, setStatus] = useState(ANY);
  const [source, setSource] = useState(ANY);
  const [tag, setTag] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (status !== ANY) params.set("status", status);
    if (source !== ANY) params.set("source", source);
    if (tag.trim()) params.set("tag", tag.trim());
    try {
      setItems(await getJSON<Insight[]>(`/api/insights?${params.toString()}`));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load insights");
    }
  }, [status, source, tag]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <main style={{ padding: "1.5rem", maxWidth: 860, margin: "0 auto" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <h1 style={{ fontSize: "1.25rem", fontWeight: 700 }}>Insights</h1>
        <Link href="/insights/new" style={{ color: "var(--accent)" }}>
          + New insight
        </Link>
      </div>

      <div
        style={{ display: "flex", gap: 12, flexWrap: "wrap", margin: "1rem 0" }}
      >
        <SelectField
          label="Status"
          value={status}
          onChange={setStatus}
          options={[
            { value: ANY, label: "Any" },
            ...INSIGHT_STATUSES.map((s) => ({ value: s, label: s })),
          ]}
        />
        <SelectField
          label="Source"
          value={source}
          onChange={setSource}
          options={[
            { value: ANY, label: "Any" },
            ...INSIGHT_SOURCES.map((s) => ({ value: s, label: s })),
          ]}
        />
        <TextField label="Tag" value={tag} onChange={setTag} />
      </div>

      {error && (
        <p role="alert" style={{ color: "var(--red)" }}>
          {error}
        </p>
      )}

      {items.length === 0 ? (
        <p style={{ color: "var(--muted)" }}>
          No insights yet — distill one from a conversation, or add one
          manually.
        </p>
      ) : (
        items.map((i) => (
          <Link
            key={i.id}
            href={`/insights/${i.id}`}
            style={{ textDecoration: "none" }}
          >
            <Card>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <strong style={{ color: "var(--text)" }}>{i.title}</strong>
                <span style={{ color: "var(--muted)", fontSize: "0.8rem" }}>
                  {i.status}
                </span>
              </div>
              <div
                style={{
                  color: "var(--muted)",
                  fontSize: "0.8rem",
                  marginTop: 4,
                }}
              >
                {i.source}
                {i.confidence ? ` · confidence ${i.confidence}/5` : ""}
                {i.tags.length
                  ? ` · ${i.tags.map((t) => t.name).join(", ")}`
                  : ""}
              </div>
            </Card>
          </Link>
        ))
      )}
    </main>
  );
}
