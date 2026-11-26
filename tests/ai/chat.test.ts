import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach,
  afterAll,
} from "vitest";

const createMock = vi.fn();
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = { create: createMock };
  },
}));

import { chatReply, type ChatTurn } from "@/lib/ai/chat";
import type { RelevantMemoryContext } from "@/lib/memory";
import { prisma } from "@/lib/storage/prisma";

const emptyMem: RelevantMemoryContext = {
  principles: [],
  insights: [],
  skills: [],
  mistakePatterns: [],
};

const withInsight: RelevantMemoryContext = {
  ...emptyMem,
  insights: [
    { id: "i1", title: "Protect the compounding process", content: "..." },
  ],
};

/** m0 (USER), m1 (ASSISTANT), … ending on a USER turn when n is odd. */
function alternating(n: number): ChatTurn[] {
  return Array.from({ length: n }, (_, i) => ({
    role: i % 2 === 0 ? "USER" : "ASSISTANT",
    content: `m${i}`,
  }));
}

async function storedMessage(
  title: string,
  role: string,
  content: string,
  day: string,
) {
  const conversation = await prisma.conversation.create({ data: { title } });
  return prisma.conversationMessage.create({
    data: {
      conversationId: conversation.id,
      role,
      content,
      createdAt: new Date(`${day}T12:00:00Z`),
    },
  });
}

/** A model response that asks for one search. */
function searchRequest(id: string, input: unknown) {
  return {
    stop_reason: "tool_use",
    content: [
      { type: "text", text: "Let me check." },
      { type: "tool_use", id, name: "search_past_conversations", input },
    ],
  };
}

function finalReply(text: string) {
  return { stop_reason: "end_turn", content: [{ type: "text", text }] };
}

beforeEach(async () => {
  createMock.mockReset();
  createMock.mockResolvedValue({ content: [{ type: "text", text: "ok" }] });
  await prisma.conversationMessage.deleteMany();
  await prisma.conversation.deleteMany();
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("chatReply", () => {
  it("uses the discuss coach prompt (not strict-JSON SYSTEM_TONE)", async () => {
    await chatReply([{ role: "USER", content: "hello" }], emptyMem);
    const system = JSON.stringify(createMock.mock.calls[0][0].system);
    expect(system).toMatch(/reflective coach/i);
    expect(system).not.toMatch(/strict JSON/i);
  });

  it("sends the same system prompt whatever memory was retrieved", async () => {
    // Memory in the system prompt changes the first bytes of every request,
    // so nothing after it can ever be read from the prompt cache.
    await chatReply([{ role: "USER", content: "hello" }], emptyMem);
    await chatReply([{ role: "USER", content: "hello" }], withInsight);
    const [first, second] = createMock.mock.calls.map((c) => c[0].system);
    expect(second).toEqual(first);
    expect(JSON.stringify(second)).not.toMatch(
      /Protect the compounding process/,
    );
  });

  it("marks the system prompt as a cache breakpoint", async () => {
    await chatReply([{ role: "USER", content: "hello" }], emptyMem);
    const system = createMock.mock.calls[0][0].system;
    expect(system).toHaveLength(1);
    expect(system[0].cache_control).toEqual({ type: "ephemeral" });
  });

  it("puts relevant memory after the user's text in the latest turn", async () => {
    await chatReply([{ role: "USER", content: "meme coin fomo" }], withInsight);
    const { messages } = createMock.mock.calls[0][0];
    expect(messages).toHaveLength(1);
    expect(messages[0].role).toBe("user");
    expect(messages[0].content).toHaveLength(2);
    expect(messages[0].content[0]).toEqual({
      type: "text",
      text: "meme coin fomo",
      cache_control: { type: "ephemeral" },
    });
    expect(messages[0].content[1].type).toBe("text");
    expect(messages[0].content[1].text).toMatch(
      /Insight: Protect the compounding process/,
    );
    expect(messages[0].content[1].cache_control).toBeUndefined();
  });

  it("includes the timeline of recent conversations in the memory note", async () => {
    await chatReply([{ role: "USER", content: "hello" }], emptyMem, {
      recentConversations: [
        { title: "Semis", updatedAt: new Date("2026-07-03T09:00:00Z") },
      ],
    });
    const { messages } = createMock.mock.calls[0][0];
    expect(messages[0].content[1].text).toBe(
      "<relevant_memory>\nRecent conversations (oldest first):\n- 2026-07-03: Semis\n</relevant_memory>",
    );
  });

  it("sends no memory block when nothing was retrieved", async () => {
    await chatReply([{ role: "USER", content: "hello" }], emptyMem);
    const { messages } = createMock.mock.calls[0][0];
    expect(messages[0].content).toEqual([
      {
        type: "text",
        text: "hello",
        cache_control: { type: "ephemeral" },
      },
    ]);
  });

  it("replays earlier turns as plain text, with the one breakpoint on the latest user text", async () => {
    // Earlier turns must render identically on every request (no memory, no
    // marker) or the cached prefix stops matching from that turn onward.
    await chatReply(
      [
        { role: "USER", content: "hello" },
        { role: "ASSISTANT", content: "hi there" },
        { role: "USER", content: "meme coin fomo" },
      ],
      withInsight,
    );
    const { messages } = createMock.mock.calls[0][0];
    expect(messages[0]).toEqual({
      role: "user",
      content: [{ type: "text", text: "hello" }],
    });
    expect(messages[1]).toEqual({
      role: "assistant",
      content: [{ type: "text", text: "hi there" }],
    });
    expect(messages[2].content[0]).toEqual({
      type: "text",
      text: "meme coin fomo",
      cache_control: { type: "ephemeral" },
    });
  });

  it("drops old history a batch at a time so the prefix holds between prunes", async () => {
    await chatReply(alternating(45), emptyMem);
    await chatReply(alternating(47), emptyMem);
    const [a, b] = createMock.mock.calls.map((c) => c[0].messages);
    expect(a).toHaveLength(25);
    expect(a[0].content[0].text).toBe("m20");
    expect(b).toHaveLength(27);
    expect(b[0].content[0].text).toBe("m20");
  });

  it("reports how many prompt tokens were cached", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    createMock.mockResolvedValue({
      content: [{ type: "text", text: "ok" }],
      usage: {
        input_tokens: 12,
        output_tokens: 7,
        cache_creation_input_tokens: 340,
        cache_read_input_tokens: 5600,
      },
    });
    await chatReply([{ role: "USER", content: "hello" }], emptyMem);
    expect(info).toHaveBeenCalledWith("[chat] prompt tokens", {
      cacheRead: 5600,
      cacheWrite: 340,
      uncached: 12,
      turnsSent: 1,
    });
  });
});

describe("chatReply — searching past conversations", () => {
  beforeEach(() => {
    vi.spyOn(console, "info").mockImplementation(() => {});
  });

  it("offers the search tool on every request", async () => {
    await chatReply([{ role: "USER", content: "hello" }], emptyMem);
    const { tools } = createMock.mock.calls[0][0];
    expect(tools.map((t: { name: string }) => t.name)).toEqual([
      "search_past_conversations",
      "present_form",
    ]);
    expect(tools[0].input_schema.required).toEqual(["pattern", "expectation"]);
  });

  it("runs the search the model asks for, sends the result back, and returns the final text", async () => {
    await storedMessage(
      "Meme coin regret",
      "USER",
      "I bought DOGE because of FOMO",
      "2026-07-01",
    );
    const request = searchRequest("toolu_1", { pattern: "fomo", expectation: "an earlier mention of fomo" });
    createMock
      .mockResolvedValueOnce(request)
      .mockResolvedValueOnce(finalReply("You mentioned FOMO on DOGE."));

    const reply = await chatReply(
      [{ role: "USER", content: "did I mention fomo before?" }],
      emptyMem,
    );

    expect(reply).toBe("You mentioned FOMO on DOGE.");
    expect(createMock).toHaveBeenCalledTimes(2);
    const [first, second] = createMock.mock.calls.map((c) => c[0].messages);
    expect(first).toHaveLength(1);
    expect(second).toHaveLength(3);
    expect(second[0]).toEqual(first[0]); // the cached prefix is untouched
    expect(second[1]).toEqual({ role: "assistant", content: request.content });
    expect(second[2]).toEqual({
      role: "user",
      content: [
        {
          type: "tool_result",
          tool_use_id: "toolu_1",
          content:
            '1 message matches "fomo" (newest first):\n[2026-07-01, "Meme coin regret", user] I bought DOGE because of FOMO\nYou expected: an earlier mention of fomo\nCheck the lines above against that before you answer. If they do not show it, tell the user what you found instead.',
        },
      ],
    });
    expect(console.info).toHaveBeenCalledWith(
      "[chat] search_past_conversations",
      {
        input: {
          pattern: "fomo",
          expectation: "an earlier mention of fomo",
        },
        isError: false,
        matches: 1,
      },
    );
  });

  it("answers several searches from one response in a single user message", async () => {
    createMock
      .mockResolvedValueOnce({
        stop_reason: "tool_use",
        content: [
          {
            type: "tool_use",
            id: "toolu_a",
            name: "search_past_conversations",
            input: { pattern: "fomo", expectation: "an earlier mention of fomo" },
          },
          {
            type: "tool_use",
            id: "toolu_b",
            name: "search_past_conversations",
            input: { pattern: "patience", expectation: "talk of patience" },
          },
        ],
      })
      .mockResolvedValueOnce(finalReply("Nothing found."));

    await chatReply([{ role: "USER", content: "hello" }], emptyMem);

    const second = createMock.mock.calls[1][0].messages;
    expect(second).toHaveLength(3);
    expect(second[2].content).toEqual([
      {
        type: "tool_result",
        tool_use_id: "toolu_a",
        content:
          'No messages match "fomo".\nYou expected: an earlier mention of fomo\nThat expectation is not confirmed. Do not answer as if it were.',
      },
      {
        type: "tool_result",
        tool_use_id: "toolu_b",
        content:
          'No messages match "patience".\nYou expected: talk of patience\nThat expectation is not confirmed. Do not answer as if it were.',
      },
    ]);
  });

  it("searches what the model cannot see and skips what it can", async () => {
    const pruned = await storedMessage(
      "Journal",
      "USER",
      "fomo last year",
      "2025-07-01",
    );
    const visible = await prisma.conversationMessage.create({
      data: {
        conversationId: pruned.conversationId,
        role: "USER",
        content: "fomo today",
        createdAt: new Date("2026-07-01T12:00:00Z"),
      },
    });
    createMock
      .mockResolvedValueOnce(searchRequest("toolu_1", { pattern: "fomo", expectation: "an earlier mention of fomo" }))
      .mockResolvedValueOnce(finalReply("ok"));

    await chatReply(
      [{ id: visible.id, role: "USER", content: "fomo today" }],
      emptyMem,
      { conversationId: pruned.conversationId },
    );

    expect(createMock.mock.calls[1][0].messages[2].content[0].content).toBe(
      '1 message matches "fomo" (newest first):\n[2025-07-01, this conversation, user] fomo last year\nYou expected: an earlier mention of fomo\nCheck the lines above against that before you answer. If they do not show it, tell the user what you found instead.',
    );
  });

  it("returns a bad search to the model as an error result instead of failing the reply", async () => {
    createMock
      .mockResolvedValueOnce(searchRequest("toolu_1", {}))
      .mockResolvedValueOnce(finalReply("ok"));

    const reply = await chatReply(
      [{ role: "USER", content: "hello" }],
      emptyMem,
    );

    expect(reply).toBe("ok");
    const result = createMock.mock.calls[1][0].messages[2].content[0];
    expect(result.is_error).toBe(true);
    expect(result.content).toMatch(/pattern/);
  });

  it("tells the model when it asks for a tool that does not exist", async () => {
    createMock
      .mockResolvedValueOnce({
        stop_reason: "tool_use",
        content: [
          { type: "tool_use", id: "toolu_1", name: "place_order", input: {} },
        ],
      })
      .mockResolvedValueOnce(finalReply("ok"));

    await chatReply([{ role: "USER", content: "hello" }], emptyMem);

    expect(createMock.mock.calls[1][0].messages[2].content[0]).toEqual({
      type: "tool_result",
      tool_use_id: "toolu_1",
      content: "Unknown tool: place_order",
      is_error: true,
    });
  });

  it("allows three rounds of searching, then requires an answer", async () => {
    createMock
      .mockResolvedValueOnce(searchRequest("toolu_1", { pattern: "a", expectation: "anything" }))
      .mockResolvedValueOnce(searchRequest("toolu_2", { pattern: "b", expectation: "anything" }))
      .mockResolvedValueOnce(searchRequest("toolu_3", { pattern: "c", expectation: "anything" }))
      .mockResolvedValueOnce(finalReply("Here is what I found."));

    const reply = await chatReply(
      [{ role: "USER", content: "hello" }],
      emptyMem,
    );

    expect(reply).toBe("Here is what I found.");
    const choices = createMock.mock.calls.map((c) => c[0].tool_choice);
    expect(choices).toEqual([
      undefined,
      undefined,
      undefined,
      { type: "none" },
    ]);
  });

  it("gives up instead of looping if the model keeps asking for searches", async () => {
    createMock.mockResolvedValue(searchRequest("toolu_x", { pattern: "a", expectation: "anything" }));

    await expect(
      chatReply([{ role: "USER", content: "hello" }], emptyMem),
    ).rejects.toThrow(/round limit/i);
    expect(createMock).toHaveBeenCalledTimes(4);
  });
});

describe("chatReply — returning a form", () => {
  const props = {
    name: "Wait a day on breakouts",
    scenario: "A stock I own gaps up on news",
    executionRule: "No adds until the next session",
  };

  function formRequest(id: string, input: unknown) {
    return {
      stop_reason: "tool_use",
      content: [{ type: "tool_use", id, name: "present_form", input }],
    };
  }

  it("attaches the form the model presents to the reply text", async () => {
    createMock
      .mockResolvedValueOnce(
        formRequest("toolu_1", { component: "skill_card", props }),
      )
      .mockResolvedValueOnce(finalReply("Here it is as a card."));

    const reply = await chatReply(
      [{ role: "USER", content: "ok, that's my rule" }],
      emptyMem,
    );

    expect(reply).toBe(
      'Here it is as a card.\n\n```ui\n{"component":"skill_card","props":{"name":"Wait a day on breakouts","scenario":"A stock I own gaps up on news","executionRule":"No adds until the next session"}}\n```',
    );
    expect(createMock.mock.calls[1][0].messages[2].content[0]).toEqual({
      type: "tool_result",
      tool_use_id: "toolu_1",
      content:
        "The form is shown to the user under your reply. Do not repeat its fields in your text.",
    });
  });

  it("tells the model which components exist when it asks for one the app does not have", async () => {
    createMock
      .mockResolvedValueOnce(
        formRequest("toolu_1", {
          component: "booking_card",
          props: { date: "Friday" },
        }),
      )
      .mockResolvedValueOnce(finalReply("I can't show that; here it is in words."));

    const reply = await chatReply(
      [{ role: "USER", content: "book me a review" }],
      emptyMem,
    );

    expect(reply).toBe("I can't show that; here it is in words.");
    expect(createMock.mock.calls[1][0].messages[2].content[0]).toEqual({
      type: "tool_result",
      tool_use_id: "toolu_1",
      content:
        'This app has no "booking_card" component. Available: skill_card. Use one of those, or reply in plain text.',
      is_error: true,
    });
  });

  it("shows only one form per reply", async () => {
    createMock
      .mockResolvedValueOnce({
        stop_reason: "tool_use",
        content: [
          {
            type: "tool_use",
            id: "toolu_1",
            name: "present_form",
            input: { component: "skill_card", props },
          },
          {
            type: "tool_use",
            id: "toolu_2",
            name: "present_form",
            input: {
              component: "skill_card",
              props: { ...props, name: "A second card" },
            },
          },
        ],
      })
      .mockResolvedValueOnce(finalReply("Card below."));

    const reply = await chatReply(
      [{ role: "USER", content: "ok" }],
      emptyMem,
    );

    expect(reply).toContain('"name":"Wait a day on breakouts"');
    expect(reply).not.toContain("A second card");
    expect(createMock.mock.calls[1][0].messages[2].content[1]).toEqual({
      type: "tool_result",
      tool_use_id: "toolu_2",
      content: "Only one form can be shown per reply.",
      is_error: true,
    });
  });
});
