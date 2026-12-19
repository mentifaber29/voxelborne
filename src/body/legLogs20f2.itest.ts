// Round 20f2 on the server (docs/phases/20f2.md, legLogs.ts legLogsKnobs.always and .room): z20d-s5's wood in the overworld, on
// the real place of its leg (fixtures/sites/20f-z20d-s5-savanna, read offline from a copy of server-data-5/world.z20d-s5-death's
// region files by 20f: (13419.5, 68, 17930.5), acacia trunks 8.6 and 11 off at the feet's level), laid where the death world
// had it. The vanilla profile, a run for the dragon (setEndRun), reflexes on, day; the prey hunt off (wayFoodKnobs.hunt).
// The cases (LEGLOGS20F2 a comma list, default all; LEGLOGS20F2_REPS the reps of each arm, default 4):
//   wood  (c) the run's inventory at 236.0 min (back in the overworld at 217.5 after 150 min in the Nether: 1 stick and no other
//         wood, no eye yet, 6 blaze rods, 15 pearls, 9 free slots), the bot idle between programs for LEGLOGS20F2_IDLE s (50):
//         the line (14d: only with an eye carried) takes none; the fix (some wood always in the End run's overworld) takes
//         4 logs' worth off a trunk in sight.
//   leg   (d) the run's inventory at 399.71 min on that leg (36 of 36 slots, 13 eyes, 1 stick), mc.findStronghold toward the
//         crossing for LEGLOGS20F2_SECONDS (75), a room model naming the spoil (RoomModel), the task's 40 requests used (as
//         from 270.8 min): the line (20f's take: the dig's pickup asks for room, the cap refuses) takes none; the fix makes
//         room first (the 41st request) and takes the logs.
//   net   (d) as leg, the room model naming nothing: the fix's body throws the least needed itself, then takes the logs.
// The arms: LEGLOGS20F2_ARM "line", "fix" or "both" (default both): every 20f2 knob off (20f's code) or on.
// Measured (one MEASURE line a rep): the logs carried before and after, the takes' lines, what the room threw, the requests,
// the free slots before, the deaths.
// Run with: npx tsx tools/coordinator/lockrun.ts <n> "20f2 leg logs" --limit 90 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/legLogs20f2.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import type { LlmClient, LlmRequest, LlmResponse } from "../brain/llm/types";
import { ModelRoomAdvisor, roomAdvisorKnobs } from "../brain/roomAdvisor";
import { bowKitKnobs } from "./bowKit";
import { setEndRun } from "./bowLock";
import { craftRoomKnobs } from "./craftRoom";
import { sparePickaxeKnobs } from "./earlyGear";
import { legLogsKnobs } from "./legLogs";
import { forgetRoom, makeRoomKnobs } from "./makeRoom";
import { OPEN, VANILLA, setPerception } from "./perception";
import { roomKitKnobs, setRoomAdvisor } from "./roomChoice";
import { forgetStronghold, presetStrongholdPoint } from "./strongholdSearch";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, unloadSite } from "./testing/siteFixture";
import { wayFoodKnobs } from "./wayFood";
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
const ONLY = (process.env.LEGLOGS20F2 ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.LEGLOGS20F2_REPS ?? 4);
const SECONDS = Number(process.env.LEGLOGS20F2_SECONDS ?? 75);
const IDLE = Number(process.env.LEGLOGS20F2_IDLE ?? 50);
const ARMS = ((): Array<"line" | "fix"> => {
  const a = (process.env.LEGLOGS20F2_ARM ?? "both").trim().toLowerCase();
  return a === "line" ? ["line"] : a === "fix" ? ["fix"] : ["line", "fix"];
})();
const CROSSING = { x: 12000, z: 16480 };
const SITE_NAME = "20f-z20d-s5-savanna";
const FEET = { x: 13419.5, y: 68, z: 17930.5 };

/** Worn as the trace had it: the iron set in the overworld, a shield in the off hand. */
const WORN: Array<[string, string]> = [["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]];
const WORN_COUNT: Record<string, number> = { iron_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, shield: 1 };
/** z20d-s5 at 236.04 min (state), the worn set and a shield included. */
const Z20D_236: Record<string, number> = { iron_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, stick: 1, ender_pearl: 15, acacia_door: 3, coal: 12, raw_iron: 13, golden_boots: 1, bone: 7, arrow: 6, flint_and_steel: 1, blaze_rod: 6, stone_sword: 1, raw_gold: 2, water_bucket: 1, blackstone: 4, soul_sand: 73, feather: 1, gravel: 8, oak_boat: 2, soul_soil: 31, warped_nylium: 1, gold_nugget: 8, iron_sword: 1, rotten_flesh: 1, crafting_table: 1, bread: 8, netherrack: 3, shield: 1 };
/** z20d-s5 at 399.71 min (state) on the leg at (13429, 64, 17932): 36 stacks with the worn ones on. */
const Z20D_400: Record<string, number> = { iron_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, coal: 14, blaze_powder: 3, nether_bricks: 2, oak_boat: 1, shield: 2, feather: 25, brown_wool: 2, furnace: 1, arrow: 23, string: 5, blaze_rod: 1, iron_ingot: 1, bone: 9, warped_roots: 3, stick: 1, rotten_flesh: 4, flint: 1, blackstone: 2, wheat_seeds: 2, cooked_beef: 1, soul_sand: 9, gold_ingot: 1, water_bucket: 1, stone_sword: 1, gold_nugget: 8, cooked_porkchop: 16, golden_helmet: 1, cobbled_deepslate: 9, dirt: 1, ender_pearl: 3, stone_pickaxe: 1, crafting_table: 1, granite: 20, cooked_mutton: 7, netherrack: 64, ender_eye: 13 };

/** The spoil the run's model named (its answers of 15 to 270 min), in its order. */
const SPOIL_NAMED = ["rotten_flesh", "warped_roots", "soul_sand", "soul_soil", "bone", "wheat_seeds", "warped_nylium", "granite", "dirt", "leather", "raw_copper"];

/** The room's model, scripted: reads the request's inventory and names its spoil (or nothing). */
class RoomModel implements LlmClient {
  readonly name = "fake:room20f2";
  requests = 0;
  constructor(private readonly names: boolean) {}
  async complete(request: LlmRequest): Promise<LlmResponse> {
    this.requests += 1;
    const text = request.items.map((i) => (i.type === "user" ? i.text : "")).join("\n");
    const line = /Inventory, slot by slot: (.*)\.$/m.exec(text)?.[1] ?? "";
    const inv: Record<string, number> = {};
    for (const part of line.split("; ")) {
      const m = /^([a-z0-9_]+) (\d+)/.exec(part.trim());
      if (m) inv[m[1]] = (inv[m[1]] ?? 0) + Number(m[2]);
    }
    const items = this.names ? SPOIL_NAMED.filter((n) => (inv[n] ?? 0) > 0).slice(0, 3).map((n) => ({ item: n, count: inv[n] })) : [];
    const reason = items.length > 0 ? "not needed for the stronghold or the End" : "everything carried is End kit";
    return { items: [{ type: "tool_call", callId: `room_${this.requests}`, name: "throw_out", arguments: JSON.stringify({ items, reason }) }], usage: { inputTokens: 2000, outputTokens: 80, cachedInputTokens: 0 } } as LlmResponse;
  }
}

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
let laid = false;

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
  const c: Record<string, number> = {};
  for (const i of arena.bot.inventory.items()) c[i.name] = (c[i.name] ?? 0) + i.count;
  return c;
}
const logsOf = (c: Record<string, number>): number => Object.entries(c).reduce((n, [k, v]) => n + (/_log$/.test(k) ? v : 0), 0);
const free = (): number => {
  let n = 0;
  for (let i = arena.bot.inventory.inventoryStart; i < arena.bot.inventory.inventoryEnd; i++) if (!arena.bot.inventory.slots[i]) n++;
  return n;
};

before(async () => {
  arena = await openArena("LegLogsBot20f2");
  await cmd("difficulty easy");
  setPerception(arena.bot, VANILLA);
  setEndRun(arena.bot, true);
  wayFoodKnobs.hunt = false;
});

after(async () => {
  arena?.body.reflexes.stop();
  setArm("fix");
  wayFoodKnobs.hunt = true;
  if (arena) {
    setRoomAdvisor(arena.bot, null);
    setEndRun(arena.bot, false);
    setPerception(arena.bot, OPEN);
    forgetStronghold(arena.bot);
    if (laid) await unloadSite(ow, readSite(SITE_NAME)).catch(() => undefined);
  }
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The place as the death world had it (laid once, patched back each rep), the bot at the leg's spot, healed, day, nothing about. */
async function atThePlace(): Promise<void> {
  const SITE = readSite(SITE_NAME);
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await cmd("time set day");
  await cmd("weather clear");
  if (!laid) {
    await cmd("effect give {bot} minecraft:slow_falling 60 0 true");
    await ow(`tp {bot} ${FEET.x} ${SITE.kept.y1 + 40} ${FEET.z}`);
    await eventually(() => Math.hypot(bot.entity.position.x - FEET.x, bot.entity.position.z - FEET.z) < 1 && !!bot.blockAt(new Vec3(FEET.x + 6, FEET.y, FEET.z + 6)), "the bot over the place, its chunks in", 60000);
    await sleep(1500);
    await laySite(ow, SITE);
    laid = true;
    await sleep(2000);
  }
  await ow(`tp {bot} ${FEET.x} ${FEET.y} ${FEET.z}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(FEET.x, FEET.y, FEET.z)) < 1.2, "the bot at the place", 20000);
  const K = SITE.kept;
  await eventually(() => [[K.x0, K.y0, K.z0], [K.x1, K.y1, K.z1], [K.x0, K.y1, K.z1], [K.x1, K.y0, K.z0]].every(([x, y, z]) => !!bot.blockAt(new Vec3(x, y, z))), "the box's chunks at the client", 30000);
  await sleep(500);
  await patchSite(ow, SITE, (p) => bot.blockAt(p), 3, 800);
  await ow(`tp {bot} ${FEET.x} ${FEET.y} ${FEET.z}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(FEET.x, FEET.y, FEET.z)) < 0.8 && bot.entity.onGround, "the bot on its spot", 15000);
  for (const type of ["zombie", "skeleton", "creeper", "spider", "enderman", "witch", "husk", "item", "sheep", "cow", "pig", "chicken", "rabbit"]) await cmd(`execute at {bot} run kill @e[type=${type},distance=..64]`).catch(() => undefined);
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 20 true");
}

/** The inventory given, the worn pieces put on; checked. */
async function kit(inventory: Record<string, number>): Promise<void> {
  await cmd("clear {bot}");
  await eventually(() => arena.bot.inventory.items().length === 0, "an empty inventory");
  for (const [name, total] of Object.entries(inventory)) {
    const n = total - (WORN_COUNT[name] ?? 0);
    if (n > 0) await cmd(`give {bot} minecraft:${name} ${n}`);
  }
  for (const [slot, item] of WORN) await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  await eventually(() => Object.entries(inventory).every(([name, total]) => (carried()[name] ?? 0) === total - (WORN_COUNT[name] ?? 0)), "the kit", 10000);
  await cmd("execute at {bot} run kill @e[type=item,distance=..16]");
  await sleep(600);
}

type Case = "wood" | "leg" | "net";

async function rep(c: Case, arm: "line" | "fix", n: number): Promise<Record<string, unknown>> {
  setArm(arm);
  await atThePlace();
  await kit(c === "wood" ? Z20D_236 : Z20D_400);
  forgetRoom(arena.bot);
  forgetStronghold(arena.bot);
  const model = new RoomModel(c !== "net");
  const advisor = new ModelRoomAdvisor({ llm: model, signal: new AbortController().signal, context: () => ({ goal: "Kill the ender dragon.", plan: "", step: "6. Find the stronghold", packs: [] }), count: () => undefined, trace: () => undefined });
  // From 270.8 min the run's task had used its 40 (the line's cap).
  (advisor as unknown as { calls: number }).calls = c === "wood" ? 0 : 40;
  setRoomAdvisor(arena.bot, advisor);
  const before = carried();
  const freeBefore = free();
  const lines: string[] = [];
  const onLine = (line: string): void => {
    lines.push(line);
  };
  const reflexLines: string[] = [];
  const onRoom = (d: unknown): void => {
    reflexLines.push(`room_made ${JSON.stringify(d).slice(0, 240)}`);
  };
  arena.bot.on("stronghold_search" as never, onLine as never);
  arena.bot.on("room_made" as never, onRoom as never);
  const t0 = Date.now();
  let out: Awaited<ReturnType<typeof arena.body.runProgram>> | null = null;
  const cursor = arena.body.events.cursor();
  arena.body.reflexes.start();
  try {
    if (c === "wood") {
      // Between programs: the chores' time; the bot stays idle as between the model's turns.
      await eventually(() => logsOf(carried()) >= 4, "logs taken", IDLE * 1000).catch(() => undefined);
      await sleep(1500);
    } else {
      presetStrongholdPoint(arena.bot, CROSSING, "the lines", 2);
      out = await arena.body.runProgram(`const r = await mc.findStronghold({maxSeconds:${SECONDS}}); return r;`, { timeoutMs: (SECONDS + 60) * 1000 });
    }
  } finally {
    arena.bot.removeListener("stronghold_search" as never, onLine as never);
    arena.bot.removeListener("room_made" as never, onRoom as never);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    setRoomAdvisor(arena.bot, null);
  }
  const has = carried();
  const events = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail.slice(0, 160)}`] : []));
  const data = {
    freeBefore,
    status: out?.status ?? "idle",
    error: out?.error ? `${out.error.code}: ${out.error.message}`.slice(0, 200) : null,
    logs: { before: logsOf(before), after: logsOf(has) },
    takes: lines.filter((l) => l.startsWith("on the way, wood")).map((l) => l.slice(0, 260)),
    room: reflexLines.slice(0, 6),
    reflexes: events.filter((e) => /^(room|leg_logs|early_gear|pickaxe)/.test(e)).slice(0, 8),
    requests: model.requests,
    pickaxes: Object.entries(has).filter(([k]) => k.endsWith("_pickaxe")).map(([k, v]) => `${v} ${k}`),
    seconds: Math.round((Date.now() - t0) / 100) / 10,
    deaths: out?.death ? 1 : 0
  };
  console.log(`MEASURE ${TAG} ${arm} ${c} ${n} ${JSON.stringify(data)}`);
  return data;
}

for (const c of ["wood", "leg", "net"] as Case[]) {
  test(`${c}: z20d-s5's wood on the savanna of its leg, line against fix`, { skip: !want(c), timeout: REPS * ARMS.length * (Math.max(SECONDS, IDLE) + 180) * 1000 + 300000 }, async (t) => {
    for (const arm of ARMS) {
      for (let n = 1; n <= REPS; n++) {
        const d = await rep(c, arm, n);
        t.diagnostic(`${arm} ${n} ${JSON.stringify(d)}`);
        const logs = d.logs as { before: number; after: number };
        if (c !== "wood") assert.equal(d.freeBefore, 0, "36 of 36 slots, as in the trace");
        if (arm === "line") assert.equal(logs.after, logs.before, "the line takes no logs");
        else assert.ok(logs.after - logs.before >= 1, `the fix takes logs: ${JSON.stringify(d)}`);
      }
    }
  });
}
