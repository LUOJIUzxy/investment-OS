import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import DecisionCheckPage from "@/app/decision-check/page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useParams: () => ({}),
}));

const RED_REPORT = {
  summary: "This trade shows signs of panic selling and chasing losses.",
  similarCaseIds: ["action-111", "action-222"],
  relevantSkillIds: ["skill-abc"],
  matchedPatternIds: ["pattern-loss-chasing"],
  riskFlags: ["Position size exceeds risk tolerance", "No defined stop-loss"],
  missingAssumptions: [
    "Exit plan not defined",
    "Invalidation criteria unclear",
  ],
  suggestedQuestions: [
    "What will make you exit this position?",
    "Is this based on a plan or emotion?",
  ],
  rationalityScore: 3,
  classification: "EMOTIONAL",
  trafficLight: "RED",
  recommendation: "AVOID_IMPULSIVE_ACTION",
};

const GREEN_REPORT = {
  summary: "This trade follows a well-defined plan with clear exit criteria.",
  similarCaseIds: [],
  relevantSkillIds: ["skill-xyz"],
  matchedPatternIds: [],
  riskFlags: [],
  missingAssumptions: [],
  suggestedQuestions: [],
  rationalityScore: 9,
  classification: "PLANNED",
  trafficLight: "GREEN",
  recommendation: "PROCEED_WITH_PLAN",
};

async function fillAndSubmitForm() {
  const user = userEvent.setup();
  render(<DecisionCheckPage />);

  // Fill required fields: market and strategyType are selects with defaults
  // Submit with defaults selected
  const submitBtn = screen.getByRole("button", { name: /check decision/i });
  await user.click(submitBtn);
}

describe("DecisionCheckPage — traffic-light report", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows RED banner and recommendation text after RED report response", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: "check-999", report: RED_REPORT }),
    });
    vi.stubGlobal("fetch", mockFetch);

    await fillAndSubmitForm();

    await waitFor(() => {
      // Traffic light banner shows RED state
      expect(screen.getByRole("status")).toBeInTheDocument();
    });

    // The banner should contain "RED" or the red caption
    const statusBanner = screen.getByRole("status");
    expect(statusBanner).toHaveTextContent(/red|high-loss behavioral pattern/i);

    // Recommendation text displayed
    expect(screen.getByText(/avoid.impulsive.action/i)).toBeInTheDocument();
  });

  it("shows GREEN banner after GREEN report response", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: "check-888", report: GREEN_REPORT }),
    });
    vi.stubGlobal("fetch", mockFetch);

    await fillAndSubmitForm();

    await waitFor(() => {
      expect(screen.getByRole("status")).toBeInTheDocument();
    });

    const statusBanner = screen.getByRole("status");
    expect(statusBanner).toHaveTextContent(/green|no major historical/i);

    // Recommendation text
    expect(screen.getByText(/proceed.with.plan/i)).toBeInTheDocument();
  });

  it("shows risk flags from the RED report", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: "check-999", report: RED_REPORT }),
    });
    vi.stubGlobal("fetch", mockFetch);

    await fillAndSubmitForm();

    await waitFor(() => {
      expect(
        screen.getByText(/position size exceeds risk tolerance/i),
      ).toBeInTheDocument();
    });

    expect(screen.getByText(/no defined stop-loss/i)).toBeInTheDocument();
  });

  it("renders similar case ids as links to /actions/[id]", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: "check-999", report: RED_REPORT }),
    });
    vi.stubGlobal("fetch", mockFetch);

    await fillAndSubmitForm();

    await waitFor(() => {
      expect(
        screen.getByRole("link", { name: "action-111" }),
      ).toBeInTheDocument();
    });

    expect(screen.getByRole("link", { name: "action-111" })).toHaveAttribute(
      "href",
      "/actions/action-111",
    );
    expect(screen.getByRole("link", { name: "action-222" })).toHaveAttribute(
      "href",
      "/actions/action-222",
    );
  });

  it("renders relevant skill ids as links to /skills/[id]", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: "check-999", report: RED_REPORT }),
    });
    vi.stubGlobal("fetch", mockFetch);

    await fillAndSubmitForm();

    await waitFor(() => {
      expect(
        screen.getByRole("link", { name: "skill-abc" }),
      ).toBeInTheDocument();
    });

    expect(screen.getByRole("link", { name: "skill-abc" })).toHaveAttribute(
      "href",
      "/skills/skill-abc",
    );
  });

  it("shows missing assumptions from the RED report", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: "check-999", report: RED_REPORT }),
    });
    vi.stubGlobal("fetch", mockFetch);

    await fillAndSubmitForm();

    await waitFor(() => {
      expect(screen.getByText(/exit plan not defined/i)).toBeInTheDocument();
    });

    expect(
      screen.getByText(/invalidation criteria unclear/i),
    ).toBeInTheDocument();
  });

  it("shows inline error on API failure", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ error: "Internal server error" }),
    });
    vi.stubGlobal("fetch", mockFetch);

    await fillAndSubmitForm();

    await waitFor(() => {
      expect(screen.getByText(/internal server error/i)).toBeInTheDocument();
    });
  });

  it("calls POST /api/decision-checks on submit", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: "check-777", report: GREEN_REPORT }),
    });
    vi.stubGlobal("fetch", mockFetch);

    await fillAndSubmitForm();

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/decision-checks",
        expect.objectContaining({
          method: "POST",
          headers: expect.objectContaining({
            "Content-Type": "application/json",
          }),
        }),
      );
    });
  });
});
