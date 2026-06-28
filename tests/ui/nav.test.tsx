import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
}));

import { Nav } from "@/app/components/Nav";

describe("Nav", () => {
  it("includes Discuss and Insights links (FR-22)", () => {
    render(<Nav />);
    expect(
      screen.getByRole("link", { name: "Discuss" }).getAttribute("href"),
    ).toBe("/discuss");
    expect(
      screen.getByRole("link", { name: "Insights" }).getAttribute("href"),
    ).toBe("/insights");
  });
});
