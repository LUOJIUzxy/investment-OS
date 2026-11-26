/**
 * Two read-only tools over a parsed HTML document, for model-written code to
 * call through `run_script`. The caller supplies the Document (a browser's, or
 * one from DOMParser / jsdom), so this file needs no browser of its own.
 *
 * This is the pattern browser-use 1.0 is built on, at toy size: the model's
 * action is a piece of code. It is not browser-use, drives no real browser and
 * cannot click, type or wait for a page to load.
 */
import type { Tool } from "../shared/agent";

function select(doc: Document, selector: unknown): Element[] {
  try {
    return Array.from(doc.querySelectorAll(String(selector)));
  } catch {
    throw new Error(`"${String(selector)}" is not a valid CSS selector.`);
  }
}

const clean = (text: string | null) => (text ?? "").replace(/\s+/g, " ").trim();

export function pageTools(doc: Document): Tool[] {
  const selectorSchema = {
    type: "object",
    properties: { selector: { type: "string", description: "A CSS selector." } },
    required: ["selector"],
  };
  return [
    {
      name: "page_text",
      description: "Text of every element matching a CSS selector, as a JSON array of strings.",
      inputSchema: selectorSchema,
      run: (input) => JSON.stringify(select(doc, input.selector).map((el) => clean(el.textContent))),
    },
    {
      name: "page_rows",
      description:
        "For every table row matching a CSS selector, the text of its cells. Returns a JSON array of arrays of strings.",
      inputSchema: selectorSchema,
      run: (input) =>
        JSON.stringify(
          select(doc, input.selector).map((row) =>
            Array.from(row.querySelectorAll("td, th")).map((cell) => clean(cell.textContent)),
          ),
        ),
    },
  ];
}
