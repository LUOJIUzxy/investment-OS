import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useParams: () => ({ id: "skill-1" }),
}));

describe("Skill detail page - related cases from knowledge links", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("fetches related cases from /api/knowledge-links?type=SKILL&id=<id> and renders ACTION nodes", async () => {
    const mockFetch = vi.fn();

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
    mockFetch.mockImplementation((url: string) => {
      if (url.includes("/api/knowledge-links"))
        return Promise.resolve({ ok: true, json: async () => knowledgeLinks });
      if (url.includes("/api/skills/skill-1"))
        return Promise.resolve({ ok: true, json: async () => skillData });
      return Promise.resolve({ ok: true, json: async () => [] }); // version-list etc.
    });

    vi.stubGlobal("fetch", mockFetch);

    const { default: SkillDetailPage } = await import("@/app/skills/[id]/page");
    render(<SkillDetailPage />);

    // Wait for skill to load and render
    await waitFor(() => {
      expect(screen.getByText("Buy Value Dip")).toBeInTheDocument();
    });

    // Verify that the fetch was called for knowledge links
    const knowledgeLinksCall = mockFetch.mock.calls.find((call: any[]) =>
      call[0]?.includes("/api/knowledge-links?type=SKILL&id=skill-1"),
    );
    expect(knowledgeLinksCall).toBeDefined();

    // Verify that ACTION-type neighbors are rendered
    await waitFor(() => {
      expect(screen.getByText("AAPL Mar 2024 dip buy")).toBeInTheDocument();
      expect(
        screen.getByText("MSFT accumulation Sept 2024"),
      ).toBeInTheDocument();
    });

    // Verify that INSIGHT-type neighbors are NOT rendered (only ACTION)
    expect(
      screen.queryByText("Fed interest rate decisions"),
    ).not.toBeInTheDocument();

    // Verify that links point to /actions/<id>
    const actionLinks = screen.getAllByRole("link");
    const aaplLink = actionLinks.find((l) =>
      l.getAttribute("href")?.includes("/actions/action-aapl-dip"),
    );
    expect(aaplLink).toBeDefined();

    const msftLink = actionLinks.find((l) =>
      l.getAttribute("href")?.includes("/actions/action-msft-accumulate"),
    );
    expect(msftLink).toBeDefined();
  });

  it("shows related cases section only when ACTION neighbors exist", async () => {
    const mockFetch = vi.fn();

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
    mockFetch.mockImplementation((url: string) => {
      if (url.includes("/api/knowledge-links"))
        return Promise.resolve({ ok: true, json: async () => knowledgeLinks });
      if (url.includes("/api/skills/skill-1"))
        return Promise.resolve({ ok: true, json: async () => skillData });
      return Promise.resolve({ ok: true, json: async () => [] });
    });

    vi.stubGlobal("fetch", mockFetch);

    const { default: SkillDetailPage } = await import("@/app/skills/[id]/page");
    render(<SkillDetailPage />);

    await waitFor(() => {
      expect(screen.getByText("Hedge Strategy")).toBeInTheDocument();
    });

    // Related cases section should not appear if no ACTION nodes
    expect(screen.queryByText(/Related Cases/i)).not.toBeInTheDocument();
  });
});
