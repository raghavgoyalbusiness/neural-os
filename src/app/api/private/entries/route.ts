import { body, route } from "@/lib/api";
import { createEntry, listEntries } from "@/lib/vault/server";

export const GET = route(async ({ user }) => ({ entries: await listEntries(user.id) }), { vault: true });
export const POST = route(async ({ req, user }) => ({ entry: await createEntry(user.id, await body(req)) }), { vault: true });
