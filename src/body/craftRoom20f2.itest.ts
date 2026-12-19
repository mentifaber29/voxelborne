// Round 20f2 on the server (docs/phases/20f2.md): the owner's word of 2026-12-04 on 20f's room questions, measured
// with z20d-s5's own inventories (snap-58b554ce, server 5: 0 free slots from about 301 min, the task's 40 room requests used up
// at 270.8, 113 needs refused by that cap from 286.5 to 499.8). The sky arena, the inventory as the trace's state record had
// it (iron armour and a golden helmet worn, a shield in the off hand), the End run (setEndRun), reflexes off (the arena's), a
// room model of the test's own (RoomModel: ModelRoomAdvisor over a scripted client that reads the request's inventory and names
// the spoil in it, as the run's model did in 35 of its 40 answers; or fails; or names nothing; or names the rods and powder).
// The cases (CRAFT20F2 a comma list, default all; CRAFT20F2_REPS the reps of each arm, default 4):
//   rods     (a) 340.2 min, craft("blaze_powder", 14); craft("ender_eye", 14) with 7 rods, the task's 40 requests used: the line
//            (20f) refuses at once, no request; the fix asks the 41st, throws what the model names, crafts.
//   table    (a) 383.9 min, craft("arrow", 4); craft("stick", 4); craft("bow", 1) with 14 acacia planks (the arrows' table needs
//            a slot), the 40 used: as rods.
//   past     (a) the room between programs (makeRoom as the chore calls it) six times in a row, the inventory full again each
//            time, the task's requests at 37: the line asks 3 and refuses 3 (the cap); the fix asks all 6.
//   keep     (a) the room between programs in the End run, the model naming the 1 blaze rod and 3 blaze powder of 383.9's
//            inventory beside the rotten flesh: the line throws them; the fix keeps them.
//   noanswer (b) rods' craft, the model failing (a 503): the line refuses; the fix asks, then throws the least needed itself
//            (10l's leastNeeded: the spoil first, 3 soul sand) and crafts.
//   nothing  (b) rods' craft, the model naming nothing ("all End kit"): as noanswer.
// The arms: CRAFT20F2_ARM "line", "fix" or "both" (default both): every 20f2 knob off (20f's code, main df99d259) or on.
// Measured (one MEASURE line a rep): the outcome, the error, the requests to the model, what is carried of the case's items,
// what lies on the ground, what the room threw.
// Run with: npx tsx tools/coordinator/lockrun.ts <n> "20f2 craft room" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/craftRoom20f2.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { LlmClient, LlmRequest, LlmResponse } from "../brain/llm/types";
import { ModelRoomAdvisor, roomAdvisorKnobs } from "../brain/roomAdvisor";
import { bowKitKnobs } from "./bowKit";
import { setEndRun } from "./bowLock";
import { craftRoomKnobs } from "./craftRoom";
import { sparePickaxeKnobs } from "./earlyGear";
import { legLogsKnobs } from "./legLogs";
import { forgetRoom, makeRoom, makeRoomKnobs, roomWords } from "./makeRoom";
import { roomKitKnobs, setRoomAdvisor } from "./roomChoice";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { woodReserveKnobs } from "./woodReserve";

// room1 (roomChoice.ts roomKitKnobs, bowKit.ts bowKitKnobs): this file pins older rounds' cases on their own inventories (bones,
// spider eyes, plain blocks between the kit's 32 and 192, string and no bow in the End run), so room1's rules are at their line
// here; room1.itest.ts measures them against it.
roomKitKnobs.plain = false;
roomKitKnobs.junkFirst = false;
bowKitKnobs.anywhere = false;
bowKitKnobs.string = false;
bowKitKnobs.bow = false;

const TAG = "[20f2]";
const ONLY = (process.env.CRAFT20F2 ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.CRAFT20F2_REPS ?? 4);
const ARMS = ((): Array<"line" | "fix"> => {
  const a = (process.env.CRAFT20F2_ARM ?? "both").trim().toLowerCase();
  return a === "line" ? ["line"] : a === "fix" ? ["fix"] : ["line", "fix"];
})();

const WORN: Array<[string, string]> = [["armor.head", "golden_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]];
const WORN_COUNT: Record<string, number> = { golden_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, shield: 1 };
/** z20d-s5 at 340.2 min (state: before craft("blaze_powder", 14)), as craftRoom20f.itest.ts has it. */
const Z20D_340 = { golden_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, coal: 14, ender_pearl: 15, acacia_door: 3, shield: 3, stick: 2, brown_wool: 2, furnace: 1, arrow: 7, string: 1, blaze_rod: 7, iron_ingot: 1, cooked_beef: 2, acacia_log: 7, oak_log: 7, rotten_flesh: 4, feather: 27, oak_boat: 2, wheat_seeds: 2, soul_sand: 3, gold_ingot: 1, water_bucket: 1, flint: 3, gold_nugget: 8, cooked_porkchop: 16, iron_helmet: 1, netherrack: 51, cobbled_deepslate: 40, cooked_chicken: 18, blackstone: 3, cooked_mutton: 8, stone_pickaxe: 2, cobblestone: 35, iron_sword: 1 };
/** z20d-s5 at 383.85 min (state: before craft("arrow", 4)). */
const Z20D_384 = { golden_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, coal: 14, blaze_powder: 3, nether_bricks: 2, acacia_planks: 14, shield: 2, feather: 25, brown_wool: 2, furnace: 1, arrow: 19, string: 5, blaze_rod: 1, iron_ingot: 1, bone: 5, blackstone: 5, oak_log: 2, rotten_flesh: 4, flint: 1, stick: 1, wheat_seeds: 2, cooked_beef: 1, soul_sand: 9, gold_ingot: 1, water_bucket: 1, ender_eye: 14, gold_nugget: 8, cooked_porkchop: 16, iron_helmet: 1, warped_roots: 3, stone_pickaxe: 1, ender_pearl: 3, netherrack: 128, cooked_chicken: 1, cooked_mutton: 7, oak_boat: 1, stone_sword: 1 };

/** The spoil the run's model named (its answers of 15 to 270 min), in its order. */
const SPOIL_NAMED = ["rotten_flesh", "warped_roots", "soul_sand", "soul_soil", "bone", "wheat_seeds", "warped_nylium", "granite", "dirt", "leather", "raw_copper"];
/** What the past case fills the inventory with again before each need: junk the model names too. */
const REFILL = ["gravel", "andesite", "diorite", "tuff", "calcite", "sand", "red_sand", "clay_ball", "kelp", "cobweb", "dead_bush", "poppy", "dandelion", "oak_sapling", "birch_sapling", "spruce_sapling", "dirt", "granite"];
const NAMED = [...SPOIL_NAMED, ...REFILL];
type Mode = "answers" | "fails" | "nothing" | "rods";

/** The inventory as the request lists it ("Inventory, slot by slot: a 1; b 2 (uses 3/4)."), summed by item. */
function requestInventory(request: LlmRequest): Record<string, number> {
  const text = request.items.map((i) => (i.type === "user" ? i.text : "")).join("\n");
  const line = /Inventory, slot by slot: (.*)\.$/m.exec(text)?.[1] ?? "";
  const out: Record<string, number> = {};
  for (const part of line.split("; ")) {
    const m = /^([a-z0-9_]+) (\d+)/.exec(part.trim());
    if (m) out[m[1]] = (out[m[1]] ?? 0) + Number(m[2]);
  }
  return out;
}

/** The room's model, scripted: reads the request's inventory and answers as the mode says. */
class RoomModel implements LlmClient {
  readonly name = "fake:room20f2";
  requests = 0;
  constructor(private readonly mode: Mode) {}
  async complete(request: LlmRequest): Promise<LlmResponse> {
    this.requests += 1;
    const usage = { inputTokens: 2000, outputTokens: 80, cachedInputTokens: 0 };
    if (this.mode === "fails") throw new Error("503 from the provider (the test's)");
    const inv = requestInventory(request);
    let items: Array<{ item: string; count: number }> = [];
    if (this.mode === "answers") items = NAMED.filter((n) => (inv[n] ?? 0) > 0).slice(0, 3).map((n) => ({ item: n, count: inv[n] }));
    if (this.mode === "rods") items = ["blaze_rod", "blaze_powder", "rotten_flesh"].filter((n) => (inv[n] ?? 0) > 0).map((n) => ({ item: n, count: inv[n] }));
    const reason = items.length > 0 ? "not needed for the stronghold or the End" : "everything carried is End kit";
    return { items: [{ type: "tool_call", callId: `room_${this.requests}`, name: "throw_out", arguments: JSON.stringify({ items, reason }) }], usage } as LlmResponse;
  }
}

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);

function setArm(arm: "line" | "fix"): void {
  const on = arm === "fix";
  roomAdvisorKnobs.uncapped = on;
  makeRoomKnobs.net = on;
  makeRoomKnobs.again = on;
  makeRoomKnobs.endKeeps = on;
  craftRoomKnobs.make = on;
  woodReserveKnobs.endRun = on;
  legLogsKnobs.always = on;
  legLogsKnobs.room = on;
  sparePickaxeKnobs.room = on;
}

function carried(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of arena.bot.inventory.items()) out[item.name] = (out[item.name] ?? 0) + item.count;
  return out;
}

function onTheGround(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const e of Object.values(arena.bot.entities)) {
    if (e.name !== "item" || !arena.bot.entity || e.position.distanceTo(arena.bot.entity.position) > 16) continue;
    const it = (e as unknown as { getDroppedItem?: () => { name: string; count: number } | null }).getDroppedItem?.();
    if (it) out[it.name] = (out[it.name] ?? 0) + it.count;
  }
  return out;
}

const free = (): number => {
  let n = 0;
  for (let i = arena.bot.inventory.inventoryStart; i < arena.bot.inventory.inventoryEnd; i++) if (!arena.bot.inventory.slots[i]) n++;
  return n;
};

before(async () => {
  arena = await openArena("CraftRoomBot20f2");
  await cmd("difficulty easy");
  setEndRun(arena.bot, true);
});

after(async () => {
  setArm("fix");
  if (arena) {
    setRoomAdvisor(arena.bot, null);
    setEndRun(arena.bot, false);
  }
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The inventory given (the worn pieces put on), checked; then the items on the ground cleared. */
async function kit(inventory: Record<string, number>): Promise<void> {
  await arena.reset();
  for (const [name, total] of Object.entries(inventory)) {
    const n = total - (WORN_COUNT[name] ?? 0);
    if (n > 0) await cmd(`give {bot} minecraft:${name} ${n}`);
  }
  for (const [slot, item] of WORN) await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  await eventually(() => Object.entries(inventory).every(([name, total]) => (carried()[name] ?? 0) === total - (WORN_COUNT[name] ?? 0)), "the kit", 10000);
  await cmd("kill @e[type=item]");
  await sleep(800);
}

/** A room advisor over the scripted model, `used` requests of the task already made. */
function advisorOf(model: RoomModel, used: number): ModelRoomAdvisor {
  const advisor = new ModelRoomAdvisor({ llm: model, signal: new AbortController().signal, context: () => ({ goal: "Kill the ender dragon.", plan: "", step: "5. Craft eyes of ender and find the stronghold", packs: [] }), count: () => undefined, trace: () => undefined });
  (advisor as unknown as { calls: number }).calls = used;
  return advisor;
}

interface Case {
  name: string;
  inventory: Record<string, number>;
  mode: Mode;
  used: number;
  watch: string[];
  run: (rep: number) => Promise<Record<string, unknown>>;
}

/** A program of the model's in the case's inventory. */
function programCase(name: string, inventory: Record<string, number>, mode: Mode, used: number, program: string, watch: string[]): Case {
  return {
    name,
    inventory,
    mode,
    used,
    watch,
    run: async () => {
      const out = await arena.body.runProgram(program, { timeoutMs: 120000 });
      return { status: out.status, error: out.error ? `${out.error.code}: ${out.error.message}`.slice(0, 400) : null, seconds: Math.round(out.durationMs / 100) / 10, room: out.events.flatMap((e) => (e.type === "reflex" && e.name === "room" ? [e.detail.slice(0, 200)] : [])) };
    }
  };
}

const RODS = "await mc.craft('blaze_powder',14); await mc.craft('ender_eye',14); return {inv:mc.inventory()};";
const TABLE = "const a=await mc.craft('arrow',4);\nlog('Made extra arrows from the flint',a);\nconst sticks=await mc.craft('stick',4);\nlog('Made bow sticks',sticks);\nconst bow=await mc.craft('bow',1);\nlog('Crafted bow',bow);\nreturn mc.inventory();";

/** The room between programs, as the chore calls it. */
async function between(): Promise<string> {
  const made = await makeRoom(arena.body.context(), { asking: "between programs", quiet: true });
  return roomWords(made);
}

const CASES: Case[] = [
  programCase("rods", Z20D_340, "answers", 40, RODS, ["blaze_rod", "blaze_powder", "ender_pearl", "ender_eye"]),
  programCase("table", Z20D_384, "answers", 40, TABLE, ["acacia_planks", "crafting_table", "arrow", "stick", "bow"]),
  {
    name: "past",
    inventory: Z20D_384,
    mode: "answers",
    used: 37,
    watch: ["rotten_flesh", "warped_roots", "soul_sand", "bone", "wheat_seeds"],
    run: async () => {
      const words: string[] = [];
      // Six needs in a row, the inventory filled again before each (the spoil thrown comes back as new kinds of it).
      let k = 0;
      for (let i = 0; i < 6; i++) {
        while (free() > 0 && k < REFILL.length) {
          await cmd(`give {bot} minecraft:${REFILL[k++]} 1`);
          await sleep(150);
        }
        await eventually(() => free() === 0, "full again", 5000).catch(() => undefined);
        await cmd("kill @e[type=item]");
        words.push(await between());
      }
      return { needs: words };
    }
  },
  {
    name: "keep",
    inventory: Z20D_384,
    mode: "rods",
    used: 0,
    watch: ["blaze_rod", "blaze_powder", "rotten_flesh"],
    run: async () => ({ room: await between() })
  },
  programCase("noanswer", Z20D_340, "fails", 0, RODS, ["blaze_rod", "blaze_powder", "ender_pearl", "ender_eye", "soul_sand", "rotten_flesh"]),
  programCase("nothing", Z20D_340, "nothing", 0, RODS, ["blaze_rod", "blaze_powder", "ender_pearl", "ender_eye", "soul_sand", "rotten_flesh"])
];

async function runCase(c: Case, arm: "line" | "fix", rep: number): Promise<Record<string, unknown>> {
  setArm(arm);
  await kit(c.inventory);
  forgetRoom(arena.bot);
  const model = new RoomModel(c.mode);
  const advisor = advisorOf(model, c.used);
  setRoomAdvisor(arena.bot, advisor);
  const freeBefore = free();
  let out: Record<string, unknown>;
  try {
    out = await c.run(rep);
  } finally {
    setRoomAdvisor(arena.bot, null);
  }
  await sleep(1500);
  const have = carried();
  const data = { freeBefore, ...out, requests: model.requests, used: advisor.used(), carried: Object.fromEntries(c.watch.map((w) => [w, have[w] ?? 0])), ground: onTheGround() };
  console.log(`MEASURE ${TAG} ${arm} ${c.name} ${rep} ${JSON.stringify(data)}`);
  return data;
}

for (const c of CASES) {
  test(`${c.name}: z20d-s5's inventory, line against fix`, { skip: !want(c.name), timeout: REPS * ARMS.length * 150000 + 60000 }, async (t) => {
    for (const arm of ARMS) {
      for (let rep = 1; rep <= REPS; rep++) {
        const d = await runCase(c, arm, rep);
        t.diagnostic(`${arm} ${rep} ${JSON.stringify(d)}`);
        const k = d.carried as Record<string, number>;
        const g = d.ground as Record<string, number>;
        assert.equal(d.freeBefore, 0, "no free slot, as in the trace");
        if (c.name === "rods" || c.name === "noanswer" || c.name === "nothing") {
          if (arm === "line") {
            assert.match(String(d.error), /^inventory_full: cannot craft blaze_powder: no room/);
            assert.deepEqual([k.blaze_rod, k.ender_pearl, k.ender_eye], [7, 15, 0], "20f: nothing used, nothing made");
            if (c.name === "rods") assert.equal(d.requests, 0, "the cap: no request");
          } else {
            assert.equal(d.status, "ok", String(d.error));
            assert.deepEqual([k.blaze_rod, k.blaze_powder, k.ender_eye, g.blaze_rod ?? 0, g.blaze_powder ?? 0, g.ender_eye ?? 0], [0, 0, 14, 0, 0, 0], "every rod made powder, every powder an eye, none on the ground");
            assert.ok((d.requests as number) >= 1, "the model asked first (8t's request ahead may follow the throw)");
            if (c.name !== "rods") assert.equal(k.soul_sand, 0, "the body's own throw: the spoil first (3 soul sand)");
          }
        } else if (c.name === "table") {
          if (arm === "line") assert.match(String(d.error), /^inventory_full: cannot craft crafting_table: no room/);
          else {
            assert.equal(d.status, "ok", String(d.error));
            assert.equal(k.bow, 1);
            assert.equal(g.crafting_table ?? 0, 0);
          }
        } else if (c.name === "past") {
          const needs = d.needs as string[];
          // The need and 8t's request ahead count alike (one request a need at most: the need throws by the answer ahead).
          if (arm === "line") {
            assert.equal(d.used, 40, "37 to the cap");
            assert.ok(needs.some((n) => /used up/.test(n)), `then the cap: ${needs.join(" | ")}`);
          } else {
            assert.ok((d.used as number) > 40, `past 40: ${String(d.used)}`);
            assert.ok(needs.every((n) => /^threw out /.test(n)), needs.join(" | "));
          }
        } else if (c.name === "keep") {
          if (arm === "line") assert.deepEqual([k.blaze_rod, k.blaze_powder], [0, 0], "the line throws what the model names");
          else {
            assert.deepEqual([k.blaze_rod, k.blaze_powder, k.rotten_flesh], [1, 3, 0], "rods and powder kept, the flesh thrown");
            assert.equal((g.blaze_rod ?? 0) + (g.blaze_powder ?? 0), 0);
          }
        }
      }
    }
  });
}
