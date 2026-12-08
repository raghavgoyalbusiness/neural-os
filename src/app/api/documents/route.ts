import { route } from "@/lib/api";
import { isCompartmentSlug } from "@/lib/compartments";
import { MAX_UPLOAD_BYTES } from "@/lib/config";
import { asUser } from "@/lib/db";
import { extract } from "@/lib/extract";
import { createItemWith, HttpError } from "@/lib/items";
import { makeStoragePath, putFile, removeFile } from "@/lib/storage";

export const POST = route(async ({ req, user }) => {
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  const compartment = form?.get("compartment");
  if (!(file instanceof File)) throw new HttpError(400, "Attach a file");
  if (!isCompartmentSlug(compartment)) throw new HttpError(400, "Unknown compartment");
  if (file.size === 0) throw new HttpError(400, "The file is empty");
  if (file.size > MAX_UPLOAD_BYTES) throw new HttpError(413, `Files are limited to ${Math.round(MAX_UPLOAD_BYTES / 1048576)} MB`);

  const data = new Uint8Array(await file.arrayBuffer());
  const mime = file.type || "application/octet-stream";
  const extraction = await extract(file.name, mime, data);
  const storagePath = makeStoragePath(user.id, file.name);
  await putFile(storagePath, data, mime);
  try {
    const item = await asUser(user.id, (sql) =>
      createItemWith(
        sql,
        user.id,
        {
          type: "document",
          compartment,
          title: file.name.slice(0, 200),
          body: String(form?.get("description") || ""),
          category: (form?.get("category") as string) || null,
          source: "upload",
        },
        { kind: extraction.kind, mime_type: mime, size_bytes: file.size, storage_path: storagePath, extracted_text: extraction.text, extraction: extraction.extraction },
        extraction.text,
      ),
    );
    return { item };
  } catch (err) {
    await removeFile(storagePath);
    throw err;
  }
});
