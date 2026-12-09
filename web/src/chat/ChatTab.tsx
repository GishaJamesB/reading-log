import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { api } from "../api.ts";
import { markdown } from "./markdown.ts";
import type { ToolCall } from "../../../src/shared/types.ts";

type Message =
  | { kind: "me"; text: string }
  | { kind: "bot"; text: string; toolCalls: ToolCall[] }
  | { kind: "error"; text: string };

const examples = [
  "What books did I read in 2026?",
  "Find excerpts about മഴ (rain)",
  "Which authors have I read?",
];

export function ChatTab({ active }: { active: boolean }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => { if (active) input.current?.focus(); }, [active]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end", behavior: "smooth" }); }, [messages, busy]);

  async function ask(text: string) {
    setMessages((m) => [...m, { kind: "me", text }]);
    setBusy(true);
    try {
      const r = await api.chat(conversationId, text);
      setConversationId(r.conversationId);
      setMessages((m) => [...m, { kind: "bot", text: r.reply, toolCalls: r.toolCalls }]);
    } catch (err) {
      setMessages((m) => [...m, { kind: "error", text: `Something went wrong: ${(err as Error).message}` }]);
    } finally {
      setBusy(false);
      input.current?.focus();
    }
  }

  function submit(e?: FormEvent) {
    e?.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;
    setDraft("");
    void ask(text);
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); }
  }

  return (
    <div className="chat">
      <div className="chat-bar">
        <button type="button" className="link" onClick={() => { setMessages([]); setConversationId(null); }}>
          New chat
        </button>
      </div>
      <main className="chat-scroll">
        <div className="log">
          {messages.length === 0 && (
            <div className="empty">
              <p>Ask anything about the books you've read and the excerpts you saved.</p>
              {examples.map((q) => <button key={q} type="button" className="chip" onClick={() => ask(q)}>{q}</button>)}
            </div>
          )}
          {messages.map((m, i) => m.kind === "me"
            ? <div key={i} className="msg me">{m.text}</div>
            : m.kind === "error"
              ? <div key={i} className="msg error">{m.text}</div>
              : (
                <div key={i}>
                  {m.toolCalls.length > 0 && (
                    <details className="tools">
                      <summary>Looked up {m.toolCalls.length} time{m.toolCalls.length > 1 ? "s" : ""}</summary>
                      {m.toolCalls.map((c, j) => (
                        <code key={j}>{c.name} {JSON.stringify(c.input)}{c.isError ? "  ⚠ error" : ""}</code>
                      ))}
                    </details>
                  )}
                  <div className="msg bot" dangerouslySetInnerHTML={{ __html: markdown(m.text) }} />
                </div>
              ))}
          {busy && <div className="msg thinking">Looking through your books…</div>}
          <div ref={end} />
        </div>
      </main>
      <form className="ask" onSubmit={submit}>
        <div className="box">
          <textarea
            ref={input} rows={1} value={draft} placeholder="Ask about your books… (Enter to send)"
            onChange={(e) => {
              setDraft(e.target.value);
              e.target.style.height = "";
              e.target.style.height = `${e.target.scrollHeight}px`;
            }}
            onKeyDown={onKeyDown}
          />
          <button className="primary" disabled={busy}>Send</button>
        </div>
      </form>
    </div>
  );
}
