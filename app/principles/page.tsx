"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { getJSON } from "@/lib/client";
import { Card } from "@/app/components/Card";
import { SelectField } from "@/app/components/Field";
import { PRINCIPLE_STATUSES } from "@/lib/types";

interface Principle {
  id: string;
  title: string;
  status: string;
  confidenceScore: number | null;
  updatedAt: string;
}

const ANY = "ANY";

export default function PrinciplesPage() {
  const [items, setItems] = useState<Principle[]>([]);
  const [status, setStatus] = useState(ANY);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (status !== ANY) params.set("status", status);
    try {
      setItems(
        await getJSON<Principle[]>(`/api/principles?${params.toString()}`),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load principles");
    }
  }, [status]);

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
        <h1 style={{ fontSize: "1.25rem", fontWeight: 700 }}>Principles</h1>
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
            ...PRINCIPLE_STATUSES.map((s) => ({ value: s, label: s })),
          ]}
        />
      </div>

      {error && (
        <p role="alert" style={{ color: "var(--red)" }}>
          {error}
        </p>
      )}

      {items.length === 0 ? (
        <p style={{ color: "var(--muted)" }}>
          No principles yet — distill one from a conversation, or add one
          manually.
        </p>
      ) : (
        items.map((p) => (
          <Link
            key={p.id}
            href={`/principles/${p.id}`}
            style={{ textDecoration: "none" }}
          >
            <Card>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <strong style={{ color: "var(--text)" }}>{p.title}</strong>
                <span style={{ color: "var(--muted)", fontSize: "0.8rem" }}>
                  {p.status}
                </span>
              </div>
              <div
                style={{
                  color: "var(--muted)",
                  fontSize: "0.8rem",
                  marginTop: 4,
                }}
              >
                {p.confidenceScore != null
                  ? `confidence ${p.confidenceScore}/100`
                  : ""}
              </div>
            </Card>
          </Link>
        ))
      )}
    </main>
  );
}
