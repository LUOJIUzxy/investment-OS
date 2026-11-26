// @vitest-environment node
import { describe, it, expect } from "vitest";
import { runPieces, broadcastAgent, hubAgent, silentAgent } from "./pieces";

const pieces = ["amber", "birch", "cedar", "dune"];

describe("pieces of the answer", () => {
  it("broadcast: every agent assembles the answer from messages alone", async () => {
    const run = await runPieces({ pieces, makeModel: () => broadcastAgent() });

    expect(run.answers).toEqual(Array(4).fill("amber-birch-cedar-dune"));
    expect(run.messages).toHaveLength(12);
    expect(run.rounds).toBe(3);
  });

  it("an agent knows only its own piece until it reads", async () => {
    const run = await runPieces({ pieces, makeModel: () => broadcastAgent(), maxRounds: 1 });

    const seen = JSON.stringify(run.histories[0]);
    expect(seen).toContain("amber");
    expect(seen).not.toMatch(/birch|cedar|dune/);
    expect(run.answers).toEqual([null, null, null, null]);
  });

  it("hub: half the messages, one more round", async () => {
    const run = await runPieces({ pieces, makeModel: () => hubAgent() });

    expect(run.answers).toEqual(Array(4).fill("amber-birch-cedar-dune"));
    expect(run.messages).toHaveLength(6);
    expect(run.rounds).toBe(4);
    expect(run.messages.slice(0, 3).every((m) => m.to === "agent-1")).toBe(true);
  });

  it("one agent that only listens learns the answer while the other three never can", async () => {
    const run = await runPieces({
      pieces,
      makeModel: (index) => (index === 2 ? silentAgent() : broadcastAgent()),
      maxRounds: 6,
    });

    expect(run.answers).toEqual([null, null, "amber-birch-cedar-dune", null]);
  });

  it("the bus refuses messages to yourself or to nobody", async () => {
    const run = await runPieces({
      pieces: ["a", "b"],
      maxRounds: 1,
      makeModel: (index) => () => ({
        toolCalls: [
          { id: `x${index}`, name: "send", input: { to: index === 0 ? "agent-1" : "agent-9", text: "hi" } },
        ],
      }),
    });

    expect(run.messages).toEqual([]);
    expect(run.histories[0].at(-1)).toMatchObject({ isError: true, content: "You cannot send a message to yourself." });
    expect(run.histories[1].at(-1)).toMatchObject({ isError: true, content: "There is no agent-9. Agents: agent-1, agent-2." });
  });
});
