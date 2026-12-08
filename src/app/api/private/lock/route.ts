import { route } from "@/lib/api";
import { clearVaultCookie } from "@/lib/vault/cookie";
import { vaultLock } from "@/lib/vault/server";

export const POST = route(async ({ user }) => {
  await clearVaultCookie();
  await vaultLock(user.id);
  return { ok: true };
});
