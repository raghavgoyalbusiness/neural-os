import { migrate, type Driver } from "@/lib/db";
import { createPgliteDriver } from "@/lib/db/pglite";

/** Fresh in-memory database with the real migrations, installed as the process driver. */
export async function freshDatabase(): Promise<Driver> {
  const driver = await createPgliteDriver();
  await migrate(driver, { localShim: true });
  (globalThis as unknown as { __neuralDriver?: Promise<Driver> }).__neuralDriver = Promise.resolve(driver);
  (globalThis as unknown as { __neuralProvisioned?: Set<string> }).__neuralProvisioned = new Set();
  return driver;
}

export const ALICE = { id: "11111111-1111-4111-8111-111111111111", email: "alice@example.test" };
export const BOB = { id: "22222222-2222-4222-8222-222222222222", email: "bob@example.test" };
