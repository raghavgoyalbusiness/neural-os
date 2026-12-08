import { body, route } from "@/lib/api";
import { deleteEntry, updateEntry } from "@/lib/vault/server";

type P = { id: string };
export const PATCH = route<P>(async ({ req, user, params }) => ({ entry: await updateEntry(user.id, params.id, await body(req)) }), { vault: true });
export const DELETE = route<P>(async ({ user, params }) => {
  await deleteEntry(user.id, params.id);
  return { ok: true };
}, { vault: true });
