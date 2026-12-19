// Server tests of round 8j: room in a full inventory, the model's word on what goes (roomChoice.ts, makeRoom.ts).
// z2g-s3's inventory at 49.2 min (36 of 36 slots, the armour and a shield worn), on a pasture in the sky:
// mc.gatherFood({ meals: 16 }) with sheep and cows near (the line left all their meat lying), mc.collect of logs not
// carried, an iron vein with no raw iron carried, and the model keeping everything. The advisor is a stub with a fixed
// answer (the line has none: the same file runs there and says what it did); with ROOM8J_REAL=1 the real model answers
// (the dragon goal at the gathering, a cocoa-bean goal at the cocoa).
// Run with: npx tsx tools/coordinator/lockrun.ts <n> "8j room" -- npx tsx --test --test-concurrency=1 src/body/room8j.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { countMeals } from "../core/meals";
import { countInventory } from "../core/worldState";
import { bowKitKnobs } from "./bowKit";
import { nearbyEntities } from "./observe";
import { OPEN, VANILLA, setPerception } from "./perception";
import { roomKitKnobs } from "./roomChoice";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

// room1 (roomChoice.ts roomKitKnobs, bowKit.ts bowKitKnobs): this file pins older rounds' cases on their own inventories (bones,
// spider eyes, plain blocks between the kit's 32 and 192, string and no bow in the End run), so room1's rules are at their line
// here; room1.itest.ts measures them against it.
roomKitKnobs.plain = false;
roomKitKnobs.junkFirst = false;
bowKitKnobs.anywhere = false;
bowKitKnobs.string = false;
bowKitKnobs.bow = false;

let arena: Arena;
const h = arenaHelpers(() => arena);

/** The line (rework/phase-4 before 8j) has no room-making: the same tests run there with no advisor to set. */
type RoomModule = { setRoomAdvisor: (bot: Bot, advisor: unknown) => void };
let room: RoomModule | null = null;

/** z2g-s3's inventory at 49.2 min, as the observation had it, worn pieces apart. */
const Z2G_S3: Array<[string, number]> = [
  ["cobblestone", 78], ["oak_planks", 27], ["coal", 24], ["furnace", 16], ["raw_copper", 12], ["cooked_porkchop", 10], ["cobbled_deepslate", 9], ["dripstone_block", 7],
  ["arrow", 6], ["gravel", 6], ["oak_log", 5], ["diorite", 4], ["raw_gold", 4], ["cherry_door", 3], ["cooked_chicken", 3], ["feather", 3], ["shield", 2], ["bone", 2],
  ["oak_sapling", 2], ["raw_iron", 2], ["rotten_flesh", 2], ["birch_log", 1], ["black_wool", 1], ["bow", 1], ["bucket", 1], ["cherry_log", 1], ["crafting_table", 1],
  ["iron_pickaxe", 1], ["leaf_litter", 1], ["oak_boat", 1], ["stone_pickaxe", 1], ["stone_sword", 1], ["torch", 1], ["wooden_pickaxe", 1]
];
/** What the stub names: the things of no use the owner saw (copper, saplings) and a few more of z2g-s3's. */
const STUB_THROW = [
  { item: "raw_copper", count: 12 },
  { item: "oak_sapling", count: 3 },
  { item: "leaf_litter", count: 1 },
  { item: "wooden_pickaxe", count: 1 },
  { item: "dripstone_block", count: 7 },
  { item: "diorite", count: 4 }
];
/** What must stay whatever the answer (the stub never names it; the real model is asked about it). */
const KEPT = ["oak_planks", "oak_log", "birch_log", "cherry_log", "shield", "oak_boat", "cherry_door", "bucket", "bow", "arrow", "feather", "bone", "black_wool", "raw_iron", "raw_gold", "iron_pickaxe", "stone_pickaxe", "stone_sword", "torch", "crafting_table", "cooked_porkchop"];
/**
 * 20f3 (docs/phases/20f3.md, the owner's word of 2026-12-04): the raw iron is kept as raw iron or as the ingots made of
 * it. Since 7p and 14s the body's cooking smelts the iron budget's raw iron in the meat's furnace load first (cook.ts rawCarried,
 * ironToSmelt; 20f2 found it): after mc.gatherFood z2g-s3's 2 raw iron are carried as 2 iron ingots (the inventory has none
 * before), not thrown. 8j's check read raw_iron alone and failed on every code since, the line's as the fix's.
 */
const SMELTED_ALONG: Readonly<Record<string, { ingot: string; carried: number }>> = { raw_iron: { ingot: "iron_ingot", carried: 2 } };

/** A pasture in the sky: x X0-4..X0+56, z Z0-12..Z0+12, grass at Y-1, barriers round it. */
const X0 = 13000;
const Y = 200;
const Z0 = 13000;
const FIELD = { lo: { x: X0 - 5, y: Y - 2, z: Z0 - 13 }, hi: { x: X0 + 57, y: Y + 14, z: Z0 + 13 } };
const inField = `x=${FIELD.lo.x},y=${FIELD.lo.y},z=${FIELD.lo.z},dx=${FIELD.hi.x - FIELD.lo.x},dy=30,dz=${FIELD.hi.z - FIELD.lo.z}`;

async function fill(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, block: string): Promise<void> {
  let r = "";
  for (let attempt = 0; attempt < 50; attempt++) {
    r = await h.run(`fill ${a.x} ${a.y} ${a.z} ${b.x} ${b.y} ${b.z} minecraft:${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(r)) return;
    await sleep(200);
  }
  throw new Error(`the field: fill of ${block} answered "${r}"`);
}

async function buildField(): Promise<void> {
  await h.run(`forceload add ${FIELD.lo.x} ${FIELD.lo.z} ${FIELD.hi.x} ${FIELD.hi.z}`);
  const { lo, hi } = FIELD;
  for (const [a, b] of [
    [lo, { x: hi.x, y: lo.y, z: hi.z }],
    [{ x: lo.x, y: hi.y, z: lo.z }, hi],
    [lo, { x: lo.x, y: hi.y, z: hi.z }],
    [{ x: hi.x, y: lo.y, z: lo.z }, hi],
    [lo, { x: hi.x, y: hi.y, z: lo.z }],
    [{ x: lo.x, y: lo.y, z: hi.z }, hi]
  ] as const) await fill(a, b, "barrier");
  await fill({ x: lo.x + 1, y: Y, z: lo.z + 1 }, { x: hi.x - 1, y: hi.y - 1, z: hi.z - 1 }, "air");
  await fill({ x: lo.x + 1, y: Y - 1, z: lo.z + 1 }, { x: hi.x - 1, y: Y - 1, z: hi.z - 1 }, "grass_block");
  for (let x = lo.x + 4; x < hi.x; x += 10) for (const z of [Z0 - 7, Z0, Z0 + 7]) await h.run(`setblock ${x} ${Y + 5} ${z} minecraft:light[level=15]`);
}

const HOSTILES = ["skeleton", "zombie", "creeper", "spider", "witch", "enderman", "slime", "phantom", "drowned", "husk", "stray"];

async function toField(): Promise<void> {
  for (const kind of HOSTILES) await h.run(`execute positioned ${X0 + 25} ${Y} ${Z0} run kill @e[type=minecraft:${kind},distance=..120]`);
  await h.run(`kill @e[type=!minecraft:player,${inField}]`);
  await h.run(`tp ${arena.bot.username} ${X0 + 0.5} ${Y} ${Z0 + 0.5} -90 0`);
  await eventually(() => arena.bot.entity.position.distanceTo(new Vec3(X0 + 0.5, Y, Z0 + 0.5)) < 0.5 && arena.bot.entity.onGround, "the bot in the field", 10000);
  await eventually(() => arena.bot.blockAt(new Vec3(X0 + 50, Y - 1, Z0))?.name === "grass_block", "the field at the client", 15000);
  await sleep(500);
  await h.run(`kill @e[type=!minecraft:player,${inField}]`);
  await sleep(300);
}

const free = (): number => arena.bot.inventory.slots.slice(arena.bot.inventory.inventoryStart, arena.bot.inventory.inventoryEnd).filter((x) => !x).length;
const count = (name: string): number => countInventory(arena.bot.inventory.slots)[name] ?? 0;
/** 8j's "kept": carried; 20f3: the raw iron with the ingots the meat's furnace load made of it (SMELTED_ALONG). */
const kept = (name: string): boolean => {
  const along = SMELTED_ALONG[name];
  return along ? count(name) + count(along.ingot) >= along.carried : count(name) > 0;
};

/** z2g-s3's inventory (with `swap` replacing kinds, null leaving one out), the armour and a shield worn; `freeLeft` free slots (0). */
async function z2gInventory(swap: Record<string, [string, number] | null> = {}, freeLeft = 0): Promise<void> {
  for (const [slot, item] of [["armor.head", "golden_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]]) {
    await arena.cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  }
  for (const [name, n] of Z2G_S3) {
    const entry = name in swap ? swap[name] : [name, n];
    if (!entry) continue;
    await arena.cmd(`give {bot} minecraft:${entry[0]} ${entry[1]}`);
    await sleep(60);
  }
  await eventually(() => free() === freeLeft, `${freeLeft} free slots (now ${free()})`, 8000);
}

/**
 * 8t: the room made while it runs, from the body's room_made events: each time, how long the call stood for the model's
 * answer (8t's waitedMs; the line has none: there the call stood through the whole request, its ms), whether it was asked
 * ahead, what went out.
 */
function standLog(): { stop: () => { stood: number[]; total: number; made: Array<Record<string, unknown>> } } {
  const made: Array<Record<string, unknown>> = [];
  const on = (d: Record<string, unknown>): void => {
    made.push({ at: Date.now(), ...d });
  };
  arena.bot.on("room_made" as never, on as never);
  return {
    stop: () => {
      arena.bot.removeListener("room_made" as never, on as never);
      const stood = made.map((d) => Number(typeof d.waitedMs === "number" ? d.waitedMs : d.ms ?? 0));
      return {
        stood,
        total: stood.reduce((a, b) => a + b, 0),
        made: made.map((d) => ({ free: d.free, want: d.want, ms: d.ms, waitedMs: d.waitedMs, ahead: d.ahead, thrown: d.thrown, freeAfter: d.freeAfter, asking: d.asking, error: d.error }))
      };
    }
  };
}

async function summon(kind: string, x: number, z: number): Promise<void> {
  await summonArmed(h.run, `summon minecraft:${kind} ${x + 0.5} ${Y} ${z + 0.5} {PersistenceRequired:1b}`);
}

const alive = (name: string): number => nearbyEntities(arena.bot, { name, maxDistance: 80 }).filter((e) => e.position.y >= Y - 2).length;

/** A stub advisor: the fixed answer, the requests kept. */
function stub(answer: { items: Array<{ item: string; count: number }>; reason: string }): { advisor: unknown; requests: Array<Record<string, unknown>> } {
  const requests: Array<Record<string, unknown>> = [];
  return {
    requests,
    advisor: {
      advise: async (request: Record<string, unknown>) => {
        requests.push(request);
        await sleep(1500);
        return { answer, ms: 1500, inputTokens: 0, outputTokens: 0 };
      }
    }
  };
}

/** The real model as the brain's advisor, with the given task context; its traces kept. */
async function realAdvisor(context: { goal: string; plan: string; step: string; packs: string[] }): Promise<{ advisor: unknown; traces: Array<Record<string, unknown>> }> {
  const { ModelRoomAdvisor } = await import("../brain/roomAdvisor");
  const { brainClient } = await import("../brain/llm/clients");
  const { loadBrainConfig } = await import("../brain/config");
  const config = loadBrainConfig();
  const llm = brainClient(config);
  const traces: Array<Record<string, unknown>> = [];
  const advisor = new ModelRoomAdvisor({ llm, signal: new AbortController().signal, context: () => context, count: () => undefined, trace: (type, data) => traces.push({ type, model: config.model, ...data }) });
  return { advisor, traces };
}

const DRAGON = {
  goal: "Kill the ender dragon. You start as a new player in a part of the world no one has been to, with an empty inventory: everything from the first log to the End is yours to do.",
  plan: ["1. [in progress] Finish Nether kit: iron, gold helmet, food, wood, shields and supplies", "2. [pending] Build portal, enter Nether, find fortress, gather blaze rods and pearls", "3. [pending] Return to Overworld; obtain 14 ender eyes, bow and at least 64 arrows", "4. [pending] Locate stronghold and enter the End", "5. [pending] Destroy crystals and kill the ender dragon"].join("\n"),
  step: "1. Finish Nether kit: iron, gold helmet, food, wood, shields and supplies",
  packs: ["stronghold", "end_fight", "archery", "diamonds", "endermen", "food", "nether", "villagers"]
};

before(async () => {
  arena = await openArena("RoomTestBot");
  await buildField();
  room = (await import("./roomChoice").catch(() => null)) as RoomModule | null;
});

after(async () => {
  room?.setRoomAdvisor(arena.bot, null);
  setPerception(arena.bot, OPEN);
  await h.run(`forceload remove ${FIELD.lo.x} ${FIELD.lo.z} ${FIELD.hi.x} ${FIELD.hi.z}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  room?.setRoomAdvisor(arena.bot, null);
  await arena.reset();
  await arena.cmd("time set 1000");
  setPerception(arena.bot, VANILLA);
  const g = await import("./gatherFood");
  g.lookedOver(arena.bot, true);
  const m = await import("./makeRoom").catch(() => null);
  m?.forgetRoom(arena.bot);
});

/** The items lying in the field now, by name (thrown and not picked up again, drops left). */
function lying(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const e of Object.values(arena.bot.entities)) {
    if (e.name !== "item" || !e.position || e.position.y < Y - 2) continue;
    try {
      const it = (e as unknown as { getDroppedItem?: () => { name: string; count: number } | null }).getDroppedItem?.();
      if (it) out[it.name] = (out[it.name] ?? 0) + it.count;
    } catch {
      // gone
    }
  }
  return out;
}

async function foodCase(t: { diagnostic: (s: string) => void }, advisor: unknown): Promise<{ value: Record<string, unknown>; meals: [number, number]; meat: number }> {
  await z2gInventory();
  await toField();
  const meals0 = countMeals(countInventory(arena.bot.inventory.slots));
  for (const [dx, dz] of [[10, -3], [12, 3], [15, 0]]) await summon("sheep", X0 + dx, Z0 + dz);
  for (const [dx, dz] of [[13, -6], [16, 5]]) await summon("cow", X0 + dx, Z0 + dz);
  await eventually(() => alive("sheep") === 3 && alive("cow") === 2, "3 sheep and 2 cows", 10000);
  if (advisor) room?.setRoomAdvisor(arena.bot, advisor);
  const t0 = Date.now();
  const stand = standLog();
  const r = await arena.body.runProgram(`return await mc.gatherFood({ meals: 16, maxSeconds: 150 });`, { timeoutMs: 175_000 });
  t.diagnostic(JSON.stringify({ stand: stand.stop() }));
  const value = (r.value ?? {}) as Record<string, unknown>;
  const inv = countInventory(arena.bot.inventory.slots);
  const meat = ["beef", "mutton", "cooked_beef", "cooked_mutton"].reduce((n, k) => n + (inv[k] ?? 0), 0);
  const meals: [number, number] = [meals0, countMeals(inv)];
  t.diagnostic(JSON.stringify({ status: r.status, error: r.error, seconds: (Date.now() - t0) / 1000, meals, meat, free: free(), value: { ...value, next: undefined }, lying: lying(), inv }));
  assert.equal(r.status, "ok", JSON.stringify(r.error));
  return { value, meals, meat };
}

describe("8j: room in z2g-s3's full inventory", () => {
  test("mc.gatherFood({ meals: 16 }) with sheep and cows near, the stub answering: room made, the meat taken up, the meals counted, the kept kept", async (t) => {
    const s = stub({ items: STUB_THROW, reason: "copper, saplings, leaf litter, the wooden pickaxe beside two better, dripstone and diorite serve no step" });
    const { value, meals, meat } = await foodCase(t, s.advisor);
    t.diagnostic(JSON.stringify({ requests: s.requests.map((q) => ({ asking: q.asking, wanted: q.wanted, free: q.free, slotsWanted: q.slotsWanted, slots: (q.slots as unknown[]).length })) }));
    assert.ok(room, "the line has no room-making (this run is the line's)");
    assert.ok(s.requests.length >= 1, "the model was asked");
    assert.match(String(s.requests[0].asking), /^mc\.gatherFood \(to 16 meals\)/);
    assert.ok((s.requests[0].wanted as string[]).includes("mutton"));
    assert.ok(meat >= 2, `meat taken up: ${meat}`);
    assert.ok(meals[1] > meals[0], `meals ${meals[0]} to ${meals[1]}`);
    assert.match(String(value.madeRoom ?? ""), /threw out .*raw_copper.*\(the model: copper/);
    for (const k of KEPT) assert.ok(kept(k), `${k} kept`);
    assert.equal(count("raw_copper"), 0, "the copper not picked up again");
  });

  test("mc.collect of 8 spruce logs (none carried): room made before the first, every log taken up", async (t) => {
    await z2gInventory();
    await toField();
    // Eight logs on the ground, 2 by 4, 6 east: no trunk whose drops fall (a pickup's own trouble, not the room's).
    await fill({ x: X0 + 6, y: Y, z: Z0 - 2 }, { x: X0 + 7, y: Y, z: Z0 + 1 }, "spruce_log");
    await eventually(() => arena.bot.blockAt(new Vec3(X0 + 7, Y, Z0 + 1))?.name === "spruce_log", "the logs at the client", 8000);
    const s = stub({ items: STUB_THROW, reason: "of no use to the run" });
    if (room) room.setRoomAdvisor(arena.bot, s.advisor);
    const stand = standLog();
    const r = await arena.body.runProgram(`return await mc.collect("spruce_log", 8, { maxDistance: 16 });`, { timeoutMs: 120_000 });
    t.diagnostic(JSON.stringify({ stand: stand.stop() }));
    t.diagnostic(JSON.stringify({ status: r.status, error: r.error, value: r.value, spruce: count("spruce_log"), free: free(), lying: lying(), requests: s.requests.map((q) => q.asking) }));
    assert.ok(room, "the line has no room-making (this run is the line's)");
    assert.equal(r.status, "ok", JSON.stringify(r.error));
    assert.ok(count("spruce_log") >= 8, `${count("spruce_log")} spruce logs`);
    assert.match(String((r.value as Record<string, unknown>).madeRoom ?? ""), /threw out/);
    for (const k of KEPT) assert.ok(kept(k), `${k} kept`);
  });

  test("an iron vein of 6 with no raw iron carried: room made at the first ore's drop, the whole vein taken up", async (t) => {
    await z2gInventory({ raw_iron: ["andesite", 5] });
    await toField();
    // A stone block 3 by 3 by 3 four blocks east, 6 iron ore in its west face and behind.
    await fill({ x: X0 + 4, y: Y, z: Z0 - 1 }, { x: X0 + 6, y: Y + 2, z: Z0 + 1 }, "stone");
    for (const [dx, dy, dz] of [[4, 0, 0], [4, 1, 0], [4, 0, 1], [5, 0, 0], [5, 1, 0], [4, 1, -1]]) await h.run(`setblock ${X0 + dx} ${Y + dy} ${Z0 + dz} minecraft:iron_ore`);
    await eventually(() => arena.bot.blockAt(new Vec3(X0 + 4, Y + 1, Z0 - 1))?.name === "iron_ore", "the vein at the client", 8000);
    const s = stub({ items: STUB_THROW, reason: "of no use to the run" });
    if (room) room.setRoomAdvisor(arena.bot, s.advisor);
    const stand = standLog();
    const r = await arena.body.runProgram(`return await mc.mine({ x: ${X0 + 4}, y: ${Y}, z: ${Z0} });`, { timeoutMs: 120_000 });
    t.diagnostic(JSON.stringify({ stand: stand.stop() }));
    t.diagnostic(JSON.stringify({ status: r.status, error: r.error, value: r.value, rawIron: count("raw_iron"), free: free(), lying: lying(), requests: s.requests.map((q) => q.asking) }));
    assert.ok(room, "the line has no room-making (this run is the line's)");
    assert.equal(r.status, "ok", JSON.stringify(r.error));
    assert.ok(count("raw_iron") >= 6, `${count("raw_iron")} raw iron`);
  });

  test("the model keeps everything (nothing is surely unneeded): nothing thrown, the gathering stops at once and says why", async (t) => {
    const s = stub({ items: [], reason: "everything carried serves the task" });
    const { value } = await foodCase(t, s.advisor);
    t.diagnostic(JSON.stringify({ requests: s.requests.length }));
    assert.ok(room, "the line has no room-making (this run is the line's)");
    assert.equal(s.requests.length, 1, "asked once");
    assert.match(String(value.stoppedBecause), /^inventory full: no slot for the food, and the model kept everything \(everything carried serves the task\)/);
    assert.ok(Number(value.seconds) < 30, `${String(value.seconds)} s`);
    assert.equal(value.madeRoom, undefined);
    assert.equal(free(), 0);
  });

  test("no model (no brain, no key): nothing thrown by guessing, the gathering stops and says so", async (t) => {
    const { value } = await foodCase(t, null);
    assert.ok(room, "the line has no room-making (this run is the line's)");
    assert.match(String(value.stoppedBecause), /^inventory full: no slot for the food, and no model to ask what can go/);
    assert.equal(free(), 0);
  });
});

// ---- 8t: the inventory filling during a gathering, the request for room asked ahead --------------------------------

/** 8t: z2g-s3's inventory with five kinds left out: 5 free slots at the start. */
const GRADUAL_OUT: Record<string, null> = { birch_log: null, cherry_log: null, torch: null, gravel: null, arrow: null };
/** 8t: the stacks the stub names, in its order (what the model threw in 8j's probes and the z4 runs). */
const JUNK_ORDER = ["raw_copper", "dripstone_block", "diorite", "oak_sapling", "leaf_litter", "wooden_pickaxe", "rotten_flesh", "cobbled_deepslate"];
/** 8t: the model's median time for the request in the z4 runs (98 requests, 1.3 to 19.7 s). */
const ANSWER_MS = 10_000;

/**
 * 8t: a stub that answers as the model did in the z4 runs, by the request: as many stacks as the request wants freed
 * (slotsWanted less free), of those that serve no step, after ANSWER_MS.
 */
function byRequest(ms = ANSWER_MS): { advisor: unknown; requests: Array<Record<string, unknown>> } {
  const requests: Array<Record<string, unknown>> = [];
  return {
    requests,
    advisor: {
      advise: async (request: { free: number; slotsWanted: number; slots: Array<{ name: string; count: number }>; asking: string }) => {
        requests.push({ at: Date.now(), asking: request.asking, free: request.free, slotsWanted: request.slotsWanted, slots: request.slots.length });
        await sleep(ms);
        const n = Math.max(0, request.slotsWanted - request.free);
        const items: Array<{ item: string; count: number }> = [];
        for (const name of JUNK_ORDER) {
          if (items.length >= n) break;
          const carried = request.slots.filter((s) => s.name === name).reduce((a, s) => a + s.count, 0);
          if (carried > 0) items.push({ item: name, count: carried });
        }
        return { answer: { items, reason: "they serve no step of the run" }, ms, inputTokens: 0, outputTokens: 0 };
      }
    }
  };
}

/** 8t: 5 free slots, animals of four kinds spread over the field, mc.gatherFood to 24 meals: the slots fill kill by kill. */
async function gradualCase(t: { diagnostic: (s: string) => void }, advisor: unknown): Promise<{ value: Record<string, unknown>; room: ReturnType<ReturnType<typeof standLog>["stop"]>; meals: [number, number]; seconds: number }> {
  await z2gInventory(GRADUAL_OUT, 5);
  await toField();
  const meals0 = countMeals(countInventory(arena.bot.inventory.slots));
  for (const [dx, dz] of [[10, -3], [22, 4], [34, -6], [46, 2]]) await summon("sheep", X0 + dx, Z0 + dz);
  for (const [dx, dz] of [[16, 6], [28, -4], [40, 5]]) await summon("cow", X0 + dx, Z0 + dz);
  for (const [dx, dz] of [[20, -8], [38, 8]]) await summon("pig", X0 + dx, Z0 + dz);
  for (const [dx, dz] of [[26, 0], [44, -2], [50, 6]]) await summon("chicken", X0 + dx, Z0 + dz);
  await eventually(() => alive("sheep") === 4 && alive("cow") === 3 && alive("pig") === 2 && alive("chicken") === 3, "the animals", 10000);
  if (advisor) room?.setRoomAdvisor(arena.bot, advisor);
  const t0 = Date.now();
  const stand = standLog();
  const r = await arena.body.runProgram(`return await mc.gatherFood({ meals: 24, maxSeconds: 150 });`, { timeoutMs: 175_000 });
  const roomMade = stand.stop();
  const seconds = (Date.now() - t0) / 1000;
  const value = (r.value ?? {}) as Record<string, unknown>;
  const inv = countInventory(arena.bot.inventory.slots);
  const meals: [number, number] = [meals0, countMeals(inv)];
  t.diagnostic(JSON.stringify({ status: r.status, error: r.error, seconds, meals, free: free(), stoppedBecause: value.stoppedBecause, madeRoom: value.madeRoom, killed: value.killed }));
  t.diagnostic(JSON.stringify({ stand: roomMade }));
  assert.equal(r.status, "ok", JSON.stringify(r.error));
  return { value, room: roomMade, meals, seconds };
}

describe("8t: the inventory filling during a gathering, the request asked ahead", () => {
  test("mc.gatherFood({ meals: 24 }) from 5 free slots, the model 10 s an answer: asked ahead, thrown by at the need without a wait", async (t) => {
    const s = byRequest();
    const { room: made, meals } = await gradualCase(t, s.advisor);
    t.diagnostic(JSON.stringify({ requests: s.requests }));
    assert.ok(room, "the line has no room-making (this run is the line's)");
    const thrown = made.made.filter((d) => Array.isArray(d.thrown) && (d.thrown as unknown[]).length > 0);
    assert.ok(thrown.length >= 1, "room made");
    assert.ok(meals[1] > meals[0], `meals ${meals[0]} to ${meals[1]}`);
    // Asked ahead at the margin (3 free, or 2 when a kill's two drops came at once), as many to be freed as at the need (3).
    assert.ok(s.requests.some((q) => Number(q.free) > 1 && Number(q.slotsWanted) - Number(q.free) === 3), JSON.stringify(s.requests));
    const ready = made.made.filter((d) => d.ahead && !(d.ahead as Record<string, unknown>).dropped);
    assert.ok(ready.length >= 1, "an answer asked ahead used");
    for (const d of ready) {
      const a = d.ahead as Record<string, number>;
      // In before the need: no wait at all; still out: only its rest.
      if (a.agoMs - Number(d.waitedMs ?? 0) >= a.ms) assert.equal(Number(d.waitedMs ?? 0), 0, JSON.stringify(d));
      else assert.ok(Number(d.waitedMs) < ANSWER_MS, JSON.stringify(d));
      assert.equal((d.thrown as unknown[]).length, 3, "three stacks, as at the need");
    }
    assert.ok(s.requests.length <= made.made.length + 1, "no request wasted beyond the last one asked ahead");
    for (const k of KEPT.filter((k) => !(k in GRADUAL_OUT))) assert.ok(kept(k), `${k} kept`);
  });
});

describe("8j: the real model (ROOM8J_REAL=1)", { skip: process.env.ROOM8J_REAL !== "1" }, () => {
  test("8t: the dragon goal, the inventory filling during mc.gatherFood({ meals: 24 }): what the model throws asked ahead, and the stand", async (t) => {
    const real = await realAdvisor(DRAGON);
    const { room: made, meals } = await gradualCase(t, real.advisor);
    t.diagnostic(JSON.stringify({ answers: real.traces.map((x) => ({ ms: x.ms, usage: x.usage, free: x.free, slotsWanted: x.slotsWanted, answer: x.answer, error: x.error })) }));
    assert.ok(real.traces.length >= 1);
    assert.ok(made.made.length >= 1, "room asked for");
    assert.ok(meals[1] > meals[0], `meals ${meals[0]} to ${meals[1]}`);
  });

  test("the dragon goal at the food gathering: what it throws, the meat taken up", async (t) => {
    const real = await realAdvisor(DRAGON);
    const { value, meals, meat } = await foodCase(t, real.advisor);
    t.diagnostic(JSON.stringify({ answers: real.traces.map((x) => ({ ms: x.ms, usage: x.usage, chars: x.chars, answer: x.answer, error: x.error })) }));
    t.diagnostic(String(value.madeRoom ?? "no room made"));
    assert.ok(real.traces.length >= 1);
    assert.ok(meat >= 1 || meals[1] > meals[0], `meat ${meat}, meals ${meals[0]} to ${meals[1]}`);
  });

  test("a cocoa-bean goal at the cocoa, 64 cocoa beans carried: what it throws, the cocoa kept and taken up", async (t) => {
    await z2gInventory({ leaf_litter: ["cocoa_beans", 64] });
    await toField();
    // A jungle trunk 5 east, cocoa pods on its west side (facing the log: east).
    await fill({ x: X0 + 5, y: Y, z: Z0 }, { x: X0 + 5, y: Y + 3, z: Z0 }, "jungle_log");
    for (const dy of [0, 1, 2, 3]) await h.run(`setblock ${X0 + 4} ${Y + dy} ${Z0} minecraft:cocoa[age=2,facing=east]`);
    await eventually(() => arena.bot.blockAt(new Vec3(X0 + 4, Y + 3, Z0))?.name === "cocoa", "the cocoa at the client", 8000);
    const real = await realAdvisor({
      goal: "Collect 128 cocoa beans and bring them to the owner at the village.",
      plan: "1. [done] Find a jungle with cocoa pods\n2. [in progress] Collect cocoa beans from the pods until 128 are carried\n3. [pending] Bring them to the owner",
      step: "2. Collect cocoa beans from the pods until 128 are carried",
      packs: ["food"]
    });
    room?.setRoomAdvisor(arena.bot, real.advisor);
    const r = await arena.body.runProgram(`return await mc.collect("cocoa", 4, { maxDistance: 16 });`, { timeoutMs: 120_000 });
    t.diagnostic(JSON.stringify({ status: r.status, error: r.error, value: r.value, cocoa: count("cocoa_beans"), free: free(), answers: real.traces.map((x) => ({ ms: x.ms, usage: x.usage, chars: x.chars, answer: x.answer, error: x.error })) }));
    assert.ok(count("cocoa_beans") >= 64, `${count("cocoa_beans")} cocoa beans: none of the carried thrown out`);
  });
});
