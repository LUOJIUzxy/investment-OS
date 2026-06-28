import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  useParams: () => ({ id: "i1" }),
}));

import InsightsPage from "@/app/insights/page";
import NewInsightPage from "@/app/insights/new/page";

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

describe("Insights list", () => {
  it("renders insights from the API", async () => {
    mockFetch.mockImplementation(() =>
      ok([
        {
          id: "i1",
          title: "Protect compounding",
          source: "CONVERSATION",
          status: "GROWING",
          confidence: 4,
          updatedAt: "2026-01-01",
          tags: [{ name: "compounding" }],
        },
      ]),
    );
    render(<InsightsPage />);
    expect(await screen.findByText("Protect compounding")).toBeInTheDocument();
  });

  it("shows the empty state when there are none", async () => {
    mockFetch.mockImplementation(() => ok([]));
    render(<InsightsPage />);
    expect(await screen.findByText(/no insights yet/i)).toBeInTheDocument();
  });
});

describe("New insight", () => {
  it("requires title + content, then posts to the API", async () => {
    mockFetch.mockImplementation(() => ok({ id: "new1" }));
    render(<NewInsightPage />);

    // Empty submit shows validation and does not call fetch.
    fireEvent.click(screen.getByRole("button", { name: /save insight/i }));
    expect(await screen.findByText(/title is required/i)).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "A single speculative action breaks compounding" },
    });
    fireEvent.change(screen.getByLabelText(/^Content/), {
      target: { value: "Process continuity matters more than peak return." },
    });
    fireEvent.click(screen.getByRole("button", { name: /save insight/i }));

    await waitFor(() => expect(mockFetch).toHaveBeenCalled());
    const [url, opts] = mockFetch.mock.calls[0];
    expect(url).toBe("/api/insights");
    expect(opts.method).toBe("POST");
    expect(opts.body).toContain("speculative action");
  });
});
