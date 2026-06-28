import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ActionNewPage from "@/app/actions/new/page";

// vi.fn() inside vi.mock factory is not hoisted — use vi.hoisted instead
const mockPush = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
  useSearchParams: () => new URLSearchParams(),
}));

describe("ActionNewPage — record form", () => {
  beforeEach(() => {
    mockPush.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders all required fields", () => {
    render(<ActionNewPage />);

    expect(screen.getByLabelText("Asset Name")).toBeInTheDocument();
    expect(screen.getByLabelText("Market")).toBeInTheDocument();
    expect(screen.getByLabelText("Action Type")).toBeInTheDocument();
    expect(screen.getByLabelText("Strategy Type")).toBeInTheDocument();
    expect(screen.getByLabelText("Time")).toBeInTheDocument();

    // Spot-check a couple of optional fields so a dropped field is caught
    expect(screen.getByLabelText("Expected Outcome")).toBeInTheDocument();
    expect(screen.getByLabelText("Stop Loss")).toBeInTheDocument();
  });

  it("shows a validation message and does not call fetch when assetName is empty", async () => {
    const mockFetch = vi.fn();
    vi.stubGlobal("fetch", mockFetch);

    render(<ActionNewPage />);

    const submitBtn = screen.getByRole("button", { name: /record action/i });
    await userEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText(/asset name is required/i)).toBeInTheDocument();
    });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("calls POST /api/actions when all required fields are filled", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: "action-123" }),
    });
    vi.stubGlobal("fetch", mockFetch);

    render(<ActionNewPage />);

    await userEvent.type(screen.getByLabelText("Asset Name"), "Tesla");

    const marketSelect = screen.getByLabelText("Market");
    await userEvent.selectOptions(marketSelect, "US_STOCKS");

    const actionTypeSelect = screen.getByLabelText("Action Type");
    await userEvent.selectOptions(actionTypeSelect, "BUY");

    const strategySelect = screen.getByLabelText("Strategy Type");
    await userEvent.selectOptions(strategySelect, "LONG_TERM_VALUE");

    const submitBtn = screen.getByRole("button", { name: /record action/i });
    await userEvent.click(submitBtn);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/actions",
        expect.objectContaining({
          method: "POST",
          headers: expect.objectContaining({
            "Content-Type": "application/json",
          }),
          body: expect.stringContaining("Tesla"),
        }),
      );
    });
  });
});
