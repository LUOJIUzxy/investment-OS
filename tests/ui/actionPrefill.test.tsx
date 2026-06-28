import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

const params = new URLSearchParams(
  "assetName=NVDA&market=US_STOCKS&actionType=BUY&strategyType=LONG_TERM_VALUE&conversationId=c1&bogus=ignored",
);
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => params,
}));

import ActionNewPage from "@/app/actions/new/page";

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
});

describe("Record form prefill (AD-7)", () => {
  it("prefills from query params and ignores unknown ones", () => {
    render(<ActionNewPage />);
    expect(
      (screen.getByLabelText("Asset Name") as HTMLInputElement).value,
    ).toBe("NVDA");
    expect((screen.getByLabelText("Market") as HTMLSelectElement).value).toBe(
      "US_STOCKS",
    );
    expect(
      (screen.getByLabelText("Action Type") as HTMLSelectElement).value,
    ).toBe("BUY");
    // conversationId becomes a provenance note; the unknown "bogus" param is simply ignored.
    expect(
      screen.getByDisplayValue("Recorded from a Discuss conversation."),
    ).toBeInTheDocument();
  });
});
