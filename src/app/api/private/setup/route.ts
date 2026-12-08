import { body, route } from "@/lib/api";
import { setVaultCookie } from "@/lib/vault/cookie";
import { vaultSetup, type VaultSetupInput } from "@/lib/vault/server";

export const POST = route(async ({ req, user }) => {
  await vaultSetup(user.id, await body<VaultSetupInput>(req));
  await setVaultCookie(user.id);
  return { ok: true };
});
