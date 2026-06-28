import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ReviewPage from "@/app/reviews/[actionId]/page";

// vi.fn() inside vi.mock factory is not hoisted — use vi.hoisted instead
const mockPush = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
  useParams: () => ({ actionId: "action-123" }),
  useSearchParams: () => new URLSearchParams(),
}));

const mockAction = {
  id: "action-123",
  assetName: "Tesla",
  market: "US_STOCKS",
  actionType: "BUY",
  strategyType: "LONG_TERM_VALUE",
  time: new Date("2024-01-15T10:00:00Z").toISOString(),
  reason: "Strong fundamentals",
  expectedOutcome: "20% gain in 6 months",
  asset: { name: "Tesla", ticker: "TSLA", market: "US_STOCKS" },
  tags: [{ id: "t1", name: "growth" }],
  review: null,
};

describe("ReviewPage — review form", () => {
  beforeEach(() => {
    mockPush.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders all review fields after action loads", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => mockAction,
    });
    vi.stubGlobal("fetch", mockFetch);

    render(<ReviewPage />);

    // Fields should appear after the action loads
    await waitFor(() => {
      expect(screen.getByLabelText("Actual Outcome")).toBeInTheDocument();
    });

    expect(screen.getByLabelText("Price Movement")).toBeInTheDocument();
    expect(screen.getByLabelText("Thesis Correct")).toBeInTheDocument();
    expect(screen.getByLabelText("What Went Right")).toBeInTheDocument();
    expect(screen.getByLabelText("What Went Wrong")).toBeInTheDocument();
    expect(screen.getByLabelText("Behavioral Mistakes")).toBeInTheDocument();
    expect(screen.getByLabelText("External Factors")).toBeInTheDocument();
    expect(screen.getByLabelText("Could Be Better")).toBeInTheDocument();
    expect(screen.getByLabelText("Lesson")).toBeInTheDocument();
    expect(
      screen.getByRole("combobox", { name: /score/i }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Make This a Skill")).toBeInTheDocument();
  });

  it("prefills fields from existing review", async () => {
    const actionWithReview = {
      ...mockAction,
      review: {
        id: "rev-1",
        actionId: "action-123",
        actualOutcome: "Stock dropped 15%",
        priceMovement: "-15%",
        thesisCorrect: false,
        whatWentRight: "Entry timing was good",
        whatWentWrong: "Macro environment ignored",
        behavioralMistakes: "Confirmation bias",
        externalFactors: "Fed rate hike",
        couldBeBetter: "Wait for clearer macro signal",
        lesson: "Always check macro backdrop",
        score: 4,
        shouldBecomeSkill: false,
      },
    };

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => actionWithReview,
    });
    vi.stubGlobal("fetch", mockFetch);

    render(<ReviewPage />);

    await waitFor(() => {
      expect(
        (screen.getByLabelText("Actual Outcome") as HTMLTextAreaElement).value,
      ).toBe("Stock dropped 15%");
    });

    expect(
      (screen.getByLabelText("Price Movement") as HTMLInputElement).value,
    ).toBe("-15%");
    expect(
      (screen.getByLabelText("What Went Right") as HTMLTextAreaElement).value,
    ).toBe("Entry timing was good");
    expect(
      (screen.getByRole("combobox", { name: /score/i }) as HTMLSelectElement)
        .value,
    ).toBe("4");
  });

  it("clicking 'Compare with original' calls /api/reviews/assist and renders returned mismatches", async () => {
    const assistResult = {
      mismatches: ["Expected gain but got loss", "Macro ignored"],
      insights: ["Consider macro context", "Entry timing was correct"],
      suggestedLesson: "Always check macro backdrop before entering",
    };

    const mockFetch = vi
      .fn()
      // First call: GET /api/actions/action-123
      .mockResolvedValueOnce({
        ok: true,
        json: async () => mockAction,
      })
      // Second call: POST /api/reviews/assist
      .mockResolvedValueOnce({
        ok: true,
        json: async () => assistResult,
      });

    vi.stubGlobal("fetch", mockFetch);

    render(<ReviewPage />);

    // Wait for form to load
    await waitFor(() => {
      expect(screen.getByLabelText("Actual Outcome")).toBeInTheDocument();
    });

    const compareBtn = screen.getByRole("button", {
      name: /compare with original/i,
    });
    await userEvent.click(compareBtn);

    await waitFor(() => {
      expect(
        screen.getByText("Expected gain but got loss"),
      ).toBeInTheDocument();
    });

    expect(screen.getByText("Macro ignored")).toBeInTheDocument();
    expect(screen.getByText("Consider macro context")).toBeInTheDocument();
    expect(
      screen.getByText("Always check macro backdrop before entering"),
    ).toBeInTheDocument();

    // Verify the assist call was made with the right URL
    const assistCall = mockFetch.mock.calls.find(
      (call) =>
        typeof call[0] === "string" && call[0].includes("/api/reviews/assist"),
    );
    expect(assistCall).toBeDefined();
    expect(assistCall![1]).toMatchObject({
      method: "POST",
      headers: expect.objectContaining({ "Content-Type": "application/json" }),
    });
  });

  it("submits review form and navigates back to action", async () => {
    const mockFetch = vi
      .fn()
      // GET action
      .mockResolvedValueOnce({
        ok: true,
        json: async () => mockAction,
      })
      // POST review
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ id: "rev-new" }),
      });

    vi.stubGlobal("fetch", mockFetch);

    render(<ReviewPage />);

    await waitFor(() => {
      expect(screen.getByLabelText("Actual Outcome")).toBeInTheDocument();
    });

    await userEvent.type(
      screen.getByLabelText("Actual Outcome"),
      "Position closed at break-even",
    );

    const submitBtn = screen.getByRole("button", { name: /save review/i });
    await userEvent.click(submitBtn);

    await waitFor(() => {
      const reviewCall = mockFetch.mock.calls.find(
        (call) => call[0] === "/api/reviews",
      );
      expect(reviewCall).toBeDefined();
      expect(reviewCall![1]).toMatchObject({ method: "POST" });
      const body = reviewCall![1].body as string;
      expect(body).toContain('"actionId":"action-123"');
      expect(body).toContain('"actualOutcome":"Position closed at break-even"');
    });

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith("/actions/action-123");
    });
  });

  it("shows inline error if assist call fails (non-blocking)", async () => {
    const mockFetch = vi
      .fn()
      // GET action
      .mockResolvedValueOnce({
        ok: true,
        json: async () => mockAction,
      })
      // POST assist — fails
      .mockResolvedValueOnce({
        ok: false,
        json: async () => ({ error: "AI service unavailable" }),
      });

    vi.stubGlobal("fetch", mockFetch);

    render(<ReviewPage />);

    await waitFor(() => {
      expect(screen.getByLabelText("Actual Outcome")).toBeInTheDocument();
    });

    const compareBtn = screen.getByRole("button", {
      name: /compare with original/i,
    });
    await userEvent.click(compareBtn);

    await waitFor(() => {
      expect(screen.getByText(/AI service unavailable/i)).toBeInTheDocument();
    });
  });
});
