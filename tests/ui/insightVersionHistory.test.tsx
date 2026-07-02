import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  useParams: () => ({ id: "i1" }),
}));

const mockFetch = vi.fn();
beforeEach(() => {
  mockFetch.mockReset();
  push.mockReset();
  vi.stubGlobal("fetch", mockFetch);
});

function ok(data: unknown, status = 200) {
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(data),
  });
}

// Base insight (v1) — now includes nextVersions from the by-id GET
const mockInsight = {
  id: "i1",
  title: "Protect compounding",
  content: "Never risk ruin.",
  source: "CONVERSATION",
  status: "GROWING",
  confidence: 3,
  version: 1,
  previousVersionId: "i0",
  tags: [],
  updatedAt: "2026-01-01",
  deprecatedReason: null,
  nextVersions: [] as { id: string; version: number; title: string }[],
};

describe("InsightDetailPage — version history", () => {
  it("renders a 'Previous version' link when previousVersionId is set", async () => {
    mockFetch.mockImplementation((url: string) => {
      if (url.includes("/api/knowledge-links")) return ok([]);
      // by-id GET — no successors
      return ok({ ...mockInsight, nextVersions: [] });
    });

    const { default: InsightDetailPage } =
      await import("@/app/insights/[id]/page");
    render(<InsightDetailPage />);

    await waitFor(() =>
      expect(screen.getByText("Protect compounding")).toBeInTheDocument(),
    );

    // Should show a "Previous version" link pointing to i0
    expect(screen.getByText(/previous version/i)).toBeInTheDocument();
    const prevLink = screen.getByRole("link", { name: /i0/i });
    expect(prevLink).toHaveAttribute("href", "/insights/i0");
  });

  it("renders a 'Superseded by (v2)' link when nextVersions contains the successor", async () => {
    mockFetch.mockImplementation((url: string) => {
      if (url.includes("/api/knowledge-links")) return ok([]);
      // by-id GET — v2 is the immediate successor returned server-side
      return ok({
        ...mockInsight,
        nextVersions: [
          { id: "i2", version: 2, title: "Protect compounding v2" },
        ],
      });
    });

    const { default: InsightDetailPage } =
      await import("@/app/insights/[id]/page");
    render(<InsightDetailPage />);

    await waitFor(() =>
      expect(screen.getByText("Protect compounding")).toBeInTheDocument(),
    );

    // Should show superseded link
    expect(screen.getByText(/superseded by \(v2\)/i)).toBeInTheDocument();
    const newLink = screen.getByRole("link", {
      name: /Protect compounding v2/i,
    });
    expect(newLink).toHaveAttribute("href", "/insights/i2");
  });

  it("3-chain: viewing v1 shows v2 'Superseded by' link even though v2 is not the current version (C2)", async () => {
    // v1→v2→v3 chain: v2 is superseded (not in current-only list), but
    // the by-id GET for v1 still returns nextVersions=[v2] server-side.
    mockFetch.mockImplementation((url: string) => {
      if (url.includes("/api/knowledge-links")) return ok([]);
      return ok({
        ...mockInsight,
        nextVersions: [
          { id: "i2", version: 2, title: "Protect compounding v2" },
        ],
      });
    });

    const { default: InsightDetailPage } =
      await import("@/app/insights/[id]/page");
    render(<InsightDetailPage />);

    await waitFor(() =>
      expect(screen.getByText("Protect compounding")).toBeInTheDocument(),
    );

    // v2 must appear in the "Superseded by" section even though it is itself superseded
    expect(screen.getByText(/superseded by \(v2\)/i)).toBeInTheDocument();
    const v2Link = screen.getByRole("link", {
      name: /Protect compounding v2/i,
    });
    expect(v2Link).toHaveAttribute("href", "/insights/i2");
  });

  it("renders the v{version} badge", async () => {
    mockFetch.mockImplementation((url: string) => {
      if (url.includes("/api/knowledge-links")) return ok([]);
      return ok({ ...mockInsight, nextVersions: [] });
    });

    const { default: InsightDetailPage } =
      await import("@/app/insights/[id]/page");
    render(<InsightDetailPage />);

    await waitFor(() =>
      expect(screen.getByText("Protect compounding")).toBeInTheDocument(),
    );

    expect(screen.getByText("v1")).toBeInTheDocument();
  });
});
