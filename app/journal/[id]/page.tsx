"use client";
import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Card } from "@/app/components/Card";
import { TextField, TextArea } from "@/app/components/Field";
import { getJSON, patchJSON } from "@/lib/client";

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
  createdAt: string;
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function DisplayField({
  label,
  value,
}: {
  label: string;
  value?: string | null;
}) {
  if (!value) return null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
      <span
        style={{
          color: "var(--muted)",
          fontSize: "0.8125rem",
          fontWeight: 500,
          textTransform: "uppercase",
          letterSpacing: "0.04em",
        }}
      >
        {label}
      </span>
      <p
        style={{
          color: "var(--text)",
          fontSize: "0.9375rem",
          lineHeight: 1.6,
          whiteSpace: "pre-wrap",
          margin: 0,
        }}
      >
        {value}
      </p>
    </div>
  );
}

export default function JournalDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [journal, setJournal] = useState<Journal | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);

  // Edit state
  const [editTitle, setEditTitle] = useState("");
  const [editMarketView, setEditMarketView] = useState("");
  const [editMacroThoughts, setEditMacroThoughts] = useState("");
  const [editSectorThoughts, setEditSectorThoughts] = useState("");
  const [editMistakesThisWeek, setEditMistakesThisWeek] = useState("");
  const [editLessonsThisWeek, setEditLessonsThisWeek] = useState("");
  const [editNewIdeas, setEditNewIdeas] = useState("");
  const [editTitleError, setEditTitleError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  useEffect(() => {
    getJSON<Journal>(`/api/journal/${id}`)
      .then((j) => {
        setJournal(j);
        setEditTitle(j.title);
        setEditMarketView(j.marketView ?? "");
        setEditMacroThoughts(j.macroThoughts ?? "");
        setEditSectorThoughts(j.sectorThoughts ?? "");
        setEditMistakesThisWeek(j.mistakesThisWeek ?? "");
        setEditLessonsThisWeek(j.lessonsThisWeek ?? "");
        setEditNewIdeas(j.newIdeas ?? "");
      })
      .catch((err: unknown) =>
        setError(
          err instanceof Error ? err.message : "Failed to load journal entry",
        ),
      )
      .finally(() => setLoading(false));
  }, [id]);

  async function handleSave() {
    if (!editTitle.trim()) {
      setEditTitleError("Title is required.");
      return;
    }
    setEditTitleError("");
    setSaving(true);
    setSaveError("");
    try {
      const updated = await patchJSON<Journal>(`/api/journal/${id}`, {
        title: editTitle.trim(),
        ...(editMarketView.trim() ? { marketView: editMarketView.trim() } : {}),
        ...(editMacroThoughts.trim()
          ? { macroThoughts: editMacroThoughts.trim() }
          : {}),
        ...(editSectorThoughts.trim()
          ? { sectorThoughts: editSectorThoughts.trim() }
          : {}),
        ...(editMistakesThisWeek.trim()
          ? { mistakesThisWeek: editMistakesThisWeek.trim() }
          : {}),
        ...(editLessonsThisWeek.trim()
          ? { lessonsThisWeek: editLessonsThisWeek.trim() }
          : {}),
        ...(editNewIdeas.trim() ? { newIdeas: editNewIdeas.trim() } : {}),
      });
      setJournal(updated);
      setEditing(false);
    } catch (err: unknown) {
      setSaveError(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div style={{ padding: "2rem 1.5rem" }}>
        <p style={{ color: "var(--muted)" }}>Loading…</p>
      </div>
    );
  }

  if (error || !journal) {
    return (
      <div style={{ padding: "2rem 1.5rem" }}>
        <p style={{ color: "var(--red)" }}>
          {error || "Journal entry not found."}
        </p>
        <Link
          href="/journal"
          style={{ color: "var(--muted)", fontSize: "0.875rem" }}
        >
          ← Back to Journal
        </Link>
      </div>
    );
  }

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
        <Link
          href="/journal"
          style={{
            color: "var(--muted)",
            textDecoration: "none",
            fontSize: "0.875rem",
          }}
        >
          ← Journal
        </Link>
        <div style={{ flex: 1 }} />
        {!editing && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            style={{
              background: "transparent",
              border: "1px solid rgba(255,255,255,0.15)",
              color: "var(--muted)",
              borderRadius: 6,
              padding: "0.4rem 0.9rem",
              fontSize: "0.875rem",
              cursor: "pointer",
            }}
          >
            Edit
          </button>
        )}
      </div>

      {!editing ? (
        <>
          <div>
            <h1 style={{ fontSize: "1.375rem", fontWeight: 700 }}>
              {journal.title}
            </h1>
            <p
              style={{
                color: "var(--muted)",
                fontSize: "0.875rem",
                marginTop: "0.25rem",
              }}
            >
              {formatDate(journal.date)}
            </p>
          </div>

          {(journal.marketView ||
            journal.macroThoughts ||
            journal.sectorThoughts) && (
            <Card title="Market reflection">
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "1.25rem",
                }}
              >
                <DisplayField label="Market View" value={journal.marketView} />
                <DisplayField
                  label="Macro Thoughts"
                  value={journal.macroThoughts}
                />
                <DisplayField
                  label="Sector Thoughts"
                  value={journal.sectorThoughts}
                />
              </div>
            </Card>
          )}

          {(journal.mistakesThisWeek ||
            journal.lessonsThisWeek ||
            journal.newIdeas) && (
            <Card title="Learning & ideas">
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "1.25rem",
                }}
              >
                <DisplayField
                  label="Mistakes This Week"
                  value={journal.mistakesThisWeek}
                />
                <DisplayField
                  label="Lessons This Week"
                  value={journal.lessonsThisWeek}
                />
                <DisplayField label="New Ideas" value={journal.newIdeas} />
              </div>
            </Card>
          )}

          {journal.tags.length > 0 && (
            <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
              {journal.tags.map((t) => (
                <span
                  key={t.id}
                  style={{
                    fontSize: "0.8125rem",
                    background: "rgba(255,255,255,0.07)",
                    borderRadius: 4,
                    padding: "0.25rem 0.6rem",
                    color: "var(--muted)",
                  }}
                >
                  {t.name}
                </span>
              ))}
            </div>
          )}
        </>
      ) : (
        <>
          <h1 style={{ fontSize: "1.375rem", fontWeight: 700 }}>
            Edit Journal Entry
          </h1>

          <Card title="Entry details">
            <div>
              <TextField
                label="Title"
                value={editTitle}
                onChange={(v) => {
                  setEditTitle(v);
                  if (v.trim()) setEditTitleError("");
                }}
                placeholder="Entry title"
              />
              {editTitleError && (
                <p
                  style={{
                    color: "var(--red)",
                    fontSize: "0.8125rem",
                    marginTop: "0.25rem",
                  }}
                >
                  {editTitleError}
                </p>
              )}
            </div>
          </Card>

          <Card title="Market reflection">
            <div
              style={{ display: "flex", flexDirection: "column", gap: "1rem" }}
            >
              <TextArea
                label="Market View"
                value={editMarketView}
                onChange={setEditMarketView}
                rows={4}
              />
              <TextArea
                label="Macro Thoughts"
                value={editMacroThoughts}
                onChange={setEditMacroThoughts}
                rows={4}
              />
              <TextArea
                label="Sector Thoughts"
                value={editSectorThoughts}
                onChange={setEditSectorThoughts}
                rows={4}
              />
            </div>
          </Card>

          <Card title="Learning & ideas">
            <div
              style={{ display: "flex", flexDirection: "column", gap: "1rem" }}
            >
              <TextArea
                label="Mistakes This Week"
                value={editMistakesThisWeek}
                onChange={setEditMistakesThisWeek}
                rows={4}
              />
              <TextArea
                label="Lessons This Week"
                value={editLessonsThisWeek}
                onChange={setEditLessonsThisWeek}
                rows={4}
              />
              <TextArea
                label="New Ideas"
                value={editNewIdeas}
                onChange={setEditNewIdeas}
                rows={4}
              />
            </div>
          </Card>

          {saveError && (
            <p style={{ color: "var(--red)", fontSize: "0.875rem" }}>
              {saveError}
            </p>
          )}

          <div
            style={{
              display: "flex",
              gap: "0.75rem",
              justifyContent: "flex-end",
            }}
          >
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setEditTitleError("");
                setSaveError("");
              }}
              style={{
                background: "transparent",
                border: "1px solid rgba(255,255,255,0.15)",
                color: "var(--muted)",
                borderRadius: 6,
                padding: "0.5rem 1.1rem",
                fontSize: "0.875rem",
                cursor: "pointer",
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              style={{
                background: "var(--accent)",
                color: "#fff",
                border: "none",
                borderRadius: 6,
                padding: "0.5rem 1.5rem",
                fontSize: "0.9375rem",
                fontWeight: 600,
                cursor: saving ? "not-allowed" : "pointer",
                opacity: saving ? 0.7 : 1,
              }}
            >
              {saving ? "Saving…" : "Save Changes"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
