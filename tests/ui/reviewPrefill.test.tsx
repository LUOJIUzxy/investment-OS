import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useParams: () => ({ actionId: "a1" }),
  useSearchParams: () =>
    new URLSearchParams(
      "lesson=Wait+for+a+pullback&whatWentWrong=Chased+the+top&conversationId=c1",
    ),
}));

import ReviewPage from "@/app/reviews/[actionId]/page";

const mockFetch = vi.fn();
beforeEach(() => {
  mockFetch.mockReset();
  vi.stubGlobal("fetch", mockFetch);
});

function ok(data: unknown) {
  return Promise.resolve({
    ok: true,
    status: 200,
    json: () => Promise.resolve(data),
  });
}

describe("Review-candidate prefill (AD-7)", () => {
  it("prefills lesson + whatWentWrong from query params when no review exists", async () => {
    mockFetch.mockImplementation(() =>
      ok({
        id: "a1",
        market: "US_STOCKS",
        actionType: "BUY",
        strategyType: "LONG_TERM_VALUE",
        time: "2026-01-01T00:00:00.000Z",
        asset: { name: "NVDA", market: "US_STOCKS" },
        tags: [],
        review: null,
      }),
    );
    render(<ReviewPage />);
    await waitFor(() =>
      expect(
        screen.getByDisplayValue("Wait for a pullback"),
      ).toBeInTheDocument(),
    );
    expect(screen.getByDisplayValue("Chased the top")).toBeInTheDocument();
  });
});
