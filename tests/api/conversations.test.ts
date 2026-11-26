import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";

// Mock the Anthropic SDK BEFORE importing the chat route (no real network).
const mockCreate = vi.fn();
vi.mock("@anthropic-ai/sdk", () => ({
  default: vi.fn().mockImplementation(() => ({
    messages: { create: mockCreate },
  })),
}));

import { prisma } from "@/lib/storage/prisma";
import {
  GET as listGET,
  POST as createPOST,
} from "@/app/api/conversations/route";
import {
  GET as byIdGET,
  PATCH as byIdPATCH,
  DELETE as byIdDELETE,
} from "@/app/api/conversations/[id]/route";
import { POST as messagesPOST } from "@/app/api/conversations/[id]/messages/route";

function jsonReq(method: string, body: unknown) {
  return new Request("http://localhost/api/conversations", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}
const params = (id: string) => ({ params: Promise.resolve({ id }) });

const ORIGINAL_KEY = process.env.ANTHROPIC_API_KEY;

beforeEach(async () => {
  vi.clearAllMocks();
  await prisma.conversationMessage.deleteMany();
  await prisma.conversation.deleteMany();
  await prisma.tag.deleteMany();
  delete process.env.ANTHROPIC_API_KEY;
});
afterAll(async () => {
  if (ORIGINAL_KEY === undefined) delete process.env.ANTHROPIC_API_KEY;
  else process.env.ANTHROPIC_API_KEY = ORIGINAL_KEY;
  await prisma.$disconnect();
});

describe("conversations API", () => {
  it("creates, lists, renames, and deletes a conversation", async () => {
    const created = await (
      await createPOST(jsonReq("POST", { tags: ["macro"] }))
    ).json();
    expect(created.id).toBeTruthy();

    const list = await (
      await listGET(new Request("http://localhost/api/conversations"))
    ).json();
    expect(list.length).toBe(1);

    const renamed = await (
      await byIdPATCH(
        jsonReq("PATCH", { title: "My thread" }),
        params(created.id),
      )
    ).json();
    expect(renamed.title).toBe("My thread");

    // Deleting needs the title typed back (first three words; here, all two).
    const unconfirmed = await byIdDELETE(
      new Request("http://localhost/x", { method: "DELETE" }),
      params(created.id),
    );
    expect(unconfirmed.status).toBe(409);
    expect(await unconfirmed.json()).toEqual({
      error: "confirmation_required",
      phrase: "My thread",
    });
    const wrong = await byIdDELETE(
      jsonReq("DELETE", { confirm: "some other thread" }),
      params(created.id),
    );
    expect(wrong.status).toBe(409);
    expect(await prisma.conversation.count()).toBe(1);

    const del = await byIdDELETE(
      jsonReq("DELETE", { confirm: "my thread" }),
      params(created.id),
    );
    expect(del.status).toBe(200);
    const after = await byIdGET(
      new Request("http://localhost/x"),
      params(created.id),
    );
    expect(after.status).toBe(404);
  });

  it("DELETE returns 404 for a conversation that does not exist", async () => {
    const res = await byIdDELETE(
      jsonReq("DELETE", { confirm: "delete" }),
      params("missing"),
    );
    expect(res.status).toBe(404);
  });

  it("POST returns 400 on a malformed body", async () => {
    const req = new Request("http://localhost/api/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{ not json",
    });
    const res = await createPOST(req);
    expect(res.status).toBe(400);
  });

  it("chat returns 503 api_key_required and persists nothing when no key (AD-5)", async () => {
    const convo = await (await createPOST(jsonReq("POST", {}))).json();
    const res = await messagesPOST(
      jsonReq("POST", { content: "hello coach" }),
      params(convo.id),
    );
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe("api_key_required");
    expect(await prisma.conversationMessage.count()).toBe(0);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("with a key, persists user + assistant messages and never uses buy/sell tone", async () => {
    process.env.ANTHROPIC_API_KEY = "test-key";
    mockCreate.mockResolvedValue({
      content: [
        {
          type: "text",
          text: "What is your thesis, and what would prove you wrong?",
        },
      ],
    });
    const convo = await (await createPOST(jsonReq("POST", {}))).json();
    const res = await messagesPOST(
      jsonReq("POST", { content: "I keep chasing breakouts" }),
      params(convo.id),
    );
    expect(res.status).toBe(200);
    const assistant = await res.json();
    expect(assistant.role).toBe("ASSISTANT");
    expect(await prisma.conversationMessage.count()).toBe(2);

    // The chat uses the discuss coach prompt (which encodes the
    // never-buy/sell / never-price-prediction constraints).
    const callArgs = mockCreate.mock.calls[0][0];
    // system is a single text block (it carries the prompt-cache breakpoint)
    const systemText = callArgs.system[0].text;
    expect(systemText).toMatch(/reflective coach/i);
    expect(systemText).toMatch(/never give direct buy or sell/i);
    expect(systemText).not.toMatch(/strict JSON/i);
  });

  it("returns 502 chat_failed (not 500) when the model errors, keeping the user message", async () => {
    process.env.ANTHROPIC_API_KEY = "test-key";
    mockCreate.mockRejectedValue(new Error("model down"));
    const convo = await (await createPOST(jsonReq("POST", {}))).json();
    const res = await messagesPOST(
      jsonReq("POST", { content: "a reflection" }),
      params(convo.id),
    );
    expect(res.status).toBe(502);
    expect((await res.json()).error).toBe("chat_failed");
    // The user message persists; no assistant message was added.
    expect(await prisma.conversationMessage.count()).toBe(1);
  });

  it("lets the coach search a turn that has dropped out of the history window", async () => {
    process.env.ANTHROPIC_API_KEY = "test-key";
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const convo = await (await createPOST(jsonReq("POST", {}))).json();
    // 41 stored messages; the first one is the only earlier mention of fomo.
    for (let i = 0; i < 41; i++) {
      await prisma.conversationMessage.create({
        data: {
          conversationId: convo.id,
          role: i % 2 === 0 ? "USER" : "ASSISTANT",
          content: i === 0 ? "I chased a breakout out of fomo" : `turn ${i}`,
          createdAt: new Date(Date.UTC(2026, 0, 1 + i, 12)),
        },
      });
    }
    mockCreate
      .mockResolvedValueOnce({
        stop_reason: "tool_use",
        content: [
          {
            type: "tool_use",
            id: "toolu_1",
            name: "search_past_conversations",
            input: { pattern: "fomo", expectation: "an earlier mention of fomo" },
          },
        ],
      })
      .mockResolvedValueOnce({
        stop_reason: "end_turn",
        content: [{ type: "text", text: "You did, back in January." }],
      });

    const res = await messagesPOST(
      jsonReq("POST", { content: "have I mentioned fomo before?" }),
      params(convo.id),
    );

    expect(res.status).toBe(200);
    expect((await res.json()).content).toBe("You did, back in January.");
    // 42 messages stored → the oldest 20 are no longer sent to the model.
    const [first, second] = mockCreate.mock.calls.map((c) => c[0].messages);
    expect(first).toHaveLength(22);
    expect(first[0].content[0].text).toBe("turn 20");
    // The search finds the dropped turn, and not the question just asked.
    expect(second[second.length - 1].content[0].content).toBe(
      '1 message matches "fomo" (newest first):\n[2026-01-01, this conversation, user] I chased a breakout out of fomo\nYou expected: an earlier mention of fomo\nCheck the lines above against that before you answer. If they do not show it, tell the user what you found instead.',
    );
    // Only the user message and the final reply are stored, not the search.
    expect(await prisma.conversationMessage.count()).toBe(43);
    info.mockRestore();
  });

  it("gives the coach a timeline of the user's other recent conversations", async () => {
    process.env.ANTHROPIC_API_KEY = "test-key";
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    mockCreate.mockReset();
    mockCreate.mockResolvedValue({ content: [{ type: "text", text: "ok" }] });
    const earlier = await (await createPOST(jsonReq("POST", {}))).json();
    await messagesPOST(
      jsonReq("POST", { content: "Chasing breakouts again" }),
      params(earlier.id),
    );
    const current = await (await createPOST(jsonReq("POST", {}))).json();

    await messagesPOST(
      jsonReq("POST", { content: "a new topic" }),
      params(current.id),
    );

    const { messages } = mockCreate.mock.calls[1][0];
    const note = messages[messages.length - 1].content[1].text;
    expect(note).toMatch(/- \d{4}-\d{2}-\d{2}: Chasing breakouts again/);
    // The conversation being replied in is not part of its own timeline.
    expect(note).not.toMatch(/a new topic/);
    info.mockRestore();
  });
});
