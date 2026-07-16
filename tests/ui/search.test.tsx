import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

const mockAction = {
  action: {
    id: "action-abc",
    asset: { name: "Tesla", ticker: "TSLA", market: "US_STOCKS" },
    market: "US_STOCKS",
    actionType: "BUY",
    strategyType: "LONG_TERM_VALUE",
    time: "2024-03-15T10:00:00Z",
    review: { id: "review-1", score: 8 },
    tags: [{ name: "tech" }],
  },
  score: 0.92,
};

const mockSkill = {
  skill: {
    id: "skill-xyz",
    name: "Buy on earnings dip",
    market: "US_STOCKS",
    strategyType: "EVENT_DRIVEN",
    version: 2,
  },
  score: 0.85,
};

describe("SearchPage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders action and skill results after search", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        actions: [mockAction],
        skills: [mockSkill],
      }),
    });
    vi.stubGlobal("fetch", mockFetch);

    const { default: SearchPage } = await import("@/app/search/page");
    render(<SearchPage />);

    // Submit search
    const searchBtn = screen.getByRole("button", { name: /search/i });
    await userEvent.click(searchBtn);

    // Action result
    await waitFor(() => {
      expect(screen.getByText("Tesla")).toBeInTheDocument();
    });
    // The action detail line shows market + actionType + strategyType joined
    expect(
      screen.getByText(/BUY · LONG_TERM_VALUE · US_STOCKS/),
    ).toBeInTheDocument();

    // Action link
    const actionLinks = screen.getAllByRole("link");
    const actionLink = actionLinks.find((l) =>
      l.getAttribute("href")?.includes("/actions/action-abc"),
    );
    expect(actionLink).toBeDefined();

    // Score shown
    expect(screen.getByText(/0\.92/)).toBeInTheDocument();

    // Skill result
    expect(screen.getByText("Buy on earnings dip")).toBeInTheDocument();
    expect(
      screen.getByText(/US_STOCKS · EVENT_DRIVEN · v2/),
    ).toBeInTheDocument();

    // Skill link
    const skillLink = actionLinks.find((l) =>
      l.getAttribute("href")?.includes("/skills/skill-xyz"),
    );
    expect(skillLink).toBeDefined();

    // Skill score
    expect(screen.getByText(/0\.85/)).toBeInTheDocument();
  });

  it("shows empty state when no results found", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ actions: [], skills: [] }),
    });
    vi.stubGlobal("fetch", mockFetch);

    const { default: SearchPage } = await import("@/app/search/page");
    render(<SearchPage />);

    await userEvent.click(screen.getByRole("button", { name: /search/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/No matches — try broadening your filters/i),
      ).toBeInTheDocument();
    });
  });

  it("shows inline error on API failure", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ error: "Internal server error" }),
    });
    vi.stubGlobal("fetch", mockFetch);

    const { default: SearchPage } = await import("@/app/search/page");
    render(<SearchPage />);

    await userEvent.click(screen.getByRole("button", { name: /search/i }));

    await waitFor(() => {
      expect(screen.getByText(/Internal server error/i)).toBeInTheDocument();
    });
  });

  it("builds querystring omitting empty/Any filters", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ actions: [], skills: [] }),
    });
    vi.stubGlobal("fetch", mockFetch);

    const { default: SearchPage } = await import("@/app/search/page");
    render(<SearchPage />);

    // Type a query
    const qInput = screen.getByPlaceholderText(/keyword/i);
    await userEvent.type(qInput, "Tesla");

    await userEvent.click(screen.getByRole("button", { name: /search/i }));

    await waitFor(() => {
      const url = mockFetch.mock.calls[0][0] as string;
      expect(url).toContain("q=Tesla");
      // Market "Any" should not appear in URL
      expect(url).not.toContain("market=ANY");
    });
  });

  it("includes thesisCorrect=true in querystring when Yes is selected", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ actions: [], skills: [] }),
    });
    vi.stubGlobal("fetch", mockFetch);

    const { default: SearchPage } = await import("@/app/search/page");
    render(<SearchPage />);

    // Select "Yes" for Thesis Correct
    const thesisSelect = screen.getByLabelText(/thesis correct/i);
    await userEvent.selectOptions(thesisSelect, "true");

    await userEvent.click(screen.getByRole("button", { name: /search/i }));

    await waitFor(() => {
      const url = mockFetch.mock.calls[0][0] as string;
      expect(url).toContain("thesisCorrect=true");
    });
  });
});

describe("SettingsPage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("prefills form from GET /api/profile on mount", async () => {
    const mockFetch = vi
      .fn()
      // GET /api/profile
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          id: "user-1",
          displayName: "Alice",
          methodologyNotes: "Buy low sell high",
          riskTolerance: "Moderate",
          updatedAt: "2024-01-01T00:00:00Z",
        }),
      })
      // GET /api/ai-config
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          selectedModel: "claude-opus-4-8",
          anthropicApiKey: null,
          openaiApiKey: null,
          models: [],
        }),
      });
    vi.stubGlobal("fetch", mockFetch);

    const { default: SettingsPage } = await import("@/app/settings/page");
    render(<SettingsPage />);

    await waitFor(() => {
      expect(
        (screen.getByLabelText(/display name/i) as HTMLInputElement).value,
      ).toBe("Alice");
    });
    expect(
      (screen.getByLabelText(/methodology/i) as HTMLTextAreaElement).value,
    ).toBe("Buy low sell high");
  });

  it("saves profile via PATCH /api/profile and shows Saved confirmation", async () => {
    const mockFetch = vi
      .fn()
      // GET /api/profile
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          id: "user-1",
          displayName: "Alice",
          methodologyNotes: "",
          riskTolerance: "Moderate",
          updatedAt: "2024-01-01T00:00:00Z",
        }),
      })
      // GET /api/ai-config
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          selectedModel: "claude-opus-4-8",
          anthropicApiKey: null,
          openaiApiKey: null,
          models: [],
        }),
      })
      // PATCH /api/profile
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          id: "user-1",
          displayName: "Alice Updated",
          methodologyNotes: "",
          riskTolerance: "Moderate",
          updatedAt: "2024-01-02T00:00:00Z",
        }),
      });
    vi.stubGlobal("fetch", mockFetch);

    const { default: SettingsPage } = await import("@/app/settings/page");
    render(<SettingsPage />);

    await waitFor(() => {
      expect(
        (screen.getByLabelText(/display name/i) as HTMLInputElement).value,
      ).toBe("Alice");
    });

    // Update display name
    const nameInput = screen.getByLabelText(/display name/i);
    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, "Alice Updated");

    const saveBtn = screen.getAllByRole("button", { name: /save/i })[0];
    await userEvent.click(saveBtn);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/profile",
        expect.objectContaining({
          method: "PATCH",
          body: expect.stringContaining("Alice Updated"),
        }),
      );
    });

    await waitFor(() => {
      expect(screen.getByText(/saved/i)).toBeInTheDocument();
    });
  });
});
