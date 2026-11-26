// Runs in the project's default jsdom environment, which supplies DOMParser.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { runAgent, type Message, type Model } from "../shared/agent";
import { makeRunScript } from "../script-mode/runScript";
import { pageTools } from "./pageTools";

const html = readFileSync(path.resolve("labs/code-as-action/fixtures/earnings.html"), "utf8");
const page = () => pageTools(new DOMParser().parseFromString(html, "text/html"));

/** The code a model might write for: "Who reports this week with an EPS estimate above 1.00?" */
const SCRAPER = `
  const rows = await tools.page_rows({ selector: "#earnings tbody tr" });
  return rows
    .filter(([, , date, eps]) => date >= "2026-11-23" && date <= "2026-11-27" && Number(eps) > 1)
    .map(([ticker, company]) => ticker + " (" + company + ")");
`;

describe("page tools", () => {
  it("page_rows returns each matching row as its cells' text", async () => {
    const rows = JSON.parse(await page()[1].run({ selector: "#earnings tbody tr" })) as string[][];

    expect(rows).toHaveLength(6);
    expect(rows[2]).toEqual(["DE", "Deere & Company", "2026-11-25", "3.87"]);
  });

  it("page_text returns the text of each match, and an empty list when nothing matches", async () => {
    expect(await page()[0].run({ selector: "h1" })).toBe('["Earnings calendar"]');
    expect(await page()[0].run({ selector: ".nothing" })).toBe("[]");
  });

  it("answers a bad selector with an error the code's author can read", async () => {
    expect(() => page()[0].run({ selector: "tr[" })).toThrow('"tr[" is not a valid CSS selector.');
  });
});

describe("code as the action, on a scraping task", () => {
  it("one piece of code reads the table, filters it and returns only the answer", async () => {
    const model: Model = (history) => {
      const result = history.find((m) => m.role === "tool");
      return result
        ? { text: result.content.replace("Result: ", "") }
        : { toolCalls: [{ id: "s1", name: "run_script", input: { code: SCRAPER } }] };
    };
    const history: Message[] = [
      { role: "user", content: "Who reports this week with an EPS estimate above 1.00?" },
    ];

    const run = await runAgent({ model, tools: [makeRunScript(page())], history });

    expect(run.reply).toBe('["DELL (Dell Technologies)","DE (Deere & Company)"]');
    // The six rows never entered the model's context; only the two-line answer did.
    expect(history.filter((m) => m.role === "tool").map((m) => m.content)).toEqual([
      'Result: ["DELL (Dell Technologies)","DE (Deere & Company)"]',
    ]);
  });
});
