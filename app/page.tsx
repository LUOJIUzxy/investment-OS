import Link from "next/link";
import { getDashboard } from "@/lib/dashboard";
import { Card } from "@/app/components/Card";
import { TrafficLight } from "@/app/components/TrafficLight";
import type { TrafficLightValue } from "@/app/components/TrafficLight";

export const dynamic = "force-dynamic";

function pct(n: number) {
  return `${Math.round(n * 100)}%`;
}

export default async function CockpitPage() {
  const d = await getDashboard();

  return (
    <main
      style={{
        maxWidth: 1100,
        margin: "0 auto",
        padding: "2rem 1.5rem",
        display: "flex",
        flexDirection: "column",
        gap: "1.5rem",
      }}
    >
      {/* Header */}
      <div>
        <h1
          style={{
            fontSize: "1.5rem",
            fontWeight: 700,
            color: "var(--text)",
            marginBottom: "0.25rem",
          }}
        >
          Investment Cockpit
        </h1>
        <p style={{ color: "var(--muted)", fontSize: "0.875rem" }}>
          {d.counts.actions} actions &middot; {d.counts.reviews} reviews
          &middot; {d.counts.skills} skills
        </p>
      </div>

      {/* Primary CTA — Discuss with Agent (the main entrance) */}
      <Link
        href="/discuss"
        style={{
          display: "block",
          background: "var(--accent)",
          color: "#fff",
          borderRadius: 10,
          padding: "1.1rem 1.4rem",
          textDecoration: "none",
        }}
      >
        <div style={{ fontSize: "1.05rem", fontWeight: 700 }}>
          💬 Discuss with Agent
        </div>
        <div style={{ fontSize: "0.85rem", opacity: 0.9 }}>
          Talk through a reflection, mistake, or idea — and distill it into
          structured knowledge.
        </div>
      </Link>

      {/* Today's Focus */}
      <Card title="Today's Focus">
        {d.todaysFocus ? (
          <TrafficLight
            light={d.todaysFocus.light as TrafficLightValue}
            caption={d.todaysFocus.title}
            recommendation={d.todaysFocus.detail}
          />
        ) : (
          <TrafficLight
            light="GREEN"
            caption="All clear — no behavioral risk signals today"
          />
        )}
      </Card>

      {/* Quick Actions */}
      <Card title="Quick Actions">
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "0.75rem",
          }}
        >
          {[
            { label: "Discuss with Agent", href: "/discuss" },
            { label: "Run Decision Check", href: "/decision-check" },
            { label: "Record Action", href: "/actions/new" },
            { label: "Review Action", href: "/actions" },
            { label: "Write Journal", href: "/journal/new" },
            { label: "Browse Skills", href: "/skills" },
          ].map(({ label, href }) => (
            <Link
              key={href}
              href={href}
              style={{
                display: "inline-block",
                background: "var(--accent)",
                color: "#fff",
                borderRadius: 6,
                padding: "0.5rem 1rem",
                fontSize: "0.875rem",
                fontWeight: 600,
                textDecoration: "none",
              }}
            >
              {label}
            </Link>
          ))}
        </div>
      </Card>

      {/* Latest Insights */}
      <Card title="Latest Insights">
        <div style={{ marginBottom: "0.75rem" }}>
          <Link
            href="/insights/new"
            style={{ color: "var(--accent)", fontSize: "0.85rem" }}
          >
            + New insight
          </Link>
        </div>
        {d.latestInsights.length === 0 ? (
          <p style={{ color: "var(--muted)", fontSize: "0.85rem" }}>
            No insights yet — distill one from a conversation in Discuss, or add
            one manually.
          </p>
        ) : (
          <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {d.latestInsights.map((i) => (
              <li
                key={i.id}
                style={{
                  padding: "0.4rem 0",
                  borderTop: "1px solid var(--panel)",
                }}
              >
                <Link
                  href={`/insights/${i.id}`}
                  style={{
                    color: "var(--text)",
                    textDecoration: "none",
                    fontWeight: 600,
                  }}
                >
                  {i.title}
                </Link>
                <span
                  style={{
                    color: "var(--muted)",
                    fontSize: "0.78rem",
                    marginLeft: 8,
                  }}
                >
                  {i.status} · {i.source}
                  {i.confidence ? ` · confidence ${i.confidence}/5` : ""}
                  {i.relatedSkillCount
                    ? ` · ${i.relatedSkillCount} skill${i.relatedSkillCount > 1 ? "s" : ""}`
                    : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Two-column grid: Pending Reviews + Strategy Performance */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: "1.5rem",
        }}
      >
        {/* Pending Reviews */}
        <Card title={`Pending Reviews (${d.pendingReviews.length})`}>
          {d.pendingReviews.length === 0 ? (
            <p style={{ color: "var(--muted)", fontSize: "0.875rem" }}>
              No actions waiting for review.{" "}
              <Link
                href="/actions/new"
                style={{ color: "var(--accent)", textDecoration: "none" }}
              >
                Record your first action
              </Link>{" "}
              to get started.
            </p>
          ) : (
            <ul
              style={{
                listStyle: "none",
                display: "flex",
                flexDirection: "column",
                gap: "0.6rem",
              }}
            >
              {d.pendingReviews.map((a) => (
                <li key={a.id}>
                  <Link
                    href={`/reviews/${a.id}`}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "0.5rem 0.75rem",
                      background: "rgba(255,255,255,0.03)",
                      borderRadius: 6,
                      border: "1px solid rgba(255,255,255,0.06)",
                      textDecoration: "none",
                      color: "var(--text)",
                      fontSize: "0.875rem",
                    }}
                  >
                    <span>
                      <strong>{a.asset.name}</strong>
                      {a.asset.ticker ? ` (${a.asset.ticker})` : ""}
                    </span>
                    <span style={{ color: "var(--muted)", fontSize: "0.8rem" }}>
                      {a.strategyType.replace(/_/g, " ")} &middot;{" "}
                      {new Date(a.time).toLocaleDateString()}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* Strategy Performance */}
        <Card title="Strategy Performance">
          {d.strategyPerformance.every((s) => s.reviewedCases === 0) ? (
            <p style={{ color: "var(--muted)", fontSize: "0.875rem" }}>
              No reviewed actions yet. Complete a few reviews to see performance
              by strategy.
            </p>
          ) : (
            <table
              style={{
                width: "100%",
                borderCollapse: "collapse",
                fontSize: "0.8125rem",
              }}
            >
              <thead>
                <tr style={{ color: "var(--muted)" }}>
                  <th
                    style={{
                      textAlign: "left",
                      paddingBottom: "0.5rem",
                      fontWeight: 600,
                    }}
                  >
                    Strategy
                  </th>
                  <th
                    style={{
                      textAlign: "right",
                      paddingBottom: "0.5rem",
                      fontWeight: 600,
                    }}
                  >
                    Cases
                  </th>
                  <th
                    style={{
                      textAlign: "right",
                      paddingBottom: "0.5rem",
                      fontWeight: 600,
                    }}
                  >
                    Thesis %
                  </th>
                  <th
                    style={{
                      textAlign: "right",
                      paddingBottom: "0.5rem",
                      fontWeight: 600,
                    }}
                  >
                    Avg Score
                  </th>
                  <th
                    style={{
                      textAlign: "right",
                      paddingBottom: "0.5rem",
                      fontWeight: 600,
                    }}
                  >
                    Avg Conf
                  </th>
                </tr>
              </thead>
              <tbody>
                {d.strategyPerformance.map((s) => (
                  <tr
                    key={s.strategy}
                    style={{
                      borderTop: "1px solid rgba(255,255,255,0.05)",
                      color:
                        s.reviewedCases === 0 ? "var(--muted)" : "var(--text)",
                    }}
                  >
                    <td style={{ padding: "0.4rem 0" }}>
                      {s.strategy.replace(/_/g, " ")}
                    </td>
                    <td style={{ textAlign: "right", padding: "0.4rem 0" }}>
                      {s.reviewedCases}
                    </td>
                    <td style={{ textAlign: "right", padding: "0.4rem 0" }}>
                      {s.reviewedCases > 0 ? pct(s.thesisAccuracy) : "—"}
                    </td>
                    <td style={{ textAlign: "right", padding: "0.4rem 0" }}>
                      {s.reviewedCases > 0 ? s.avgScore.toFixed(1) : "—"}
                    </td>
                    <td style={{ textAlign: "right", padding: "0.4rem 0" }}>
                      {s.reviewedCases > 0 ? s.avgConfidence.toFixed(1) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>

      {/* Top Mistakes */}
      <Card title="Top Behavioral Patterns">
        {d.topMistakes.length === 0 ? (
          <p style={{ color: "var(--muted)", fontSize: "0.875rem" }}>
            Pattern detection arrives with the journal &amp; pattern engine
            (V1.5). Keep reviewing your trades — the engine will surface
            recurring behavioral patterns automatically.
          </p>
        ) : (
          <ul
            style={{
              listStyle: "none",
              display: "flex",
              flexDirection: "column",
              gap: "0.5rem",
            }}
          >
            {d.topMistakes.map((m) => (
              <li
                key={m.id}
                style={{
                  padding: "0.5rem 0.75rem",
                  background: "rgba(255,255,255,0.03)",
                  borderRadius: 6,
                  border: "1px solid rgba(255,255,255,0.06)",
                  fontSize: "0.875rem",
                }}
              >
                <strong>{m.name}</strong>
                {m.description && (
                  <span style={{ color: "var(--muted)", marginLeft: "0.5rem" }}>
                    {m.description}
                  </span>
                )}
                <span
                  style={{
                    float: "right",
                    color: "var(--muted)",
                    fontSize: "0.8rem",
                  }}
                >
                  {m.occurrenceCount}× &middot; severity: {m.severity}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Recent Skills */}
      <Card title="Recent Skills">
        {d.recentSkills.length === 0 ? (
          <p style={{ color: "var(--muted)", fontSize: "0.875rem" }}>
            No skills extracted yet.{" "}
            <Link
              href="/skills/new"
              style={{ color: "var(--accent)", textDecoration: "none" }}
            >
              Extract your first skill
            </Link>{" "}
            from a completed review.
          </p>
        ) : (
          <ul
            style={{
              listStyle: "none",
              display: "flex",
              flexDirection: "column",
              gap: "0.5rem",
            }}
          >
            {d.recentSkills.map((s) => (
              <li key={s.id}>
                <Link
                  href={`/skills/${s.id}`}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "0.5rem 0.75rem",
                    background: "rgba(255,255,255,0.03)",
                    borderRadius: 6,
                    border: "1px solid rgba(255,255,255,0.06)",
                    textDecoration: "none",
                    color: "var(--text)",
                    fontSize: "0.875rem",
                  }}
                >
                  <span>
                    <strong>{s.name}</strong>
                    {s.version > 1 && (
                      <span
                        style={{
                          color: "var(--muted)",
                          fontSize: "0.75rem",
                          marginLeft: "0.4rem",
                        }}
                      >
                        v{s.version}
                      </span>
                    )}
                  </span>
                  <span style={{ color: "var(--muted)", fontSize: "0.8rem" }}>
                    {s.strategyType.replace(/_/g, " ")} &middot;{" "}
                    {s.market.replace(/_/g, " ")}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </main>
  );
}
