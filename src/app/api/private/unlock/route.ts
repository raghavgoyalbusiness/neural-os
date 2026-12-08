import { body, route } from "@/lib/api";
import { setVaultCookie } from "@/lib/vault/cookie";
import { vaultUnlock } from "@/lib/vault/server";

export const POST = route(async ({ req, user }) => {
  const { authToken } = await body<{ authToken: string }>(req);
  const result = await vaultUnlock(user.id, authToken);
  if (!result.ok) return Response.json(result, { status: result.reason === "locked" ? 429 : 401 });
  await setVaultCookie(user.id);
  return result;
});
