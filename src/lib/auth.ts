import { backendMode, LOCAL_USER } from "@/lib/config";
import { asAdmin, asUser } from "@/lib/db";

export interface SessionUser {
  id: string;
  email: string | null;
}

type Globals = { __neuralProvisioned?: Set<string> };
const g = globalThis as unknown as Globals;

/** Make sure the user has a profile row and the nine default compartments. */
export async function ensureProvisioned(user: SessionUser) {
  const done = (g.__neuralProvisioned ||= new Set());
  if (done.has(user.id)) return;
  if (backendMode() === "local") {
    // Inserting into auth.users fires the same trigger Supabase Auth would.
    await asAdmin((sql) => sql.query("insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing", [user.id, user.email]));
  }
  const rows = await asUser(user.id, (sql) => sql.query("select 1 from public.brain_compartments limit 1"));
  if (!rows.length) await asAdmin((sql) => sql.query("select public.provision_user($1, $2)", [user.id, user.email]));
  done.add(user.id);
}

/**
 * The signed-in user, or null. Local mode has exactly one account on this
 * machine; Supabase mode verifies the session cookie with Supabase Auth.
 */
export async function getSessionUser(): Promise<SessionUser | null> {
  let user: SessionUser | null = null;
  if (backendMode() === "local") {
    user = { ...LOCAL_USER };
  } else {
    const { supabaseServer } = await import("@/lib/supabase/server");
    const supabase = await supabaseServer();
    const { data, error } = await supabase.auth.getUser();
    if (!error && data.user) user = { id: data.user.id, email: data.user.email ?? null };
  }
  if (user) await ensureProvisioned(user);
  return user;
}
