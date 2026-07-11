import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React, { Suspense } from "react";

// vi.fn() inside vi.mock factory is not hoisted — use vi.hoisted instead
const mockPush = vi.hoisted(() => vi.fn());
const mockSearchParams = vi.hoisted(() => ({
  get: vi.fn(),
}));
const mockParams = vi.hoisted(() => ({ id: "skill-abc" }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
  useParams: () => mockParams,
  useSearchParams: () => mockSearchParams,
}));

const mockExtractDraft = {
  name: "Buy on earnings dip",
  market: "US_STOCKS",
  strategyType: "EVENT_DRIVEN",
  scenario: "Stock dips 5%+ on earnings beat",
  triggerConditions: "EPS beat, price dip",
  positiveExample: "AAPL Q3 2023",
  negativeExample: null,
  executionRule: "Enter at close, hold 5 days",
  riskWarning: "Watch for macro headwinds",
  invalidationCondition: "If market drops 2% same day",
  relatedCaseIds: ["action-123"],
  confidence: 4,
};

const mockSkill = {
  id: "skill-abc",
  name: "Buy on earnings dip",
  market: "US_STOCKS",
  strategyType: "EVENT_DRIVEN",
  scenario: "Stock dips 5%+ on earnings beat",
  triggerConditions: "EPS beat, price dip",
  positiveExample: "AAPL Q3 2023",
  negativeExample: null,
  executionRule: "Enter at close, hold 5 days",
  riskWarning: "Watch for macro headwinds",
  invalidationCondition: "If market drops 2% same day",
  relatedCaseIds: '["action-123"]',
  confidence: 4,
  version: 1,
  previousVersionId: null,
  evolutionNotes: null,
  createdAt: "2024-01-15T10:00:00Z",
  updatedAt: "2024-01-15T10:00:00Z",
  // nextVersions is now served by the by-id GET (C2/C3 fix)
  nextVersions: [],
};

describe("SkillNewPage — new skill form", () => {
  beforeEach(() => {
    mockPush.mockReset();
    mockSearchParams.get.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("prefills form from extract API when ?fromAction param is present", async () => {
    // Simulate ?fromAction=action-123
    mockSearchParams.get.mockImplementation((key: string) =>
      key === "fromAction" ? "action-123" : null,
    );

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => mockExtractDraft,
    });
    vi.stubGlobal("fetch", mockFetch);

    // Import lazily to pick up fresh mock state
    const { default: SkillNewPage } = await import("@/app/skills/new/page");

    render(
      <Suspense fallback={<div>Loading...</div>}>
        <SkillNewPage />
      </Suspense>,
    );

    // Wait for the extract call to resolve and form to be prefilled
    await waitFor(() => {
      expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe(
        "Buy on earnings dip",
      );
    });

    // Verify extract API was called with the actionId
    expect(mockFetch).toHaveBeenCalledWith(
      "/api/skills/extract",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ actionId: "action-123" }),
      }),
    );

    // Verify the "drafted from" note is shown
    expect(
      screen.getByText(/drafted from case action-123/i),
    ).toBeInTheDocument();

    // Verify prefilled scenario
    expect(
      (screen.getByLabelText("Scenario") as HTMLTextAreaElement).value,
    ).toBe("Stock dips 5%+ on earnings beat");
  });

  it("submits new skill form and navigates to new skill detail", async () => {
    mockSearchParams.get.mockReturnValue(null);

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: "skill-new-456" }),
    });
    vi.stubGlobal("fetch", mockFetch);

    const { default: SkillNewPage } = await import("@/app/skills/new/page");

    render(
      <Suspense fallback={<div>Loading...</div>}>
        <SkillNewPage />
      </Suspense>,
    );

    // Fill required fields
    await userEvent.type(screen.getByLabelText("Name"), "Test skill");
    await userEvent.selectOptions(screen.getByLabelText("Market"), "US_STOCKS");
    await userEvent.selectOptions(
      screen.getByLabelText("Strategy Type"),
      "EVENT_DRIVEN",
    );

    const submitBtn = screen.getByRole("button", { name: /save skill/i });
    await userEvent.click(submitBtn);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/skills",
        expect.objectContaining({
          method: "POST",
          body: expect.stringContaining("Test skill"),
        }),
      );
    });

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith("/skills/skill-new-456");
    });
  });
});

describe("SkillDetailPage — evolve form", () => {
  beforeEach(() => {
    mockPush.mockReset();
    mockParams.id = "skill-abc";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("loads skill and submits evolve (revise) with evolutionNotes, navigates to new version", async () => {
    const revisedSkill = {
      ...mockSkill,
      id: "skill-v2",
      version: 2,
      previousVersionId: "skill-abc",
    };

    const mockFetch = vi
      .fn()
      // First call: GET /api/skills/skill-abc (now includes nextVersions)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => mockSkill,
      })
      // Second call: GET /api/knowledge-links?type=SKILL&id=skill-abc
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [],
      })
      // Third call: GET /api/link-suggestions?type=SKILL&id=skill-abc (SuggestedLinksPanel)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [],
      })
      // Fourth call: POST /api/skills/skill-abc (revise)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => revisedSkill,
      });

    vi.stubGlobal("fetch", mockFetch);

    const { default: SkillDetailPage } = await import("@/app/skills/[id]/page");

    render(<SkillDetailPage />);

    // Wait for skill to load
    await waitFor(() => {
      expect(screen.getByText("Buy on earnings dip")).toBeInTheDocument();
    });

    // Open the evolve form / click Evolve button
    const evolveBtn = screen.getByRole("button", {
      name: /evolve this skill/i,
    });
    await userEvent.click(evolveBtn);

    // Fill in evolution notes
    const notesField = screen.getByLabelText(/evolution notes/i);
    await userEvent.type(notesField, "Updated based on new market conditions");

    // Submit the evolve form
    const saveEvolveBtn = screen.getByRole("button", {
      name: /save new version/i,
    });
    await userEvent.click(saveEvolveBtn);

    // Verify revise API was called
    await waitFor(() => {
      const reviseCall = mockFetch.mock.calls.find(
        (call) =>
          typeof call[0] === "string" &&
          call[0] === "/api/skills/skill-abc" &&
          call[1]?.method === "POST",
      );
      expect(reviseCall).toBeDefined();
      const body = JSON.parse(reviseCall![1].body as string);
      expect(body.evolutionNotes).toBe(
        "Updated based on new market conditions",
      );
    });

    // Verify navigation to new version
    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith("/skills/skill-v2");
    });
  });
});
