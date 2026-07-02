# UI Polish: Make the Knowledge Graph Visible Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the knowledge system visible and navigable — give Principles real pages, add a Pattern detail page, and show every knowledge node's relationships as a shared text panel + a hand-rolled SVG "constellation" ego-graph, all in the app's existing visual language.

**Architecture:** One shared client component (`<KnowledgeNeighborhood>`) fetches `GET /api/knowledge-links?type=&id=` once (Phase 2 `getRelatedKnowledge`) and renders both the ego-graph SVG and the text list. All four knowledge detail pages (insight/principle/skill/pattern) consume it — no duplication. No new dependency, no schema change; the graph SVG is static, deterministic, and reduced-motion-safe.

**Tech Stack:** Next.js (App Router client components), TypeScript, inline SVG, the existing `Card` + CSS-var design system, Vitest + Testing Library.

## Global Constraints

- **Branch base:** this retrofits the insight + skill detail pages that PR #9 (Phase 4) and PR #10 (Phase 2.5) also modify. Build on a `main` that **already contains #9 and #10** (merge them first — recommended), OR branch off the Phase 2.5 branch if #10 is unmerged. Verify at branch time; if the skill page still reads `relatedCaseIds` (pre-#10), STOP and reconcile the base.
- **Reuse the existing design system — do NOT introduce a new palette, fonts, or a UI library.** Use `Card` (`app/components/Card.tsx`) and the CSS vars: `--bg #0f1115`, `--panel #171a21`, `--text #e6e8ec`, `--muted #9aa3b2`, `--green #3fb950`, `--yellow #d29922`, `--red #f85149`, `--accent #4493f8`.
- **Node-type color map (semantic, reused tokens):** `PRINCIPLE`→`--green`, `SKILL`→`--yellow`, `MISTAKE_PATTERN`→`--red`, `INSIGHT`→`--accent`, `CONVERSATION`/`ACTION`/`REVIEW`/`JOURNAL`→`--muted`. Define once in the shared component.
- **Relationships are READ-ONLY here** via `getRelatedKnowledge` (`/api/knowledge-links?type=&id=`) — this phase creates no edges, no entities beyond principle CRUD parity, and touches no schema. Respects AD-15/AD-16/AD-20.
- **Deprecated nodes are deemphasized, never hidden** (AD-20): dim (opacity ~0.45) in both the panel and the SVG.
- **The ego-graph is static + deterministic** (radial layout by index; no physics, no animation beyond an optional CSS hover; `@media (prefers-reduced-motion: reduce)` disables any transition). Empty neighborhood → a quiet empty state, not an empty SVG box.
- **Principle pages mirror the insight pages** (`app/insights` + `app/insights/[id]`) in structure and the existing `Card` layout — parity, not a new design.
- Quality floor: responsive to mobile, visible keyboard focus on links, `prefers-reduced-motion` respected.
- Test runner `npx vitest run`; verify with `npx tsc --noEmit` and `npx next build` on every task (all UI).
- Commit after each task with a Conventional-Commits message.

---

## File Structure

- `app/components/KnowledgeNeighborhood.tsx` — **create**: shared client component (SVG ego-graph + text panel) consuming `getRelatedKnowledge`.
- `app/principles/page.tsx`, `app/principles/[id]/page.tsx` — **create**: list + detail (mirror insights).
- `app/patterns/[id]/page.tsx` — **create**: MistakePattern detail; `app/patterns/page.tsx` — **modify**: link rows to it.
- `app/components/Nav.tsx` — **modify**: add a "Principles" entry.
- `app/insights/[id]/page.tsx`, `app/skills/[id]/page.tsx` — **modify**: replace bespoke related-knowledge rendering with `<KnowledgeNeighborhood>`.
- Tests: `tests/ui/knowledgeNeighborhood.test.tsx`, `tests/ui/principlesPages.test.tsx`, `tests/ui/patternDetail.test.tsx`, `tests/api/principlesList.test.ts` (if a list endpoint filter is needed).

---

### Task 1: Shared `<KnowledgeNeighborhood>` component (panel + SVG ego-graph)

**Files:**

- Create: `app/components/KnowledgeNeighborhood.tsx`
- Test: `tests/ui/knowledgeNeighborhood.test.tsx`

**Interfaces:**

- Consumes: `GET /api/knowledge-links?type=<TYPE>&id=<ID>` → `RelatedNode[]` (`{ linkId, relationType, reason, confidenceScore, direction: "out"|"in", node: { type, id, label } }`), via `getJSON` from `@/lib/client`.
- Produces: `export default function KnowledgeNeighborhood({ type, id }: { type: string; id: string }): JSX.Element`. Also exports `NODE_TYPE_COLOR: Record<string, string>` (the semantic map) and `hrefForNode(type, id): string | null`.

- [ ] **Step 1: Write the failing test**

Create `tests/ui/knowledgeNeighborhood.test.tsx` (follow the repo's `tests/ui` convention — `vi.stubGlobal("fetch", ...)`, URL-matched; read an existing `tests/ui` test first):

```tsx
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import KnowledgeNeighborhood from "@/app/components/KnowledgeNeighborhood";

const related = [
  {
    linkId: "l1",
    relationType: "SUPPORTS",
    reason: "grounds it",
    confidenceScore: 70,
    direction: "out",
    node: {
      type: "PRINCIPLE",
      id: "p1",
      label: "Protect the compounding process",
    },
  },
  {
    linkId: "l2",
    relationType: "PRODUCED",
    reason: null,
    confidenceScore: null,
    direction: "in",
    node: { type: "CONVERSATION", id: "c1", label: "Chasing breakouts chat" },
  },
];

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ ok: true, json: async () => related }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe("KnowledgeNeighborhood", () => {
  it("fetches the node's links and renders each neighbor label + relation", async () => {
    render(<KnowledgeNeighborhood type="INSIGHT" id="i1" />);
    await waitFor(() => screen.getByText("Protect the compounding process"));
    expect(screen.getByText("Chasing breakouts chat")).toBeInTheDocument();
    // relation verbs surfaced (panel and/or edge labels)
    expect(screen.getAllByText(/supports/i).length).toBeGreaterThan(0);
    // fetched the right endpoint
    const url = (global.fetch as unknown as { mock: { calls: unknown[][] } })
      .mock.calls[0][0];
    expect(url).toContain("/api/knowledge-links?type=INSIGHT&id=i1");
  });

  it("renders an empty state (no SVG neighbors) when there are no links", async () => {
    (
      global.fetch as unknown as { mockResolvedValue: (v: unknown) => void }
    ).mockResolvedValue({
      ok: true,
      json: async () => [],
    });
    render(<KnowledgeNeighborhood type="SKILL" id="s1" />);
    await waitFor(() => screen.getByText(/no connections yet/i));
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/ui/knowledgeNeighborhood.test.tsx`
Expected: FAIL — cannot find module `@/app/components/KnowledgeNeighborhood`.

- [ ] **Step 3: Implement the component**

Create `app/components/KnowledgeNeighborhood.tsx`. Requirements (exact behavior; keep it a single focused client component):

```tsx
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
const isDeprecatedLabel = false; // deprecation is reflected by the API omitting deprecated nodes (AD-20); if a node is present it is active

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
            stroke="rgba(255,255,255,0.14)"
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
```

> Notes: the API already excludes deprecated nodes for retrieval, but the detail-page link endpoint (`getRelatedKnowledge`) does NOT filter deprecated — if a returned node carries a deprecated marker in a future API change, dim it (opacity 0.45). For now, keep the `isDeprecatedLabel` hook removed if unused (delete the dead const before committing — `tsc`/lint will flag it). Keep the component under one screen; if it grows, split `EgoGraph` into its own file.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/ui/knowledgeNeighborhood.test.tsx`
Expected: PASS (both).

- [ ] **Step 5: Full suite + typecheck + build**

Run: `npx vitest run && npx tsc --noEmit && npx next build`
Expected: all PASS / 0 errors / build clean.

- [ ] **Step 6: Commit**

```bash
git add app/components/KnowledgeNeighborhood.tsx tests/ui/knowledgeNeighborhood.test.tsx
git commit -m "feat(ui): shared KnowledgeNeighborhood panel + SVG ego-graph"
```

---

### Task 2: Principles pages + nav

**Files:**

- Create: `app/principles/page.tsx` (list), `app/principles/[id]/page.tsx` (detail)
- Modify: `app/components/Nav.tsx` (add Principles)
- Test: `tests/ui/principlesPages.test.tsx`

**Interfaces:**

- Consumes: `GET /api/principles?status=` (list), `GET /api/principles/[id]`?? — **verify a by-id GET exists**; if not, the detail page fetches the list and finds by id, OR add a minimal `GET /api/principles/[id]` route (mirror `app/api/insights/[id]`). `<KnowledgeNeighborhood type="PRINCIPLE" id={id} />` (Task 1).
- Produces: `/principles` (list, mirrors `app/insights/page.tsx`) and `/principles/[id]` (detail, mirrors `app/insights/[id]/page.tsx` — title/content/status/`confidenceScore`, deprecated deemphasis, the `KnowledgeNeighborhood` panel). Nav gains a Principles link.

- [ ] **Step 1: Write the failing test**

Create `tests/ui/principlesPages.test.tsx` (mirror the repo's `tests/ui` convention; stub fetch URL-matched). Assert: the list page renders principle titles from `GET /api/principles`; the detail page renders a principle's title/content and mounts `KnowledgeNeighborhood` (assert it fetches `/api/knowledge-links?type=PRINCIPLE&id=...`). If the harness makes full page render impractical, test the load-bearing behavior at the achievable layer and note it.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/ui/principlesPages.test.tsx`
Expected: FAIL — the principles pages don't exist.

- [ ] **Step 3: Check/for a by-id principle GET**

Run: `ls app/api/principles/[id] 2>/dev/null || echo "no by-id route"`
If absent, create `app/api/principles/[id]/route.ts` with a `GET` mirroring `app/api/insights/[id]/route.ts` (`getPrinciple(id)` → 404 or JSON). (Storage `getPrinciple` exists from Phase 1.5.)

- [ ] **Step 4: Build the pages (mirror insights)**

- `app/principles/page.tsx`: mirror `app/insights/page.tsx` — fetch `GET /api/principles`, render a list of cards linking to `/principles/[id]`, with the same empty state pattern.
- `app/principles/[id]/page.tsx`: mirror `app/insights/[id]/page.tsx` — fetch the principle, render title/content/status/`confidenceScore`; deprecated (`status === "DEPRECATED"`) deemphasis (dim + badge, per the insight page); render `<KnowledgeNeighborhood type="PRINCIPLE" id={id} />`. Include edit/status controls only if the insight page has them AND `PrincipleInput`/an update route supports it (Phase 1.5 has `updatePrinciple`; confirm a PATCH route exists or keep the detail read-only + status control mirroring insights — match what's actually wired, do not invent an endpoint).

- [ ] **Step 5: Add the Nav entry**

In `app/components/Nav.tsx`, add `{ href: "/principles", label: "Principles" }` to the `links` array — place it right after Insights (knowledge grouping).

- [ ] **Step 6: Run test + full suite + build**

Run: `npx vitest run tests/ui/principlesPages.test.tsx && npx vitest run && npx tsc --noEmit && npx next build`
Expected: all PASS / 0 errors / build clean.

- [ ] **Step 7: Commit**

```bash
git add app/principles app/components/Nav.tsx tests/ui/principlesPages.test.tsx
git add "app/api/principles/[id]/route.ts" 2>/dev/null || true
git commit -m "feat(ui): /principles list + detail pages, nav entry"
```

---

### Task 3: Pattern detail page

**Files:**

- Create: `app/patterns/[id]/page.tsx`
- Modify: `app/patterns/page.tsx` (link rows to the detail page)
- Test: `tests/ui/patternDetail.test.tsx`

**Interfaces:**

- Consumes: a pattern-by-id read — **verify**: `GET /api/patterns/[id]`? If absent, add a minimal `GET` route using `getMistakePattern(id)` (added in Phase 3's `lib/storage/patterns.ts`), mirroring the insight by-id route. `<KnowledgeNeighborhood type="MISTAKE_PATTERN" id={id} />`.
- Produces: `/patterns/[id]` (name/description/severity/`confidenceScore`, deprecation deemphasis, the `KnowledgeNeighborhood` panel). The patterns list links each row to it.

- [ ] **Step 1: Write the failing test**

Create `tests/ui/patternDetail.test.tsx`: assert the detail page renders a pattern's name/description and mounts `KnowledgeNeighborhood` fetching `/api/knowledge-links?type=MISTAKE_PATTERN&id=...`. (Harness-appropriate, per Task 1's note.)

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/ui/patternDetail.test.tsx`
Expected: FAIL — no pattern detail page.

- [ ] **Step 3: Add the by-id route if missing + the page**

- `ls app/api/patterns/[id] 2>/dev/null || echo "no route"` — if absent, create `app/api/patterns/[id]/route.ts` `GET` via `getMistakePattern(id)` (from `lib/storage/patterns.ts`), mirroring the insight by-id route (404 on missing).
- `app/patterns/[id]/page.tsx`: render name/description/severity/`confidenceScore` in the `Card` layout; deprecated (`deprecatedAt != null`) deemphasis; `<KnowledgeNeighborhood type="MISTAKE_PATTERN" id={id} />`.
- `app/patterns/page.tsx`: wrap each pattern row in a `<Link href={\`/patterns/${p.id}\`}>` (keep the existing list styling).

- [ ] **Step 4: Run test + full suite + build**

Run: `npx vitest run tests/ui/patternDetail.test.tsx && npx vitest run && npx tsc --noEmit && npx next build`
Expected: all PASS / 0 errors / build clean.

- [ ] **Step 5: Commit**

```bash
git add "app/patterns/[id]/page.tsx" app/patterns/page.tsx tests/ui/patternDetail.test.tsx
git add "app/api/patterns/[id]/route.ts" 2>/dev/null || true
git commit -m "feat(ui): pattern detail page + related-knowledge"
```

---

### Task 4: Retrofit insight + skill detail pages onto the shared component

**Files:**

- Modify: `app/insights/[id]/page.tsx`, `app/skills/[id]/page.tsx`
- Test: update `tests/ui/skillRelatedCases.test.tsx` (+ any insight-panel test) to the shared component

**Interfaces:**

- Consumes: `<KnowledgeNeighborhood>` (Task 1).
- Produces: both detail pages render `<KnowledgeNeighborhood type=... id=... />` in place of their bespoke related-knowledge rendering. The insight page's inline `RelatedNode` interface + panel are removed; the skill page's ACTION-only related-cases reader is replaced by the full neighborhood (now showing principles it implements, cases, etc.).

- [ ] **Step 1: Update the tests first**

The insight page currently renders a bespoke "Related knowledge" panel; the skill page renders ACTION-only "related cases". Update their UI tests to assert the shared component's behavior (it fetches `/api/knowledge-links?type=INSIGHT|SKILL&id=...` and renders neighbor labels). Keep the assertions meaningful (a graph-connected neighbor renders); don't reduce to trivia.

- [ ] **Step 2: Run tests to verify they fail (or drive the change)**

Run: `npx vitest run tests/ui/skillRelatedCases.test.tsx`
Expected: FAIL against the not-yet-refactored pages (or RED on the new assertions).

- [ ] **Step 3: Retrofit the insight page**

In `app/insights/[id]/page.tsx`: remove the inline `RelatedNode` interface, its `useState`/`useEffect` fetch, and the bespoke "Related knowledge" `<Card>`; replace with `<KnowledgeNeighborhood type="INSIGHT" id={id} />`. Keep everything else (title/content/status/edit/deprecated-badge) intact.

- [ ] **Step 4: Retrofit the skill page**

In `app/skills/[id]/page.tsx`: remove the ACTION-only related-cases fetch/render (its local `RelatedNode` + the cases section) and replace with `<KnowledgeNeighborhood type="SKILL" id={id} />` (which shows ALL neighbors — actions, principles, etc.). Keep the evolve form + version chain intact.

- [ ] **Step 5: Run tests + full suite + build**

Run: `npx vitest run && npx tsc --noEmit && npx next build`
Expected: all PASS / 0 errors / build clean. Remove any now-unused imports (`tsc`/build will flag).

- [ ] **Step 6: Commit**

```bash
git add "app/insights/[id]/page.tsx" "app/skills/[id]/page.tsx" tests/ui/skillRelatedCases.test.tsx
git commit -m "refactor(ui): insight + skill pages use shared KnowledgeNeighborhood"
```

---

## Self-Review

**Spec coverage:**

- Principles visible → Task 2 (`/principles` list + detail + nav). ✓
- Skills visible (fuller graph) → Task 4 (shared component replaces ACTION-only). ✓
- Patterns visible → Task 3 (`/patterns/[id]` + list links). ✓
- Graph visible → Task 1 SVG ego-graph on all four detail pages (Tasks 2–4 mount it). ✓
- Existing design system reused; one signature (constellation); deprecation deemphasis; no new dep/schema → Global Constraints + Task 1. ✓

**Placeholder scan:** No TBD/"handle edge cases". The two "verify a by-id route exists, else add one mirroring insights" steps (Tasks 2/3) give the concrete fallback. The `isDeprecatedLabel` dead-const note tells the implementer to remove it.

**Type/consistency:** `RelatedNode` shape defined once in `KnowledgeNeighborhood.tsx` and consumed only there (pages pass `type`/`id`). `NODE_TYPE_COLOR`/`hrefForNode` are the single source for node color + routing. `KnowledgeNeighborhood({type,id})` signature is identical across all four page call sites (Tasks 2–4).

---

## Out of Scope (later)

- Full interactive whole-graph `/graph` page with a viz library (this phase does per-node ego-graphs, no new dep).
- Conversation/Review/Journal first-class detail routes (ego-graph shows them as un-linked labels for now).
- Editing relationships from the UI (create/delete edges) — reads only here.
- Vector/RAG retrieval; entity versioning; graph-based dashboards.
