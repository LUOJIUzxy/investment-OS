"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { getJSON, patchJSON, deleteJSON } from "@/lib/client";
import { Card } from "@/app/components/Card";
import { TextArea, SelectField } from "@/app/components/Field";
import { INSIGHT_STATUSES } from "@/lib/types";
import { parseIds } from "@/lib/storage/json";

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
}

/** Render a group of related-object references; link the ones with a detail route. */
function RelatedLinks({
  label,
  ids,
  hrefBase,
}: {
  label: string;
  ids: string[];
  hrefBase?: string;
}) {
  if (ids.length === 0) return null;
  return (
    <div style={{ marginTop: 6, fontSize: "0.8rem" }}>
      <span style={{ color: "var(--muted)" }}>{label}: </span>
      {ids.map((id, idx) => (
        <span key={id}>
          {idx > 0 && ", "}
          {hrefBase ? (
            <Link href={`${hrefBase}/${id}`} style={{ color: "var(--accent)" }}>
              {id.slice(0, 8)}
            </Link>
          ) : (
            <code>{id.slice(0, 8)}</code>
          )}
        </span>
      ))}
    </div>
  );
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

      <Card title="Linked knowledge">
        <RelatedLinks
          label="Conversations"
          ids={parseIds(insight.relatedConversationIds)}
        />
        <RelatedLinks
          label="Actions"
          ids={parseIds(insight.relatedActionIds)}
          hrefBase="/actions"
        />
        <RelatedLinks
          label="Skills"
          ids={parseIds(insight.relatedSkillIds)}
          hrefBase="/skills"
        />
        <RelatedLinks
          label="Insights"
          ids={parseIds(insight.relatedInsightIds)}
          hrefBase="/insights"
        />
        <RelatedLinks
          label="Reviews"
          ids={parseIds(insight.relatedReviewIds)}
        />
        {parseIds(insight.relatedConversationIds).length === 0 &&
          parseIds(insight.relatedActionIds).length === 0 &&
          parseIds(insight.relatedSkillIds).length === 0 &&
          parseIds(insight.relatedInsightIds).length === 0 &&
          parseIds(insight.relatedReviewIds).length === 0 && (
            <p style={{ color: "var(--muted)", fontSize: "0.8rem" }}>
              No links yet.
            </p>
          )}
      </Card>

      {error && (
        <p role="alert" style={{ color: "var(--red)", fontSize: "0.85rem" }}>
          {error}
        </p>
      )}

      <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
        {!editing && (
          <button onClick={() => setEditing(true)} style={btn("var(--accent)")}>
            Edit
          </button>
        )}
        <button onClick={remove} style={btn("var(--red)")}>
          Delete
        </button>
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
