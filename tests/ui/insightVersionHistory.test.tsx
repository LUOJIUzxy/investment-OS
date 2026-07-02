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
};

const newerInsight = {
  id: "i2",
  title: "Protect compounding v2",
  content: "Updated insight.",
  source: "CONVERSATION",
  status: "GROWING",
  confidence: 4,
  version: 2,
  previousVersionId: "i1",
  tags: [],
  updatedAt: "2026-02-01",
  deprecatedReason: null,
};

describe("InsightDetailPage — version history", () => {
  it("renders a 'Previous version' link when previousVersionId is set", async () => {
    mockFetch.mockImplementation((url: string) => {
      if (url.includes("/api/knowledge-links")) return ok([]);
      if (url === "/api/insights") return ok([mockInsight]);
      // GET /api/insights/i1
      return ok(mockInsight);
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

  it("renders a 'Superseded by (v2)' link when a newer version exists in the list", async () => {
    mockFetch.mockImplementation((url: string) => {
      if (url.includes("/api/knowledge-links")) return ok([]);
      if (url === "/api/insights") return ok([mockInsight, newerInsight]);
      return ok(mockInsight);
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

  it("renders the v{version} badge", async () => {
    mockFetch.mockImplementation((url: string) => {
      if (url.includes("/api/knowledge-links")) return ok([]);
      if (url === "/api/insights") return ok([mockInsight]);
      return ok(mockInsight);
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
