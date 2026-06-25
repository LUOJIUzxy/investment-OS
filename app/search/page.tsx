"use client";
import React, { useState } from "react";
import Link from "next/link";
import { Card } from "@/app/components/Card";
import { SelectField, TextField } from "@/app/components/Field";
import { getJSON } from "@/lib/client";
import { MARKETS, STRATEGY_TYPES } from "@/lib/types";

interface ActionResult {
  action: {
    id: string;
    asset?: { name: string; ticker?: string | null; market: string } | null;
    market: string;
    actionType: string;
    strategyType: string;
    time: string;
    review: { id: string; score?: number } | null;
    tags: { name: string }[];
  };
  score: number;
}

interface SkillResult {
  skill: {
    id: string;
    name: string;
    market: string;
    strategyType: string;
    version: number;
  };
  score: number;
}

interface SearchResponse {
  actions: ActionResult[];
  skills: SkillResult[];
}

const ANY = "ANY";

const marketOptions = [
  { value: ANY, label: "Any market" },
  ...MARKETS.map((m) => ({ value: m, label: m })),
];

const strategyOptions = [
  { value: ANY, label: "Any strategy" },
  ...STRATEGY_TYPES.map((s) => ({ value: s, label: s })),
];

const thesisOptions = [
  { value: ANY, label: "Any" },
  { value: "true", label: "Yes" },
  { value: "false", label: "No" },
];

export default function SearchPage() {
  const [q, setQ] = useState("");
  const [market, setMarket] = useState(ANY);
  const [strategyType, setStrategyType] = useState(ANY);
  const [tags, setTags] = useState("");
  const [minScore, setMinScore] = useState("");
  const [maxScore, setMaxScore] = useState("");
  const [thesisCorrect, setThesisCorrect] = useState(ANY);
  const [minConfidence, setMinConfidence] = useState("");
  const [includeActions, setIncludeActions] = useState(true);
  const [includeSkills, setIncludeSkills] = useState(true);

  const [results, setResults] = useState<SearchResponse | null>(null);
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSearched(false);

    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (market !== ANY) params.set("market", market);
    if (strategyType !== ANY) params.set("strategyType", strategyType);
    if (tags.trim()) params.set("tags", tags.trim());
    if (minScore.trim()) params.set("minScore", minScore.trim());
    if (maxScore.trim()) params.set("maxScore", maxScore.trim());
    if (thesisCorrect !== ANY) params.set("thesisCorrect", thesisCorrect);
    if (minConfidence.trim()) params.set("minConfidence", minConfidence.trim());

    const types: string[] = [];
    if (includeActions) types.push("action");
    if (includeSkills) types.push("skill");
    if (types.length > 0 && types.length < 2)
      params.set("types", types.join(","));

    const url = `/api/search${params.toString() ? `?${params}` : ""}`;
    try {
      const data = await getJSON<SearchResponse>(url);
      setResults(data);
      setSearched(true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Search failed");
    } finally {
      setLoading(false);
    }
  }

  const isEmpty =
    searched &&
    results &&
    results.actions.length === 0 &&
    results.skills.length === 0;

  return (
    <div
      style={{
        maxWidth: 900,
        margin: "0 auto",
        padding: "2rem 1.5rem",
        display: "flex",
        flexDirection: "column",
        gap: "1.5rem",
      }}
    >
      <h1 style={{ fontSize: "1.375rem", fontWeight: 700 }}>Search</h1>

      <Card>
        <form
          onSubmit={handleSearch}
          style={{ display: "flex", flexDirection: "column", gap: "1rem" }}
        >
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "2fr 1fr 1fr",
              gap: "0.75rem",
            }}
          >
            <TextField
              label="Keywords"
              value={q}
              onChange={setQ}
              placeholder="keyword, asset, ticker…"
            />
            <SelectField
              label="Market"
              value={market}
              onChange={setMarket}
              options={marketOptions}
            />
            <SelectField
              label="Strategy"
              value={strategyType}
              onChange={setStrategyType}
              options={strategyOptions}
            />
          </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr 1fr 1fr",
              gap: "0.75rem",
            }}
          >
            <TextField
              label="Tags (comma-separated)"
              value={tags}
              onChange={setTags}
              placeholder="tech, growth…"
            />
            <TextField
              label="Min Score (1–10)"
              value={minScore}
              onChange={setMinScore}
              placeholder="1"
              type="number"
            />
            <TextField
              label="Max Score (1–10)"
              value={maxScore}
              onChange={setMaxScore}
              placeholder="10"
              type="number"
            />
            <TextField
              label="Min Confidence (1–5)"
              value={minConfidence}
              onChange={setMinConfidence}
              placeholder="1"
              type="number"
            />
          </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr 1fr",
              gap: "0.75rem",
              alignItems: "end",
            }}
          >
            <SelectField
              label="Thesis Correct"
              value={thesisCorrect}
              onChange={setThesisCorrect}
              options={thesisOptions}
            />
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "0.4rem",
                fontSize: "0.875rem",
              }}
            >
              <span style={{ color: "var(--muted)", fontWeight: 500 }}>
                Include types
              </span>
              <label
                style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}
              >
                <input
                  type="checkbox"
                  checked={includeActions}
                  onChange={(e) => setIncludeActions(e.target.checked)}
                />
                Actions
              </label>
              <label
                style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}
              >
                <input
                  type="checkbox"
                  checked={includeSkills}
                  onChange={(e) => setIncludeSkills(e.target.checked)}
                />
                Skills
              </label>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button
                type="submit"
                disabled={loading}
                style={{
                  background: "var(--accent)",
                  color: "#fff",
                  border: "none",
                  borderRadius: 6,
                  padding: "0.55rem 1.4rem",
                  fontSize: "0.9375rem",
                  fontWeight: 600,
                  cursor: loading ? "not-allowed" : "pointer",
                  opacity: loading ? 0.7 : 1,
                }}
              >
                {loading ? "Searching…" : "Search"}
              </button>
            </div>
          </div>
        </form>
      </Card>

      {error && (
        <p style={{ color: "var(--red)", fontSize: "0.9rem" }}>{error}</p>
      )}

      {!searched && !loading && (
        <p
          style={{
            color: "var(--muted)",
            fontSize: "0.9rem",
            textAlign: "center",
          }}
        >
          Use the filters above and click Search to find actions and skills.
        </p>
      )}

      {isEmpty && (
        <div
          style={{
            textAlign: "center",
            padding: "3rem 1rem",
            color: "var(--muted)",
          }}
        >
          <p style={{ fontSize: "1rem" }}>
            No matches — try broadening your filters.
          </p>
        </div>
      )}

      {results && results.actions.length > 0 && (
        <div
          style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}
        >
          <h2
            style={{
              fontSize: "1rem",
              fontWeight: 600,
              color: "var(--muted)",
              letterSpacing: "0.04em",
              textTransform: "uppercase",
            }}
          >
            Actions ({results.actions.length})
          </h2>
          {results.actions.map(({ action, score }) => (
            <Link
              key={action.id}
              href={`/actions/${action.id}`}
              style={{ textDecoration: "none", color: "inherit" }}
            >
              <Card>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    gap: "1rem",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "0.25rem",
                    }}
                  >
                    <span style={{ fontWeight: 600, fontSize: "1rem" }}>
                      {action.asset?.name}
                      {action.asset?.ticker && (
                        <span
                          style={{
                            fontFamily: "monospace",
                            color: "var(--muted)",
                            marginLeft: "0.5rem",
                            fontSize: "0.875rem",
                          }}
                        >
                          {action.asset.ticker}
                        </span>
                      )}
                    </span>
                    <span
                      style={{ color: "var(--muted)", fontSize: "0.8125rem" }}
                    >
                      {action.actionType} · {action.strategyType} ·{" "}
                      {action.market}
                    </span>
                    <span
                      style={{
                        color: "var(--muted)",
                        fontSize: "0.8rem",
                        fontFamily: "monospace",
                      }}
                    >
                      {new Date(action.time).toLocaleDateString()}
                    </span>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "flex-end",
                      gap: "0.35rem",
                      flexShrink: 0,
                    }}
                  >
                    <span
                      style={{
                        fontSize: "0.75rem",
                        fontWeight: 600,
                        padding: "0.2rem 0.5rem",
                        borderRadius: 4,
                        background: action.review
                          ? "rgba(63,185,80,0.15)"
                          : "rgba(210,153,34,0.15)",
                        color: action.review ? "var(--green)" : "var(--yellow)",
                      }}
                    >
                      {action.review ? "reviewed ✓" : "pending"}
                    </span>
                    <span style={{ fontSize: "0.8rem", color: "var(--muted)" }}>
                      score {score.toFixed(2)}
                    </span>
                  </div>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}

      {results && results.skills.length > 0 && (
        <div
          style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}
        >
          <h2
            style={{
              fontSize: "1rem",
              fontWeight: 600,
              color: "var(--muted)",
              letterSpacing: "0.04em",
              textTransform: "uppercase",
            }}
          >
            Skills ({results.skills.length})
          </h2>
          {results.skills.map(({ skill, score }) => (
            <Link
              key={skill.id}
              href={`/skills/${skill.id}`}
              style={{ textDecoration: "none", color: "inherit" }}
            >
              <Card>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "1rem",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "0.25rem",
                    }}
                  >
                    <span style={{ fontWeight: 600, fontSize: "1rem" }}>
                      {skill.name}
                    </span>
                    <span
                      style={{ color: "var(--muted)", fontSize: "0.8125rem" }}
                    >
                      {skill.market} · {skill.strategyType} · v{skill.version}
                    </span>
                  </div>
                  <span
                    style={{
                      fontSize: "0.8rem",
                      color: "var(--muted)",
                      flexShrink: 0,
                    }}
                  >
                    score {score.toFixed(2)}
                  </span>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
