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
vi.mock("openai", () => ({
  default: class {
    chat = { completions: { create: createMock } };
  },
}));
vi.mock("@/lib/ai/config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/config")>()),
  getAIConfig: async () => ({
    anthropicApiKey: null,
    openaiApiKey: "test-key-not-real",
    selectedModel: "gpt-4o",
  }),
}));

import { chatReply } from "@/lib/ai/chat";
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

/** A model response that asks for one search. */
function searchRequest(id: string, args: string) {
  return {
    choices: [
      {
        message: {
          role: "assistant",
          content: null,
          tool_calls: [
            {
              id,
              type: "function",
              function: { name: "search_past_conversations", arguments: args },
            },
          ],
        },
      },
    ],
  };
}

function finalReply(text: string) {
  return { choices: [{ message: { role: "assistant", content: text } }] };
}

beforeEach(async () => {
  createMock.mockReset();
  createMock.mockResolvedValue(finalReply("ok"));
  await prisma.conversationMessage.deleteMany();
  await prisma.conversation.deleteMany();
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("chatReply (OpenAI model)", () => {
  it("keeps memory out of the system message and appends it to the latest user turn", async () => {
    await chatReply(
      [
        { role: "USER", content: "hello" },
        { role: "ASSISTANT", content: "hi there" },
        { role: "USER", content: "meme coin fomo" },
      ],
      withInsight,
    );
    const { messages } = createMock.mock.calls[0][0];
    expect(messages).toHaveLength(4);
    expect(messages[0].role).toBe("system");
    expect(messages[0].content).toMatch(/reflective coach/i);
    expect(messages[0].content).not.toMatch(/Protect the compounding process/);
    expect(messages[1]).toEqual({ role: "user", content: "hello" });
    expect(messages[2]).toEqual({ role: "assistant", content: "hi there" });
    expect(messages[3].role).toBe("user");
    expect(messages[3].content[0]).toEqual({
      type: "text",
      text: "meme coin fomo",
    });
    expect(messages[3].content[1].text).toMatch(
      /Insight: Protect the compounding process/,
    );
  });

  it("reports how many prompt tokens were cached", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    createMock.mockResolvedValue({
      choices: [{ message: { role: "assistant", content: "ok" } }],
      usage: {
        prompt_tokens: 3000,
        completion_tokens: 50,
        total_tokens: 3050,
        prompt_tokens_details: { cached_tokens: 2048 },
      },
    });
    await chatReply([{ role: "USER", content: "hello" }], emptyMem);
    expect(info).toHaveBeenCalledWith("[chat] prompt tokens", {
      cacheRead: 2048,
      cacheWrite: 0,
      uncached: 952,
      turnsSent: 1,
    });
  });
});

describe("chatReply (OpenAI model) — searching past conversations", () => {
  beforeEach(() => {
    vi.spyOn(console, "info").mockImplementation(() => {});
  });

  it("offers the search tool as a function", async () => {
    await chatReply([{ role: "USER", content: "hello" }], emptyMem);
    const { tools } = createMock.mock.calls[0][0];
    expect(
      tools.map((t: { function: { name: string } }) => t.function.name),
    ).toEqual(["search_past_conversations", "present_form"]);
    expect(tools[0].type).toBe("function");
    expect(tools[0].function.parameters.required).toEqual([
      "pattern",
      "expectation",
    ]);
  });

  it("runs the search the model asks for and sends the result back as a tool message", async () => {
    const conversation = await prisma.conversation.create({
      data: { title: "Meme coin regret" },
    });
    await prisma.conversationMessage.create({
      data: {
        conversationId: conversation.id,
        role: "USER",
        content: "I bought DOGE because of FOMO",
        createdAt: new Date("2026-07-01T12:00:00Z"),
      },
    });
    const request = searchRequest("call_1", '{"pattern":"fomo","expectation":"an earlier mention of fomo"}');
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
    expect(first).toHaveLength(2);
    expect(second).toHaveLength(4);
    expect(second[2]).toEqual(request.choices[0].message);
    expect(second[3]).toEqual({
      role: "tool",
      tool_call_id: "call_1",
      content:
        '1 message matches "fomo" (newest first):\n[2026-07-01, "Meme coin regret", user] I bought DOGE because of FOMO\nYou expected: an earlier mention of fomo\nCheck the lines above against that before you answer. If they do not show it, tell the user what you found instead.',
    });
  });

  it("returns unparseable arguments to the model as an error instead of failing the reply", async () => {
    createMock
      .mockResolvedValueOnce(searchRequest("call_1", '{"pattern": '))
      .mockResolvedValueOnce(finalReply("ok"));

    const reply = await chatReply(
      [{ role: "USER", content: "hello" }],
      emptyMem,
    );

    expect(reply).toBe("ok");
    expect(createMock.mock.calls[1][0].messages[3]).toEqual({
      role: "tool",
      tool_call_id: "call_1",
      content: "Error: `pattern` is required and must be a non-empty string.",
    });
  });

  it("allows three rounds of searching, then requires an answer", async () => {
    createMock
      .mockResolvedValueOnce(searchRequest("call_1", '{"pattern":"a","expectation":"anything"}'))
      .mockResolvedValueOnce(searchRequest("call_2", '{"pattern":"b","expectation":"anything"}'))
      .mockResolvedValueOnce(searchRequest("call_3", '{"pattern":"c","expectation":"anything"}'))
      .mockResolvedValueOnce(finalReply("Here is what I found."));

    const reply = await chatReply(
      [{ role: "USER", content: "hello" }],
      emptyMem,
    );

    expect(reply).toBe("Here is what I found.");
    const choices = createMock.mock.calls.map((c) => c[0].tool_choice);
    expect(choices).toEqual([undefined, undefined, undefined, "none"]);
  });

  it("gives up instead of looping if the model keeps asking for searches", async () => {
    createMock.mockResolvedValue(searchRequest("call_x", '{"pattern":"a","expectation":"anything"}'));

    await expect(
      chatReply([{ role: "USER", content: "hello" }], emptyMem),
    ).rejects.toThrow(/round limit/i);
    expect(createMock).toHaveBeenCalledTimes(4);
  });

  it("attaches the form the model presents to the reply text", async () => {
    createMock
      .mockResolvedValueOnce({
        choices: [
          {
            message: {
              role: "assistant",
              content: null,
              tool_calls: [
                {
                  id: "call_1",
                  type: "function",
                  function: {
                    name: "present_form",
                    arguments:
                      '{"component":"skill_card","props":{"name":"Wait a day","scenario":"Gap up","executionRule":"No adds"}}',
                  },
                },
              ],
            },
          },
        ],
      })
      .mockResolvedValueOnce(finalReply("Here it is as a card."));

    const reply = await chatReply([{ role: "USER", content: "ok" }], emptyMem);

    expect(reply).toBe(
      'Here it is as a card.\n\n```ui\n{"component":"skill_card","props":{"name":"Wait a day","scenario":"Gap up","executionRule":"No adds"}}\n```',
    );
  });
});
