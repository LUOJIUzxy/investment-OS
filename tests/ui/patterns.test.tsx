import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/patterns",
}));

const mockPattern1 = {
  id: "pat-1",
  key: "FOMO_BUY",
  name: "FOMO Buying",
  description: "Buying into momentum without thesis",
  severity: "HIGH",
  occurrenceCount: 5,
  cumulativeImpact: -1200.5,
  lastSeen: "2024-06-01T00:00:00Z",
  relatedActions: [
    { id: "action-a1", asset: { name: "Tesla", ticker: "TSLA" } },
    { id: "action-a2", asset: { name: "Apple", ticker: "AAPL" } },
  ],
  createdAt: "2024-01-01T00:00:00Z",
  updatedAt: "2024-06-01T00:00:00Z",
};

const mockPattern2 = {
  id: "pat-2",
  key: "EARLY_EXIT",
  name: "Early Exit",
  description: "Selling before thesis plays out",
  severity: "MEDIUM",
  occurrenceCount: 3,
  cumulativeImpact: -450.0,
  lastSeen: "2024-05-15T00:00:00Z",
  relatedActions: [{ id: "action-b1" }],
  createdAt: "2024-01-01T00:00:00Z",
  updatedAt: "2024-05-15T00:00:00Z",
};

describe("PatternsPage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("renders patterns list with name, severity indicator, occurrenceCount, and action links", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [mockPattern1, mockPattern2],
    });
    vi.stubGlobal("fetch", mockFetch);

    const { default: PatternsPage } = await import("@/app/patterns/page");
    render(<PatternsPage />);

    // Wait for data to load
    await waitFor(() => {
      expect(screen.getByText("FOMO Buying")).toBeInTheDocument();
    });

    // Pattern 1 assertions
    expect(screen.getByText("FOMO Buying")).toBeInTheDocument();
    expect(
      screen.getByText("Buying into momentum without thesis"),
    ).toBeInTheDocument();
    // Severity indicator: TrafficLight renders the light value (HIGH→RED) and the caption "Severity: HIGH"
    expect(screen.getByText("RED")).toBeInTheDocument();
    expect(screen.getByText(/Severity: HIGH/)).toBeInTheDocument();

    // Occurrence count — the count is rendered as its own <strong> element
    expect(screen.getByText("5")).toBeInTheDocument();

    // Related action links should have correct hrefs
    const links = screen.getAllByRole("link");
    const actionA1Link = links.find((l) =>
      l.getAttribute("href")?.includes("/actions/action-a1"),
    );
    const actionA2Link = links.find((l) =>
      l.getAttribute("href")?.includes("/actions/action-a2"),
    );
    expect(actionA1Link).toBeDefined();
    expect(actionA2Link).toBeDefined();

    // Pattern 2
    expect(screen.getByText("Early Exit")).toBeInTheDocument();
    // MEDIUM severity → YELLOW light
    expect(screen.getByText("YELLOW")).toBeInTheDocument();
    expect(screen.getByText(/Severity: MEDIUM/)).toBeInTheDocument();

    // GET /api/patterns called on mount
    expect(mockFetch).toHaveBeenCalledWith("/api/patterns");
  });

  it("shows empty state when no patterns exist", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [],
    });
    vi.stubGlobal("fetch", mockFetch);

    const { default: PatternsPage } = await import("@/app/patterns/page");
    render(<PatternsPage />);

    await waitFor(() => {
      expect(
        screen.getByText(
          /No recurring patterns detected yet — they appear as you review more actions/i,
        ),
      ).toBeInTheDocument();
    });
  });

  it("shows loading state while fetching", async () => {
    let resolve!: (v: unknown) => void;
    const pendingFetch = new Promise((res) => {
      resolve = res;
    });
    const mockFetch = vi.fn().mockReturnValue(pendingFetch);
    vi.stubGlobal("fetch", mockFetch);

    const { default: PatternsPage } = await import("@/app/patterns/page");
    render(<PatternsPage />);

    expect(screen.getByText(/loading/i)).toBeInTheDocument();

    // Resolve within act so no state update leaks after the test exits
    await act(async () => {
      resolve({
        ok: true,
        json: async () => [],
      });
    });

    await waitFor(() => {
      expect(screen.queryByText(/loading/i)).not.toBeInTheDocument();
    });
  });

  it("shows inline error on API failure", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ error: "Internal server error" }),
    });
    vi.stubGlobal("fetch", mockFetch);

    const { default: PatternsPage } = await import("@/app/patterns/page");
    render(<PatternsPage />);

    // lib/client.ts extracts json.error when present
    await waitFor(() => {
      expect(screen.getByText(/Internal server error/i)).toBeInTheDocument();
    });
  });

  it("calls POST /api/patterns and refreshes list on Recompute click", async () => {
    const updatedPattern = { ...mockPattern1, occurrenceCount: 6 };
    const mockFetch = vi
      .fn()
      // Initial GET
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [mockPattern1],
      })
      // POST recompute
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [updatedPattern],
      });
    vi.stubGlobal("fetch", mockFetch);

    const { default: PatternsPage } = await import("@/app/patterns/page");
    render(<PatternsPage />);

    await waitFor(() => {
      expect(screen.getByText("FOMO Buying")).toBeInTheDocument();
    });

    const recomputeBtn = screen.getByRole("button", {
      name: /recompute/i,
    });
    await userEvent.click(recomputeBtn);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/patterns",
        expect.objectContaining({ method: "POST" }),
      );
    });

    // After recompute, occurrence count updated
    await waitFor(() => {
      expect(screen.getByText("6")).toBeInTheDocument();
    });
  });
});
