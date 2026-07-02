import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useParams: () => ({ id: "skill-1" }),
}));

describe("Skill detail page - KnowledgeNeighborhood (shared component)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("fetches knowledge links from /api/knowledge-links?type=SKILL&id=<id> and renders ALL neighbor types", async () => {
    // URL-matched stubs (not positional): the page fires several fetches whose
    // order is not guaranteed, so match by URL rather than call index.
    const skillData = {
      id: "skill-1",
      name: "Buy Value Dip",
      market: "US_STOCKS",
      strategyType: "LONG_TERM_VALUE",
      scenario: "Market correction",
      triggerConditions: "Price drops 10%",
      positiveExample: "AAPL on earnings dip",
      negativeExample: "Tech bubble burst",
      executionRule: "Accumulate on weakness",
      riskWarning: "Watch for further decline",
      invalidationCondition: "Market trend reverses",
      confidence: 4,
      version: 2,
      previousVersionId: null,
      evolutionNotes: null,
      createdAt: "2024-01-01T00:00:00Z",
      updatedAt: "2024-01-15T00:00:00Z",
    };
    const knowledgeLinks = [
      {
        linkId: "link-1",
        relationType: "RELATED_TO",
        reason: "Demonstrates the buy-on-dip strategy",
        confidenceScore: 0.95,
        direction: "out",
        node: {
          type: "ACTION",
          id: "action-aapl-dip",
          label: "AAPL Mar 2024 dip buy",
        },
      },
      {
        linkId: "link-2",
        relationType: "RELATED_TO",
        reason: null,
        confidenceScore: 0.88,
        direction: "out",
        node: {
          type: "ACTION",
          id: "action-msft-accumulate",
          label: "MSFT accumulation Sept 2024",
        },
      },
      {
        linkId: "link-3",
        relationType: "RELATED_TO",
        reason: "Market background",
        confidenceScore: 0.78,
        direction: "in",
        node: {
          type: "INSIGHT",
          id: "insight-fed-rates",
          label: "Fed interest rate decisions",
        },
      },
    ];

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) => {
        if (url.includes("/api/knowledge-links"))
          return Promise.resolve({
            ok: true,
            json: async () => knowledgeLinks,
          });
        if (url.includes("/api/skills/skill-1"))
          return Promise.resolve({ ok: true, json: async () => skillData });
        return Promise.resolve({ ok: true, json: async () => [] }); // version-list etc.
      }),
    );

    const { default: SkillDetailPage } = await import("@/app/skills/[id]/page");
    render(<SkillDetailPage />);

    // Wait for skill to load and render
    await waitFor(() => {
      expect(screen.getByText("Buy Value Dip")).toBeInTheDocument();
    });

    // Verify that the fetch was called for knowledge links with the correct URL
    const calls = (global.fetch as ReturnType<typeof vi.fn>).mock.calls.map(
      (c) => c[0] as string,
    );
    expect(
      calls.some((url) =>
        url.includes("/api/knowledge-links?type=SKILL&id=skill-1"),
      ),
    ).toBe(true);

    // KnowledgeNeighborhood renders ALL neighbor types — ACTION nodes render
    await waitFor(() => {
      expect(screen.getByText("AAPL Mar 2024 dip buy")).toBeInTheDocument();
      expect(
        screen.getByText("MSFT accumulation Sept 2024"),
      ).toBeInTheDocument();
    });

    // INSIGHT-type neighbors are now also rendered (shared component shows all types, not just ACTIONs)
    await waitFor(() => {
      expect(
        screen.getByText("Fed interest rate decisions"),
      ).toBeInTheDocument();
    });

    // "Related knowledge" heading comes from KnowledgeNeighborhood
    expect(screen.getByText("Related knowledge")).toBeInTheDocument();
  });

  it("renders INSIGHT-only neighbors in Related knowledge panel — no old Related Cases heading", async () => {
    // URL-matched stubs (not positional).
    const skillData = {
      id: "skill-1", // useParams is mocked to skill-1 for both tests
      name: "Hedge Strategy",
      market: "OPTIONS",
      strategyType: "HEDGE",
      scenario: null,
      triggerConditions: null,
      positiveExample: null,
      negativeExample: null,
      executionRule: null,
      riskWarning: null,
      invalidationCondition: null,
      confidence: null,
      version: 1,
      previousVersionId: null,
      evolutionNotes: null,
      createdAt: "2024-01-01T00:00:00Z",
      updatedAt: "2024-01-01T00:00:00Z",
    };
    const knowledgeLinks = [
      {
        linkId: "link-4",
        relationType: "RELATED_TO",
        reason: null,
        confidenceScore: 0.85,
        direction: "out",
        node: {
          type: "INSIGHT",
          id: "insight-options",
          label: "Options volatility",
        },
      },
    ];

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) => {
        if (url.includes("/api/knowledge-links"))
          return Promise.resolve({
            ok: true,
            json: async () => knowledgeLinks,
          });
        if (url.includes("/api/skills/skill-1"))
          return Promise.resolve({ ok: true, json: async () => skillData });
        return Promise.resolve({ ok: true, json: async () => [] });
      }),
    );

    const { default: SkillDetailPage } = await import("@/app/skills/[id]/page");
    render(<SkillDetailPage />);

    await waitFor(() => {
      expect(screen.getByText("Hedge Strategy")).toBeInTheDocument();
    });

    // Shared component renders INSIGHT neighbors — they now appear (previously filtered out).
    // The label appears in both the SVG ego-graph <text> and the <a> link, so use getAllByText.
    await waitFor(() => {
      expect(screen.getAllByText("Options volatility").length).toBeGreaterThan(
        0,
      );
    });

    // The old bespoke "Related Cases" heading is gone; the shared heading is "Related knowledge"
    expect(screen.queryByText(/Related Cases/i)).not.toBeInTheDocument();
    expect(screen.getByText("Related knowledge")).toBeInTheDocument();
  });
});
