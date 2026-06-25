"use client";
import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/app/components/Card";
import { TextField, TextArea } from "@/app/components/Field";
import { postJSON } from "@/lib/client";

interface SummarizeResult {
  themes: string[];
  linkedSkillSuggestions: string[];
}

function todayIso() {
  return new Date().toISOString();
}

export default function JournalNewPage() {
  const router = useRouter();

  // Required
  const [title, setTitle] = useState("");
  const [date] = useState(todayIso);

  // Optional text areas
  const [marketView, setMarketView] = useState("");
  const [macroThoughts, setMacroThoughts] = useState("");
  const [sectorThoughts, setSectorThoughts] = useState("");
  const [mistakesThisWeek, setMistakesThisWeek] = useState("");
  const [lessonsThisWeek, setLessonsThisWeek] = useState("");
  const [newIdeas, setNewIdeas] = useState("");
  const [tags, setTags] = useState("");

  // UI state
  const [titleError, setTitleError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [summarizing, setSummarizing] = useState(false);
  const [summarizeError, setSummarizeError] = useState("");
  const [summarizeResult, setSummarizeResult] =
    useState<SummarizeResult | null>(null);

  function buildTextFields() {
    return {
      ...(marketView.trim() ? { marketView: marketView.trim() } : {}),
      ...(macroThoughts.trim() ? { macroThoughts: macroThoughts.trim() } : {}),
      ...(sectorThoughts.trim()
        ? { sectorThoughts: sectorThoughts.trim() }
        : {}),
      ...(mistakesThisWeek.trim()
        ? { mistakesThisWeek: mistakesThisWeek.trim() }
        : {}),
      ...(lessonsThisWeek.trim()
        ? { lessonsThisWeek: lessonsThisWeek.trim() }
        : {}),
      ...(newIdeas.trim() ? { newIdeas: newIdeas.trim() } : {}),
    };
  }

  async function handleSummarize() {
    setSummarizing(true);
    setSummarizeResult(null);
    setSummarizeError("");
    try {
      const result = await postJSON<SummarizeResult>("/api/journal/summarize", {
        ...(title.trim() ? { title: title.trim() } : {}),
        ...buildTextFields(),
      });
      setSummarizeResult(result);
    } catch (err: unknown) {
      setSummarizeError(
        err instanceof Error ? err.message : "Could not summarize journal",
      );
    } finally {
      setSummarizing(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError("");

    if (!title.trim()) {
      setTitleError("Title is required.");
      return;
    }
    setTitleError("");

    const parsedTags = tags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    setSubmitting(true);
    try {
      const journal = await postJSON<{ id: string }>("/api/journal", {
        title: title.trim(),
        date,
        ...buildTextFields(),
        ...(parsedTags.length > 0 ? { tags: parsedTags } : {}),
      });
      router.push(`/journal/${journal.id}`);
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : "Unexpected error");
      setSubmitting(false);
    }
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
      <h1 style={{ fontSize: "1.375rem", fontWeight: 700 }}>
        New Journal Entry
      </h1>

      <form
        onSubmit={handleSubmit}
        style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}
      >
        <Card title="Entry details">
          <div
            style={{ display: "flex", flexDirection: "column", gap: "1rem" }}
          >
            <div>
              <TextField
                label="Title"
                value={title}
                onChange={(v) => {
                  setTitle(v);
                  if (v.trim()) setTitleError("");
                }}
                placeholder="e.g. Week 25 reflection"
              />
              {titleError && (
                <p
                  style={{
                    color: "var(--red)",
                    fontSize: "0.8125rem",
                    marginTop: "0.25rem",
                  }}
                >
                  {titleError}
                </p>
              )}
            </div>

            <TextField
              label="Tags"
              value={tags}
              onChange={setTags}
              placeholder="Comma-separated, e.g. macro, earnings"
              hint="Separate tags with commas"
            />
          </div>
        </Card>

        <Card title="Market reflection">
          <div
            style={{ display: "flex", flexDirection: "column", gap: "1rem" }}
          >
            <TextArea
              label="Market View"
              value={marketView}
              onChange={setMarketView}
              placeholder="What's your overall read on the market this week?"
              rows={4}
            />
            <TextArea
              label="Macro Thoughts"
              value={macroThoughts}
              onChange={setMacroThoughts}
              placeholder="Macro factors, rates, inflation, policy…"
              rows={4}
            />
            <TextArea
              label="Sector Thoughts"
              value={sectorThoughts}
              onChange={setSectorThoughts}
              placeholder="Sectors showing strength or weakness…"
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
              value={mistakesThisWeek}
              onChange={setMistakesThisWeek}
              placeholder="What mistakes did you make? Be honest."
              rows={4}
            />
            <TextArea
              label="Lessons This Week"
              value={lessonsThisWeek}
              onChange={setLessonsThisWeek}
              placeholder="Key takeaways and lessons learned…"
              rows={4}
            />
            <TextArea
              label="New Ideas"
              value={newIdeas}
              onChange={setNewIdeas}
              placeholder="Trade ideas, theses, things to research…"
              rows={4}
            />
          </div>
        </Card>

        {/* AI summarize */}
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <button
            type="button"
            onClick={handleSummarize}
            disabled={summarizing}
            style={{
              background: "transparent",
              border: "1px solid rgba(255,255,255,0.15)",
              color: "var(--muted)",
              borderRadius: 6,
              padding: "0.45rem 1rem",
              fontSize: "0.875rem",
              cursor: summarizing ? "not-allowed" : "pointer",
            }}
          >
            {summarizing ? "Thinking…" : "Summarize"}
          </button>
          <span style={{ color: "var(--muted)", fontSize: "0.8rem" }}>
            Extract themes and skill suggestions without blocking your save
          </span>
        </div>

        {summarizeError && (
          <p style={{ color: "var(--red)", fontSize: "0.8125rem" }}>
            {summarizeError}
          </p>
        )}

        {summarizeResult && (
          <Card title="AI Summary">
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "0.75rem",
              }}
            >
              {summarizeResult.themes.length > 0 && (
                <div>
                  <p
                    style={{
                      color: "var(--muted)",
                      fontSize: "0.8125rem",
                      marginBottom: "0.4rem",
                      textTransform: "uppercase",
                      letterSpacing: "0.04em",
                    }}
                  >
                    Themes
                  </p>
                  <ul
                    style={{
                      paddingLeft: "1.25rem",
                      display: "flex",
                      flexDirection: "column",
                      gap: "0.3rem",
                    }}
                  >
                    {summarizeResult.themes.map((t, i) => (
                      <li
                        key={i}
                        style={{ color: "var(--text)", fontSize: "0.9rem" }}
                      >
                        {t}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {summarizeResult.linkedSkillSuggestions.length > 0 && (
                <div>
                  <p
                    style={{
                      color: "var(--muted)",
                      fontSize: "0.8125rem",
                      marginBottom: "0.4rem",
                      textTransform: "uppercase",
                      letterSpacing: "0.04em",
                    }}
                  >
                    Skill Suggestions
                  </p>
                  <ul
                    style={{
                      paddingLeft: "1.25rem",
                      display: "flex",
                      flexDirection: "column",
                      gap: "0.3rem",
                    }}
                  >
                    {summarizeResult.linkedSkillSuggestions.map((s, i) => (
                      <li
                        key={i}
                        style={{ color: "var(--text)", fontSize: "0.9rem" }}
                      >
                        {s}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </Card>
        )}

        {submitError && (
          <p style={{ color: "var(--red)", fontSize: "0.875rem" }}>
            {submitError}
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
            type="submit"
            disabled={submitting}
            style={{
              background: "var(--accent)",
              color: "#fff",
              border: "none",
              borderRadius: 6,
              padding: "0.55rem 1.5rem",
              fontSize: "0.9375rem",
              fontWeight: 600,
              cursor: submitting ? "not-allowed" : "pointer",
              opacity: submitting ? 0.7 : 1,
            }}
          >
            {submitting ? "Saving…" : "Save Entry"}
          </button>
        </div>
      </form>
    </div>
  );
}
