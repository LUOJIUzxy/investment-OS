"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { getJSON, postJSON, patchJSON, deleteJSON } from "@/lib/client";
import { Card } from "@/app/components/Card";
import { TextArea, SelectField, TextField } from "@/app/components/Field";
import { INSIGHT_STATUSES } from "@/lib/types";
import KnowledgeNeighborhood from "@/app/components/KnowledgeNeighborhood";
import SuggestedLinksPanel from "@/app/components/SuggestedLinksPanel";

interface Insight {
  id: string;
  title: string;
  content: string;
  source: string;
  status: string;
  confidenceScore: number | null;
  version: number;
  previousVersionId?: string | null;
  tags: { name: string }[];
  updatedAt: string;
  deprecatedReason?: string | null;
  nextVersions?: { id: string; version: number; title: string }[];
}

export default function InsightDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [insight, setInsight] = useState<Insight | null>(null);
  const [newerVersions, setNewerVersions] = useState<
    { id: string; version: number; title: string }[]
  >([]);
  const [editing, setEditing] = useState(false);
  const [content, setContent] = useState("");
  // Meta-only state (lifecycle, stays on page via PATCH)
  const [status, setStatus] = useState("DRAFT");
  const [confidence, setConfidence] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const i = await getJSON<Insight>(`/api/insights/${id}`);
      setInsight(i);
      setContent(i.content);
      setStatus(i.status);
      setConfidence(i.confidenceScore != null ? String(i.confidenceScore) : "");
      setNewerVersions(i.nextVersions ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load insight");
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  /** Content revision — POST — creates a new version and navigates to it */
  async function saveRevision() {
    if (!insight) return;
    setError("");
    setSaving(true);
    try {
      const newInsight = await postJSON<Insight>(`/api/insights/${id}`, {
        title: insight.title,
        content,
        source: insight.source,
        status: insight.status,
        ...(insight.confidenceScore != null
          ? { confidenceScore: insight.confidenceScore }
          : {}),
        tags: insight.tags.map((t) => t.name),
      });
      router.push(`/insights/${newInsight.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save revision");
      setSaving(false);
    }
  }

  /** Lifecycle change (status / confidence) — PATCH meta — stays on same page */
  async function saveMeta() {
    setError("");
    setSaving(true);
    try {
      await patchJSON(`/api/insights/${id}`, {
        status,
        ...(confidence ? { confidenceScore: parseInt(confidence, 10) } : {}),
      });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to update");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!confirm("Delete this insight?")) return;
    try {
      await deleteJSON(`/api/insights/${id}`);
      router.push("/insights");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to delete");
    }
  }

  if (error && !insight)
    return (
      <main style={{ padding: "1.5rem" }}>
        <p role="alert" style={{ color: "var(--red)" }}>
          {error}
        </p>
      </main>
    );
  if (!insight) return <main style={{ padding: "1.5rem" }}>Loading…</main>;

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
        <h1 style={{ fontSize: "1.3rem", fontWeight: 700 }}>{insight.title}</h1>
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
          v{insight.version}
        </span>
      </div>
      <div
        style={{ color: "var(--muted)", fontSize: "0.8rem", marginBottom: 8 }}
      >
        {insight.source} · {insight.status}
        {insight.confidenceScore != null
          ? ` · confidence ${insight.confidenceScore}/100`
          : ""}
        {insight.tags.length
          ? ` · ${insight.tags.map((t) => t.name).join(", ")}`
          : ""}
      </div>
      {insight.status === "DEPRECATED" && (
        <p
          style={{
            fontSize: "0.75rem",
            color: "var(--muted)",
            fontStyle: "italic",
          }}
        >
          Deprecated
          {insight.deprecatedReason ? ` — ${insight.deprecatedReason}` : ""}
        </p>
      )}

      {/* Version chain */}
      {(insight.previousVersionId || newerVersions.length > 0) && (
        <Card title="Version chain" style={{ marginBottom: "1rem" }}>
          <div
            style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}
          >
            {insight.previousVersionId && (
              <p style={{ fontSize: "0.875rem" }}>
                <span style={{ color: "var(--muted)" }}>
                  Previous version:{" "}
                </span>
                <Link
                  href={`/insights/${insight.previousVersionId}`}
                  style={{ color: "var(--accent)" }}
                >
                  {insight.previousVersionId}
                </Link>
              </p>
            )}
            {newerVersions.map((nv) => (
              <p key={nv.id} style={{ fontSize: "0.875rem" }}>
                <span style={{ color: "var(--muted)" }}>
                  Superseded by (v{nv.version}):{" "}
                </span>
                <Link
                  href={`/insights/${nv.id}`}
                  style={{ color: "var(--accent)" }}
                >
                  {nv.title}
                </Link>
              </p>
            ))}
          </div>
        </Card>
      )}

      <div style={{ opacity: insight.status === "DEPRECATED" ? 0.6 : 1 }}>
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
                    setContent(insight.content);
                  }}
                  style={btn("var(--panel)")}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <p style={{ whiteSpace: "pre-wrap" }}>{insight.content}</p>
          )}
        </Card>

        {/* Lifecycle — PATCH meta, stays on same page */}
        {!editing && (
          <Card title="Lifecycle" style={{ marginTop: "1rem" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <SelectField
                label="Status"
                value={status}
                onChange={setStatus}
                options={INSIGHT_STATUSES.map((s) => ({ value: s, label: s }))}
              />
              <TextField
                label="Confidence (0–100)"
                value={confidence}
                onChange={setConfidence}
                type="number"
                placeholder="e.g. 75"
              />
              <div>
                <button
                  onClick={saveMeta}
                  disabled={saving}
                  style={btn("var(--accent)")}
                >
                  {saving ? "Updating…" : "Update"}
                </button>
              </div>
            </div>
          </Card>
        )}

        <KnowledgeNeighborhood type="INSIGHT" id={id} />
        {insight && <SuggestedLinksPanel nodeType="INSIGHT" nodeId={id} />}

        {error && (
          <p role="alert" style={{ color: "var(--red)", fontSize: "0.85rem" }}>
            {error}
          </p>
        )}

        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          {!editing && (
            <button
              onClick={() => setEditing(true)}
              style={btn("var(--accent)")}
            >
              Edit
            </button>
          )}
          <button onClick={remove} style={btn("var(--red)")}>
            Delete
          </button>
        </div>
      </div>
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
