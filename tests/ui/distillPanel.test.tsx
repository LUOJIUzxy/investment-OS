import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

import DistillPanel from "@/app/discuss/DistillPanel";

const mockFetch = vi.fn();
beforeEach(() => {
  mockFetch.mockReset();
  vi.stubGlobal("fetch", mockFetch);
});

function ok(data: unknown, status = 200) {
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(data),
  });
}

const fullResult = {
  conversationSummary: "Reflection on protecting the compounding process.",
  insights: [
    {
      title: "Protect the compounding process",
      content: "One speculative bet resets the game.",
      evidence: "one speculative bet resets the game",
      verification: {
        verified: true,
        note: "Quote found in what the investor said.",
      },
    },
  ],
  skills: [],
  journals: [],
  mistakePatterns: [],
  actions: [
    {
      assetName: "NVDA",
      market: "US_STOCKS",
      actionType: "BUY",
      strategyType: "LONG_TERM_VALUE",
    },
  ],
  reviews: [],
  suggestedLinks: [],
  updatesToExistingKnowledge: [],
  truncated: false,
};

describe("DistillPanel", () => {
  it("renders grouped candidates and an action prefill link", async () => {
    mockFetch.mockImplementation(() => ok(fullResult));
    render(<DistillPanel conversationId="c1" />);
    fireEvent.click(screen.getByRole("button", { name: /distill knowledge/i }));
    expect(await screen.findByText("Insight candidate")).toBeInTheDocument();
    const link = screen.getByRole("link", {
      name: /open prefilled record form/i,
    });
    expect(link.getAttribute("href")).toContain("/actions/new?");
    expect(link.getAttribute("href")).toContain("conversationId=c1");
  });

  it("accepting an insight POSTs to /api/insights with conversationId (AD-22: link via createLink, not array)", async () => {
    mockFetch.mockImplementation((url: string, opts?: { method?: string }) => {
      if (url === "/api/insights" && opts?.method === "POST")
        return ok({ id: "new1" });
      return ok(fullResult); // the distill POST
    });
    render(<DistillPanel conversationId="c1" />);
    fireEvent.click(screen.getByRole("button", { name: /distill knowledge/i }));
    await screen.findByText("Insight candidate");
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    await waitFor(() => {
      const call = mockFetch.mock.calls.find((c) => c[0] === "/api/insights");
      expect(call).toBeTruthy();
      const body = JSON.parse(call![1].body);
      expect(body.source).toBe("CONVERSATION");
      expect(body.conversationId).toBe("c1");
      // the quote travels with the save so the server can check it again
      expect(body.evidence).toBe("one speculative bet resets the game");
    });
  });

  it("shows the supporting quote of a verified insight", async () => {
    mockFetch.mockImplementation(() => ok(fullResult));
    render(<DistillPanel conversationId="c1" />);
    fireEvent.click(screen.getByRole("button", { name: /distill knowledge/i }));
    await screen.findByText("Insight candidate");
    expect(
      screen.getByText(/one speculative bet resets the game/),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Accept" })).toBeEnabled();
  });

  it("will not accept an insight the verifier could not ground, and says why", async () => {
    mockFetch.mockImplementation(() =>
      ok({
        ...fullResult,
        insights: [
          {
            title: "Invented",
            content: "Never said.",
            evidence: "I always wait for a pullback",
            verification: {
              verified: false,
              note: "The quote does not appear in the conversation.",
            },
          },
        ],
      }),
    );
    render(<DistillPanel conversationId="c1" />);
    fireEvent.click(screen.getByRole("button", { name: /distill knowledge/i }));
    await screen.findByText("Insight candidate");
    expect(screen.getByRole("button", { name: "Accept" })).toBeDisabled();
    expect(
      screen.getByText(/The quote does not appear in the conversation\./),
    ).toBeInTheDocument();
  });

  it("shows a calm empty state when there is nothing to distill", async () => {
    mockFetch.mockImplementation(() =>
      ok({ ...fullResult, insights: [], actions: [] }),
    );
    render(<DistillPanel conversationId="c1" />);
    fireEvent.click(screen.getByRole("button", { name: /distill knowledge/i }));
    expect(
      await screen.findByText(/nothing substantial to distill yet/i),
    ).toBeInTheDocument();
  });
});
