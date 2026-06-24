import Link from "next/link";
import { notFound } from "next/navigation";
import { getAction } from "@/lib/storage/actions";
import { Card } from "@/app/components/Card";

interface Props {
  params: Promise<{ id: string }>;
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  if (value === undefined || value === null || value === "") return null;
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "180px 1fr",
        gap: "0.5rem",
        padding: "0.5rem 0",
        borderBottom: "1px solid rgba(255,255,255,0.05)",
      }}
    >
      <span
        style={{
          color: "var(--muted)",
          fontSize: "0.8125rem",
          fontWeight: 500,
          alignSelf: "start",
          paddingTop: 1,
        }}
      >
        {label}
      </span>
      <span style={{ fontSize: "0.9375rem" }}>{value}</span>
    </div>
  );
}

export default async function ActionDetailPage({ params }: Props) {
  const { id } = await params;
  const action = await getAction(id);

  if (!action) notFound();

  const asset = action.asset as {
    name: string;
    ticker?: string | null;
    market: string;
  } | null;
  const review = action.review as { id: string } | null;
  const tags = (action.tags as { tag?: string; name?: string }[]) ?? [];

  return (
    <div
      style={{
        maxWidth: 800,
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
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexWrap: "wrap",
          gap: "1rem",
        }}
      >
        <div>
          <h1 style={{ fontSize: "1.375rem", fontWeight: 700 }}>
            {asset?.name ?? "Action"}
            {asset?.ticker && (
              <span
                style={{
                  fontFamily: "monospace",
                  color: "var(--muted)",
                  marginLeft: "0.6rem",
                  fontSize: "1rem",
                }}
              >
                {asset.ticker}
              </span>
            )}
          </h1>
          <p
            style={{
              color: "var(--muted)",
              fontSize: "0.875rem",
              marginTop: "0.25rem",
            }}
          >
            {action.actionType} · {action.strategyType} · {action.market}
          </p>
        </div>

        <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
          <span
            style={{
              padding: "0.3rem 0.75rem",
              borderRadius: 5,
              fontSize: "0.8rem",
              fontWeight: 600,
              background: review
                ? "rgba(63,185,80,0.15)"
                : "rgba(210,153,34,0.15)",
              color: review ? "var(--green)" : "var(--yellow)",
            }}
          >
            {review ? "Reviewed ✓" : "Not reviewed"}
          </span>
        </div>
      </div>

      {/* Fields */}
      <Card title="Details">
        <div>
          <Row
            label="Time"
            value={new Date(action.time as Date).toLocaleString()}
          />
          <Row label="Asset" value={asset?.name} />
          <Row label="Ticker" value={asset?.ticker} />
          <Row label="Market" value={action.market as string} />
          <Row label="Action type" value={action.actionType as string} />
          <Row label="Strategy type" value={action.strategyType as string} />
          <Row label="Position size" value={action.positionSize as string} />
          <Row
            label="Entry price"
            value={
              action.entryPrice != null ? (
                <span style={{ fontFamily: "monospace" }}>
                  {Number(action.entryPrice).toLocaleString()}
                </span>
              ) : null
            }
          />
          <Row
            label="Target price"
            value={
              action.targetPrice != null ? (
                <span style={{ fontFamily: "monospace" }}>
                  {Number(action.targetPrice).toLocaleString()}
                </span>
              ) : null
            }
          />
          <Row label="Stop loss" value={action.stopLoss as string} />
          <Row label="Take profit" value={action.takeProfit as string} />
          <Row
            label="Confidence"
            value={
              action.confidence != null ? `${action.confidence} / 5` : null
            }
          />
        </div>
      </Card>

      <Card title="Context">
        <div>
          <Row label="Reason" value={action.reason as string} />
          <Row label="Market context" value={action.marketContext as string} />
          <Row
            label="Expected outcome"
            value={action.expectedOutcome as string}
          />
          <Row
            label="Emotional state"
            value={action.emotionalState as string}
          />
          <Row label="Notes" value={action.notes as string} />
          <Row
            label="Tags"
            value={
              tags.length > 0
                ? tags.map((t) => t.tag ?? t.name ?? "").join(", ")
                : null
            }
          />
        </div>
      </Card>

      {/* Actions */}
      <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
        {!review && (
          <Link
            href={`/reviews/${id}`}
            style={{
              background: "var(--accent)",
              color: "#fff",
              textDecoration: "none",
              padding: "0.5rem 1.1rem",
              borderRadius: 6,
              fontSize: "0.875rem",
              fontWeight: 600,
            }}
          >
            Review this action
          </Link>
        )}
        <Link
          href={`/skills/new?fromAction=${id}`}
          style={{
            background: "transparent",
            border: "1px solid rgba(255,255,255,0.15)",
            color: "var(--muted)",
            textDecoration: "none",
            padding: "0.5rem 1.1rem",
            borderRadius: 6,
            fontSize: "0.875rem",
          }}
        >
          Extract skill
        </Link>
        <Link
          href="/actions"
          style={{
            color: "var(--muted)",
            textDecoration: "none",
            fontSize: "0.875rem",
            padding: "0.5rem 0.75rem",
          }}
        >
          ← All actions
        </Link>
      </div>
    </div>
  );
}
