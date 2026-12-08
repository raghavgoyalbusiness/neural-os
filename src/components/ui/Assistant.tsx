"use client";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown, CornerDownLeft, LoaderCircle, Mic, MicOff, SendHorizontal, ShieldCheck, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { COMPARTMENT_BY_SLUG, COMPARTMENTS, TYPE_LABEL, type CompartmentSlug, type ItemType } from "@/lib/compartments";
import type { AssistantReply, ChatTurn, Item, SaveProposal, SearchHit } from "@/lib/types";
import { api, useStore } from "@/store";

interface Message {
  id: number;
  role: "user" | "assistant";
  content: string;
  sources?: SearchHit[];
  proposal?: SaveProposal | null;
  proposalState?: "open" | "saved" | "dismissed";
  savedTo?: CompartmentSlug;
  error?: boolean;
}

const SUGGESTIONS = [
  "What was the startup idea I had about recycling?",
  "What did I discuss with my investor last month?",
  "What are my current goals?",
  "Remember that I met a founder from a recycling company.",
];

/** Tiny formatter for the assistant's replies: **bold**, bullets and line breaks. */
function Rich({ text }: { text: string }) {
  const bold = (s: string, key: string) =>
    s.split(/(\*\*[^*]+\*\*)/g).map((part, i) => (part.startsWith("**") && part.endsWith("**") ? <strong key={`${key}-${i}`} className="font-semibold text-white">{part.slice(2, -2)}</strong> : part));
  const lines = text.split("\n");
  return (
    <>
      {lines.map((line, i) =>
        /^\s*[•\-*]\s+/.test(line) ? (
          <span key={i} className="flex gap-2 pl-1">
            <span className="text-[#b3a2ff]">•</span>
            <span>{bold(line.replace(/^\s*[•\-*]\s+/, ""), String(i))}</span>
          </span>
        ) : line.trim() === "" ? (
          <span key={i} className="block h-2" />
        ) : (
          <span key={i} className="block">
            {bold(line, String(i))}
          </span>
        ),
      )}
    </>
  );
}

function Proposal({ message, onResolve }: { message: Message; onResolve: (state: "saved" | "dismissed", slug?: CompartmentSlug) => void }) {
  const p = message.proposal!;
  const [title, setTitle] = useState(p.title);
  const [type, setType] = useState<ItemType>(p.type);
  const [dest, setDest] = useState<CompartmentSlug>(p.suggested[0]);
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const touch = useStore((s) => s.touch);
  const options = all ? COMPARTMENTS.map((c) => c.slug) : p.suggested;

  if (message.proposalState === "saved" && message.savedTo) {
    const c = COMPARTMENT_BY_SLUG[message.savedTo];
    return (
      <p className="mt-2 flex items-center gap-2 rounded-xl border border-emerald-400/25 bg-emerald-400/[0.07] px-3 py-2 text-[12.5px] text-emerald-100">
        <Check size={14} /> Saved to <span style={{ color: c.color }}>{c.name}</span>.
      </p>
    );
  }
  if (message.proposalState === "dismissed") return <p className="mt-2 text-[12px] text-faint">Not saved.</p>;

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await api<{ item: Item }>("/api/items", { method: "POST", json: { type, compartment: dest, title, body: p.body, source: "assistant" } });
      touch();
      onResolve("saved", dest);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="mt-2.5 space-y-2.5 rounded-2xl border border-line bg-black/35 p-3" role="group" aria-label="Save proposal">
      <p className="hud">Nothing is saved until you approve</p>
      <label className="block">
        <span className="sr-only">Title</span>
        <input className="field !py-1.5 !text-[13px]" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />
      </label>
      {p.body && p.body !== title ? <p className="line-clamp-3 text-[12px] leading-snug text-dim">{p.body}</p> : null}
      <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Destination compartment">
        {options.map((slug) => {
          const c = COMPARTMENT_BY_SLUG[slug];
          const on = slug === dest;
          return (
            <button key={slug} role="radio" aria-checked={on} onClick={() => setDest(slug)} className="flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] transition-all" style={{ borderColor: on ? c.color : "rgba(150,160,255,0.16)", background: on ? `${c.color}26` : "transparent", color: on ? "#fff" : "#9aa0c8", boxShadow: on ? `0 0 14px -5px ${c.color}` : "none" }}>
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: c.color }} />
              {c.name}
            </button>
          );
        })}
        {!all ? (
          <button onClick={() => setAll(true)} className="flex items-center gap-1 rounded-full px-2 py-1 text-[11.5px] text-dim hover:text-ink">
            Other <ChevronDown size={11} />
          </button>
        ) : null}
      </div>
      <div className="flex items-center gap-2">
        <label className="flex items-center gap-1.5 text-[11.5px] text-dim">
          as
          <select className="field !w-auto !py-1 !pl-2 !text-[12px]" value={type} onChange={(e) => setType(e.target.value as ItemType)} aria-label="Item type">
            {(["memory", "note", "project", "person", "goal"] as ItemType[]).map((t) => (
              <option key={t} value={t}>
                {TYPE_LABEL[t].one}
              </option>
            ))}
          </select>
        </label>
        <span className="ml-auto flex gap-1.5">
          <button className="btn !px-3 !py-1.5 !text-[12px]" onClick={() => onResolve("dismissed")}>
            Don&apos;t save
          </button>
          <button className="btn btn-primary !px-3 !py-1.5 !text-[12px]" onClick={save} disabled={busy || !title.trim()}>
            {busy ? <LoaderCircle size={13} className="animate-spin" /> : <Check size={13} />} Save to {COMPARTMENT_BY_SLUG[dest].name}
          </button>
        </span>
      </div>
      {error ? <p role="alert" className="text-[12px] text-rose-300">{error}</p> : null}
    </div>
  );
}

type Recognition = { start(): void; stop(): void; abort(): void; lang: string; interimResults: boolean; continuous: boolean; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };

export function Assistant() {
  const open = useStore((s) => s.assistantOpen);
  const setOpen = useStore((s) => s.setAssistantOpen);
  const status = useStore((s) => s.boot?.status);
  const panelOpen = useStore((s) => Boolean(s.selected) || s.view !== "home");
  const notify = useStore((s) => s.notify);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceOk, setVoiceOk] = useState(false);
  const recognition = useRef<Recognition | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const nextId = useRef(1);

  useEffect(() => {
    const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
    setVoiceOk(Boolean(w.SpeechRecognition || w.webkitSpeechRecognition));
    return () => recognition.current?.abort();
  }, []);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy]);

  const send = async (text: string) => {
    const message = text.trim();
    if (!message || busy) return;
    setOpen(true);
    setInput("");
    const history: ChatTurn[] = messages.filter((m) => !m.error).map((m) => ({ role: m.role, content: m.content }));
    setMessages((m) => [...m, { id: nextId.current++, role: "user", content: message }]);
    setBusy(true);
    try {
      const reply = await api<AssistantReply>("/api/assistant", { method: "POST", json: { message, history } });
      setMessages((m) => [...m, { id: nextId.current++, role: "assistant", content: reply.reply, sources: reply.sources, proposal: reply.proposal, proposalState: reply.proposal ? "open" : undefined }]);
    } catch (err) {
      setMessages((m) => [...m, { id: nextId.current++, role: "assistant", content: `I couldn't answer that: ${(err as Error).message}`, error: true }]);
    } finally {
      setBusy(false);
    }
  };

  const toggleVoice = () => {
    if (listening) return recognition.current?.stop();
    const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) return;
    const rec = new Ctor();
    recognition.current = rec;
    rec.lang = navigator.language || "en-GB";
    rec.interimResults = true;
    rec.continuous = false;
    const base = input ? `${input.trim()} ` : "";
    rec.onresult = (e) => {
      let text = "";
      for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
      setInput(base + text);
    };
    rec.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") notify("Microphone access was blocked. Allow it in your browser to use voice input.", "error");
      else if (e.error !== "aborted" && e.error !== "no-speech") notify(`Voice input stopped: ${e.error}.`, "error");
    };
    rec.onend = () => {
      setListening(false);
      field.current?.focus();
    };
    try {
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  };

  const openSource = (h: SearchHit) => {
    const s = useStore.getState();
    s.select(h.compartment);
    s.setHighlight({ type: h.type, id: h.id });
    if (window.innerWidth < 1024) setOpen(false);
  };

  const engine = status?.ai.provider === "openai" ? `OpenAI · ${status.ai.chatModel}` : "On-device retrieval";

  return (
    <div
      className={`fixed bottom-4 z-[45] flex w-[min(560px,calc(100vw-2rem))] -translate-x-1/2 flex-col gap-2 transition-[left,width] duration-500 max-lg:left-1/2 ${
        panelOpen ? "lg:left-[calc((244px+100vw-min(600px,44vw))/2)] lg:w-[min(460px,calc(100vw-min(600px,44vw)-348px))] max-lg:hidden" : "lg:left-[calc(50%-20px)]"
      }`}
    >
      <AnimatePresence>
        {open ? (
          <motion.section
            key="chat"
            initial={{ opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 380, damping: 32 }}
            className="glass flex max-h-[min(62vh,620px)] min-h-[220px] flex-col overflow-hidden"
            aria-label="Neural Assistant conversation"
          >
            <header className="flex items-center gap-2.5 border-b border-line px-4 py-3">
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-gradient-to-br from-[#7b5cff] to-[#2f7bff]">
                <Sparkles size={14} />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="hud !text-[10.5px] !text-ink">Neural Assistant</h2>
                <p className="truncate text-[10.5px] text-faint">{engine}</p>
              </div>
              {messages.length ? (
                <button onClick={() => setMessages([])} className="rounded-lg px-2 py-1 text-[11px] text-dim hover:bg-white/10 hover:text-ink">
                  Clear
                </button>
              ) : null}
              <button onClick={() => setOpen(false)} className="rounded-lg p-1.5 text-dim hover:bg-white/10 hover:text-ink" aria-label="Close assistant">
                <X size={15} />
              </button>
            </header>
            <div ref={scroller} className="scroll-thin flex-1 space-y-3 overflow-y-auto px-4 py-3" aria-live="polite">
              {messages.length === 0 ? (
                <div>
                  <p className="text-[13px] leading-relaxed text-dim">Ask about anything in your brain, or tell me to remember something and I&apos;ll ask where it belongs. This conversation is not stored.</p>
                  <div className="mt-3 flex flex-col gap-1.5">
                    {SUGGESTIONS.map((s, i) => (
                      <motion.button key={s} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.05 * i }} onClick={() => send(s)} className="rounded-xl border border-line bg-white/[0.03] px-3 py-2 text-left text-[12.5px] text-[#c9cdea] hover:border-accent/60 hover:bg-white/[0.07]">
                        {s}
                      </motion.button>
                    ))}
                  </div>
                </div>
              ) : null}
              {messages.map((m) => (
                <motion.div key={m.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className={m.role === "user" ? "flex justify-end" : ""}>
                  {m.role === "user" ? (
                    <p className="max-w-[86%] rounded-2xl rounded-br-md bg-gradient-to-br from-[#6d53e8] to-[#4668e6] px-3.5 py-2 text-[13.5px] leading-relaxed [overflow-wrap:anywhere]">{m.content}</p>
                  ) : (
                    <div className="max-w-[94%]">
                      <div className={`rounded-2xl rounded-bl-md border px-3.5 py-2.5 text-[13.5px] leading-relaxed [overflow-wrap:anywhere] ${m.error ? "border-rose-400/30 bg-rose-500/[0.08] text-rose-100" : "border-line bg-white/[0.045] text-[#dfe2f8]"}`}>
                        <Rich text={m.content} />
                      </div>
                      {m.proposal ? (
                        <Proposal
                          message={m}
                          onResolve={(state, slug) => setMessages((list) => list.map((x) => (x.id === m.id ? { ...x, proposalState: state, savedTo: slug } : x)))}
                        />
                      ) : null}
                      {m.sources?.length ? (
                        <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Sources">
                          {m.sources.slice(0, 6).map((h) => {
                            const c = COMPARTMENT_BY_SLUG[h.compartment];
                            return (
                              <button key={`${h.type}:${h.id}`} onClick={() => openSource(h)} className="flex max-w-full items-center gap-1.5 rounded-full border border-line bg-black/30 px-2.5 py-1 text-[11px] text-dim hover:border-white/30 hover:text-ink" title={`Open in ${c.name}`}>
                                <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: c.color, boxShadow: `0 0 6px ${c.color}` }} />
                                <span className="truncate">{h.title}</span>
                              </button>
                            );
                          })}
                        </div>
                      ) : null}
                    </div>
                  )}
                </motion.div>
              ))}
              {busy ? (
                <div className="flex items-center gap-2 text-[12.5px] text-dim">
                  <span className="flex gap-1">
                    {[0, 1, 2].map((i) => (
                      <motion.span key={i} className="h-1.5 w-1.5 rounded-full bg-[#b3a2ff]" animate={{ opacity: [0.25, 1, 0.25], y: [0, -3, 0] }} transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15 }} />
                    ))}
                  </span>
                  Searching your brain…
                </div>
              ) : null}
            </div>
            <p className="flex items-center gap-1.5 border-t border-line px-4 py-2 text-[10.5px] text-faint">
              <ShieldCheck size={11} className="shrink-0 text-fuchsia-300" /> The Private Zone is never searched or sent here.
            </p>
          </motion.section>
        ) : null}
      </AnimatePresence>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send(input);
        }}
        className="glass flex items-end gap-1.5 !rounded-[20px] p-1.5 pl-3"
        aria-label="Ask the Neural Assistant"
      >
        <Sparkles size={16} className="mb-2.5 shrink-0 text-[#b3a2ff]" />
        <label className="min-w-0 flex-1">
          <span className="sr-only">Message</span>
          <textarea
            ref={field}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onFocus={() => messages.length > 0 && setOpen(true)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send(input);
              }
              if (e.key === "Escape") setOpen(false);
            }}
            placeholder={listening ? "Listening…" : "Ask your brain, or say “remember that…”"}
            className="block max-h-28 w-full resize-none bg-transparent px-1.5 py-2 text-[14px] leading-snug text-ink outline-none placeholder:text-faint [field-sizing:content]"
          />
        </label>
        <button
          type="button"
          onClick={toggleVoice}
          disabled={!voiceOk}
          title={voiceOk ? (listening ? "Stop listening" : "Speak") : "Voice input is not supported in this browser"}
          aria-label={listening ? "Stop voice input" : "Start voice input"}
          aria-pressed={listening}
          className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl transition-colors disabled:opacity-35 ${listening ? "bg-rose-500/25 text-rose-200 shadow-[0_0_18px_-4px_#f43f5e]" : "text-dim hover:bg-white/10 hover:text-ink"}`}
        >
          {voiceOk ? <Mic size={16} className={listening ? "animate-pulse" : ""} /> : <MicOff size={16} />}
        </button>
        <button type="submit" disabled={!input.trim() || busy} aria-label="Send" className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#7b5cff] to-[#4f7dff] text-white shadow-[0_6px_20px_-8px_#7b5cff] transition-opacity disabled:opacity-40">
          {busy ? <LoaderCircle size={16} className="animate-spin" /> : input.includes("\n") ? <CornerDownLeft size={16} /> : <SendHorizontal size={16} />}
        </button>
      </form>
    </div>
  );
}
