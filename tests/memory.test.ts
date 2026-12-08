import { beforeAll, describe, expect, it } from "vitest";
import { detectSave, runAssistant } from "@/lib/ai/assistant";
import { retrieve } from "@/lib/ai/retrieve";
import { ensureProvisioned } from "@/lib/auth";
import { readCounts, readStorage } from "@/lib/bootstrap";
import { asUser } from "@/lib/db";
import { createItem, deleteItem, listItems, updateItem } from "@/lib/items";
import { clearSampleData, seedSampleData } from "@/lib/seed";
import { ALICE, freshDatabase } from "./helpers";

beforeAll(async () => {
  await freshDatabase();
  await ensureProvisioned(ALICE);
  await seedSampleData(ALICE.id);
});

describe("the brief's example questions, on the on-device engine", () => {
  it("recycling startup idea → Ideas", async () => {
    const r = await runAssistant(ALICE.id, [], "What was the startup idea I had about recycling?");
    expect(r.sources[0]).toMatchObject({ compartment: "ideas", title: "Deposit-return recycling for apartment blocks" });
    expect(r.reply).toContain("smart recycling bins");
  });

  it("investor discussion last month → the dated call", async () => {
    const r = await runAssistant(ALICE.id, [], "What did I discuss with my investor last month?");
    expect(r.sources[0].title).toBe("Call with Priya Nair about the seed round");
    expect(r.reply).toContain("£1.2m seed");
  });

  it("current goals → listed from the goals table, without finished ones", async () => {
    const r = await runAssistant(ALICE.id, [], "What are my current goals?");
    expect(r.reply).toContain("Close the seed round");
    expect(r.reply).not.toContain("Ship the first production run");
    expect(r.sources.every((s) => s.type === "goal")).toBe(true);
  });

  it("beverage manufacturing notes → Work", async () => {
    const r = await runAssistant(ALICE.id, [], "Find my notes about beverage manufacturing.");
    expect(r.sources[0]).toMatchObject({ compartment: "work", title: "Notes on beverage manufacturing" });
  });

  it("does not answer from a note that only shares one ordinary word", async () => {
    const r = await runAssistant(ALICE.id, [], "What is my bank safe combination code word?");
    expect(r.sources).toEqual([]);
    expect(r.reply).toContain("couldn't find anything");
  });

  it("says so when nothing matches", async () => {
    const r = await runAssistant(ALICE.id, [], "What do I know about quantum chromodynamics lattice gauge theory?");
    expect(r.sources).toHaveLength(0);
    expect(r.reply).toMatch(/couldn't find/);
  });
});

describe("save detection", () => {
  it("recognises store requests and ignores questions", () => {
    expect(detectSave("What are my goals?")).toBeNull();
    expect(detectSave("add")).toBeNull();
    expect(detectSave("Add more detail please")).toBeNull();
    expect(detectSave("Create a project called Autumn menu launch")).toMatchObject({ type: "project", title: "Autumn menu launch" });
    expect(detectSave("Add a goal: run 5k three times a week")).toMatchObject({ type: "goal", suggested: expect.arrayContaining(["goals"]) });
    expect(detectSave("Note that the supplier contract renews in May under Work")?.suggested[0]).toBe("work");
    expect(detectSave("Save this idea: vending machines for fresh herbs")).toMatchObject({ type: "note", suggested: expect.arrayContaining(["ideas"]) });
  });
});

describe("items and the index", () => {
  it("create → searchable, update → reindexed, archive → hidden, delete → gone", async () => {
    const item = await createItem(ALICE.id, { type: "note", compartment: "learning", title: "Falconry basics", body: "A hooded peregrine is calm because it cannot see." });
    const find = (q: string) => asUser(ALICE.id, (sql) => retrieve(sql, q));
    expect((await find("peregrine falconry"))[0].id).toBe(item.id);
    await updateItem(ALICE.id, "note", item.id, { body: "Goshawks hunt in woodland." });
    expect((await find("goshawks woodland"))[0].id).toBe(item.id);
    expect((await find("hooded peregrine")).some((h) => h.snippet.includes("peregrine"))).toBe(false);
    await updateItem(ALICE.id, "note", item.id, { archived: true });
    expect((await find("goshawks woodland")).some((h) => h.id === item.id)).toBe(false);
    expect((await listItems(ALICE.id, { archived: true })).map((i) => i.id)).toContain(item.id);
    await deleteItem(ALICE.id, "note", item.id);
    expect(await asUser(ALICE.id, (sql) => sql.query("select 1 from public.embeddings where source_id = $1", [item.id]))).toHaveLength(0);
  });

  it("storage and counts are computed from real rows", async () => {
    const { storage, counts } = await asUser(ALICE.id, async (sql) => ({ storage: await readStorage(sql, 1 << 30), counts: await readCounts(sql) }));
    expect(storage.items).toBeGreaterThan(40);
    expect(storage.usedBytes).toBe(storage.documentBytes + storage.textBytes + storage.indexBytes);
    expect(counts.goals.goal).toBe(7);
    expect(counts.people.person).toBe(7);
  });

  it("sample data can be removed in one step", async () => {
    await createItem(ALICE.id, { type: "note", compartment: "ideas", title: "Mine, keep it", body: "real" });
    await clearSampleData(ALICE.id);
    expect((await listItems(ALICE.id)).map((i) => i.title)).toEqual(["Mine, keep it"]);
  });
});
