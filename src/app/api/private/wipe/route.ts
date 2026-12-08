import { body, route } from "@/lib/api";
import { HttpError } from "@/lib/items";
import { clearVaultCookie } from "@/lib/vault/cookie";
import { wipeVault } from "@/lib/vault/server";

/**
 * Permanent deletion. Deliberately does not require an unlocked vault: a
 * forgotten passphrase cannot be recovered, so the signed-in owner must still
 * be able to destroy the contents and start again. It destroys; it never reveals.
 */
export const POST = route(async ({ req, user }) => {
  const { confirm } = await body<{ confirm?: string }>(req);
  if (confirm !== "DELETE") throw new HttpError(400, 'Type DELETE to confirm');
  const result = await wipeVault(user.id);
  await clearVaultCookie();
  return { ok: true, ...result };
});
