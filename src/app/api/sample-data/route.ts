import { route } from "@/lib/api";
import { clearSampleData, seedSampleData } from "@/lib/seed";

export const POST = route(async ({ user }) => ({ added: await seedSampleData(user.id) }));
export const DELETE = route(async ({ user }) => ({ removed: await clearSampleData(user.id) }));
