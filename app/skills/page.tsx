import React from "react";
import Link from "next/link";

interface Skill {
  id: string;
  name: string;
  market: string;
  strategyType: string;
  scenario?: string | null;
  executionRule?: string | null;
  version: number;
  previousVersionId?: string | null;
  createdAt: string;
}

async function getSkills(): Promise<Skill[]> {
  // In a Next.js server component we can fetch from the internal API.
  // During static export / build the base URL must be absolute; at runtime
  // it can be relative only in client components.  We use a simple try/catch
  // so that the page degrades gracefully when called outside a running server.
  try {
    const baseUrl =
      process.env.NEXT_PUBLIC_BASE_URL ??
      `http://localhost:${process.env.PORT ?? 3000}`;
    const res = await fetch(`${baseUrl}/api/skills`, { cache: "no-store" });
    if (!res.ok) return [];
    return (await res.json()) as Skill[];
  } catch {
    return [];
  }
}

export default async function SkillsPage() {
  const allSkills = await getSkills();

  // A skill is superseded if another skill's previousVersionId points to it.
  const supersededIds = new Set(
    allSkills
      .map((s) => s.previousVersionId)
      .filter((id): id is string => id != null),
  );
  const latestSkills = allSkills.filter((s) => !supersededIds.has(s.id));

  return (
    <div
      style={{
        maxWidth: 860,
        margin: "0 auto",
        padding: "2rem 1.5rem",
        display: "flex",
        flexDirection: "column",
        gap: "1.5rem",
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "1rem",
        }}
      >
        <h1 style={{ fontSize: "1.375rem", fontWeight: 700 }}>Skills</h1>
        <Link
          href="/skills/new"
          style={{
            background: "var(--accent)",
            color: "#fff",
            textDecoration: "none",
            padding: "0.45rem 1.1rem",
            borderRadius: 6,
            fontSize: "0.875rem",
            fontWeight: 600,
          }}
        >
          New skill
        </Link>
      </div>

      {/* Empty state */}
      {latestSkills.length === 0 && (
        <p style={{ color: "var(--muted)", fontSize: "0.9375rem" }}>
          No skills yet — extract one from a reviewed action, or{" "}
          <Link href="/skills/new" style={{ color: "var(--accent)" }}>
            create one manually
          </Link>
          .
        </p>
      )}

      {/* Skill list */}
      {latestSkills.length > 0 && (
        <div
          style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}
        >
          {latestSkills.map((skill) => (
            <Link
              key={skill.id}
              href={`/skills/${skill.id}`}
              style={{ textDecoration: "none", color: "inherit" }}
            >
              <section
                style={{
                  background: "var(--panel)",
                  border: "1px solid rgba(255,255,255,0.08)",
                  borderRadius: 8,
                  padding: "1rem 1.25rem",
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.4rem",
                  cursor: "pointer",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "0.6rem",
                  }}
                >
                  <span style={{ fontWeight: 600, fontSize: "0.9375rem" }}>
                    {skill.name}
                  </span>
                  <span
                    style={{
                      fontSize: "0.75rem",
                      fontWeight: 600,
                      background: "rgba(255,255,255,0.08)",
                      padding: "0.15rem 0.45rem",
                      borderRadius: 4,
                      color: "var(--muted)",
                      fontFamily: "monospace",
                    }}
                  >
                    v{skill.version}
                  </span>
                </div>
                <div
                  style={{
                    display: "flex",
                    gap: "0.75rem",
                    fontSize: "0.8125rem",
                    color: "var(--muted)",
                  }}
                >
                  <span>{skill.market}</span>
                  <span>·</span>
                  <span>{skill.strategyType}</span>
                </div>
                {(skill.scenario || skill.executionRule) && (
                  <p
                    style={{
                      fontSize: "0.8375rem",
                      color: "var(--muted)",
                      margin: 0,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {(skill.scenario ?? skill.executionRule ?? "").slice(
                      0,
                      120,
                    )}
                  </p>
                )}
              </section>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
