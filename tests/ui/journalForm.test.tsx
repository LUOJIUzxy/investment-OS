import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import JournalNewPage from "@/app/journal/new/page";

const mockPush = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

describe("JournalNewPage — journal form", () => {
  beforeEach(() => {
    mockPush.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders the Title field (required)", () => {
    render(<JournalNewPage />);
    expect(screen.getByLabelText("Title")).toBeInTheDocument();
  });

  it("shows a validation message and does not call fetch when title is empty", async () => {
    const mockFetch = vi.fn();
    vi.stubGlobal("fetch", mockFetch);

    render(<JournalNewPage />);

    const submitBtn = screen.getByRole("button", { name: /save entry/i });
    await userEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText(/title is required/i)).toBeInTheDocument();
    });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("calls POST /api/journal/summarize and renders returned themes when Summarize is clicked", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        themes: ["Risk management", "Momentum plays"],
        linkedSkillSuggestions: ["Trend following"],
      }),
    });
    vi.stubGlobal("fetch", mockFetch);

    render(<JournalNewPage />);

    await userEvent.type(screen.getByLabelText("Title"), "Week 25 Review");

    const summarizeBtn = screen.getByRole("button", { name: /summarize/i });
    await userEvent.click(summarizeBtn);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/journal/summarize",
        expect.objectContaining({
          method: "POST",
          headers: expect.objectContaining({
            "Content-Type": "application/json",
          }),
        }),
      );
    });

    await waitFor(() => {
      expect(screen.getByText("Risk management")).toBeInTheDocument();
      expect(screen.getByText("Momentum plays")).toBeInTheDocument();
      expect(screen.getByText("Trend following")).toBeInTheDocument();
    });
  });
});
