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
