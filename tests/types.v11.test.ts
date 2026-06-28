import { describe, it, expect } from "vitest";
import {
  InsightInput,
  MessageInput,
  ConversationInput,
  INSIGHT_SOURCES,
  INSIGHT_STATUSES,
  MESSAGE_ROLES,
} from "@/lib/types";

describe("V1.1 input schemas", () => {
  it("InsightInput validates and defaults status to DRAFT", () => {
    const r = InsightInput.safeParse({
      title: "T",
      content: "C",
      source: "CONVERSATION",
    });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.status).toBe("DRAFT");
  });

  it("InsightInput rejects a bad source and out-of-range confidence", () => {
    expect(
      InsightInput.safeParse({ title: "T", content: "C", source: "BOGUS" })
        .success,
    ).toBe(false);
    expect(
      InsightInput.safeParse({
        title: "T",
        content: "C",
        source: "MANUAL",
        confidence: 9,
      }).success,
    ).toBe(false);
  });

  it("MessageInput requires a valid role and non-empty content", () => {
    expect(
      MessageInput.safeParse({ role: "USER", content: "hi" }).success,
    ).toBe(true);
    expect(MessageInput.safeParse({ role: "BOT", content: "hi" }).success).toBe(
      false,
    );
    expect(MessageInput.safeParse({ role: "USER", content: "" }).success).toBe(
      false,
    );
  });

  it("ConversationInput allows an empty object", () => {
    expect(ConversationInput.safeParse({}).success).toBe(true);
  });

  it("exposes the new enums", () => {
    expect(INSIGHT_SOURCES).toContain("CONVERSATION");
    expect(INSIGHT_STATUSES).toContain("CONFIRMED");
    expect(MESSAGE_ROLES).toContain("ASSISTANT");
  });
});
