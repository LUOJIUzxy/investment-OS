"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { postJSON } from "@/lib/client";
import { Card } from "@/app/components/Card";
import { TextField, TextArea, SelectField } from "@/app/components/Field";
import { INSIGHT_SOURCES, INSIGHT_STATUSES } from "@/lib/types";

interface Insight {
  id: string;
}

export default function NewInsightPage() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [source, setSource] = useState("MANUAL");
  const [status, setStatus] = useState("DRAFT");
  const [confidence, setConfidence] = useState("");
  const [tags, setTags] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!title.trim()) {
      setError("Title is required.");
      return;
    }
    if (!content.trim()) {
      setError("Content is required.");
      return;
    }
    setSaving(true);
    try {
      const created = await postJSON<Insight>("/api/insights", {
        title: title.trim(),
        content: content.trim(),
        source,
        status,
        ...(confidence ? { confidence: parseInt(confidence, 10) } : {}),
        ...(tags.trim()
          ? {
              tags: tags
                .split(",")
                .map((t) => t.trim())
                .filter(Boolean),
            }
          : {}),
      });
      router.push(`/insights/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save");
      setSaving(false);
    }
  }

  return (
    <main style={{ padding: "1.5rem", maxWidth: 720, margin: "0 auto" }}>
      <h1 style={{ fontSize: "1.25rem", fontWeight: 700 }}>New insight</h1>
      <Card>
        <form
          onSubmit={handleSubmit}
          style={{ display: "flex", flexDirection: "column", gap: 12 }}
        >
          <TextField label="Title" value={title} onChange={setTitle} />
          <TextArea
            label="Content"
            value={content}
            onChange={setContent}
            rows={6}
            hint="The mental model, belief, or cognitive upgrade — be specific and personal."
          />
          <SelectField
            label="Source"
            value={source}
            onChange={setSource}
            options={INSIGHT_SOURCES.map((s) => ({ value: s, label: s }))}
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
          <TextField
            label="Tags"
            value={tags}
            onChange={setTags}
            hint="Comma-separated"
          />
          {error && (
            <p
              role="alert"
              style={{ color: "var(--red)", fontSize: "0.85rem" }}
            >
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={saving}
            style={{
              padding: "0.5rem 1rem",
              background: "var(--accent)",
              color: "#fff",
              border: "none",
              borderRadius: 6,
              cursor: "pointer",
              alignSelf: "flex-start",
            }}
          >
            {saving ? "Saving…" : "Save insight"}
          </button>
        </form>
      </Card>
    </main>
  );
}
