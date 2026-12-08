import { cookies } from "next/headers";
import { route } from "@/lib/api";
import { VAULT_COOKIE, vaultStatus, verifyVaultSession } from "@/lib/vault/server";

export const GET = route(async ({ user }) => {
  const status = await vaultStatus(user.id);
  const unlocked = verifyVaultSession((await cookies()).get(VAULT_COOKIE)?.value, user.id);
  // Entry counts are only disclosed to an unlocked session.
  return { ...status, entryCount: unlocked ? status.entryCount : null, serverSession: unlocked };
});
