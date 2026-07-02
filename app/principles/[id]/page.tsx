"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { getJSON } from "@/lib/client";
import { Card } from "@/app/components/Card";
import KnowledgeNeighborhood from "@/app/components/KnowledgeNeighborhood";

interface Principle {
  id: string;
  title: string;
  content: string;
  status: string;
  confidenceScore: number | null;
  confidenceReason: string | null;
  deprecatedReason: string | null;
  updatedAt: string;
}

export default function PrincipleDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [principle, setPrinciple] = useState<Principle | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const p = await getJSON<Principle>(`/api/principles/${id}`);
      setPrinciple(p);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load principle");
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  if (error && !principle)
    return (
      <main style={{ padding: "1.5rem" }}>
        <p role="alert" style={{ color: "var(--red)" }}>
          {error}
        </p>
      </main>
    );
  if (!principle) return <main style={{ padding: "1.5rem" }}>Loading…</main>;

  return (
    <main style={{ padding: "1.5rem", maxWidth: 760, margin: "0 auto" }}>
      <h1 style={{ fontSize: "1.3rem", fontWeight: 700 }}>{principle.title}</h1>
      <div
        style={{ color: "var(--muted)", fontSize: "0.8rem", marginBottom: 8 }}
      >
        {principle.status}
        {principle.confidenceScore != null
          ? ` · confidence ${principle.confidenceScore}/100`
          : ""}
      </div>
      {principle.status === "DEPRECATED" && (
        <p
          style={{
            fontSize: "0.75rem",
            color: "var(--muted)",
            fontStyle: "italic",
          }}
        >
          Deprecated
          {principle.deprecatedReason ? ` — ${principle.deprecatedReason}` : ""}
        </p>
      )}

      <div style={{ opacity: principle.status === "DEPRECATED" ? 0.6 : 1 }}>
        <Card>
          <p style={{ whiteSpace: "pre-wrap" }}>{principle.content}</p>
        </Card>

        {error && (
          <p role="alert" style={{ color: "var(--red)", fontSize: "0.85rem" }}>
            {error}
          </p>
        )}

        <KnowledgeNeighborhood type="PRINCIPLE" id={id} />
      </div>
    </main>
  );
}
