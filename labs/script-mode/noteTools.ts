/** Thirty notes and the two ordinary tools that read them. */
import type { Tool } from "../shared/agent";

export interface Note {
  id: string;
  title: string;
  body: string;
}

export const NOTES: Note[] = Array.from({ length: 30 }, (_, i) => {
  const n = i + 1;
  const body =
    n % 5 === 0
      ? `NVDA position review. ${"Trimmed after the run-up and kept a core holding. ".repeat(n / 5).trim()}`
      : `Macro thoughts. ${"Rates, breadth and positioning all looked stretched this week. ".repeat(4).trim()}`;
  return { id: `n${n}`, title: `Note ${n}`, body };
});

export function noteTools(onCall: (name: string) => void = () => {}): Tool[] {
  return [
    {
      name: "list_notes",
      description: "Ids of every note, as a JSON array.",
      inputSchema: { type: "object", properties: {} },
      run: () => {
        onCall("list_notes");
        return JSON.stringify(NOTES.map((n) => n.id));
      },
    },
    {
      name: "get_note",
      description: "One note as JSON: id, title and body.",
      inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
      run: (input) => {
        onCall("get_note");
        const note = NOTES.find((n) => n.id === input.id);
        if (!note) throw new Error(`No note with id ${String(input.id)}`);
        return JSON.stringify(note);
      },
    },
  ];
}
