import { route } from "@/lib/api";
import { asUser } from "@/lib/db";
import { HttpError } from "@/lib/items";
import { getFile } from "@/lib/storage";

export const GET = route<{ id: string }>(async ({ user, params }) => {
  // RLS decides whether this row exists for the caller.
  const rows = await asUser(user.id, (sql) =>
    sql.query<{ name: string; mime_type: string; storage_path: string }>("select name, mime_type, storage_path from public.documents where id = $1", [params.id]),
  );
  if (!rows[0]) throw new HttpError(404, "Not found");
  const data = await getFile(rows[0].storage_path);
  const inline = /^(image\/(png|jpeg|gif|webp)|application\/pdf)$/.test(rows[0].mime_type);
  return new Response(Buffer.from(data), {
    headers: {
      "content-type": inline ? rows[0].mime_type : "application/octet-stream",
      "content-disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(rows[0].name)}`,
      "x-content-type-options": "nosniff",
      "content-security-policy": "sandbox",
      "cache-control": "private, no-store",
    },
  });
});
