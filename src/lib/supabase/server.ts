import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { supabaseConfig } from "@/lib/config";

/** Cookie-bound Supabase client for route handlers. Used for Auth only. */
export async function supabaseServer() {
  const cfg = supabaseConfig();
  if (!cfg) throw new Error("Supabase is not configured");
  const store = await cookies();
  return createServerClient(cfg.url, cfg.anonKey, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) store.set(name, value, options);
        } catch {
          // Called from a context that cannot set cookies; the next request refreshes.
        }
      },
    },
  });
}
