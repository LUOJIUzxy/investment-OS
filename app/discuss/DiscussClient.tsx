"use client";

import { useCallback, useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import { getJSON, postJSON, deleteJSON } from "@/lib/client";
import DistillPanel from "./DistillPanel";

interface Conversation {
  id: string;
  title: string | null;
  updatedAt: string;
}
interface Message {
  id: string;
  role: "USER" | "ASSISTANT" | "SYSTEM";
  content: string;
  createdAt: string;
}

/** Turn a chat API error code into a clear, actionable message for the user. */
function chatErrorMessage(code: string): string {
  switch (code) {
    case "api_key_required":
      return "Chat needs an Anthropic API key. Add ANTHROPIC_API_KEY to .env and restart the dev server.";
    case "chat_failed":
      return "The coach couldn't respond. Check your Anthropic credit balance, and restart the dev server if you recently changed your API key.";
    default:
      return code || "Send failed.";
  }
}

export default function DiscussClient({
  chatEnabled,
}: {
  chatEnabled: boolean;
}) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const loadConversations = useCallback(async () => {
    try {
      setConversations(await getJSON<Conversation[]>("/api/conversations"));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load conversations");
    }
  }, []);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  const openConversation = useCallback(async (id: string) => {
    setActiveId(id);
    setError("");
    try {
      setMessages(
        await getJSON<Message[]>(`/api/conversations/${id}/messages`),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load messages");
    }
  }, []);

  async function newConversation() {
    try {
      const c = await postJSON<Conversation>("/api/conversations", {});
      await loadConversations();
      setActiveId(c.id);
      setMessages([]);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Failed to create conversation",
      );
    }
  }

  async function removeConversation(id: string) {
    try {
      await deleteJSON(`/api/conversations/${id}`);
      if (activeId === id) {
        setActiveId(null);
        setMessages([]);
      }
      await loadConversations();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Failed to delete conversation",
      );
    }
  }

  async function send() {
    const content = input.trim();
    if (!chatEnabled || !content || !activeId || sending) return;
    setInput("");
    setSending(true);
    setError("");
    setMessages((m) => [
      ...m,
      { id: `tmp-${m.length}`, role: "USER", content, createdAt: "" },
    ]);
    try {
      const assistant = await postJSON<Message>(
        `/api/conversations/${activeId}/messages`,
        { content },
      );
      setMessages((m) => [...m, assistant]);
      loadConversations(); // the first message may have set the title
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Send failed";
      setError(chatErrorMessage(msg));
    } finally {
      setSending(false);
    }
  }

  return (
    <main style={{ display: "flex", height: "calc(100vh - 60px)" }}>
      {/* Sidebar */}
      <aside
        style={{
          width: 260,
          borderRight: "1px solid var(--panel)",
          padding: "1rem",
          overflowY: "auto",
        }}
      >
        <button
          onClick={newConversation}
          style={{
            width: "100%",
            padding: "0.5rem",
            background: "var(--accent)",
            color: "#fff",
            border: "none",
            borderRadius: 6,
            cursor: "pointer",
          }}
        >
          + New conversation
        </button>
        {conversations.length === 0 ? (
          <p
            style={{
              color: "var(--muted)",
              marginTop: "1rem",
              fontSize: "0.85rem",
            }}
          >
            Start your first conversation.
          </p>
        ) : (
          <ul style={{ listStyle: "none", padding: 0, marginTop: "1rem" }}>
            {conversations.map((c) => (
              <li
                key={c.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  padding: "0.4rem 0.5rem",
                  borderRadius: 6,
                  background:
                    c.id === activeId ? "var(--panel)" : "transparent",
                }}
              >
                <button
                  onClick={() => openConversation(c.id)}
                  style={{
                    flex: 1,
                    textAlign: "left",
                    background: "none",
                    border: "none",
                    color: "var(--text)",
                    cursor: "pointer",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {c.title || "Untitled conversation"}
                </button>
                <button
                  aria-label="Delete conversation"
                  onClick={() => removeConversation(c.id)}
                  style={{
                    background: "none",
                    border: "none",
                    color: "var(--muted)",
                    cursor: "pointer",
                  }}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </aside>

      {/* Main panel */}
      <section
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          padding: "1rem",
        }}
      >
        <h1 style={{ fontSize: "1.25rem", fontWeight: 700 }}>
          Discuss with Agent
        </h1>
        {!chatEnabled && (
          <div
            role="status"
            style={{
              margin: "0.5rem 0",
              padding: "0.6rem 0.8rem",
              borderRadius: 6,
              border: "1px solid var(--yellow)",
              color: "var(--yellow)",
              fontSize: "0.85rem",
            }}
          >
            Set <code>ANTHROPIC_API_KEY</code> to chat with the coach. You can
            still browse past conversations.
          </div>
        )}
        {error && (
          <p role="alert" style={{ color: "var(--red)", fontSize: "0.85rem" }}>
            {error}
          </p>
        )}

        <div style={{ flex: 1, overflowY: "auto", margin: "0.5rem 0" }}>
          {activeId === null ? (
            <p style={{ color: "var(--muted)" }}>
              Select or start a conversation to begin.
            </p>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                style={{
                  margin: "0.5rem 0",
                  padding: "0.6rem 0.8rem",
                  borderRadius: 8,
                  background:
                    m.role === "USER" ? "var(--panel)" : "transparent",
                  border:
                    m.role === "ASSISTANT" ? "1px solid var(--panel)" : "none",
                }}
              >
                <div style={{ fontSize: "0.7rem", color: "var(--muted)" }}>
                  {m.role === "USER" ? "You" : "Coach"}
                </div>
                <ReactMarkdown>{m.content}</ReactMarkdown>
              </div>
            ))
          )}
        </div>

        {activeId !== null && <DistillPanel conversationId={activeId} />}

        <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
          <textarea
            aria-label="Message"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={!chatEnabled || activeId === null}
            placeholder={
              chatEnabled
                ? "Share an investment reflection, mistake, or idea…"
                : "Chat disabled — set ANTHROPIC_API_KEY"
            }
            rows={2}
            style={{
              flex: 1,
              resize: "vertical",
              padding: "0.5rem",
              background: "var(--bg)",
              color: "var(--text)",
              border: "1px solid var(--panel)",
              borderRadius: 6,
            }}
          />
          <button
            onClick={send}
            disabled={
              !chatEnabled || activeId === null || sending || !input.trim()
            }
            style={{
              padding: "0 1rem",
              background:
                !chatEnabled || activeId === null
                  ? "var(--panel)"
                  : "var(--accent)",
              color: "#fff",
              border: "none",
              borderRadius: 6,
              cursor: "pointer",
            }}
          >
            {sending ? "…" : "Send"}
          </button>
        </div>
      </section>
    </main>
  );
}
