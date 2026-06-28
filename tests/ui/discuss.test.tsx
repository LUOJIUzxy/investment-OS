import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";

// Render markdown as plain text (avoids ESM transform of react-markdown in tests).
vi.mock("react-markdown", () => ({
  default: ({ children }: { children: string }) => <>{children}</>,
}));

import DiscussClient from "@/app/discuss/DiscussClient";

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

describe("DiscussClient", () => {
  it("shows the empty state when there are no conversations", async () => {
    mockFetch.mockImplementation(() => ok([]));
    render(<DiscussClient chatEnabled={true} />);
    expect(
      await screen.findByText(/start your first conversation/i),
    ).toBeInTheDocument();
  });

  it("renders messages when a conversation is opened", async () => {
    mockFetch.mockImplementation((url: string) => {
      if (url.endsWith("/messages")) {
        return ok([
          {
            id: "m1",
            role: "ASSISTANT",
            content: "What is your thesis?",
            createdAt: "",
          },
        ]);
      }
      return ok([{ id: "c1", title: "Compounding", updatedAt: "2026-01-01" }]);
    });
    render(<DiscussClient chatEnabled={true} />);
    fireEvent.click(await screen.findByText("Compounding"));
    expect(await screen.findByText("What is your thesis?")).toBeInTheDocument();
  });

  it("disables send and shows a notice when no API key", async () => {
    mockFetch.mockImplementation(() => ok([]));
    render(<DiscussClient chatEnabled={false} />);
    expect(await screen.findByText(/set/i)).toBeInTheDocument();
    expect(screen.getByText(/ANTHROPIC_API_KEY/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
  });

  it("appends the assistant reply on a successful send", async () => {
    mockFetch.mockImplementation((url: string, opts?: { method?: string }) => {
      const method = opts?.method ?? "GET";
      if (url.endsWith("/messages") && method === "POST") {
        return ok({
          id: "a1",
          role: "ASSISTANT",
          content: "What would prove you wrong?",
          createdAt: "",
        });
      }
      if (url.endsWith("/messages")) {
        return ok([
          {
            id: "m0",
            role: "ASSISTANT",
            content: "Earlier reply",
            createdAt: "",
          },
        ]);
      }
      return ok([{ id: "c1", title: "Thread", updatedAt: "2026-01-01" }]);
    });
    render(<DiscussClient chatEnabled={true} />);
    fireEvent.click(await screen.findByText("Thread"));
    // Wait for thread history to load before sending (avoids the open-GET race).
    await screen.findByText("Earlier reply");
    const box = screen.getByLabelText("Message");
    fireEvent.change(box, { target: { value: "I keep chasing breakouts" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(
      await screen.findByText("What would prove you wrong?"),
    ).toBeInTheDocument();
    expect(screen.getByText("I keep chasing breakouts")).toBeInTheDocument();
  });

  it("shows a clear, actionable message when the chat call fails", async () => {
    mockFetch.mockImplementation((url: string, opts?: { method?: string }) => {
      const method = opts?.method ?? "GET";
      if (url.endsWith("/messages") && method === "POST") {
        return ok({ error: "chat_failed" }, 502);
      }
      if (url.endsWith("/messages")) {
        return ok([
          {
            id: "m0",
            role: "ASSISTANT",
            content: "Earlier reply",
            createdAt: "",
          },
        ]);
      }
      return ok([{ id: "c1", title: "Thread", updatedAt: "2026-01-01" }]);
    });
    render(<DiscussClient chatEnabled={true} />);
    fireEvent.click(await screen.findByText("Thread"));
    await screen.findByText("Earlier reply");
    fireEvent.change(screen.getByLabelText("Message"), {
      target: { value: "a reflection" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(
      await screen.findByText(/check your anthropic credit balance/i),
    ).toBeInTheDocument();
  });
});
