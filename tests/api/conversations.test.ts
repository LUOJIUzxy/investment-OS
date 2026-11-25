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

    const del = await byIdDELETE(
      new Request("http://localhost/x", { method: "DELETE" }),
      params(created.id),
    );
    expect(del.status).toBe(200);
    const after = await byIdGET(
      new Request("http://localhost/x"),
      params(created.id),
    );
    expect(after.status).toBe(404);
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
});
