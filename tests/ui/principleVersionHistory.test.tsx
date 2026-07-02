import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  useParams: () => ({ id: "p1" }),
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

// Base principle (v1) — now includes nextVersions from the by-id GET
const mockPrinciple = {
  id: "p1",
  title: "Protect the compounding process",
  content: "Never risk ruin. Preserve process continuity.",
  status: "CONFIRMED",
  confidenceScore: 80,
  version: 1,
  previousVersionId: "p0",
  deprecatedReason: null,
  updatedAt: "2026-01-01",
  nextVersions: [] as { id: string; version: number; title: string }[],
};

describe("PrincipleDetailPage — version history", () => {
  it("renders a 'Previous version' link when previousVersionId is set", async () => {
    mockFetch.mockImplementation((url: string) => {
      if (url.includes("/api/knowledge-links")) return ok([]);
      // by-id GET — no successors
      return ok({ ...mockPrinciple, nextVersions: [] });
    });

    const { default: PrincipleDetailPage } =
      await import("@/app/principles/[id]/page");
    render(<PrincipleDetailPage />);

    await waitFor(() =>
      expect(
        screen.getByText("Protect the compounding process"),
      ).toBeInTheDocument(),
    );

    // Should show a "Previous version" link pointing to p0
    expect(screen.getByText(/previous version/i)).toBeInTheDocument();
    const prevLink = screen.getByRole("link", { name: /p0/i });
    expect(prevLink).toHaveAttribute("href", "/principles/p0");
  });

  it("renders a 'Superseded by (v2)' link when nextVersions contains the successor", async () => {
    mockFetch.mockImplementation((url: string) => {
      if (url.includes("/api/knowledge-links")) return ok([]);
      // by-id GET — v2 is the immediate successor returned server-side
      return ok({
        ...mockPrinciple,
        nextVersions: [
          {
            id: "p2",
            version: 2,
            title: "Protect the compounding process v2",
          },
        ],
      });
    });

    const { default: PrincipleDetailPage } =
      await import("@/app/principles/[id]/page");
    render(<PrincipleDetailPage />);

    await waitFor(() =>
      expect(
        screen.getByText("Protect the compounding process"),
      ).toBeInTheDocument(),
    );

    // Should show superseded link
    expect(screen.getByText(/superseded by \(v2\)/i)).toBeInTheDocument();
    const newLink = screen.getByRole("link", {
      name: /Protect the compounding process v2/i,
    });
    expect(newLink).toHaveAttribute("href", "/principles/p2");
  });

  it("3-chain: viewing v1 shows v2 'Superseded by' link even though v2 is not the current version (C2)", async () => {
    // v1→v2→v3 chain: v2 is superseded (not in current-only list), but
    // the by-id GET for v1 still returns nextVersions=[v2] server-side.
    mockFetch.mockImplementation((url: string) => {
      if (url.includes("/api/knowledge-links")) return ok([]);
      return ok({
        ...mockPrinciple,
        nextVersions: [
          {
            id: "p2",
            version: 2,
            title: "Protect the compounding process v2",
          },
        ],
      });
    });

    const { default: PrincipleDetailPage } =
      await import("@/app/principles/[id]/page");
    render(<PrincipleDetailPage />);

    await waitFor(() =>
      expect(
        screen.getByText("Protect the compounding process"),
      ).toBeInTheDocument(),
    );

    // v2 must appear in the "Superseded by" section even though it is itself superseded
    expect(screen.getByText(/superseded by \(v2\)/i)).toBeInTheDocument();
    const v2Link = screen.getByRole("link", {
      name: /Protect the compounding process v2/i,
    });
    expect(v2Link).toHaveAttribute("href", "/principles/p2");
  });

  it("renders the v{version} badge", async () => {
    mockFetch.mockImplementation((url: string) => {
      if (url.includes("/api/knowledge-links")) return ok([]);
      return ok({ ...mockPrinciple, nextVersions: [] });
    });

    const { default: PrincipleDetailPage } =
      await import("@/app/principles/[id]/page");
    render(<PrincipleDetailPage />);

    await waitFor(() =>
      expect(
        screen.getByText("Protect the compounding process"),
      ).toBeInTheDocument(),
    );

    expect(screen.getByText("v1")).toBeInTheDocument();
  });
});
