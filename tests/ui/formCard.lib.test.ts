import { describe, it, expect } from "vitest";
import {
  appendFormCard,
  parseFormCard,
  splitFormCard,
} from "@/lib/ui/formCard";

const card = {
  component: "skill_card" as const,
  props: {
    name: "Wait a day on breakouts",
    scenario: "A stock I own gaps up on news",
    executionRule: "No adds until the next session",
  },
};

describe("parseFormCard", () => {
  it("accepts a component the app has, with valid props", () => {
    expect(parseFormCard(card)).toEqual({ ok: true, card });
  });

  it("names the available components when asked for one the app does not have", () => {
    expect(
      parseFormCard({ component: "booking_card", props: { date: "Friday" } }),
    ).toEqual({
      ok: false,
      error:
        'This app has no "booking_card" component. Available: skill_card. Use one of those, or reply in plain text.',
    });
  });

  it("says which prop is wrong", () => {
    const result = parseFormCard({
      component: "skill_card",
      props: { name: "Wait a day", scenario: "Gap up" },
    });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toMatch(
      /^Invalid props for skill_card: executionRule/,
    );
  });

  it.each([
    ["nothing", undefined],
    ["a string", "skill_card"],
    ["no component", { props: {} }],
  ])("rejects %s", (_name, input) => {
    expect(parseFormCard(input)).toEqual({
      ok: false,
      error: "`component` is required.",
    });
  });
});

describe("form cards in stored message text", () => {
  const stored =
    'Here it is as a card.\n\n```ui\n{"component":"skill_card","props":{"name":"Wait a day on breakouts","scenario":"A stock I own gaps up on news","executionRule":"No adds until the next session"}}\n```';

  it("appends the card to the reply as a ui block", () => {
    expect(appendFormCard("Here it is as a card.", card)).toBe(stored);
  });

  it("splits a stored reply back into its text and its form", () => {
    expect(splitFormCard(stored)).toEqual({
      text: "Here it is as a card.",
      form: card,
    });
  });

  it("leaves a reply without a ui block alone", () => {
    expect(splitFormCard("Just prose.\n\n```ts\nconst a = 1;\n```")).toEqual({
      text: "Just prose.\n\n```ts\nconst a = 1;\n```",
      form: null,
    });
  });

  it("leaves a ui block that is not valid JSON as text", () => {
    const broken = "Text.\n\n```ui\n{not json\n```";
    expect(splitFormCard(broken)).toEqual({ text: broken, form: null });
  });
});
