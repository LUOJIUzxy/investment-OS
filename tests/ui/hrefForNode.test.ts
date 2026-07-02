import { describe, it, expect } from "vitest";
import { hrefForNode } from "@/app/components/KnowledgeNeighborhood";

const ID = "x1";

describe("hrefForNode", () => {
  const routableCases: Array<[string, string]> = [
    ["INSIGHT", `/insights/${ID}`],
    ["PRINCIPLE", `/principles/${ID}`],
    ["SKILL", `/skills/${ID}`],
    ["MISTAKE_PATTERN", `/patterns/${ID}`],
    ["ACTION", `/actions/${ID}`],
  ];

  it.each(routableCases)("%s → %s", (type, expected) => {
    expect(hrefForNode(type, ID)).toBe(expected);
  });

  const nullCases: string[] = ["CONVERSATION", "REVIEW", "JOURNAL"];

  it.each(nullCases)("%s → null (no first-class route)", (type) => {
    expect(hrefForNode(type, ID)).toBeNull();
  });
});
