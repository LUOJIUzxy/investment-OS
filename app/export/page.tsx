import { Card } from "@/app/components/Card";

const singleExports: { label: string; type: string; filename: string }[] = [
  { label: "All (combined)", type: "all", filename: "investment-os-all.md" },
  { label: "Actions", type: "action", filename: "investment-os-actions.md" },
  { label: "Reviews", type: "review", filename: "investment-os-reviews.md" },
  { label: "Skills", type: "skill", filename: "investment-os-skills.md" },
  { label: "Journal", type: "journal", filename: "investment-os-journal.md" },
  {
    label: "Patterns",
    type: "pattern",
    filename: "investment-os-patterns.md",
  },
];

export default function ExportPage() {
  return (
    <div
      style={{
        maxWidth: 680,
        margin: "0 auto",
        padding: "2rem 1.5rem",
        display: "flex",
        flexDirection: "column",
        gap: "1.5rem",
      }}
    >
      <div>
        <h1
          style={{
            fontSize: "1.25rem",
            fontWeight: 700,
            marginBottom: "0.5rem",
          }}
        >
          Export
        </h1>
        <p style={{ color: "var(--muted)", fontSize: "0.875rem", margin: 0 }}>
          Download your investment knowledge as Markdown. These are read-only
          snapshots — no external sync, no account connection required. Files
          are formatted for Obsidian but work in any Markdown reader.
        </p>
      </div>

      <Card title="Full Vault (.zip)">
        <p
          style={{
            color: "var(--muted)",
            fontSize: "0.875rem",
            marginBottom: "1rem",
          }}
        >
          A zip archive containing one Markdown file per entity, organised into
          folders — ready to drop into an Obsidian vault.
        </p>
        <a
          href="/api/export?mode=vault"
          download="investment-os-vault.zip"
          style={{
            display: "inline-block",
            background: "var(--accent)",
            color: "#000",
            fontWeight: 600,
            fontSize: "0.875rem",
            padding: "0.5rem 1.25rem",
            borderRadius: 6,
            textDecoration: "none",
          }}
        >
          Download vault (.zip)
        </a>
      </Card>

      <Card title="Single Markdown Document">
        <p
          style={{
            color: "var(--muted)",
            fontSize: "0.875rem",
            marginBottom: "1.25rem",
          }}
        >
          One self-contained Markdown file. Choose all data or a specific entity
          type.
        </p>
        <div
          style={{ display: "flex", flexDirection: "column", gap: "0.625rem" }}
        >
          {singleExports.map(({ label, type, filename }) => (
            <div
              key={type}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "0.625rem 0.875rem",
                background: "color-mix(in srgb, var(--text) 4%, transparent)",
                borderRadius: 6,
                border:
                  "1px solid color-mix(in srgb, var(--text) 7%, transparent)",
              }}
            >
              <span
                style={{
                  fontSize: "0.875rem",
                  color: "var(--text)",
                }}
              >
                {label}
              </span>
              <a
                href={`/api/export?mode=single&type=${type}`}
                download={filename}
                style={{
                  fontSize: "0.8125rem",
                  color: "var(--accent)",
                  textDecoration: "none",
                  fontWeight: 500,
                }}
              >
                Download .md
              </a>
            </div>
          ))}
        </div>
      </Card>

      <Card title="About these exports">
        <ul
          style={{
            color: "var(--muted)",
            fontSize: "0.875rem",
            margin: 0,
            paddingLeft: "1.25rem",
            lineHeight: 1.7,
          }}
        >
          <li>
            Exports are generated fresh on each download from your local SQLite
            database.
          </li>
          <li>
            No data leaves your machine — downloads go directly from the local
            server to your browser.
          </li>
          <li>
            The vault zip is structured for Obsidian: each entity gets its own
            file with YAML front-matter.
          </li>
          <li>
            Single-document exports concatenate all matching records into one
            portable file.
          </li>
        </ul>
      </Card>
    </div>
  );
}
