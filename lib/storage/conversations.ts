import { prisma } from "./prisma";
import type { ConversationInputT, MessageInputT } from "@/lib/types";
import { deleteLinksFor } from "./knowledgeLinks";

const include = { tags: true } as const;

function tagConnect(tags?: string[]) {
  return (tags ?? []).map((name) => ({ where: { name }, create: { name } }));
}

/** Deterministic, offline-safe title from the first user message (AD-12). */
function deriveTitle(content: string): string {
  const t = content.trim().replace(/\s+/g, " ");
  return t.length > 60 ? `${t.slice(0, 57)}…` : t;
}

export function createConversation(input: ConversationInputT = {}) {
  const { tags, ...rest } = input;
  return prisma.conversation.create({
    data: { ...rest, tags: { connectOrCreate: tagConnect(tags) } },
    include,
  });
}

export function getConversation(id: string) {
  return prisma.conversation.findUnique({ where: { id }, include });
}

/** Conversations most-recently-active first (AD-12 / FR-3).
 * `id` is a deterministic tie-break: cuids sort in creation order, so two
 * conversations whose `updatedAt` lands in the same millisecond still order
 * stably (most-recently-created first) instead of flaking. */
export function listConversations() {
  return prisma.conversation.findMany({
    include,
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
  });
}

export function updateConversation(id: string, data: Record<string, unknown>) {
  return prisma.conversation.update({ where: { id }, data, include });
}

/** Cascade-deletes the conversation's messages; never touches knowledge objects (AD-8). */
export async function deleteConversation(id: string) {
  await deleteLinksFor("CONVERSATION", id);
  return prisma.conversation.delete({ where: { id } });
}

export async function appendMessage(
  conversationId: string,
  input: MessageInputT,
) {
  const message = await prisma.conversationMessage.create({
    data: { conversationId, role: input.role, content: input.content },
  });
  // Bump recency; derive the title from the first USER message when unset (AD-12).
  const convo = await prisma.conversation.findUnique({
    where: { id: conversationId },
  });
  const data: Record<string, unknown> = { updatedAt: new Date() };
  if (convo && !convo.title && input.role === "USER") {
    data.title = deriveTitle(input.content);
  }
  await prisma.conversation.update({ where: { id: conversationId }, data });
  return message;
}

export function listMessages(conversationId: string) {
  return prisma.conversationMessage.findMany({
    where: { conversationId },
    orderBy: { createdAt: "asc" },
  });
}

export interface MessageMatch {
  id: string;
  conversationId: string;
  conversationTitle: string | null;
  role: string;
  createdAt: Date;
  /** The text around the first match, not the whole message. */
  snippet: string;
}

/** Characters kept on each side of a match. */
const SNIPPET_CONTEXT = 120;

function compilePattern(pattern: string): RegExp {
  try {
    return new RegExp(pattern, "i");
  } catch {
    // Not a valid regular expression — search for it as literal text.
    return new RegExp(pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
  }
}

function snippetAround(content: string, index: number, length: number) {
  const start = Math.max(0, index - SNIPPET_CONTEXT);
  const end = Math.min(content.length, index + length + SNIPPET_CONTEXT);
  const text = content.slice(start, end).replace(/\s+/g, " ").trim();
  return `${start > 0 ? "…" : ""}${text}${end < content.length ? "…" : ""}`;
}

/**
 * Grep over every stored chat message (all conversations), newest first.
 * `pattern` is a case-insensitive regular expression; an invalid one is
 * matched as literal text. Returns at most `limit` matches plus the full
 * count, so a caller can tell the pattern was too broad.
 *
 * Scans in memory: fine for one person's conversations in SQLite, and it
 * keeps real regex semantics that SQL LIKE cannot give.
 */
export async function searchMessages(
  pattern: string,
  opts: { limit?: number; excludeIds?: string[] } = {},
): Promise<{ total: number; matches: MessageMatch[] }> {
  const limit = opts.limit ?? 8;
  const regex = compilePattern(pattern);
  const rows = await prisma.conversationMessage.findMany({
    where: {
      role: { in: ["USER", "ASSISTANT"] },
      id: { notIn: opts.excludeIds ?? [] },
    },
    include: { conversation: { select: { title: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  const matches: MessageMatch[] = [];
  let total = 0;
  for (const row of rows) {
    const hit = regex.exec(row.content);
    if (!hit) continue;
    total++;
    if (matches.length >= limit) continue;
    matches.push({
      id: row.id,
      conversationId: row.conversationId,
      conversationTitle: row.conversation.title,
      role: row.role,
      createdAt: row.createdAt,
      snippet: snippetAround(row.content, hit.index, hit[0].length),
    });
  }
  return { total, matches };
}
