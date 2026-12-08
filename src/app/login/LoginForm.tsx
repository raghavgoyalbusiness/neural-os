"use client";
import { Brain, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";

export default function LoginForm() {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = supabaseBrowser();
    if (!supabase) return setError("Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.");
    setBusy(true);
    setError(null);
    setInfo(null);
    const res = mode === "in" ? await supabase.auth.signInWithPassword({ email, password }) : await supabase.auth.signUp({ email, password });
    setBusy(false);
    if (res.error) return setError(res.error.message);
    if (res.data.session) window.location.replace("/");
    else setInfo("Check your inbox to confirm your email address, then sign in.");
  };

  return (
    <main className="grid min-h-dvh place-items-center bg-[radial-gradient(ellipse_at_50%_20%,#1a1440,#030308_62%)] p-4">
      <form onSubmit={submit} className="glass w-full max-w-sm space-y-4 p-7" aria-label={mode === "in" ? "Sign in" : "Create account"}>
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-[#7b5cff] to-[#2f7bff] shadow-[0_0_26px_-4px_#7b5cff]">
            <Brain size={22} strokeWidth={1.6} />
          </span>
          <div>
            <p className="font-display text-[17px] font-semibold tracking-[0.24em]">NEURAL OS</p>
            <p className="text-[12px] text-dim">{mode === "in" ? "Sign in to your brain" : "Create your brain"}</p>
          </div>
        </div>
        <label className="block">
          <span className="hud mb-1 block">Email</span>
          <input type="email" required className="field" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" autoFocus />
        </label>
        <label className="block">
          <span className="hud mb-1 block">Password</span>
          <input type="password" required minLength={8} className="field" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "in" ? "current-password" : "new-password"} />
        </label>
        {error ? <p role="alert" className="text-[12.5px] text-rose-300">{error}</p> : null}
        {info ? <p role="status" className="text-[12.5px] text-emerald-300">{info}</p> : null}
        <button type="submit" className="btn btn-primary w-full" disabled={busy}>
          {busy ? <LoaderCircle size={14} className="animate-spin" /> : null} {mode === "in" ? "Sign in" : "Create account"}
        </button>
        <p className="text-center text-[12.5px] text-dim">
          {mode === "in" ? "New here?" : "Already have an account?"}{" "}
          <button type="button" className="text-[#b3a2ff] underline-offset-2 hover:underline" onClick={() => { setMode(mode === "in" ? "up" : "in"); setError(null); setInfo(null); }}>
            {mode === "in" ? "Create an account" : "Sign in"}
          </button>
        </p>
      </form>
    </main>
  );
}
