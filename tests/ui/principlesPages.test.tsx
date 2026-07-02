import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  useParams: () => ({ id: "p1" }),
}));

import PrinciplesPage from "@/app/principles/page";
import PrincipleDetailPage from "@/app/principles/[id]/page";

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

describe("Principles list", () => {
  it("renders principles from the API", async () => {
    mockFetch.mockImplementation(() =>
      ok([
        {
          id: "p1",
          title: "Protect the compounding process",
          status: "CONFIRMED",
          confidenceScore: 80,
          updatedAt: "2026-01-01",
        },
      ]),
    );
    render(<PrinciplesPage />);
    expect(
      await screen.findByText("Protect the compounding process"),
    ).toBeInTheDocument();
  });

  it("shows the empty state when there are none", async () => {
    mockFetch.mockImplementation(() => ok([]));
    render(<PrinciplesPage />);
    expect(await screen.findByText(/no principles yet/i)).toBeInTheDocument();
  });
});

describe("Principle detail", () => {
  it("renders title and content, KnowledgeNeighborhood fetches PRINCIPLE links", async () => {
    mockFetch.mockImplementation((url: string) => {
      if (url.includes("/api/knowledge-links")) return ok([]);
      if (url === "/api/principles") return ok([]);
      return ok({
        id: "p1",
        title: "Protect the compounding process",
        content: "Never risk ruin. Preserve process continuity.",
        status: "CONFIRMED",
        confidenceScore: 80,
        version: 1,
        previousVersionId: null,
        deprecatedReason: null,
      });
    });
    render(<PrincipleDetailPage />);
    expect(
      await screen.findByText("Protect the compounding process"),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(/preserve process continuity/i),
    ).toBeInTheDocument();
    await waitFor(() => {
      const urls = mockFetch.mock.calls.map(
        (args: unknown[]) => args[0] as string,
      );
      expect(
        urls.some((u) =>
          u.includes("/api/knowledge-links?type=PRINCIPLE&id=p1"),
        ),
      ).toBe(true);
    });
  });

  it("shows deprecated notice when status is DEPRECATED", async () => {
    mockFetch.mockImplementation((url: string) => {
      if (url.includes("/api/knowledge-links")) return ok([]);
      if (url === "/api/principles") return ok([]);
      return ok({
        id: "p1",
        title: "An old principle",
        content: "This was superseded.",
        status: "DEPRECATED",
        confidenceScore: null,
        version: 1,
        previousVersionId: null,
        deprecatedReason: "Replaced by a better approach",
      });
    });
    render(<PrincipleDetailPage />);
    await screen.findByText("An old principle");
    // Both the status line ("DEPRECATED") and the italic notice ("Deprecated —…") render
    expect(screen.getAllByText(/deprecated/i).length).toBeGreaterThan(0);
    // The italic deprecated notice includes the reason
    expect(
      screen.getByText(/Replaced by a better approach/),
    ).toBeInTheDocument();
    // The content card is wrapped at reduced opacity (deemphasis)
    expect(document.querySelector('[style*="opacity: 0.6"]')).toBeTruthy();
  });
});
