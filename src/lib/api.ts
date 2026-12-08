import { cookies } from "next/headers";
import { getSessionUser, type SessionUser } from "@/lib/auth";
import { HttpError } from "@/lib/items";
import { VAULT_COOKIE, verifyVaultSession } from "@/lib/vault/server";

type Handler<P> = (ctx: { req: Request; user: SessionUser; params: P }) => Promise<unknown>;

/** Wraps a route handler: requires a signed-in user and maps errors to JSON. */
export function route<P = Record<string, string>>(handler: Handler<P>, opts: { vault?: boolean } = {}) {
  return async (req: Request, context: { params: Promise<P> }) => {
    try {
      const user = await getSessionUser();
      if (!user) return Response.json({ error: "Not signed in" }, { status: 401 });
      if (opts.vault) {
        const token = (await cookies()).get(VAULT_COOKIE)?.value;
        if (!verifyVaultSession(token, user.id)) return Response.json({ error: "Private Zone is locked", locked: true }, { status: 423 });
      }
      const out = await handler({ req, user, params: await context.params });
      if (out instanceof Response) return out;
      return Response.json(out ?? { ok: true }, { headers: { "cache-control": "no-store" } });
    } catch (err) {
      if (err instanceof HttpError) return Response.json({ error: err.message }, { status: err.status });
      console.error(`[api] ${req.method} ${new URL(req.url).pathname}`, err);
      const message = err instanceof Error ? err.message : "Unexpected error";
      return Response.json({ error: message }, { status: 500 });
    }
  };
}

export async function body<T = Record<string, unknown>>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new HttpError(400, "Expected a JSON body");
  }
}
