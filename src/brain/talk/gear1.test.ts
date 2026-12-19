// gear1 (the owner's game of 2026-12-08): "give me the armour back" was answered "I don't have any armour on me" by an
// agent in an iron helmet, chestplate and boots. The facts of a chat message named the twelve kinds it carried most of,
// and what it wore stood nowhere. Now every kind it carries, and what is worn and held by its slot.
// Fake body, scripted LLM.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { TaskAgent, wornWords } from "../agent";
import { FakeLlmClient, type FakeTurn } from "../llm/fakeClient";
import type { LlmClient, LlmRequest } from "../llm/types";
import { MemoryStore } from "../memory/store";
import { TaskQueue } from "../tasks/queue";
import { TaskStore } from "../tasks/store";
import type { Observation } from "../../body/observe";
import { fakeBody, fakeObservation } from "../testing/fakeBody";

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** The message of the chat turn that answers one whispered line of Ada's, for a bot that observes `seen`. */
async function chatMessage(seen: Partial<Observation>, turns: FakeTurn[] = [{ calls: [] }]): Promise<string> {
  const body = fakeBody();
  body.username = () => "Bot";
  body.speak = async () => undefined;
  body.observe = () => fakeObservation(seen);
  const client = new FakeLlmClient(turns);
  const requests: LlmRequest[] = [];
  const llm: LlmClient = { name: "fake:gear1", complete: (request) => (requests.push({ ...request, items: [...request.items] }), client.complete(request)) };
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-gear1-test-"));
  const agent = new TaskAgent({ llm, body, memory: MemoryStore.open(root, "w"), tasks: TaskStore.open(root, "w", "Bot"), queue: TaskQueue.open(root, "w", "Bot"), owners: ["Ada"], pollMs: 15, checkIntervalMs: 10 });
  const running = agent.run();
  try {
    await sleep(40);
    body.addEvent({ type: "heard", from: "Ada", text: "give me the armour back", whisper: true });
    const deadline = Date.now() + 5000;
    while (requests.length === 0) {
      if (Date.now() > deadline) throw new Error("no chat turn within 5 s");
      await sleep(10);
    }
  } finally {
    agent.stop();
    await running;
  }
  const last = requests[0].items[requests[0].items.length - 1];
  return last.type === "user" ? last.text : "";
}

/** The run's inventory: thirteen kinds of blocks and materials before the armour, as the game's own. */
const BLOCKS = { sandstone: 33, coal: 18, andesite: 17, sand: 15, diorite: 11, cobblestone: 9, birch_log: 8, birch_planks: 5, raw_copper: 5, oak_log: 5, torch: 4, stick: 3, dirt: 2 };

test("gear1: the facts name every kind carried, and what is worn and held by its slot", async () => {
  const message = await chatMessage({
    inventory: { ...BLOCKS, iron_helmet: 1, iron_chestplate: 1, iron_boots: 1, shield: 1, iron_sword: 1 },
    armor: { head: "iron_helmet", chest: "iron_chestplate", legs: null, feet: "iron_boots", offhand: "shield" },
    heldItem: "iron_sword"
  });
  const carrying = /; carrying ([^\n]*)\n/.exec(message)?.[1] ?? "";
  // Before: the first twelve by their count, the armour behind them.
  for (const piece of ["iron_helmet 1", "iron_chestplate 1", "iron_boots 1", "shield 1", "iron_sword 1", "dirt 2"]) assert.ok(carrying.split(", ").includes(piece), `${piece} among the carried: ${carrying}`);
  assert.ok(message.includes("\n- of what you carry you wear: head iron_helmet, chest iron_chestplate, feet iron_boots, off-hand shield; in your hand: iron_sword. These are yours to hand over like anything else you carry (give takes a piece off by itself; several kinds at once are a task)\n"), message);
});

test("gear1: nothing worn and nothing held: no line of it, and twelve kinds or fewer read as before", async () => {
  const message = await chatMessage({ inventory: { cobblestone: 9, stick: 3 } });
  assert.match(message, /- you are at \(10, 64, -4\) in overworld, health 20\/20, food 20\/20, day; carrying cobblestone 9, stick 3\n/);
  assert.doesNotMatch(message, /you wear/);
  // Held only: the line says so.
  const held = await chatMessage({ inventory: { stone_pickaxe: 1 }, heldItem: "stone_pickaxe" });
  assert.ok(held.includes("- of what you carry you wear: nothing; in your hand: stone_pickaxe."), held);
});

test("gear1: more kinds than a message names are counted, not dropped in silence", async () => {
  const many = Object.fromEntries(Array.from({ length: 45 }, (_, i) => [`item_${String(i).padStart(2, "0")}`, 64 - i]));
  const message = await chatMessage({ inventory: many });
  assert.match(message, /item_40 24 and 4 more kinds\n/);
  assert.equal(wornWords({ head: null, chest: null, legs: null, feet: null, offhand: null }), "");
  assert.equal(wornWords({ head: null, chest: null, legs: "iron_leggings", feet: null, offhand: null }), "legs iron_leggings");
});
