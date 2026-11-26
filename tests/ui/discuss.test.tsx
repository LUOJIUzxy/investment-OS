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

  it("asks for the start of the title before deleting a conversation, and sends it", async () => {
    mockFetch.mockImplementation((url: string, opts?: { method?: string }) => {
      if (opts?.method === "DELETE") return ok({ ok: true });
      return ok([
        {
          id: "c1",
          title: "I keep chasing breakouts after a vertical move",
          updatedAt: "2026-01-01",
        },
      ]);
    });
    render(<DiscussClient chatEnabled={true} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Delete conversation" }),
    );

    // Nothing is deleted by the first click; the phrase to type is shown.
    expect(mockFetch.mock.calls.some((c) => c[1]?.method === "DELETE")).toBe(
      false,
    );
    expect(screen.getByText("I keep chasing")).toBeInTheDocument();
    const confirm = screen.getByRole("button", { name: "Delete for good" });
    expect(confirm).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Type to confirm deletion"), {
      target: { value: "i keep chasing" },
    });
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);

    await waitFor(() => {
      const call = mockFetch.mock.calls.find((c) => c[1]?.method === "DELETE");
      expect(call).toBeTruthy();
      expect(call![0]).toBe("/api/conversations/c1");
      expect(JSON.parse(call![1].body)).toEqual({ confirm: "i keep chasing" });
    });
  });

  it("lets the user back out of a delete", async () => {
    mockFetch.mockImplementation(() =>
      ok([{ id: "c1", title: "Compounding", updatedAt: "2026-01-01" }]),
    );
    render(<DiscussClient chatEnabled={true} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Delete conversation" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(
      screen.queryByLabelText("Type to confirm deletion"),
    ).not.toBeInTheDocument();
    expect(mockFetch.mock.calls.some((c) => c[1]?.method === "DELETE")).toBe(
      false,
    );
  });

  describe("form cards from the coach", () => {
    function openConversationWith(content: string) {
      mockFetch.mockImplementation((url: string, opts?: { method?: string }) => {
        if (url === "/api/skills" && opts?.method === "POST")
          return ok({ id: "s1" });
        if (url.endsWith("/messages"))
          return ok([{ id: "m1", role: "ASSISTANT", content, createdAt: "" }]);
        return ok([{ id: "c1", title: "Compounding", updatedAt: "2026-01-01" }]);
      });
      render(<DiscussClient chatEnabled={true} />);
    }

    const skillCard =
      'Here it is as a card.\n\n```ui\n{"component":"skill_card","props":{"name":"Wait a day on breakouts","scenario":"A stock I own gaps up on news","executionRule":"No adds until the next session"}}\n```';

    it("renders a skill card as an editable form, not as JSON", async () => {
      openConversationWith(skillCard);
      fireEvent.click(await screen.findByText("Compounding"));

      expect(await screen.findByText("Here it is as a card.")).toBeInTheDocument();
      expect(screen.getByLabelText("Skill name")).toHaveValue(
        "Wait a day on breakouts",
      );
      expect(screen.getByLabelText("When it applies")).toHaveValue(
        "A stock I own gaps up on news",
      );
      expect(screen.getByLabelText("Rule")).toHaveValue(
        "No adds until the next session",
      );
      expect(screen.queryByText(/"component"/)).not.toBeInTheDocument();
    });

    it("saves the edited card as a skill", async () => {
      openConversationWith(skillCard);
      fireEvent.click(await screen.findByText("Compounding"));
      fireEvent.change(await screen.findByLabelText("Rule"), {
        target: { value: "No adds for two sessions" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Save as skill" }));

      await waitFor(() => {
        const call = mockFetch.mock.calls.find((c) => c[0] === "/api/skills");
        expect(call).toBeTruthy();
        expect(JSON.parse(call![1].body)).toEqual({
          name: "Wait a day on breakouts",
          market: "OTHER",
          strategyType: "OTHER",
          scenario: "A stock I own gaps up on news",
          executionRule: "No adds for two sessions",
        });
      });
      expect(
        await screen.findByText("Saved skill: Wait a day on breakouts"),
      ).toBeInTheDocument();
    });

    it("says so when a stored reply holds a component this app cannot display", async () => {
      openConversationWith(
        'Booked.\n\n```ui\n{"component":"booking_card","props":{"date":"Friday"}}\n```',
      );
      fireEvent.click(await screen.findByText("Compounding"));

      expect(await screen.findByText("Booked.")).toBeInTheDocument();
      expect(
        screen.getByText(
          "The coach sent a “booking_card” form, which this app can’t display.",
        ),
      ).toBeInTheDocument();
    });
  });
});
