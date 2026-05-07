import { useCallback, useEffect, useRef, useState } from "react";

const API_URL = "/api/claude";
const LS_COLLAPSE = "me-chat-collapsed";

type Role = "user" | "assistant";

export function ClaudeChat() {
  const system =
    "You are a concise assistant for genomics and the Mutation Explorer: a chart of variants along a chromosome region with filters (type, frequency, disease-linked). Explain concepts clearly; do not invent specific patient or lab data. If the user pastes variant details, reason about them generally.";

  const [collapsed, setCollapsed] = useState(() =>
    typeof localStorage !== "undefined" &&
    localStorage.getItem(LS_COLLAPSE) === "1",
  );
  const historyRef = useRef<{ role: Role; content: string }[]>([]);
  const [messages, setMessages] = useState<{ role: Role; content: string }[]>(
    [],
  );
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [statusTone, setStatusTone] = useState<"busy" | "err" | "">("");
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(LS_COLLAPSE, collapsed ? "1" : "0");
    }
  }, [collapsed]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages]);

  const appendAssistant = useCallback((content: string) => {
    historyRef.current.push({ role: "assistant", content });
    setMessages((m) => [...m, { role: "assistant", content }]);
  }, []);

  const sendMessage = useCallback(async () => {
    const text = input.trim();
    if (!text || busy) {
      return;
    }
    setInput("");
    setStatusTone("");
    historyRef.current.push({ role: "user", content: text });
    setMessages((m) => [...m, { role: "user", content: text }]);
    setBusy(true);
    setStatusTone("busy");
    setStatus("Thinking…");

    try {
      const res = await fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          system,
          messages: historyRef.current,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        text?: string;
      };
      if (!res.ok) {
        historyRef.current.pop();
        setMessages((m) => m.slice(0, -1));
        setStatusTone("err");
        setStatus(
          data?.error ||
            `Request failed (${res.status}). Check the server key and network.`,
        );
        return;
      }
      const reply = typeof data.text === "string" ? data.text : "";
      if (!reply) {
        historyRef.current.pop();
        setMessages((m) => m.slice(0, -1));
        setStatusTone("err");
        setStatus("Empty response from the model.");
        return;
      }
      appendAssistant(reply);
      setStatus("");
      setStatusTone("");
    } catch (e) {
      historyRef.current.pop();
      setMessages((m) => m.slice(0, -1));
      setStatusTone("err");
      setStatus(
        e instanceof Error
          ? e.message
          : "Network error. Is the dev server running?",
      );
    } finally {
      setBusy(false);
    }
  }, [appendAssistant, busy, input, system]);

  return (
    <aside
      className={`relative flex bg-me-panel transition-[flex-basis,min-width] duration-[220ms] max-[900px]:max-h-[min(420px,52vh)] max-[900px]:min-h-0 max-[900px]:flex-1 max-[900px]:border-t max-[900px]:border-me-border min-[901px]:sticky min-[901px]:top-0 min-[901px]:h-screen ${collapsed ? "max-[900px]:basis-11 max-[900px]:min-w-11 min-[901px]:basis-11 min-[901px]:min-w-11" : "max-[900px]:basis-auto min-[901px]:min-w-[min(380px,100vw)] min-[901px]:max-w-[min(380px,100vw)] min-[901px]:shrink-0 min-[901px]:grow-0 min-[901px]:basis-[min(380px,100vw)] max-[900px]:border-t max-[900px]:border-me-border min-[901px]:border-l min-[901px]:border-me-border"}`}
      aria-label="Agent chat"
    >
      <button
        type="button"
        title="Open chat"
        aria-label="Open agent chat"
        className={`absolute inset-0 z-[2] border-none bg-gradient-to-b from-[#131820] to-me-panel font-[inherit] text-[0.8rem] font-semibold uppercase tracking-[0.12em] text-me-muted hover:bg-[#141a24] hover:text-me-fg ${collapsed ? "flex cursor-pointer items-center justify-center" : "hidden"}`}
        style={{ writingMode: "vertical-rl", textOrientation: "mixed" }}
        onClick={() => setCollapsed(false)}
      >
        Chat
      </button>

      <div
        className={`flex min-h-0 min-w-0 flex-1 flex-col max-[900px]:h-[min(420px,52vh)] min-[901px]:h-screen ${collapsed ? "pointer-events-none invisible" : ""}`}
      >
        <div className="flex shrink-0 items-center gap-2 border-b border-me-border px-[0.85rem] py-3">
          <span className="flex-1 text-[0.95rem] font-semibold tracking-tight">
            Agent
          </span>
          <button
            type="button"
            className="rounded-md border border-me-border bg-me-bg px-[0.45rem] py-1 font-[inherit] text-[0.85rem] leading-none text-me-muted hover:border-me-muted hover:text-me-fg"
            aria-expanded={!collapsed}
            title={collapsed ? "Expand panel" : "Collapse panel"}
            onClick={() => setCollapsed((c) => !c)}
          >
            {collapsed ? "▶" : "◀"}
          </button>
        </div>

        <div
          className={`min-h-[1.25rem] shrink-0 px-[0.85rem] py-0.5 text-[0.78rem] ${statusTone === "busy" ? "text-me-accent" : statusTone === "err" ? "text-[#e8786e]" : "text-me-muted"}`}
        >
          {status}
        </div>

        <div
          ref={scrollRef}
          className="min-h-0 flex-1 overflow-y-auto px-[0.85rem] py-[0.65rem]"
        >
          <div className="flex flex-col gap-[0.65rem]">
            {messages.map((msg, i) => (
              <div
                key={`${msg.role}-${i}-${msg.content.slice(0, 24)}`}
                className={`max-w-full rounded-lg px-[0.7rem] py-[0.55rem] text-[0.88rem] leading-snug break-words ${
                  msg.role === "user"
                    ? "ml-6 self-end border border-me-accent/35 bg-me-accent/20 text-me-fg"
                    : "mr-2 self-start border border-me-border bg-me-bg text-me-muted [&_.me-chat-text]:text-me-fg"
                }`}
              >
                <div className="me-chat-text whitespace-pre-wrap">
                  {msg.content}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="shrink-0 border-t border-me-border bg-gradient-to-b from-transparent to-[rgba(8,10,13,0.85)] px-[0.85rem] pb-[0.85rem] pt-[0.65rem]">
          <textarea
            className="mb-[0.45rem] min-h-[3.2rem] max-h-48 w-full resize-y rounded-lg border border-me-border bg-me-bg px-2 py-2 font-[inherit] text-[0.88rem] leading-snug text-me-fg focus:border-me-accent focus:shadow-[0_0_0_1px_var(--color-primary)] focus:outline-none disabled:opacity-55"
            rows={3}
            placeholder="Message agent…"
            aria-label="Message"
            value={input}
            disabled={busy}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(ev) => {
              if (ev.key === "Enter" && (ev.metaKey || ev.ctrlKey)) {
                ev.preventDefault();
                void sendMessage();
              }
            }}
          />
          <div className="flex justify-end">
            <button
              type="button"
              disabled={busy}
              className="rounded-md border border-me-accent bg-me-accent/20 px-[0.9rem] py-[0.45rem] font-[inherit] text-[0.85rem] font-medium text-me-fg hover:bg-me-accent/30 disabled:cursor-not-allowed disabled:opacity-45"
              onClick={() => void sendMessage()}
            >
              Send
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
