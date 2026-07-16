"use client";
import { useEffect, useState } from "react";
import { postJSON } from "@/lib/client";
import { Card } from "@/app/components/Card";

interface Suggestion {
  nodeType: string;
  nodeId: string;
  label: string;
  similarity: number;
}

interface Props {
  nodeType: string;
  nodeId: string;
  /** Relation type to use when creating the link. Defaults to RELATED_TO. */
  relationType?: string;
}

export default function SuggestedLinksPanel({
  nodeType,
  nodeId,
  relationType = "RELATED_TO",
}: Props) {
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [created, setCreated] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setSuggestions([]);
    setCreated(new Set());
    setError("");
    setLoading(true);
    fetch(
      `/api/link-suggestions?type=${encodeURIComponent(nodeType)}&id=${encodeURIComponent(nodeId)}`,
    )
      .then((r) => r.json())
      .then((data) => {
        setSuggestions(Array.isArray(data) ? data : []);
        setLoading(false);
      })
      .catch(() => {
        setSuggestions([]);
        setLoading(false);
      });
  }, [nodeType, nodeId]);

  async function createLink(s: Suggestion) {
    setError("");
    try {
      await postJSON("/api/knowledge-links", {
        sourceType: nodeType,
        sourceId: nodeId,
        targetType: s.nodeType,
        targetId: s.nodeId,
        relationType,
      });
      setCreated((prev) => new Set(prev).add(`${s.nodeType}:${s.nodeId}`));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create link");
    }
  }

  if (loading || suggestions.length === 0) return null;

  return (
    <Card>
      <h3 style={{ marginTop: 0 }}>Suggested links</h3>
      <p style={{ fontSize: "0.8rem", color: "var(--muted)" }}>
        Based on semantic similarity — review before linking.
      </p>
      {error && (
        <p style={{ color: "var(--red)", fontSize: "0.85rem" }}>{error}</p>
      )}
      <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
        {suggestions.map((s) => (
          <li
            key={`${s.nodeType}:${s.nodeId}`}
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              padding: "0.4rem 0",
              borderBottom: "1px solid var(--border)",
              gap: "0.5rem",
            }}
          >
            <span style={{ fontSize: "0.85rem" }}>
              <span
                style={{
                  fontSize: "0.7rem",
                  textTransform: "uppercase",
                  color: "var(--muted)",
                  marginRight: "0.4rem",
                }}
              >
                {s.nodeType.replaceAll("_", " ")}
              </span>
              {s.label}
              <span
                style={{
                  color: "var(--muted)",
                  marginLeft: "0.4rem",
                  fontSize: "0.75rem",
                }}
              >
                {Math.round(s.similarity * 100)}%
              </span>
            </span>
            <button
              onClick={() => createLink(s)}
              disabled={created.has(`${s.nodeType}:${s.nodeId}`)}
              style={{
                fontSize: "0.75rem",
                padding: "0.2rem 0.6rem",
                cursor: created.has(`${s.nodeType}:${s.nodeId}`)
                  ? "default"
                  : "pointer",
                opacity: created.has(`${s.nodeType}:${s.nodeId}`) ? 0.5 : 1,
              }}
            >
              {created.has(`${s.nodeType}:${s.nodeId}`) ? "Linked ✓" : "Link"}
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
