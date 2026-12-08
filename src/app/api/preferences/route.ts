import { body, route } from "@/lib/api";
import { readPreferences } from "@/lib/bootstrap";
import { isCompartmentSlug } from "@/lib/compartments";
import { asUser } from "@/lib/db";
import { HttpError } from "@/lib/items";

const MODES = ["focus", "creative", "relax", "deep"];

export const PATCH = route(async ({ req, user }) => {
  const patch = await body<{ waveMode?: string; focusMode?: boolean; activeWorkspace?: string | null }>(req);
  return asUser(user.id, async (sql) => {
    if (patch.waveMode !== undefined) {
      if (!MODES.includes(patch.waveMode)) throw new HttpError(400, "Unknown mode");
      await sql.query("update public.user_preferences set wave_mode = $1, updated_at = now()", [patch.waveMode]);
    }
    if (patch.focusMode !== undefined) {
      await sql.query(
        "update public.user_preferences set focus_mode = $1, focus_started_at = case when $1 then now() else null end, updated_at = now()",
        [Boolean(patch.focusMode)],
      );
    }
    if (patch.activeWorkspace !== undefined) {
      if (patch.activeWorkspace !== null && !isCompartmentSlug(patch.activeWorkspace)) throw new HttpError(400, "Unknown workspace");
      await sql.query("update public.user_preferences set active_workspace = $1, updated_at = now()", [patch.activeWorkspace]);
    }
    return { preferences: await readPreferences(sql) };
  });
});
