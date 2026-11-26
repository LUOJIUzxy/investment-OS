import type { GraphView, ViewConfig } from "../types";

export const VIEW_CONFIGS: Record<GraphView, ViewConfig> = {
  knowledge: {
    view: "knowledge",
    eligibleNodeTypes: ["INSIGHT", "SKILL", "PRINCIPLE"],
    depthBudget: 2,
    layoutType: "radial",
  },
  behavior: {
    view: "behavior",
    eligibleNodeTypes: [
      "MISTAKE_PATTERN",
      "ACTION",
      "REVIEW",
      "INSIGHT",
      "PRINCIPLE",
    ],
    depthBudget: 2,
    layoutType: "causal",
  },
  project: {
    view: "project",
    eligibleNodeTypes: ["CONVERSATION", "INSIGHT", "ACTION", "REVIEW"],
    depthBudget: 2,
    layoutType: "columns",
  },
};

export function getViewConfig(view: GraphView): ViewConfig {
  return VIEW_CONFIGS[view];
}
