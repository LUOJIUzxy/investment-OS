import type { TrafficLightValue } from "@/app/components/TrafficLight";

export interface RelatedAction {
  id: string;
  asset?: { name: string; ticker?: string | null } | null;
}

export interface MistakePattern {
  id: string;
  key: string;
  name: string;
  description?: string | null;
  severity: "LOW" | "MEDIUM" | "HIGH";
  occurrenceCount: number;
  cumulativeImpact: number;
  lastSeen?: string | null;
  relatedActions?: RelatedAction[];
  confidenceScore?: number | null;
  confidenceReason?: string | null;
  deprecatedAt?: string | null;
  deprecatedReason?: string | null;
  createdAt: string;
  updatedAt: string;
}

export function severityToLight(severity: string): TrafficLightValue {
  if (severity === "HIGH") return "RED";
  if (severity === "MEDIUM") return "YELLOW";
  return "GREEN";
}

// cumulativeImpact is a unitless severity magnitude (summed from parsed
// price-movement magnitudes), not a currency. Render it as a plain number.
export function formatImpact(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1000) return `${(abs / 1000).toFixed(1)}k`;
  return abs.toFixed(abs < 10 && abs % 1 !== 0 ? 1 : 0);
}

export function formatDate(iso?: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return "—";
  }
}
