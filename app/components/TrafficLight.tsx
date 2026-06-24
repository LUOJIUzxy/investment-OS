import React from "react";

export type TrafficLightValue = "GREEN" | "YELLOW" | "RED";

const DEFAULT_CAPTIONS: Record<TrafficLightValue, string> = {
  GREEN: "No major historical mistake pattern detected",
  YELLOW: "Important assumptions missing",
  RED: "Matches a previous high-loss behavioral pattern",
};

const ICONS: Record<TrafficLightValue, string> = {
  GREEN: "✓",
  YELLOW: "⚠",
  RED: "✕",
};

const CSS_VARS: Record<TrafficLightValue, string> = {
  GREEN: "var(--green)",
  YELLOW: "var(--yellow)",
  RED: "var(--red)",
};

const BG_COLORS: Record<TrafficLightValue, string> = {
  GREEN: "color-mix(in srgb, var(--green) 12%, transparent)",
  YELLOW: "color-mix(in srgb, var(--yellow) 12%, transparent)",
  RED: "color-mix(in srgb, var(--red) 12%, transparent)",
};

interface TrafficLightProps {
  light: TrafficLightValue;
  /** Override the default caption for this light state */
  caption?: string;
  /** Recommendation text shown below the caption — pass already-humanized text */
  recommendation?: string;
}

export function TrafficLight({
  light,
  caption,
  recommendation,
}: TrafficLightProps) {
  const color = CSS_VARS[light];
  const bg = BG_COLORS[light];
  const icon = ICONS[light];
  const text = caption ?? DEFAULT_CAPTIONS[light];

  return (
    <div
      role="status"
      aria-label={`Traffic light: ${light}`}
      style={{
        background: bg,
        border: `1.5px solid ${color}`,
        borderRadius: 8,
        padding: "1rem 1.25rem",
        display: "flex",
        flexDirection: "column",
        gap: "0.4rem",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "0.6rem",
        }}
      >
        {/* Color indicator dot */}
        <span
          aria-hidden="true"
          style={{
            width: 14,
            height: 14,
            borderRadius: "50%",
            background: color,
            flexShrink: 0,
          }}
        />
        {/* Accessible icon + label — not color-only */}
        <span
          aria-hidden="true"
          style={{ color, fontWeight: 700, fontSize: "1rem" }}
        >
          {icon}
        </span>
        <span
          style={{
            color,
            fontWeight: 700,
            fontSize: "0.9375rem",
            letterSpacing: "0.04em",
            textTransform: "uppercase",
          }}
        >
          {light}
        </span>
        <span
          style={{
            color: "var(--text)",
            fontSize: "0.9rem",
            marginLeft: "0.25rem",
          }}
        >
          — {text}
        </span>
      </div>
      {recommendation && (
        <p
          style={{
            color: "var(--muted)",
            fontSize: "0.875rem",
            marginLeft: "2rem",
          }}
        >
          Recommendation:{" "}
          <strong style={{ color: "var(--text)" }}>{recommendation}</strong>
        </p>
      )}
    </div>
  );
}
