import { body, route } from "@/lib/api";
import { isCompartmentSlug, ITEM_TYPES, type ItemType } from "@/lib/compartments";
import { createItem, HttpError, listItems } from "@/lib/items";
import type { ItemInput } from "@/lib/types";

export const GET = route(async ({ req, user }) => {
  const q = new URL(req.url).searchParams;
  const compartment = q.get("compartment");
  const type = q.get("type");
  if (compartment && !isCompartmentSlug(compartment)) throw new HttpError(400, "Unknown compartment");
  if (type && !ITEM_TYPES.includes(type as ItemType)) throw new HttpError(400, "Unknown item type");
  const items = await listItems(user.id, {
    compartment: compartment && isCompartmentSlug(compartment) ? compartment : undefined,
    type: (type as ItemType) || undefined,
    archived: q.get("archived") === "1",
  });
  return { items };
});

export const POST = route(async ({ req, user }) => {
  const input = await body<ItemInput>(req);
  if (input.type === "document") throw new HttpError(400, "Upload documents through /api/documents");
  const source = input.source === "assistant" ? "assistant" : "manual";
  return { item: await createItem(user.id, { ...input, source }) };
});
