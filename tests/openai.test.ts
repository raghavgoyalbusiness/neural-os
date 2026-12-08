import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runAssistant } from "@/lib/ai/assistant";
import { localEmbed } from "@/lib/ai/embeddings";
import { ensureProvisioned } from "@/lib/auth";
import { asAdmin } from "@/lib/db";
import { createItem } from "@/lib/items";
import { createVault, encryptEntry } from "@/lib/vault/crypto";
import { createEntry, vaultSetup } from "@/lib/vault/server";
import { ALICE, freshDatabase } from "./helpers";

/**
 * The OpenAI path, exercised against a local server that answers with the
 * response shapes OpenAI documents for /v1/embeddings and /v1/chat/completions.
 * This checks our side of the contract (what we send, how we read the reply,
 * and that nothing private is ever in a request). It is not a test of OpenAI.
 */
const CANARY = "ospreyglass-4410";
const requests: { path: string; auth: string | undefined; body: Record<string, unknown> }[] = [];
let nextChat: { reply: string; save: unknown } = { reply: "", save: null };
let server: http.Server;
const saved = { ...process.env };

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const body = JSON.parse(raw || "{}") as Record<string, unknown>;
      requests.push({ path: req.url || "", auth: req.headers.authorization, body });
      res.setHeader("content-type", "application/json");
      if (req.url === "/v1/embeddings") {
        const input = body.input as string[];
        res.end(
          JSON.stringify({
            object: "list",
            model: body.model,
            data: input.map((text, index) => ({ object: "embedding", index, embedding: localEmbed(text) })),
            usage: { prompt_tokens: 1, total_tokens: 1 },
          }),
        );
      } else if (req.url === "/v1/chat/completions") {
        res.end(
          JSON.stringify({
            id: "chatcmpl-test",
            object: "chat.completion",
            created: 0,
            model: body.model,
            choices: [{ index: 0, finish_reason: "stop", logprobs: null, message: { role: "assistant", content: JSON.stringify(nextChat), refusal: null } }],
            usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
          }),
        );
      } else {
        res.statusCode = 404;
        res.end(JSON.stringify({ error: { message: "not found" } }));
      }
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  process.env.OPENAI_API_KEY = "sk-test-not-a-real-key";
  process.env.OPENAI_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
  process.env.OPENAI_MODEL = "test-chat-model";
  process.env.OPENAI_EMBEDDING_MODEL = "text-embedding-3-small";

  await freshDatabase();
  await ensureProvisioned(ALICE);
  await createItem(ALICE.id, { type: "note", compartment: "ideas", title: "Harbour kelp farm", body: "Grow kelp on ropes in the harbour and sell it to restaurants." });
  const vault = await createVault("correct horse battery", 310_000);
  await vaultSetup(ALICE.id, vault.payload);
  await createEntry(ALICE.id, await encryptEntry(vault.dataKey, { title: `Secret ${CANARY}`, body: `The code word is ${CANARY}.`, tags: [] }));
});

afterAll(async () => {
  process.env = saved;
  await new Promise((r) => server.close(r));
});

describe("OpenAI path (against a stand-in server)", () => {
  it("embeds general items with the configured model and dimensions, and stores them under that model", async () => {
    const embed = requests.filter((r) => r.path === "/v1/embeddings");
    expect(embed.length).toBeGreaterThan(0);
    expect(embed[0].auth).toBe("Bearer sk-test-not-a-real-key");
    expect(embed[0].body).toMatchObject({ model: "text-embedding-3-small", dimensions: 1536 });
    expect(JSON.stringify(embed[0].body.input)).toContain("kelp");
    const rows = await asAdmin((sql) => sql.query<{ model: string }>("select distinct model from public.embeddings"));
    expect(rows).toEqual([{ model: "text-embedding-3-small" }]);
  });

  it("answers from retrieved context and returns the sources it was given", async () => {
    requests.length = 0;
    nextChat = { reply: "Your kelp idea is in Ideas: grow kelp on ropes in the harbour.", save: null };
    const r = await runAssistant(ALICE.id, [], "What was my idea about kelp?");
    expect(r.engine).toBe("openai");
    expect(r.reply).toContain("kelp");
    expect(r.sources[0]).toMatchObject({ title: "Harbour kelp farm", compartment: "ideas" });
    const chat = requests.find((q) => q.path === "/v1/chat/completions")!;
    expect(chat.body.model).toBe("test-chat-model");
    expect(chat.body.response_format).toMatchObject({ type: "json_schema", json_schema: { strict: true } });
    const messages = chat.body.messages as { role: string; content: string }[];
    expect(messages.at(-1)!.content).toContain("Grow kelp on ropes");
  });

  it("turns a model save request into a proposal and writes nothing", async () => {
    nextChat = { reply: "Where should I file this?", save: { type: "person", title: "Founder from a recycling company", body: "Met at the meetup.", suggested: ["people", "work", "not-a-compartment"] } };
    const before = await asAdmin((sql) => sql.query<{ n: number }>("select count(*)::int as n from public.brain_items"));
    const r = await runAssistant(ALICE.id, [], "Remember that I met a founder from a recycling company.");
    expect(r.proposal).toEqual({ type: "person", title: "Founder from a recycling company", body: "Met at the meetup.", suggested: ["people", "work"] });
    const after = await asAdmin((sql) => sql.query<{ n: number }>("select count(*)::int as n from public.brain_items"));
    expect(after[0].n).toBe(before[0].n);
  });

  it("never calls the model for a Private Zone question, and never sends private content", async () => {
    requests.length = 0;
    const r = await runAssistant(ALICE.id, [], "What is in my private zone?");
    expect(r.privateDeclined).toBe(true);
    expect(requests).toEqual([]);

    nextChat = { reply: "I could not find that.", save: null };
    await runAssistant(ALICE.id, [], `Tell me about ${CANARY}`);
    const sent = JSON.stringify(requests);
    // The canary appears only where the user typed it in the question itself.
    expect(sent.split(CANARY).length - 1).toBe(sent.includes('"input"') ? 2 : 1);
    expect(sent).not.toContain("The code word is");
    expect(sent).not.toContain("Secret ");
  });

  it("surfaces provider errors instead of inventing an answer", async () => {
    process.env.OPENAI_BASE_URL = process.env.OPENAI_BASE_URL!.replace("/v1", "/missing");
    await expect(runAssistant(ALICE.id, [], "What was my idea about kelp?")).rejects.toThrow(/OpenAI/);
  });
});
