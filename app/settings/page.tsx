"use client";
import React, { useEffect, useState } from "react";
import { Card } from "@/app/components/Card";
import { SelectField, TextArea, TextField } from "@/app/components/Field";
import { getJSON, patchJSON } from "@/lib/client";

interface UserProfile {
  id: string;
  displayName?: string;
  methodologyNotes?: string;
  riskTolerance?: string;
  updatedAt: string;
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

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "1rem",
              }}
            >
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
                {saving ? "Saving…" : "Save"}
              </button>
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
    </div>
  );
}
