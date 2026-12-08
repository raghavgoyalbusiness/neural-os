"use client";
import { AnimatePresence, motion } from "framer-motion";
import { Check, CircleAlert, EyeOff, KeyRound, LoaderCircle, Lock, LockOpen, Pencil, Plus, Search, ShieldCheck, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AuditCheck } from "@/lib/bootstrap";
import type { SystemStatus } from "@/lib/types";
import { createVault, decryptEntry, deriveUnlock, encryptEntry, KDF_ITERATIONS, passphraseProblem, unwrapDataKey, type PrivateEntryPlain } from "@/lib/vault/crypto";
import type { CipherEntry, VaultStatus } from "@/lib/vault/server";
import { api, useStore } from "@/store";
import { fmtDate } from "./icons";

interface Entry extends PrivateEntryPlain {
  id: string;
  createdAt: string;
  updatedAt: string;
}

const IDLE_LOCK_MS = 5 * 60 * 1000;

/**
 * The decrypted data key lives here, in this module's memory, and nowhere
 * else: not in React state, not in storage. Locking or reloading drops it.
 */
let dataKey: CryptoKey | null = null;

function PrivacyBadge() {
  return (
    <div className="rounded-2xl border border-fuchsia-400/30 bg-fuchsia-500/[0.07] p-3.5" role="note" aria-label="Privacy status">
      <p className="flex items-center gap-2 text-[12.5px] font-medium text-fuchsia-100">
        <ShieldCheck size={15} /> Private. Excluded from AI, search and recommendations.
      </p>
      <ul className="mt-2 space-y-1 text-[11.5px] leading-snug text-[#cdb8e6]">
        <li>Encrypted in this browser with AES-256-GCM before anything is sent. The server stores ciphertext only.</li>
        <li>Never embedded, never added to the search index, never sent to the assistant or any AI model.</li>
        <li>Stored in a separate database schema that the search and assistant code has no permission to read.</li>
      </ul>
    </div>
  );
}

function Audit() {
  const [result, setResult] = useState<{ checks: AuditCheck[]; status: SystemStatus; ranAt: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      setResult(await api("/api/privacy-audit"));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="rounded-2xl border border-line bg-white/[0.03] p-3.5" aria-label="Privacy check">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-[13px] font-medium">Live privacy check</h2>
          <p className="text-[11.5px] leading-snug text-dim">Runs against the real database now: it tries what must be impossible and reports what the database answered.</p>
        </div>
        <button className="btn" onClick={run} disabled={busy}>
          {busy ? <LoaderCircle size={14} className="animate-spin" /> : <ShieldCheck size={14} />} Run check
        </button>
      </div>
      {error ? <p role="alert" className="mt-2 text-[12px] text-rose-300">{error}</p> : null}
      {result ? (
        <ul className="mt-3 space-y-1.5">
          {result.checks.map((c, i) => (
            <motion.li key={c.id} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.06 }} className="flex gap-2 text-[12px] leading-snug">
              {c.pass ? <Check size={14} className="mt-0.5 shrink-0 text-emerald-400" /> : <CircleAlert size={14} className="mt-0.5 shrink-0 text-rose-400" />}
              <span>
                <span className={c.pass ? "text-ink" : "text-rose-200"}>{c.label}.</span> <span className="text-dim">{c.detail}</span>
              </span>
            </motion.li>
          ))}
          <li className="border-t border-line pt-2 text-[11.5px] leading-snug text-dim">
            {result.status.ai.provider === "openai"
              ? `General items are embedded and answered by OpenAI (${result.status.ai.embeddingModel}, ${result.status.ai.chatModel}); their text is sent to OpenAI. Private Zone entries are not.`
              : "General items are searched by an on-device engine; nothing is sent to an AI provider. Private Zone entries are not searched at all."}
          </li>
        </ul>
      ) : null}
    </section>
  );
}

function Wipe({ onWiped, locked }: { onWiped: () => void; locked: boolean }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const notify = useStore((s) => s.notify);
  const wipe = async () => {
    setBusy(true);
    try {
      const res = await api<{ entries: number }>("/api/private/wipe", { method: "POST", json: { confirm: text } });
      notify(`Private Zone erased: ${res.entries} ${res.entries === 1 ? "entry" : "entries"} and the encryption key were deleted.`);
      onWiped();
    } catch (err) {
      notify((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="rounded-2xl border border-rose-400/25 bg-rose-500/[0.05] p-3.5" aria-label="Permanently delete">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-[13px] font-medium text-rose-100">{locked ? "Forgot the passphrase?" : "Permanently delete everything"}</h2>
          <p className="text-[11.5px] leading-snug text-dim">
            {locked ? "It cannot be recovered or reset. You can only erase the Private Zone and start again." : "Erases every entry and the encryption key. This cannot be undone, and no copy can be decrypted afterwards."}
          </p>
        </div>
        {!open ? (
          <button className="btn btn-danger" onClick={() => setOpen(true)}>
            <Trash2 size={14} /> Erase
          </button>
        ) : null}
      </div>
      {open ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label className="min-w-[180px] flex-1">
            <span className="sr-only">Type DELETE to confirm</span>
            <input className="field" value={text} onChange={(e) => setText(e.target.value)} placeholder="Type DELETE to confirm" autoFocus autoComplete="off" />
          </label>
          <button className="btn" onClick={() => { setOpen(false); setText(""); }}>
            Cancel
          </button>
          <button className="btn btn-danger" disabled={text !== "DELETE" || busy} onClick={wipe}>
            {busy ? <LoaderCircle size={14} className="animate-spin" /> : <Trash2 size={14} />} Erase permanently
          </button>
        </div>
      ) : null}
    </section>
  );
}

function EntryForm({ initial, onSave, onCancel }: { initial?: Entry; onSave: (e: PrivateEntryPlain) => Promise<void>; onCancel: () => void }) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [body, setBody] = useState(initial?.body ?? "");
  const [tags, setTags] = useState((initial?.tags ?? []).join(", "));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!title.trim() && !body.trim()) return setError("Write something first.");
        setBusy(true);
        setError(null);
        try {
          await onSave({ title: title.trim() || "Untitled", body: body.trim(), tags: tags.split(",").map((t) => t.trim()).filter(Boolean) });
        } catch (err) {
          setError((err as Error).message);
          setBusy(false);
        }
      }}
      className="space-y-2.5 rounded-2xl border border-fuchsia-400/25 bg-black/40 p-3.5"
      aria-label={initial ? "Edit private entry" : "New private entry"}
    >
      <label className="block">
        <span className="hud mb-1 block">Title</span>
        <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus autoComplete="off" maxLength={200} />
      </label>
      <label className="block">
        <span className="hud mb-1 block">Entry</span>
        <textarea className="field min-h-[110px] resize-y leading-relaxed" value={body} onChange={(e) => setBody(e.target.value)} autoComplete="off" />
      </label>
      <label className="block">
        <span className="hud mb-1 block">Tags</span>
        <input className="field" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="comma, separated" autoComplete="off" />
      </label>
      {error ? <p role="alert" className="text-[12.5px] text-rose-300">{error}</p> : null}
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[11px] text-faint">
          <Lock size={11} /> Encrypted here before saving
        </p>
        <span className="flex gap-2">
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? <LoaderCircle size={14} className="animate-spin" /> : <Check size={14} />} {initial ? "Save" : "Encrypt & save"}
          </button>
        </span>
      </div>
    </form>
  );
}

export function PrivateZone() {
  const [phase, setPhase] = useState<"loading" | "setup" | "locked" | "unlocked">("loading");
  const [status, setStatus] = useState<VaultStatus | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [pass, setPass] = useState("");
  const [pass2, setPass2] = useState("");
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [remaining, setRemaining] = useState(IDLE_LOCK_MS);
  const lastActive = useRef(0);
  const setVaultUnlocked = useStore((s) => s.setVaultUnlocked);
  const notify = useStore((s) => s.notify);
  const loadBoot = useStore((s) => s.loadBoot);

  const refreshStatus = useCallback(async () => {
    const s = await api<VaultStatus>("/api/private/status");
    setStatus(s);
    return s;
  }, []);

  const lock = useCallback(
    async (reason?: string) => {
      dataKey = null;
      setEntries([]);
      setAdding(false);
      setEditing(null);
      setQuery("");
      setVaultUnlocked(false);
      setPhase((p) => (p === "unlocked" ? "locked" : p));
      if (reason) setError(reason);
      await api("/api/private/lock", { method: "POST" }).catch(() => {});
    },
    [setVaultUnlocked],
  );

  useEffect(() => {
    dataKey = null;
    api<VaultStatus>("/api/private/status")
      .then((s) => {
        setStatus(s);
        setPhase(s.configured ? "locked" : "setup");
      })
      .catch((e: Error) => {
        setError(e.message);
        setPhase("locked");
      });
    // Leaving the Private Zone locks it.
    return () => {
      if (dataKey) {
        dataKey = null;
        useStore.getState().setVaultUnlocked(false);
        void fetch("/api/private/lock", { method: "POST", keepalive: true }).catch(() => {});
      }
    };
  }, []);

  // Auto-lock after five minutes without interaction.
  useEffect(() => {
    if (phase !== "unlocked") return;
    lastActive.current = Date.now();
    const bump = () => (lastActive.current = Date.now());
    window.addEventListener("pointerdown", bump);
    window.addEventListener("keydown", bump);
    const id = setInterval(() => {
      const left = IDLE_LOCK_MS - (Date.now() - lastActive.current);
      setRemaining(left);
      if (left <= 0) void lock("Locked after five minutes of inactivity.");
    }, 1000);
    return () => {
      window.removeEventListener("pointerdown", bump);
      window.removeEventListener("keydown", bump);
      clearInterval(id);
    };
  }, [phase, lock]);

  const fail = (err: unknown) => {
    const e = err as Error & { status?: number };
    if (e.status === 423) void lock("The session expired. Unlock again to continue.");
    else throw e;
  };

  const loadEntries = async (key: CryptoKey) => {
    const res = await api<{ entries: CipherEntry[] }>("/api/private/entries");
    const out: Entry[] = [];
    for (const c of res.entries) out.push({ ...(await decryptEntry(key, c)), id: c.id, createdAt: c.createdAt, updatedAt: c.updatedAt });
    setEntries(out);
  };

  const setup = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = passphraseProblem(pass);
    if (problem) return setError(problem);
    if (pass !== pass2) return setError("The two passphrases do not match.");
    if (!ack) return setError("Confirm that you understand the passphrase cannot be recovered.");
    setBusy("Deriving your key…");
    setError(null);
    try {
      const vault = await createVault(pass);
      await api("/api/private/setup", { method: "POST", json: vault.payload });
      dataKey = vault.dataKey;
      setPass("");
      setPass2("");
      setEntries([]);
      setPhase("unlocked");
      setVaultUnlocked(true);
      void loadBoot();
      void refreshStatus();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const unlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!status?.kdf || !pass) return;
    setBusy("Deriving your key…");
    setError(null);
    try {
      const { kek, authToken } = await deriveUnlock(pass, status.kdf);
      const res = await fetch("/api/private/unlock", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ authToken }) });
      const data = (await res.json()) as { ok: boolean; wrappedKey?: string; wrappedKeyIv?: string; reason?: string; remaining?: number; lockedUntil?: string; error?: string };
      if (!res.ok || !data.ok) {
        if (data.reason === "wrong") setError(`Wrong passphrase. ${data.remaining} ${data.remaining === 1 ? "attempt" : "attempts"} left before a five minute lockout.`);
        else if (data.reason === "locked") setError(`Too many attempts. Try again at ${new Date(data.lockedUntil!).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.`);
        else setError(data.error || "Could not unlock.");
        return;
      }
      setBusy("Decrypting…");
      const key = await unwrapDataKey(kek, data.wrappedKey!, data.wrappedKeyIv!);
      await loadEntries(key);
      dataKey = key;
      setPass("");
      setPhase("unlocked");
      setVaultUnlocked(true);
    } catch (err) {
      setError((err as Error).message || "Could not unlock.");
    } finally {
      setBusy(null);
    }
  };

  const save = async (plain: PrivateEntryPlain, id?: string) => {
    if (!dataKey) throw new Error("Locked.");
    const cipher = await encryptEntry(dataKey, plain);
    try {
      const res = await api<{ entry: CipherEntry }>(id ? `/api/private/entries/${id}` : "/api/private/entries", { method: id ? "PATCH" : "POST", json: cipher });
      const entry: Entry = { ...plain, id: res.entry.id, createdAt: res.entry.createdAt, updatedAt: res.entry.updatedAt };
      setEntries((list) => (id ? list.map((x) => (x.id === id ? entry : x)) : [entry, ...list]));
      setAdding(false);
      setEditing(null);
    } catch (err) {
      fail(err);
    }
  };

  const remove = async (id: string) => {
    try {
      await api(`/api/private/entries/${id}`, { method: "DELETE" });
      setEntries((list) => list.filter((x) => x.id !== id));
      notify("Entry deleted.");
    } catch (err) {
      try {
        fail(err);
      } catch (e) {
        notify((e as Error).message, "error");
      }
    }
  };

  const wiped = () => {
    dataKey = null;
    setEntries([]);
    setVaultUnlocked(false);
    setStatus(null);
    setError(null);
    setPhase("setup");
    void loadBoot();
  };

  const q = query.trim().toLowerCase();
  const shown = q ? entries.filter((e) => `${e.title}\n${e.body}\n${e.tags.join(" ")}`.toLowerCase().includes(q)) : entries;
  const mm = Math.max(0, Math.floor(remaining / 60000));
  const ss = Math.max(0, Math.floor((remaining % 60000) / 1000));

  return (
    <div className="space-y-4">
      <header className="flex items-start gap-4">
        <span className="relative grid h-14 w-14 shrink-0 place-items-center rounded-2xl border border-fuchsia-300/50 bg-[radial-gradient(circle_at_30%_20%,rgba(200,120,255,0.55),rgba(120,60,200,0.12))] shadow-[0_0_34px_-8px_#b05cff]">
          {phase === "unlocked" ? <LockOpen size={24} strokeWidth={1.6} /> : <Lock size={24} strokeWidth={1.6} />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="hud flex items-center gap-1.5 !text-fuchsia-200">
            <EyeOff size={11} /> Hidden from AI
          </p>
          <h1 className="font-display text-[26px] font-semibold leading-tight tracking-tight">Private Zone</h1>
          <p className="mt-0.5 text-[13px] text-dim">The part of your brain that only you can read.</p>
        </div>
        {phase === "unlocked" ? (
          <div className="flex shrink-0 flex-col items-end gap-1.5">
            <button className="btn" onClick={() => lock()}>
              <Lock size={14} /> Lock now
            </button>
            <span className="font-mono text-[10.5px] tabular-nums text-faint" aria-label="Time until auto-lock">
              auto-lock {mm}:{String(ss).padStart(2, "0")}
            </span>
          </div>
        ) : null}
      </header>

      <PrivacyBadge />

      {phase === "loading" ? (
        <p className="flex items-center gap-2 py-6 text-[13px] text-dim">
          <LoaderCircle size={14} className="animate-spin" /> Checking the vault…
        </p>
      ) : null}

      {phase === "setup" ? (
        <form onSubmit={setup} className="space-y-3 rounded-2xl border border-line bg-black/30 p-4" aria-label="Set up the Private Zone">
          <h2 className="flex items-center gap-2 text-[14px] font-medium">
            <KeyRound size={15} className="text-fuchsia-200" /> Choose a passphrase
          </h2>
          <p className="text-[12.5px] leading-relaxed text-dim">
            Your passphrase is turned into an encryption key in this browser ({KDF_ITERATIONS.toLocaleString()} rounds of PBKDF2-SHA-256). The passphrase and the key never leave this device, so nobody, including this app&apos;s server, can read or reset your entries.
          </p>
          <label className="block">
            <span className="hud mb-1 block">Passphrase</span>
            <input type="password" className="field" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" autoFocus />
          </label>
          <label className="block">
            <span className="hud mb-1 block">Repeat passphrase</span>
            <input type="password" className="field" value={pass2} onChange={(e) => setPass2(e.target.value)} autoComplete="new-password" />
          </label>
          <label className="flex items-start gap-2.5 text-[12.5px] leading-snug text-dim">
            <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-0.5 accent-[#b05cff]" />
            I understand that if I forget this passphrase, the entries are gone for good.
          </label>
          {error ? <p role="alert" className="text-[12.5px] text-rose-300">{error}</p> : null}
          <button type="submit" className="btn btn-primary w-full" disabled={Boolean(busy)}>
            {busy ? <LoaderCircle size={14} className="animate-spin" /> : <Lock size={14} />} {busy || "Create Private Zone"}
          </button>
        </form>
      ) : null}

      {phase === "locked" ? (
        <>
          <form onSubmit={unlock} className="space-y-3 rounded-2xl border border-line bg-black/30 p-4" aria-label="Unlock the Private Zone">
            <h2 className="flex items-center gap-2 text-[14px] font-medium">
              <Lock size={15} className="text-fuchsia-200" /> Locked
            </h2>
            <p className="text-[12.5px] leading-relaxed text-dim">Enter your passphrase to decrypt your entries in this browser. It locks again when you leave this view, after five idle minutes, or when you reload.</p>
            <label className="block">
              <span className="hud mb-1 block">Passphrase</span>
              <input type="password" className="field" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="current-password" autoFocus />
            </label>
            {error ? <p role="alert" className="text-[12.5px] text-rose-300">{error}</p> : null}
            <button type="submit" className="btn btn-primary w-full" disabled={Boolean(busy) || !pass || !status?.kdf}>
              {busy ? <LoaderCircle size={14} className="animate-spin" /> : <LockOpen size={14} />} {busy || "Unlock"}
            </button>
            {status?.lastUnlockedAt ? <p className="text-[11px] text-faint">Last unlocked {fmtDate(status.lastUnlockedAt, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}.</p> : null}
          </form>
          <Audit />
          <Wipe locked onWiped={wiped} />
        </>
      ) : null}

      {phase === "unlocked" ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative min-w-[160px] flex-1">
              <span className="sr-only">Search private entries</span>
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
              <input className="field !pl-8" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search here (in this browser only)" autoComplete="off" />
              {query ? (
                <button type="button" onClick={() => setQuery("")} className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-faint hover:text-ink" aria-label="Clear">
                  <X size={13} />
                </button>
              ) : null}
            </label>
            <button className="btn btn-primary" onClick={() => { setAdding((v) => !v); setEditing(null); }} aria-expanded={adding}>
              <Plus size={14} /> New entry
            </button>
          </div>

          <AnimatePresence initial={false}>
            {adding ? (
              <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                <EntryForm onSave={(p) => save(p)} onCancel={() => setAdding(false)} />
              </motion.div>
            ) : null}
          </AnimatePresence>

          {shown.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-line px-4 py-10 text-center text-[13px] text-dim">{entries.length ? "No private entry matches that." : "Nothing here yet. Whatever you add is encrypted before it leaves this browser."}</p>
          ) : (
            <div className="space-y-2.5">
              <AnimatePresence mode="popLayout" initial={false}>
                {shown.map((e) =>
                  editing === e.id ? (
                    <EntryForm key={e.id} initial={e} onSave={(p) => save(p, e.id)} onCancel={() => setEditing(null)} />
                  ) : (
                    <motion.article key={e.id} layout="position" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }} className="group rounded-2xl border border-fuchsia-400/20 bg-fuchsia-500/[0.04] p-3.5">
                      <div className="flex items-start gap-2">
                        <h3 className="min-w-0 flex-1 text-[14px] font-medium [overflow-wrap:anywhere]">{e.title}</h3>
                        <button onClick={() => { setEditing(e.id); setAdding(false); }} className="rounded-md p-1.5 text-dim hover:bg-white/10 hover:text-ink" aria-label={`Edit ${e.title}`}>
                          <Pencil size={13} />
                        </button>
                        <button onClick={() => remove(e.id)} className="rounded-md p-1.5 text-dim hover:bg-rose-500/20 hover:text-rose-300" aria-label={`Delete ${e.title}`}>
                          <Trash2 size={13} />
                        </button>
                      </div>
                      {e.body ? <p className="mt-1.5 whitespace-pre-line text-[13px] leading-relaxed text-[#d6cbe8] [overflow-wrap:anywhere]">{e.body}</p> : null}
                      <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10.5px] text-faint">
                        <Lock size={10} /> {fmtDate(e.createdAt)}
                        {e.tags.map((t) => (
                          <span key={t} className="rounded-full bg-white/[0.06] px-1.5 py-px">
                            #{t}
                          </span>
                        ))}
                      </p>
                    </motion.article>
                  ),
                )}
              </AnimatePresence>
            </div>
          )}
          <Audit />
          <Wipe locked={false} onWiped={wiped} />
        </>
      ) : null}
    </div>
  );
}
