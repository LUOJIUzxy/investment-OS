"use client";

import { useState } from "react";
import { postJSON } from "@/lib/client";
import { Card } from "@/app/components/Card";
import { parseFormCard, type FormCard as FormCardData } from "@/lib/ui/formCard";

const fieldStyle = {
  width: "100%",
  background: "var(--bg)",
  color: "var(--text)",
  border: "1px solid var(--panel)",
  borderRadius: 6,
  padding: "0.35rem",
  marginTop: 2,
} as const;

/**
 * Renders the form a coach reply carries (see lib/ui/formCard.ts). The stored
 * form is validated again here: anything the registry does not have — an older
 * or newer component, or a block the model wrote by hand — gets a plain notice
 * instead of an attempt to render it.
 */
export default function FormCard({
  form,
}: {
  form: { component: string; props: unknown };
}) {
  const parsed = parseFormCard(form);
  if (!parsed.ok) {
    return (
      <p
        style={{
          fontSize: "0.8rem",
          color: "var(--muted)",
          border: "1px dashed var(--panel)",
          borderRadius: 6,
          padding: "0.4rem 0.6rem",
        }}
      >
        The coach sent a “{form.component}” form, which this app can’t display.
      </p>
    );
  }
  return <SkillCardForm initial={parsed.card.props} />;
}

function SkillCardForm({ initial }: { initial: FormCardData["props"] }) {
  const [name, setName] = useState(initial.name);
  const [scenario, setScenario] = useState(initial.scenario);
  const [executionRule, setExecutionRule] = useState(initial.executionRule);
  const [riskWarning, setRiskWarning] = useState(initial.riskWarning ?? "");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  if (saved) {
    return (
      <Card>
        <span style={{ color: "var(--muted)", fontSize: "0.8rem" }}>
          Saved skill: {name}
        </span>
      </Card>
    );
  }

  async function save() {
    setError("");
    try {
      await postJSON("/api/skills", {
        name: name.trim(),
        market: "OTHER",
        strategyType: "OTHER",
        scenario: scenario.trim(),
        executionRule: executionRule.trim(),
        ...(riskWarning.trim() ? { riskWarning: riskWarning.trim() } : {}),
      });
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    }
  }

  return (
    <Card title="Skill card">
      <label style={{ fontSize: "0.75rem", color: "var(--muted)" }}>
        Skill name
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          style={fieldStyle}
        />
      </label>
      <label
        style={{ fontSize: "0.75rem", color: "var(--muted)", display: "block" }}
      >
        When it applies
        <textarea
          value={scenario}
          onChange={(e) => setScenario(e.target.value)}
          rows={2}
          style={fieldStyle}
        />
      </label>
      <label
        style={{ fontSize: "0.75rem", color: "var(--muted)", display: "block" }}
      >
        Rule
        <textarea
          value={executionRule}
          onChange={(e) => setExecutionRule(e.target.value)}
          rows={2}
          style={fieldStyle}
        />
      </label>
      <label
        style={{ fontSize: "0.75rem", color: "var(--muted)", display: "block" }}
      >
        Risk warning (optional)
        <input
          value={riskWarning}
          onChange={(e) => setRiskWarning(e.target.value)}
          style={fieldStyle}
        />
      </label>
      {error && (
        <p role="alert" style={{ color: "var(--red)", fontSize: "0.8rem" }}>
          {error}
        </p>
      )}
      <button
        type="button"
        onClick={save}
        disabled={!name.trim() || !scenario.trim() || !executionRule.trim()}
        style={{ marginTop: 6 }}
      >
        Save as skill
      </button>
    </Card>
  );
}
