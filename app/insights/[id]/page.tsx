"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { getJSON, patchJSON, deleteJSON } from "@/lib/client";
import { Card } from "@/app/components/Card";
import { TextArea, SelectField } from "@/app/components/Field";
import { INSIGHT_STATUSES } from "@/lib/types";

interface Insight {
  id: string;
  title: string;
  content: string;
  source: string;
  status: string;
  confidence: number | null;
  tags: { name: string }[];
  relatedActionIds: string;
  relatedSkillIds: string;
  relatedInsightIds: string;
  relatedConversationIds: string;
  relatedReviewIds: string;
  updatedAt: string;
  deprecatedReason?: string | null;
}

interface RelatedNode {
  linkId: string;
  relationType: string;
  reason: string | null;
  confidenceScore: number | null;
  direction: "out" | "in";
  node: { type: string; id: string; label: string };
}

export default function InsightDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [insight, setInsight] = useState<Insight | null>(null);
  const [editing, setEditing] = useState(false);
  const [content, setContent] = useState("");
  const [status, setStatus] = useState("DRAFT");
  const [confidence, setConfidence] = useState("");
  const [error, setError] = useState("");
  const [related, setRelated] = useState<RelatedNode[]>([]);

  const load = useCallback(async () => {
    try {
      const i = await getJSON<Insight>(`/api/insights/${id}`);
      setInsight(i);
      setContent(i.content);
      setStatus(i.status);
      setConfidence(i.confidence ? String(i.confidence) : "");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load insight");
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!id) return;
    getJSON<RelatedNode[]>(`/api/knowledge-links?type=INSIGHT&id=${id}`)
      .then(setRelated)
      .catch(() => setRelated([]));
  }, [id]);

  async function save() {
    try {
      await patchJSON(`/api/insights/${id}`, {
        content,
        status,
        ...(confidence ? { confidence: parseInt(confidence, 10) } : {}),
      });
      setEditing(false);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save");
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
      <h1 style={{ fontSize: "1.3rem", fontWeight: 700 }}>{insight.title}</h1>
      <div
        style={{ color: "var(--muted)", fontSize: "0.8rem", marginBottom: 8 }}
      >
        {insight.source} · {insight.status}
        {insight.confidence ? ` · confidence ${insight.confidence}/5` : ""}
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

      <div style={{ opacity: insight.status === "DEPRECATED" ? 0.6 : 1 }}>
        <Card>
          {editing ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <TextArea
                label="Content"
                value={content}
                onChange={setContent}
                rows={6}
              />
              <SelectField
                label="Status"
                value={status}
                onChange={setStatus}
                options={INSIGHT_STATUSES.map((s) => ({ value: s, label: s }))}
              />
              <SelectField
                label="Confidence"
                value={confidence}
                onChange={setConfidence}
                options={[
                  { value: "", label: "—" },
                  ...[1, 2, 3, 4, 5].map((n) => ({
                    value: String(n),
                    label: `${n}/5`,
                  })),
                ]}
              />
              <div style={{ display: "flex", gap: 8 }}>
                <button onClick={save} style={btn("var(--accent)")}>
                  Save
                </button>
                <button
                  onClick={() => setEditing(false)}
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

        {related.length > 0 && (
          <Card title="Related knowledge">
            {related.map((r) => (
              <p key={r.linkId} style={{ fontSize: "0.8rem", margin: "4px 0" }}>
                <span style={{ color: "var(--muted)" }}>
                  {r.direction === "out" ? "→" : "←"}{" "}
                  {r.relationType.toLowerCase().replace(/_/g, " ")} (
                  {r.node.type.toLowerCase()}):
                </span>{" "}
                {r.node.label}
                {r.reason ? ` — ${r.reason}` : ""}
              </p>
            ))}
          </Card>
        )}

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
