"use client";
import React, { useEffect, useState } from "react";
import { Card } from "@/app/components/Card";
import { SelectField, TextArea, TextField } from "@/app/components/Field";
import { getJSON, patchJSON } from "@/lib/client";
import type { ModelOption } from "@/lib/ai/config";

interface UserProfile {
  id: string;
  displayName?: string;
  methodologyNotes?: string;
  riskTolerance?: string;
  updatedAt: string;
}

interface AiConfigResponse {
  selectedModel: string;
  anthropicApiKey: string | null;
  openaiApiKey: string | null;
  models: ModelOption[];
}

const riskOptions = [
  { value: "", label: "Not set" },
  { value: "Conservative", label: "Conservative" },
  { value: "Moderate", label: "Moderate" },
  { value: "Aggressive", label: "Aggressive" },
];

export default function SettingsPage() {
  const [displayName, setDisplayName] = useState("");
  const [methodologyNotes, setMethodologyNotes] = useState("");
  const [riskTolerance, setRiskTolerance] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedModel, setSelectedModel] = useState("claude-opus-4-8");
  const [anthropicApiKey, setAnthropicApiKey] = useState("");
  const [openaiApiKey, setOpenaiApiKey] = useState("");
  const [modelOptions, setModelOptions] = useState<
    { value: string; label: string }[]
  >([]);
  const [aiLoading, setAiLoading] = useState(true);
  const [aiSaving, setAiSaving] = useState(false);
  const [aiSaved, setAiSaved] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  useEffect(() => {
    getJSON<UserProfile>("/api/profile")
      .then((profile) => {
        setDisplayName(profile.displayName ?? "");
        setMethodologyNotes(profile.methodologyNotes ?? "");
        setRiskTolerance(profile.riskTolerance ?? "");
      })
      .catch((e: unknown) =>
        setError(e instanceof Error ? e.message : "Load failed"),
      )
      .finally(() => setLoading(false));

    getJSON<AiConfigResponse>("/api/ai-config")
      .then((cfg) => {
        setSelectedModel(cfg.selectedModel);
        setAnthropicApiKey(cfg.anthropicApiKey ?? "");
        setOpenaiApiKey(cfg.openaiApiKey ?? "");
        setModelOptions(
          cfg.models.map((m) => ({
            value: m.id,
            label: `${m.label} (${m.provider})`,
          })),
        );
      })
      .catch((e: unknown) =>
        setAiError(e instanceof Error ? e.message : "Load failed"),
      )
      .finally(() => setAiLoading(false));
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      await patchJSON<UserProfile>("/api/profile", {
        displayName: displayName || undefined,
        methodologyNotes: methodologyNotes || undefined,
        riskTolerance: riskTolerance || undefined,
      });
      setSaved(true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  async function handleAiSave(e: React.FormEvent) {
    e.preventDefault();
    setAiSaving(true);
    setAiSaved(false);
    setAiError(null);
    try {
      await patchJSON("/api/ai-config", {
        selectedModel,
        anthropicApiKey,
        openaiApiKey,
      });
      setAiSaved(true);
    } catch (err: unknown) {
      setAiError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setAiSaving(false);
    }
  }

  const saveBtn = (saving: boolean, label = "Save") => (
    <button
      type="submit"
      disabled={saving}
      style={{
        background: "var(--accent)",
        color: "#fff",
        border: "none",
        borderRadius: 6,
        padding: "0.55rem 1.4rem",
        fontSize: "0.9375rem",
        fontWeight: 600,
        cursor: saving ? "not-allowed" : "pointer",
        opacity: saving ? 0.7 : 1,
      }}
    >
      {saving ? "Saving…" : label}
    </button>
  );

  return (
    <div
      style={{
        maxWidth: 640,
        margin: "0 auto",
        padding: "2rem 1.5rem",
        display: "flex",
        flexDirection: "column",
        gap: "1.5rem",
      }}
    >
      <h1 style={{ fontSize: "1.375rem", fontWeight: 700 }}>Settings</h1>

      {loading && (
        <p style={{ color: "var(--muted)", fontSize: "0.9rem" }}>Loading…</p>
      )}

      {!loading && (
        <Card title="Your Profile">
          <form
            onSubmit={handleSave}
            style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}
          >
            <TextField
              label="Display Name"
              value={displayName}
              onChange={(v) => {
                setDisplayName(v);
                setSaved(false);
              }}
              placeholder="Your name"
            />
            <SelectField
              label="Risk Tolerance"
              value={riskTolerance}
              onChange={(v) => {
                setRiskTolerance(v);
                setSaved(false);
              }}
              options={riskOptions}
            />
            <TextArea
              label="Methodology Notes"
              value={methodologyNotes}
              onChange={(v) => {
                setMethodologyNotes(v);
                setSaved(false);
              }}
              placeholder="Your personal investment methodology, rules, and principles…"
              rows={8}
              hint="Captured here as your personal rulebook. (Stored for your reference — not yet fed into the AI decision check; planned for a later version.)"
            />
            {error && (
              <p style={{ color: "var(--red)", fontSize: "0.875rem" }}>
                {error}
              </p>
            )}
            <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
              {saveBtn(saving)}
              {saved && (
                <span
                  style={{
                    color: "var(--green)",
                    fontSize: "0.875rem",
                    fontWeight: 500,
                  }}
                >
                  Saved
                </span>
              )}
            </div>
          </form>
        </Card>
      )}

      {aiLoading && (
        <p style={{ color: "var(--muted)", fontSize: "0.9rem" }}>
          Loading AI config…
        </p>
      )}

      {!aiLoading && (
        <Card title="AI Configuration">
          <form
            onSubmit={handleAiSave}
            style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}
          >
            <SelectField
              label="Model"
              value={selectedModel}
              onChange={(v) => {
                setSelectedModel(v);
                setAiSaved(false);
              }}
              options={modelOptions}
            />
            <TextField
              label="Anthropic API Key"
              value={anthropicApiKey}
              onChange={(v) => {
                setAnthropicApiKey(v);
                setAiSaved(false);
              }}
              placeholder="sk-ant-…"
            />
            <TextField
              label="OpenAI API Key"
              value={openaiApiKey}
              onChange={(v) => {
                setOpenaiApiKey(v);
                setAiSaved(false);
              }}
              placeholder="sk-…"
            />
            <p
              style={{
                fontSize: "0.8125rem",
                color: "var(--muted)",
                margin: 0,
              }}
            >
              Keys are stored locally in your database. Select an Anthropic
              model to use the Anthropic key; select a GPT/o-series model to use
              the OpenAI key. Clear a field and save to remove a key.
            </p>
            {aiError && (
              <p style={{ color: "var(--red)", fontSize: "0.875rem" }}>
                {aiError}
              </p>
            )}
            <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
              {saveBtn(aiSaving)}
              {aiSaved && (
                <span
                  style={{
                    color: "var(--green)",
                    fontSize: "0.875rem",
                    fontWeight: 500,
                  }}
                >
                  Saved
                </span>
              )}
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}
