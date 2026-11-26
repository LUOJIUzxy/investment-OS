import { describe, it, expect } from "vitest";
import {
  deleteConfirmationPhrase,
  matchesDeleteConfirmation,
} from "@/lib/conversations/confirmDelete";

describe("deleteConfirmationPhrase", () => {
  it.each([
    ["a long title → its first three words", "I keep chasing breakouts after a vertical move", "I keep chasing"],
    ["a short title → the whole title", "Compounding", "Compounding"],
    ["a title cut off with an ellipsis → no ellipsis to type", "Semis again…", "Semis again"],
    ["no title → the word delete", null, "delete"],
    ["a blank title → the word delete", "   ", "delete"],
  ])("%s", (_name, title, phrase) => {
    expect(deleteConfirmationPhrase(title)).toBe(phrase);
  });
});

describe("matchesDeleteConfirmation", () => {
  const title = "I keep chasing breakouts after a vertical move";

  it("accepts the phrase regardless of case and extra spaces", () => {
    expect(matchesDeleteConfirmation("  i KEEP   chasing ", title)).toBe(true);
  });

  it.each([
    ["nothing typed", ""],
    ["something else", "delete"],
    ["only part of the phrase", "I keep"],
    ["not a string", undefined],
  ])("rejects %s", (_name, typed) => {
    expect(matchesDeleteConfirmation(typed, title)).toBe(false);
  });
});
