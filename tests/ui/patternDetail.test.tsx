import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useParams: () => ({ id: "pat-1" }),
  usePathname: () => "/patterns/pat-1",
}));

const mockPattern: {
  id: string;
  key: string;
  name: string;
  description: string;
  severity: string;
  occurrenceCount: number;
  cumulativeImpact: number;
  lastSeen: string;
  confidenceScore: number;
  deprecatedAt: string | null;
  deprecatedReason: string | null;
  createdAt: string;
  updatedAt: string;
} = {
  id: "pat-1",
  key: "FOMO_BUY",
  name: "FOMO Buying",
  description: "Buying into momentum without thesis",
  severity: "HIGH",
  occurrenceCount: 5,
  cumulativeImpact: -1200.5,
  lastSeen: "2024-06-01T00:00:00Z",
  confidenceScore: 80,
  deprecatedAt: null,
  deprecatedReason: null,
  createdAt: "2024-01-01T00:00:00Z",
  updatedAt: "2024-06-01T00:00:00Z",
};

function makeFetch(
  pattern = mockPattern,
  knowledgeLinks: unknown[] = [],
): ReturnType<typeof vi.fn> {
  return vi.fn().mockImplementation((url: string) => {
    if (url.includes("/api/knowledge-links")) {
      return Promise.resolve({ ok: true, json: async () => knowledgeLinks });
    }
    return Promise.resolve({ ok: true, json: async () => pattern });
  });
}

describe("PatternDetailPage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("renders the pattern name and description", async () => {
    vi.stubGlobal("fetch", makeFetch());
    const { default: PatternDetailPage } =
      await import("@/app/patterns/[id]/page");
    render(<PatternDetailPage />);
    await waitFor(() =>
      expect(screen.getByText("FOMO Buying")).toBeInTheDocument(),
    );
    expect(
      screen.getByText("Buying into momentum without thesis"),
    ).toBeInTheDocument();
  });

  it("mounts KnowledgeNeighborhood that fetches /api/knowledge-links?type=MISTAKE_PATTERN&id=pat-1", async () => {
    vi.stubGlobal("fetch", makeFetch());
    const { default: PatternDetailPage } =
      await import("@/app/patterns/[id]/page");
    render(<PatternDetailPage />);
    // Wait for the pattern to render (KnowledgeNeighborhood mounts after pattern loads)
    await waitFor(() =>
      expect(screen.getByText("FOMO Buying")).toBeInTheDocument(),
    );
    // Confirm the knowledge-links endpoint is called with the correct query params
    await waitFor(() => {
      const calls = (global.fetch as ReturnType<typeof vi.fn>).mock.calls.map(
        (c) => c[0] as string,
      );
      expect(
        calls.some((url) =>
          url.includes("/api/knowledge-links?type=MISTAKE_PATTERN&id=pat-1"),
        ),
      ).toBe(true);
    });
  });

  it("shows 'Deprecated' notice when deprecatedAt is set", async () => {
    const deprecated = {
      ...mockPattern,
      deprecatedAt: "2024-07-01T00:00:00Z",
      deprecatedReason: "Superseded by a newer analysis",
    };
    vi.stubGlobal("fetch", makeFetch(deprecated));
    const { default: PatternDetailPage } =
      await import("@/app/patterns/[id]/page");
    render(<PatternDetailPage />);
    await waitFor(() =>
      expect(screen.getByText("FOMO Buying")).toBeInTheDocument(),
    );
    expect(screen.getByText(/deprecated/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Superseded by a newer analysis/),
    ).toBeInTheDocument();
  });
});
