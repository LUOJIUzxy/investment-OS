"use client";
import React, { useEffect, useState } from "react";
import { useRouter, useParams } from "next/navigation";
import Link from "next/link";
import { Card } from "@/app/components/Card";
import { TextArea } from "@/app/components/Field";
import {
  SkillFields,
  SkillFormState,
  buildSkillPayload,
} from "@/app/skills/SkillFields";
import { getJSON, postJSON } from "@/lib/client";

interface Skill {
  id: string;
  name: string;
  market: string;
  strategyType: string;
  scenario?: string | null;
  triggerConditions?: string | null;
  positiveExample?: string | null;
  negativeExample?: string | null;
  executionRule?: string | null;
  riskWarning?: string | null;
  invalidationCondition?: string | null;
  confidence?: number | null;
  version: number;
  previousVersionId?: string | null;
  evolutionNotes?: string | null;
  createdAt: string;
  updatedAt: string;
}

interface RelatedNode {
  linkId: string;
  relationType: string;
  reason: string | null;
  confidenceScore: number | null;
  direction: "out" | "in";
  node: { type: string; id: string; label: string };
}

function skillToFormState(skill: Skill): SkillFormState {
  return {
    name: skill.name,
    market: skill.market,
    strategyType: skill.strategyType,
    scenario: skill.scenario ?? "",
    triggerConditions: skill.triggerConditions ?? "",
    positiveExample: skill.positiveExample ?? "",
    negativeExample: skill.negativeExample ?? "",
    executionRule: skill.executionRule ?? "",
    riskWarning: skill.riskWarning ?? "",
    invalidationCondition: skill.invalidationCondition ?? "",
    relatedCaseIds: "",
    confidence: skill.confidence != null ? String(skill.confidence) : "",
  };
}

function DetailRow({
  label,
  value,
}: {
  label: string;
  value: string | null | undefined;
}) {
  if (!value) return null;
  return (
    <div>
      <span
        style={{
          color: "var(--muted)",
          fontSize: "0.8rem",
          fontWeight: 500,
          letterSpacing: "0.02em",
        }}
      >
        {label}
      </span>
      <p
        style={{
          fontSize: "0.9rem",
          marginTop: "0.25rem",
          whiteSpace: "pre-wrap",
        }}
      >
        {value}
      </p>
    </div>
  );
}

export default function SkillDetailPage() {
  const router = useRouter();
  const params = useParams();
  const id = params?.id as string;

  const [skill, setSkill] = useState<Skill | null>(null);
  const [newerVersions, setNewerVersions] = useState<Skill[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [related, setRelated] = useState<RelatedNode[]>([]);

  // Evolve form state
  const [showEvolve, setShowEvolve] = useState(false);
  const [evolveState, setEvolveState] = useState<SkillFormState | null>(null);
  const [evolutionNotes, setEvolutionNotes] = useState("");
  const [evolving, setEvolving] = useState(false);
  const [evolveError, setEvolveError] = useState("");

  useEffect(() => {
    if (!id) return;
    Promise.all([
      getJSON<Skill>(`/api/skills/${id}`),
      getJSON<Skill[]>(`/api/skills`),
    ])
      .then(([skillData, allSkills]) => {
        setSkill(skillData);
        setEvolveState(skillToFormState(skillData));
        const newer = allSkills.filter((s) => s.previousVersionId === id);
        setNewerVersions(newer);
      })
      .catch((err: unknown) => {
        setLoadError(
          err instanceof Error ? err.message : "Failed to load skill",
        );
      })
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    if (!id) return;
    getJSON<RelatedNode[]>(`/api/knowledge-links?type=SKILL&id=${id}`)
      .then(setRelated)
      .catch(() => setRelated([]));
  }, [id]);

  function patchEvolve(p: Partial<SkillFormState>) {
    setEvolveState((prev) => (prev ? { ...prev, ...p } : prev));
  }

  async function handleEvolve(e: React.FormEvent) {
    e.preventDefault();
    if (!evolveState) return;
    setEvolveError("");
    setEvolving(true);
    try {
      const payload = {
        ...buildSkillPayload(evolveState),
        evolutionNotes: evolutionNotes.trim() || undefined,
      };
      const newSkill = await postJSON<Skill>(`/api/skills/${id}`, payload);
      router.push(`/skills/${newSkill.id}`);
    } catch (err: unknown) {
      setEvolveError(err instanceof Error ? err.message : "Unexpected error");
      setEvolving(false);
    }
  }

  if (loading) {
    return (
      <div
        style={{
          maxWidth: 760,
          margin: "0 auto",
          padding: "2rem 1.5rem",
          color: "var(--muted)",
        }}
      >
        Loading…
      </div>
    );
  }

  if (loadError || !skill) {
    return (
      <div
        style={{
          maxWidth: 760,
          margin: "0 auto",
          padding: "2rem 1.5rem",
          color: "var(--red)",
        }}
      >
        {loadError || "Skill not found"}
      </div>
    );
  }

  const relatedCases = related.filter((r) => r.node.type === "ACTION");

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
      {/* Header */}
      <div style={{ display: "flex", alignItems: "flex-start", gap: "1rem" }}>
        <div style={{ flex: 1 }}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
            <h1 style={{ fontSize: "1.375rem", fontWeight: 700 }}>
              {skill.name}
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
              v{skill.version}
            </span>
          </div>
          <p
            style={{
              color: "var(--muted)",
              fontSize: "0.875rem",
              marginTop: "0.25rem",
            }}
          >
            {skill.market} · {skill.strategyType}
            {skill.confidence != null && ` · Confidence: ${skill.confidence}/5`}
          </p>
        </div>
        <Link
          href="/skills"
          style={{
            color: "var(--muted)",
            textDecoration: "none",
            fontSize: "0.875rem",
            padding: "0.45rem 0.75rem",
          }}
        >
          ← All skills
        </Link>
      </div>

      {/* Version chain */}
      {(skill.previousVersionId || newerVersions.length > 0) && (
        <Card title="Version chain">
          <div
            style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}
          >
            {skill.previousVersionId && (
              <p style={{ fontSize: "0.875rem" }}>
                <span style={{ color: "var(--muted)" }}>
                  Previous version:{" "}
                </span>
                <Link
                  href={`/skills/${skill.previousVersionId}`}
                  style={{ color: "var(--accent)" }}
                >
                  {skill.previousVersionId}
                </Link>
              </p>
            )}
            {newerVersions.map((ns) => (
              <p key={ns.id} style={{ fontSize: "0.875rem" }}>
                <span style={{ color: "var(--muted)" }}>
                  Superseded by (v{ns.version}):{" "}
                </span>
                <Link
                  href={`/skills/${ns.id}`}
                  style={{ color: "var(--accent)" }}
                >
                  {ns.name}
                </Link>
              </p>
            ))}
          </div>
        </Card>
      )}

      {/* Skill details */}
      <Card title="Details">
        <div
          style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}
        >
          <DetailRow label="Scenario" value={skill.scenario} />
          <DetailRow
            label="Trigger Conditions"
            value={skill.triggerConditions}
          />
          <DetailRow label="Execution Rule" value={skill.executionRule} />
          <DetailRow label="Risk Warning" value={skill.riskWarning} />
          <DetailRow
            label="Invalidation Condition"
            value={skill.invalidationCondition}
          />
          <DetailRow label="Positive Example" value={skill.positiveExample} />
          <DetailRow label="Negative Example" value={skill.negativeExample} />
          {relatedCases.length > 0 && (
            <div>
              <span
                style={{
                  color: "var(--muted)",
                  fontSize: "0.8rem",
                  fontWeight: 500,
                  letterSpacing: "0.02em",
                }}
              >
                Related Cases
              </span>
              <div
                style={{
                  marginTop: "0.25rem",
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.5rem",
                }}
              >
                {relatedCases.map((r) => (
                  <div key={r.linkId} style={{ fontSize: "0.8rem" }}>
                    <Link
                      href={`/actions/${r.node.id}`}
                      style={{
                        color: "var(--accent)",
                        textDecoration: "none",
                      }}
                    >
                      {r.node.label}
                    </Link>
                    {r.reason && (
                      <p
                        style={{
                          color: "var(--muted)",
                          fontSize: "0.75rem",
                          marginTop: "0.25rem",
                        }}
                      >
                        {r.reason}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
          {skill.evolutionNotes && (
            <DetailRow label="Evolution Notes" value={skill.evolutionNotes} />
          )}
        </div>
      </Card>

      {/* Evolve this skill */}
      <Card title="Evolve this skill">
        <div
          style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}
        >
          {!showEvolve ? (
            <button
              type="button"
              onClick={() => setShowEvolve(true)}
              style={{
                background: "transparent",
                border: "1px solid rgba(255,255,255,0.15)",
                color: "var(--muted)",
                borderRadius: 6,
                padding: "0.45rem 1rem",
                fontSize: "0.875rem",
                cursor: "pointer",
                alignSelf: "flex-start",
              }}
            >
              Evolve this skill
            </button>
          ) : (
            <form
              onSubmit={handleEvolve}
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "1rem",
              }}
            >
              {evolveState && (
                <SkillFields state={evolveState} onChange={patchEvolve} />
              )}

              <TextArea
                label="Evolution Notes"
                value={evolutionNotes}
                onChange={setEvolutionNotes}
                placeholder="What changed and why?"
                rows={3}
              />

              {evolveError && (
                <p style={{ color: "var(--red)", fontSize: "0.8125rem" }}>
                  {evolveError}
                </p>
              )}

              <div style={{ display: "flex", gap: "0.75rem" }}>
                <button
                  type="submit"
                  disabled={evolving}
                  style={{
                    background: "var(--accent)",
                    color: "#fff",
                    border: "none",
                    borderRadius: 6,
                    padding: "0.55rem 1.5rem",
                    fontSize: "0.9375rem",
                    fontWeight: 600,
                    cursor: evolving ? "not-allowed" : "pointer",
                    opacity: evolving ? 0.7 : 1,
                  }}
                >
                  {evolving ? "Saving…" : "Save New Version"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowEvolve(false)}
                  style={{
                    background: "transparent",
                    border: "1px solid rgba(255,255,255,0.15)",
                    color: "var(--muted)",
                    borderRadius: 6,
                    padding: "0.5rem 1rem",
                    fontSize: "0.875rem",
                    cursor: "pointer",
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      </Card>
    </div>
  );
}
