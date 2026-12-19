// Server tests of talking and handing over (phase 5c): chat and whispers both ways with a second
// player in the arena, the chat box's limits, and mc.give, which drops items toward a player who
// picks them up.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import mineflayer, { type Bot } from "mineflayer";
import { loadEvalConfig } from "../eval/config";
import { countInventory } from "../core/worldState";
import { setGiveRecipients } from "./give";
import { inventoryCount } from "./items";
import { parseLine } from "./talk";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

let arena: Arena;
let peer: Bot;
const PEER = "TalkPeer";

before(async () => {
  arena = await openArena("TalkTestBot");
  const config = loadEvalConfig();
  peer = await new Promise<Bot>((resolve, reject) => {
    const bot = mineflayer.createBot({ host: config.mcHost, port: config.mcPort, username: PEER, auth: "offline", ...(config.mcVersion !== "auto" ? { version: config.mcVersion } : {}) });
    const timer = setTimeout(() => reject(new Error("the second player did not spawn within 30 s")), 30000);
    bot.once("spawn", () => {
      clearTimeout(timer);
      resolve(bot);
    });
    bot.once("error", reject);
  });
  await arena.cmd(`gamemode survival ${PEER}`);
});

after(async () => {
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, 3000);
    peer?.once("end", () => {
      clearTimeout(timer);
      resolve();
    });
    peer?.quit();
  });
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The second player in the arena, `dx` blocks east of the bot, its inventory empty. */
async function peerAt(dx: number): Promise<void> {
  const p = arena.at(dx, 0, 0);
  await arena.cmd(`clear ${PEER}`);
  await arena.cmd(`tp ${PEER} ${p.x + 0.5} ${p.y} ${p.z + 0.5}`);
  // The bot sees the other player where it stands now, not where it stood before the teleport.
  await eventually(() => Math.abs(peer.entity.position.x - (p.x + 0.5)) < 0.5 && Math.abs((arena.bot.players[PEER]?.entity?.position.x ?? Infinity) - (p.x + 0.5)) < 0.5, "the second player in the arena, in view");
}

test("chat and whispers both ways: the bot's lines reach the other player, the other's come in as heard events with who said them", async () => {
  await arena.reset();
  await peerAt(4);
  const read: Array<{ text: string; whisper: boolean }> = [];
  const listen = (text: string, position: string): void => {
    if (position !== "chat") return;
    const line = parseLine(String(text), arena.bot.username);
    if (line) read.push(line);
  };
  peer.on("messagestr", listen);
  try {
    const cursor = arena.body.events.cursor();
    const api = arena.body.api();
    const said = await api.whisper(PEER, "hello, only you read this");
    assert.deepEqual([said.said, said.to], ["hello, only you read this", PEER]);
    await api.chat("hello everyone");
    await eventually(() => read.length === 2, "both lines read by the other player");
    assert.deepEqual(read, [
      { text: "hello, only you read this", whisper: true },
      { text: "hello everyone", whisper: false }
    ]);
    peer.whisper(arena.bot.username, "come here please");
    peer.chat("nice day");
    await eventually(() => arena.body.events.since(cursor).filter((e) => e.type === "heard").length === 2, "the bot heard both");
    const events = arena.body.events.since(cursor);
    assert.deepEqual(
      events.filter((e) => e.type === "heard").map((e) => (e.type === "heard" ? [e.from, e.text, e.whisper] : null)),
      [
        [PEER, "come here please", true],
        [PEER, "nice day", false]
      ]
    );
    assert.deepEqual(
      events.filter((e) => e.type === "said").map((e) => (e.type === "said" ? [e.text, e.to] : null)),
      [
        ["hello, only you read this", PEER],
        ["hello everyone", null]
      ],
      "the bot's own lines are events too"
    );
  } finally {
    peer.removeListener("messagestr", listen);
  }
});

test("the chat box's limits: 256 characters, no commands, nobody offline; lines faster than the server allows wait their turn", async () => {
  const api = arena.body.api();
  await assert.rejects(api.chat("x".repeat(257)), (e: Error & { code?: string }) => e.code === "invalid_argument" && /256/.test(e.message));
  await assert.rejects(api.chat("/give @s diamond 64"), (e: Error & { code?: string }) => e.code === "invalid_argument" && /command/.test(e.message));
  await assert.rejects(api.whisper("NobodyHere", "hi"), (e: Error & { code?: string }) => e.code === "not_found");
  // A burst of 5, then about one line in 1.2 s, well inside the server's kick at 10 in a burst.
  const started = Date.now();
  const results = [];
  for (let i = 0; i < 8; i++) results.push(await api.whisper(PEER, `line ${i}`));
  const took = Date.now() - started;
  assert.ok(results.slice(5).every((r) => r.waitedMs > 0), JSON.stringify(results.map((r) => r.waitedMs)));
  assert.ok(took >= 2500, `8 lines in ${took} ms`);
  await sleep(500);
  assert.ok(arena.bot.entity, "still connected: not kicked for spam");
});

test("give: the bot walks up to the other player and drops the items toward them, who picks them up; to anyone not allowed it gives nothing", async () => {
  await arena.reset();
  await peerAt(7);
  await arena.cmd("give {bot} minecraft:cobblestone 20");
  await eventually(() => inventoryCount(arena.bot, "cobblestone") === 20, "the cobblestone arrived");
  setGiveRecipients(arena.bot, ["Somebody"]);
  try {
    await assert.rejects(arena.body.api().give(PEER, "cobblestone", 12), (e: Error & { code?: string }) => e.code === "invalid_argument" && /not one of the players/.test(e.message));
    assert.equal(inventoryCount(arena.bot, "cobblestone"), 20, "nothing left the inventory");
    setGiveRecipients(arena.bot, [PEER]);
    const result = await arena.body.api().give(PEER, "cobblestone", 12);
    assert.deepEqual(result.given, { cobblestone: 12 });
    assert.ok(result.distance <= 3.5, `thrown from ${result.distance} blocks`);
    await eventually(() => (countInventory(peer.inventory.slots).cobblestone ?? 0) === 12, "the other player picked them up", 8000).catch((error: unknown) => {
      // What lay where, for a failure that comes on one server only (server 5, 4k: 3 of 4 runs).
      const items = Object.values(peer.entities)
        .filter((e) => e.name === "item")
        .map((e) => `${(e.getDroppedItem?.() as { name?: string; count?: number } | null)?.name ?? "?"} x${(e.getDroppedItem?.() as { count?: number } | null)?.count ?? "?"} at ${e.position.distanceTo(peer.entity.position).toFixed(1)} from the peer`);
      throw new Error(`${error instanceof Error ? error.message : String(error)}; give said ${JSON.stringify(result)}; the peer holds ${JSON.stringify(countInventory(peer.inventory.slots))} at ${peer.entity.position}, the bot at ${arena.bot.entity.position}; items the peer sees: ${items.join(", ") || "none"}`);
    });
    assert.equal(inventoryCount(arena.bot, "cobblestone"), 8);
    await assert.rejects(arena.body.api().give(PEER, "cobblestone", 9), (e: Error & { code?: string }) => e.code === "missing_item");
    await assert.rejects(arena.body.api().give(PEER, "diamond"), (e: Error & { code?: string }) => e.code === "missing_item");
  } finally {
    setGiveRecipients(arena.bot, null);
  }
});

// gear1 (the owner's game of 2026-12-08: an agent in iron armour could not hand it back): what the bot wears and holds in
// the off hand is carried, and give throws it: the piece clicked out of its slot and dropped, as a player takes it off.
test("gear1: give hands over what the bot wears and what its off hand holds; what lies loose goes first", async () => {
  await arena.reset();
  await peerAt(5);
  await arena.cmd("item replace entity {bot} armor.head with minecraft:iron_helmet");
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await arena.cmd("give {bot} minecraft:iron_chestplate 1");
  await eventually(() => arena.bot.inventory.slots[5]?.name === "iron_helmet" && arena.bot.inventory.slots[6]?.name === "iron_chestplate" && arena.bot.inventory.slots[45]?.name === "shield" && inventoryCount(arena.bot, "iron_chestplate") === 2, "the armour on, a second chestplate loose");
  setGiveRecipients(arena.bot, [PEER]);
  try {
    const helmet = await arena.body.api().give(PEER, "iron_helmet");
    assert.deepEqual(helmet.given, { iron_helmet: 1 });
    assert.ok(!arena.bot.inventory.slots[5], "the helmet is off");
    // One of two: the loose one, the worn one stays on.
    const loose = await arena.body.api().give(PEER, "iron_chestplate", 1);
    assert.deepEqual(loose.given, { iron_chestplate: 1 });
    assert.equal(arena.bot.inventory.slots[6]?.name, "iron_chestplate", "the worn chestplate stays on while a loose one is there");
    const worn = await arena.body.api().give(PEER, "iron_chestplate", "all");
    assert.deepEqual(worn.given, { iron_chestplate: 1 });
    assert.ok(!arena.bot.inventory.slots[6], "the chestplate is off");
    const shield = await arena.body.api().give(PEER, "shield", "all");
    assert.deepEqual(shield.given, { shield: 1 });
    assert.ok(!arena.bot.inventory.slots[45], "the off hand is empty");
    await eventually(() => {
      const got = countInventory(peer.inventory.slots);
      return (got.iron_helmet ?? 0) === 1 && (got.iron_chestplate ?? 0) === 2 && (got.shield ?? 0) === 1;
    }, "the other player picked the pieces up", 10000).catch((error: unknown) => {
      throw new Error(`${error instanceof Error ? error.message : String(error)}; the peer holds ${JSON.stringify(countInventory(peer.inventory.slots))}`);
    });
  } finally {
    setGiveRecipients(arena.bot, null);
  }
});
