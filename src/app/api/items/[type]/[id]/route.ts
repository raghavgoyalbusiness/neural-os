import { body, route } from "@/lib/api";
import { ITEM_TYPES, type ItemType } from "@/lib/compartments";
import { deleteItem, HttpError, updateItem, type ItemPatch } from "@/lib/items";
import { removeFile } from "@/lib/storage";

type P = { type: string; id: string };
const kind = (t: string): ItemType => {
  if (!ITEM_TYPES.includes(t as ItemType)) throw new HttpError(400, "Unknown item type");
  return t as ItemType;
};

export const PATCH = route<P>(async ({ req, user, params }) => ({
  item: await updateItem(user.id, kind(params.type), params.id, await body<ItemPatch>(req)),
}));

export const DELETE = route<P>(async ({ user, params }) => {
  const { storagePath } = await deleteItem(user.id, kind(params.type), params.id);
  if (storagePath) await removeFile(storagePath);
  return { ok: true };
});
