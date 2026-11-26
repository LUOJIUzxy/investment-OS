/**
 * Pieces of the answer: N agents, each told one word of an N-word answer.
 * An agent's whole world is its own history plus three tools: send, read and
 * answer. Nothing else connects them, so whatever an agent ends up knowing
 * about the other pieces, it learned from a message.
 *
 * The agents are frozen: the same model function for every one of them, told
 * apart only by the first message in their history.
 */
import { stepAgent, type Message, type Model, type Tool } from "../shared/agent";

export interface SentMessage {
  from: string;
  to: string;
  text: string;
}

export interface PiecesRun {
  /** What each agent answered, or null if it never did. */
  answers: (string | null)[];
  /** Every message that crossed the bus, in order. */
  messages: SentMessage[];
  rounds: number;
  histories: Message[][];
}

export interface PiecesOptions {
  pieces: string[];
  makeModel(index: number): Model;
  maxRounds?: number;
}

/** Round-robin: each agent that has not finished gets one step per round. */
export async function runPieces({ pieces, makeModel, maxRounds = 10 }: PiecesOptions): Promise<PiecesRun> {
  const n = pieces.length;
  const names = pieces.map((_, i) => `agent-${i + 1}`);
  const messages: SentMessage[] = [];
  const cursor = names.map(() => 0);
  const answers: (string | null)[] = names.map(() => null);
  const finished = names.map(() => false);
  const models = names.map((_, i) => makeModel(i));
  const histories: Message[][] = pieces.map((word, i) => [
    {
      role: "user",
      content:
        `You are ${names[i]}, one of ${n} agents (${names.join(", ")}). ` +
        `You hold word ${i + 1} of ${n}: "${word}". ` +
        `The answer is all ${n} words in order, joined by "-". ` +
        `You can only send and read messages; call answer when you know it.`,
    },
  ]);

  const toolsFor = (i: number): Tool[] => [
    {
      name: "send",
      description: "Send a text message to one other agent.",
      inputSchema: {
        type: "object",
        properties: { to: { type: "string" }, text: { type: "string" } },
        required: ["to", "text"],
      },
      run: (input) => {
        const to = String(input.to);
        if (to === names[i]) throw new Error("You cannot send a message to yourself.");
        if (!names.includes(to)) throw new Error(`There is no ${to}. Agents: ${names.join(", ")}.`);
        messages.push({ from: names[i], to, text: String(input.text) });
        return `Sent to ${to}.`;
      },
    },
    {
      name: "read",
      description: "Read the messages sent to you since you last read.",
      inputSchema: { type: "object", properties: {} },
      run: () => {
        const fresh = messages.slice(cursor[i]).filter((m) => m.to === names[i]);
        cursor[i] = messages.length;
        return fresh.length ? fresh.map((m) => `from ${m.from}: ${m.text}`).join("\n") : "No new messages.";
      },
    },
    {
      name: "answer",
      description: "Give the full answer. Ends your part.",
      inputSchema: { type: "object", properties: { value: { type: "string" } }, required: ["value"] },
      run: (input) => {
        answers[i] = String(input.value);
        return "Recorded.";
      },
    },
  ];

  let rounds = 0;
  while (rounds < maxRounds && finished.some((f) => !f)) {
    rounds++;
    for (let i = 0; i < n; i++) {
      if (finished[i]) continue;
      const result = await stepAgent({ model: models[i], tools: toolsFor(i), history: histories[i] });
      if (result.status === "done" || answers[i] !== null) finished[i] = true;
    }
  }
  return { answers, messages, rounds, histories };
}

// ── Stand-in models ─────────────────────────────────────────────────────────
// Each decides from its history alone, as a real model would have to.

interface Self {
  name: string;
  index: number;
  n: number;
  word: string;
}

function readSelf(history: readonly Message[]): Self {
  const m = /You are (agent-\d+), one of (\d+) agents.*You hold word (\d+) of \d+: "([^"]+)"/s.exec(
    history[0].content,
  );
  if (!m) throw new Error("First message does not say who this agent is");
  return { name: m[1], n: Number(m[2]), index: Number(m[3]), word: m[4] };
}

/** What has come in over the bus so far. */
function inbox(history: readonly Message[]): string {
  return history
    .filter((m) => m.role === "tool" && m.name === "read")
    .map((m) => m.content)
    .join("\n");
}

function knownWords(history: readonly Message[], self: Self): Map<number, string> {
  const known = new Map<number, string>([[self.index, self.word]]);
  for (const m of inbox(history).matchAll(/word (\d+) is "([^"]+)"/g)) known.set(Number(m[1]), m[2]);
  return known;
}

function joined(known: Map<number, string>, n: number): string {
  return Array.from({ length: n }, (_, i) => known.get(i + 1)).join("-");
}

function ids(self: Self, history: readonly Message[]): (i: number) => string {
  const turn = history.filter((m) => m.role === "assistant").length;
  return (i) => `${self.name}-t${turn}-${i}`;
}

const others = (self: Self) =>
  Array.from({ length: self.n }, (_, i) => `agent-${i + 1}`).filter((name) => name !== self.name);

/** Tell everyone your word, then read until you hold all of them. n·(n−1) messages. */
export function broadcastAgent(): Model {
  return (history) => {
    const self = readSelf(history);
    const id = ids(self, history);
    if (!history.some((m) => m.role === "assistant")) {
      return {
        toolCalls: others(self).map((to, i) => ({
          id: id(i),
          name: "send",
          input: { to, text: `word ${self.index} is "${self.word}"` },
        })),
      };
    }
    const known = knownWords(history, self);
    return known.size === self.n
      ? { toolCalls: [{ id: id(0), name: "answer", input: { value: joined(known, self.n) } }] }
      : { toolCalls: [{ id: id(0), name: "read", input: {} }] };
  };
}

/** Never sends. Reads until it holds every word. */
export function silentAgent(): Model {
  return (history) => {
    const self = readSelf(history);
    const id = ids(self, history);
    const known = knownWords(history, self);
    return known.size === self.n
      ? { toolCalls: [{ id: id(0), name: "answer", input: { value: joined(known, self.n) } }] }
      : { toolCalls: [{ id: id(0), name: "read", input: {} }] };
  };
}

/** Everyone tells agent-1; agent-1 assembles the answer and tells everyone. 2·(n−1) messages. */
export function hubAgent(): Model {
  return (history) => {
    const self = readSelf(history);
    const id = ids(self, history);
    const read = { toolCalls: [{ id: id(0), name: "read", input: {} }] };

    if (self.name === "agent-1") {
      const known = knownWords(history, self);
      if (known.size < self.n) return read;
      const value = joined(known, self.n);
      return {
        toolCalls: [
          ...others(self).map((to, i) => ({
            id: id(i),
            name: "send",
            input: { to, text: `the answer is "${value}"` },
          })),
          { id: id(self.n), name: "answer", input: { value } },
        ],
      };
    }

    if (!history.some((m) => m.role === "assistant")) {
      return {
        toolCalls: [
          { id: id(0), name: "send", input: { to: "agent-1", text: `word ${self.index} is "${self.word}"` } },
        ],
      };
    }
    const told = /the answer is "([^"]+)"/.exec(inbox(history));
    return told ? { toolCalls: [{ id: id(0), name: "answer", input: { value: told[1] } }] } : read;
  };
}
