import { cookies } from "next/headers";
import { issueVaultSession, VAULT_COOKIE, VAULT_SESSION_SECONDS } from "./server";

const base = {
  httpOnly: true,
  sameSite: "strict" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/api/private",
};

export async function setVaultCookie(userId: string) {
  (await cookies()).set(VAULT_COOKIE, issueVaultSession(userId), { ...base, maxAge: VAULT_SESSION_SECONDS });
}

export async function clearVaultCookie() {
  (await cookies()).set(VAULT_COOKIE, "", { ...base, maxAge: 0 });
}
