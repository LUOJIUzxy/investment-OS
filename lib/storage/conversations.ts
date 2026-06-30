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
