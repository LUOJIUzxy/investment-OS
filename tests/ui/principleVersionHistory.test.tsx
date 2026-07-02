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
};

const newerPrinciple = {
  id: "p2",
  title: "Protect the compounding process v2",
  content: "Updated principle.",
  status: "CONFIRMED",
  confidenceScore: 90,
  version: 2,
  previousVersionId: "p1",
  deprecatedReason: null,
  updatedAt: "2026-02-01",
};

describe("PrincipleDetailPage — version history", () => {
  it("renders a 'Previous version' link when previousVersionId is set", async () => {
    mockFetch.mockImplementation((url: string) => {
      if (url.includes("/api/knowledge-links")) return ok([]);
      if (url === "/api/principles") return ok([mockPrinciple]);
      return ok(mockPrinciple);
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

  it("renders a 'Superseded by (v2)' link when a newer version exists in the list", async () => {
    mockFetch.mockImplementation((url: string) => {
      if (url.includes("/api/knowledge-links")) return ok([]);
      if (url === "/api/principles") return ok([mockPrinciple, newerPrinciple]);
      return ok(mockPrinciple);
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

  it("renders the v{version} badge", async () => {
    mockFetch.mockImplementation((url: string) => {
      if (url.includes("/api/knowledge-links")) return ok([]);
      if (url === "/api/principles") return ok([mockPrinciple]);
      return ok(mockPrinciple);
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
