"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Card } from "@/app/components/Card";
import { getJSON } from "@/lib/client";

export interface RelatedNode {
  linkId: string;
  relationType: string;
  reason: string | null;
  confidenceScore: number | null;
  direction: "out" | "in";
  node: { type: string; id: string; label: string };
}

// Semantic reuse of the app's existing tokens (see Global Constraints).
export const NODE_TYPE_COLOR: Record<string, string> = {
  PRINCIPLE: "var(--green)",
  SKILL: "var(--yellow)",
  MISTAKE_PATTERN: "var(--red)",
  INSIGHT: "var(--accent)",
  CONVERSATION: "var(--muted)",
  ACTION: "var(--muted)",
  REVIEW: "var(--muted)",
  JOURNAL: "var(--muted)",
};
const colorFor = (t: string) => NODE_TYPE_COLOR[t] ?? "var(--muted)";

export function hrefForNode(type: string, id: string): string | null {
  const t = type.toUpperCase();
  if (t === "INSIGHT") return `/insights/${id}`;
  if (t === "PRINCIPLE") return `/principles/${id}`;
  if (t === "SKILL") return `/skills/${id}`;
  if (t === "MISTAKE_PATTERN") return `/patterns/${id}`;
  if (t === "ACTION") return `/actions/${id}`;
  return null; // CONVERSATION/REVIEW/JOURNAL: no first-class detail route here
}

const relLabel = (r: string) => r.toLowerCase().replace(/_/g, " ");

export default function KnowledgeNeighborhood({
  type,
  id,
}: {
  type: string;
  id: string;
}) {
  const [related, setRelated] = useState<RelatedNode[] | null>(null);
  useEffect(() => {
    if (!id) return;
    getJSON<RelatedNode[]>(`/api/knowledge-links?type=${type}&id=${id}`)
      .then(setRelated)
      .catch(() => setRelated([]));
  }, [type, id]);

  if (related === null) return null; // loading: render nothing (mirrors other panels)
  if (related.length === 0) {
    return (
      <Card title="Related knowledge">
        <p style={{ color: "var(--muted)", fontSize: "0.85rem" }}>
          No connections yet.
        </p>
      </Card>
    );
  }

  return (
    <Card title="Related knowledge">
      <EgoGraph centerType={type} nodes={related} />
      <ul style={{ listStyle: "none", padding: 0, marginTop: "0.75rem" }}>
        {related.map((r) => {
          const href = hrefForNode(r.node.type, r.node.id);
          return (
            <li key={r.linkId} style={{ fontSize: "0.8rem", margin: "4px 0" }}>
              <span style={{ color: "var(--muted)" }}>
                {r.direction === "out" ? "→" : "←"} {relLabel(r.relationType)} (
                {r.node.type.toLowerCase()}):{" "}
              </span>
              {href ? (
                <Link href={href} style={{ color: colorFor(r.node.type) }}>
                  {r.node.label}
                </Link>
              ) : (
                <span style={{ color: colorFor(r.node.type) }}>
                  {r.node.label}
                </span>
              )}
              {r.reason ? (
                <span style={{ color: "var(--muted)" }}> — {r.reason}</span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** Deterministic radial ego-graph: center node + 1-hop neighbors on a ring.
 * Static SVG, no physics; index-based angles so layout is stable + testable. */
function EgoGraph({
  centerType,
  nodes,
}: {
  centerType: string;
  nodes: RelatedNode[];
}) {
  const W = 320,
    H = 260,
    cx = W / 2,
    cy = H / 2,
    r = 92;
  const n = nodes.length;
  const pts = nodes.map((_, i) => {
    const a = (2 * Math.PI * i) / n - Math.PI / 2; // start at top
    return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
  });
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label="Knowledge neighborhood graph"
      style={{
        width: "100%",
        maxWidth: W,
        height: "auto",
        display: "block",
        margin: "0 auto",
      }}
    >
      {/* edges (behind nodes) */}
      {pts.map((p, i) => (
        <g key={`e${nodes[i].linkId}`}>
          <line
            x1={cx}
            y1={cy}
            x2={p.x}
            y2={p.y}
            stroke="var(--muted)"
            strokeOpacity={0.3}
            strokeWidth={1}
          />
          <text
            x={(cx + p.x) / 2}
            y={(cy + p.y) / 2 - 3}
            fill="var(--muted)"
            fontSize={8}
            textAnchor="middle"
          >
            {relLabel(nodes[i].relationType)}
          </text>
        </g>
      ))}
      {/* neighbor nodes */}
      {pts.map((p, i) => (
        <g key={`n${nodes[i].linkId}`}>
          <circle cx={p.x} cy={p.y} r={7} fill={colorFor(nodes[i].node.type)} />
          <text
            x={p.x}
            y={p.y + 18}
            fill="var(--text)"
            fontSize={9}
            textAnchor="middle"
          >
            {truncate(nodes[i].node.label, 18)}
          </text>
        </g>
      ))}
      {/* center node (the current entity) */}
      <circle
        cx={cx}
        cy={cy}
        r={11}
        fill={colorFor(centerType)}
        stroke="var(--bg)"
        strokeWidth={2}
      />
      <text
        x={cx}
        y={cy + 26}
        fill="var(--muted)"
        fontSize={9}
        textAnchor="middle"
      >
        {centerType.toLowerCase()}
      </text>
    </svg>
  );
}

function truncate(s: string, max: number) {
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}
