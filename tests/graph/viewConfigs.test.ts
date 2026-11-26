import { describe, it, expect } from "vitest";
import { VIEW_CONFIGS, getViewConfig } from "@/lib/graph/views";

describe("VIEW_CONFIGS", () => {
  it("defines all three views", () => {
    expect(VIEW_CONFIGS.knowledge).toBeDefined();
    expect(VIEW_CONFIGS.behavior).toBeDefined();
    expect(VIEW_CONFIGS.project).toBeDefined();
  });

  it("knowledge view has 3 eligible node types and radial layout", () => {
    const c = VIEW_CONFIGS.knowledge;
    expect(c.eligibleNodeTypes).toHaveLength(3);
    expect(c.eligibleNodeTypes).toContain("INSIGHT");
    expect(c.layoutType).toBe("radial");
  });

  it("behavior view includes MISTAKE_PATTERN and ACTION", () => {
    const c = VIEW_CONFIGS.behavior;
    expect(c.eligibleNodeTypes).toContain("MISTAKE_PATTERN");
    expect(c.eligibleNodeTypes).toContain("ACTION");
    expect(c.layoutType).toBe("causal");
  });

  it("project view includes CONVERSATION and has columns layout", () => {
    const c = VIEW_CONFIGS.project;
    expect(c.eligibleNodeTypes).toContain("CONVERSATION");
    expect(c.layoutType).toBe("columns");
  });

  it("getViewConfig returns the correct config", () => {
    expect(getViewConfig("knowledge").view).toBe("knowledge");
    expect(getViewConfig("project").depthBudget).toBe(2);
  });
});
