import { body, route } from "@/lib/api";
import { runAssistant } from "@/lib/ai/assistant";
import { HttpError } from "@/lib/items";
import type { ChatTurn } from "@/lib/types";

export const POST = route(async ({ req, user }) => {
  const { message, history } = await body<{ message?: string; history?: ChatTurn[] }>(req);
  if (!message || typeof message !== "string" || !message.trim()) throw new HttpError(400, "Say something first");
  const turns = Array.isArray(history) ? history.filter((t) => t && (t.role === "user" || t.role === "assistant") && typeof t.content === "string") : [];
  // Nothing in this turn is persisted. A save only happens if the user approves the proposal.
  return runAssistant(user.id, turns, message);
});
