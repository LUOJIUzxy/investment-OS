"use client";
import React from "react";
import { TextField, TextArea, SelectField } from "@/app/components/Field";
import { MARKETS, STRATEGY_TYPES } from "@/lib/types";

const marketOptions = MARKETS.map((m) => ({ value: m, label: m }));
const strategyTypeOptions = STRATEGY_TYPES.map((s) => ({ value: s, label: s }));
export const confidenceOptions = [
  { value: "", label: "— select —" },
  ...([1, 2, 3, 4, 5] as const).map((n) => ({
    value: String(n),
    label: String(n),
  })),
];

export interface SkillFormState {
  name: string;
  market: string;
  strategyType: string;
  scenario: string;
  triggerConditions: string;
  positiveExample: string;
  negativeExample: string;
  executionRule: string;
  riskWarning: string;
  invalidationCondition: string;
  relatedCaseIds: string; // comma-separated string for the input
  confidence: string;
}

export function emptySkillFormState(): SkillFormState {
  return {
    name: "",
    market: MARKETS[0],
    strategyType: STRATEGY_TYPES[0],
    scenario: "",
    triggerConditions: "",
    positiveExample: "",
    negativeExample: "",
    executionRule: "",
    riskWarning: "",
    invalidationCondition: "",
    relatedCaseIds: "",
    confidence: "",
  };
}

interface SkillFieldsProps {
  state: SkillFormState;
  onChange: (patch: Partial<SkillFormState>) => void;
}

export function SkillFields({ state, onChange }: SkillFieldsProps) {
  return (
    <>
      <TextField
        label="Name"
        value={state.name}
        onChange={(v) => onChange({ name: v })}
        placeholder="e.g. Buy on earnings dip"
        required
      />

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: "0.75rem",
        }}
      >
        <SelectField
          label="Market"
          value={state.market}
          onChange={(v) => onChange({ market: v })}
          options={marketOptions}
          required
        />
        <SelectField
          label="Strategy Type"
          value={state.strategyType}
          onChange={(v) => onChange({ strategyType: v })}
          options={strategyTypeOptions}
          required
        />
      </div>

      <TextArea
        label="Scenario"
        value={state.scenario}
        onChange={(v) => onChange({ scenario: v })}
        placeholder="Describe the market scenario this skill applies to"
        rows={2}
      />

      <TextArea
        label="Trigger Conditions"
        value={state.triggerConditions}
        onChange={(v) => onChange({ triggerConditions: v })}
        placeholder="What conditions must be true to apply this skill?"
        rows={2}
      />

      <TextArea
        label="Execution Rule"
        value={state.executionRule}
        onChange={(v) => onChange({ executionRule: v })}
        placeholder="Specific steps to execute when triggered"
        rows={2}
      />

      <TextArea
        label="Risk Warning"
        value={state.riskWarning}
        onChange={(v) => onChange({ riskWarning: v })}
        placeholder="Key risks to watch for"
        rows={2}
      />

      <TextArea
        label="Invalidation Condition"
        value={state.invalidationCondition}
        onChange={(v) => onChange({ invalidationCondition: v })}
        placeholder="When does this skill no longer apply?"
        rows={2}
      />

      <TextArea
        label="Positive Example"
        value={state.positiveExample}
        onChange={(v) => onChange({ positiveExample: v })}
        placeholder="A case where this skill worked"
        rows={2}
      />

      <TextArea
        label="Negative Example"
        value={state.negativeExample}
        onChange={(v) => onChange({ negativeExample: v })}
        placeholder="A case where this skill failed"
        rows={2}
      />

      <TextField
        label="Related Case IDs"
        value={state.relatedCaseIds}
        onChange={(v) => onChange({ relatedCaseIds: v })}
        placeholder="Comma-separated action IDs"
        hint="Separate multiple IDs with commas"
      />

      <SelectField
        label="Confidence"
        value={state.confidence}
        onChange={(v) => onChange({ confidence: v })}
        options={confidenceOptions}
        hint="1 (low) – 5 (high)"
      />
    </>
  );
}

/** Build the API payload from form state */
export function buildSkillPayload(state: SkillFormState) {
  return {
    name: state.name.trim(),
    market: state.market,
    strategyType: state.strategyType,
    ...(state.scenario.trim() ? { scenario: state.scenario.trim() } : {}),
    ...(state.triggerConditions.trim()
      ? { triggerConditions: state.triggerConditions.trim() }
      : {}),
    ...(state.positiveExample.trim()
      ? { positiveExample: state.positiveExample.trim() }
      : {}),
    ...(state.negativeExample.trim()
      ? { negativeExample: state.negativeExample.trim() }
      : {}),
    ...(state.executionRule.trim()
      ? { executionRule: state.executionRule.trim() }
      : {}),
    ...(state.riskWarning.trim()
      ? { riskWarning: state.riskWarning.trim() }
      : {}),
    ...(state.invalidationCondition.trim()
      ? { invalidationCondition: state.invalidationCondition.trim() }
      : {}),
    relatedCaseIds: state.relatedCaseIds
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    ...(state.confidence ? { confidence: parseInt(state.confidence, 10) } : {}),
  };
}
