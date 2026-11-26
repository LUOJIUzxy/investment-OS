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

const distillResult = {
  conversationSummary: "s",
  insights: [],
  skills: [],
  journals: [],
  mistakePatterns: [],
  actions: [],
  reviews: [],
  suggestedLinks: [],
  updatesToExistingKnowledge: [
    {
      targetType: "INSIGHT",
      targetId: "i1",
      targetTitle: "Protect compounding",
      updateType: "APPEND",
      proposedChange: "speculation interrupts it",
      reason: "extends it",
      confidenceScore: 70,
      evidence: "speculation keeps interrupting it",
      verification: {
        verified: true,
        note: "Quote found in what the investor said.",
      },
    },
  ],
};

describe("DistillPanel update proposals", () => {
  it("Apply posts the proposal to /api/knowledge-updates with the conversationId", async () => {
    mockFetch.mockImplementation((url: string, opts?: { method?: string }) => {
      if (url === "/api/knowledge-updates" && opts?.method === "POST")
        return ok({ ok: true });
      return ok(distillResult); // the distill POST
    });
    render(<DistillPanel conversationId="c1" />);
    fireEvent.click(screen.getByRole("button", { name: /distill knowledge/i }));
    await waitFor(() => screen.getByRole("button", { name: /Apply update/i }));
    // Edit the proposed change, then Apply — the POST must carry the EDITED text.
    fireEvent.change(screen.getByLabelText(/proposed change/i), {
      target: { value: "edited: speculation interrupts compounding" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Apply update/i }));
    await waitFor(() => {
      const call = mockFetch.mock.calls.find(
        (c) => c[0] === "/api/knowledge-updates",
      );
      expect(call).toBeTruthy();
      const body = JSON.parse(call![1].body);
      expect(body.targetType).toBe("INSIGHT");
      expect(body.targetId).toBe("i1");
      expect(body.updateType).toBe("APPEND");
      expect(body.conversationId).toBe("c1");
      expect(body.evidence).toBe("speculation keeps interrupting it");
      // locks that the edited textarea state (not the original proposal) is sent
      expect(body.proposedChange).toBe(
        "edited: speculation interrupts compounding",
      );
    });
  });

  it("will not apply a proposal the verifier could not ground, and says why", async () => {
    mockFetch.mockImplementation(() =>
      ok({
        ...distillResult,
        updatesToExistingKnowledge: [
          {
            ...distillResult.updatesToExistingKnowledge[0],
            evidence: undefined,
            verification: {
              verified: false,
              note: "No supporting quote was given.",
            },
          },
        ],
      }),
    );
    render(<DistillPanel conversationId="c1" />);
    fireEvent.click(screen.getByRole("button", { name: /distill knowledge/i }));
    await waitFor(() => screen.getByRole("button", { name: /Apply update/i }));
    expect(screen.getByRole("button", { name: /Apply update/i })).toBeDisabled();
    expect(
      screen.getByText(/No supporting quote was given\./),
    ).toBeInTheDocument();
  });
});
