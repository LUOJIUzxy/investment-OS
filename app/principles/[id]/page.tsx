"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { getJSON, postJSON } from "@/lib/client";
import { Card } from "@/app/components/Card";
import { TextArea } from "@/app/components/Field";
import KnowledgeNeighborhood from "@/app/components/KnowledgeNeighborhood";
import SuggestedLinksPanel from "@/app/components/SuggestedLinksPanel";

interface Principle {
  id: string;
  title: string;
  content: string;
  status: string;
  confidenceScore: number | null;
  version: number;
  previousVersionId?: string | null;
  deprecatedReason: string | null;
  updatedAt: string;
  nextVersions?: { id: string; version: number; title: string }[];
}

export default function PrincipleDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [principle, setPrinciple] = useState<Principle | null>(null);
  const [newerVersions, setNewerVersions] = useState<
    { id: string; version: number; title: string }[]
  >([]);
  const [editing, setEditing] = useState(false);
  const [content, setContent] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const p = await getJSON<Principle>(`/api/principles/${id}`);
      setPrinciple(p);
      setContent(p.content);
      setNewerVersions(p.nextVersions ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load principle");
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  /** Content revision — POST — creates a new version and navigates to it */
  async function saveRevision() {
    if (!principle) return;
    setError("");
    setSaving(true);
    try {
      const newPrinciple = await postJSON<Principle>(`/api/principles/${id}`, {
        title: principle.title,
        content,
        status: principle.status,
        ...(principle.confidenceScore != null
          ? { confidenceScore: principle.confidenceScore }
          : {}),
      });
      router.push(`/principles/${newPrinciple.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save revision");
      setSaving(false);
    }
  }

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
      {/* Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "0.6rem",
          marginBottom: 4,
        }}
      >
        <h1 style={{ fontSize: "1.3rem", fontWeight: 700 }}>
          {principle.title}
        </h1>
        <span
          style={{
            fontSize: "0.8rem",
            fontWeight: 600,
            background: "rgba(255,255,255,0.08)",
            padding: "0.2rem 0.5rem",
            borderRadius: 4,
            color: "var(--muted)",
            fontFamily: "monospace",
          }}
        >
          v{principle.version}
        </span>
      </div>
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

      {/* Version chain */}
      {(principle.previousVersionId || newerVersions.length > 0) && (
        <Card title="Version chain" style={{ marginBottom: "1rem" }}>
          <div
            style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}
          >
            {principle.previousVersionId && (
              <p style={{ fontSize: "0.875rem" }}>
                <span style={{ color: "var(--muted)" }}>
                  Previous version:{" "}
                </span>
                <Link
                  href={`/principles/${principle.previousVersionId}`}
                  style={{ color: "var(--accent)" }}
                >
                  {principle.previousVersionId}
                </Link>
              </p>
            )}
            {newerVersions.map((nv) => (
              <p key={nv.id} style={{ fontSize: "0.875rem" }}>
                <span style={{ color: "var(--muted)" }}>
                  Superseded by (v{nv.version}):{" "}
                </span>
                <Link
                  href={`/principles/${nv.id}`}
                  style={{ color: "var(--accent)" }}
                >
                  {nv.title}
                </Link>
              </p>
            ))}
          </div>
        </Card>
      )}

      <div style={{ opacity: principle.status === "DEPRECATED" ? 0.6 : 1 }}>
        {/* Content — edit creates a new version */}
        <Card>
          {editing ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <TextArea
                label="Content"
                value={content}
                onChange={setContent}
                rows={6}
              />
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  onClick={saveRevision}
                  disabled={saving}
                  style={btn("var(--accent)")}
                >
                  {saving ? "Saving…" : "Save Revision"}
                </button>
                <button
                  onClick={() => {
                    setEditing(false);
                    setContent(principle.content);
                  }}
                  style={btn("var(--panel)")}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <>
              <p style={{ whiteSpace: "pre-wrap" }}>{principle.content}</p>
              <div style={{ marginTop: 12 }}>
                <button
                  onClick={() => setEditing(true)}
                  style={btn("var(--accent)")}
                >
                  Edit
                </button>
              </div>
            </>
          )}
        </Card>
      </div>

      {error && (
        <p
          role="alert"
          style={{
            color: "var(--red)",
            fontSize: "0.85rem",
            marginTop: "0.5rem",
          }}
        >
          {error}
        </p>
      )}

      <KnowledgeNeighborhood type="PRINCIPLE" id={id} />
      {principle && <SuggestedLinksPanel nodeType="PRINCIPLE" nodeId={id} />}
    </main>
  );
}

function btn(bg: string): React.CSSProperties {
  return {
    padding: "0.4rem 0.9rem",
    background: bg,
    color: "#fff",
    border: "none",
    borderRadius: 6,
    cursor: "pointer",
  };
}
