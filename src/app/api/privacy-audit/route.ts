import { route } from "@/lib/api";
import { privacyAudit, systemStatus } from "@/lib/bootstrap";

export const GET = route(async ({ user }) => ({ checks: await privacyAudit(user.id), status: systemStatus(), ranAt: new Date().toISOString() }));
