// Round dia1 on the server (docs/phases/dia1.md, diamondPlan.ts and diamondGear.ts): the owner's word of 2026-12-07, "when the
// model wants to throw such things away, it should upgrade its gear automatically first, as far as the diamonds go, and throw
// the rest away". z22a (snap 69573e66) threw 7 and then 11 diamonds at y -54 in full iron with an iron pickaxe and an iron
// sword, the room's model naming them. The sky arena (the Nether case on a walled netherrack site), a room model of the test's
// own (RoomModel: ModelRoomAdvisor over a scripted client that names every diamond the request shows, the lapis and the
// redstone, as z22a's model named the diamonds beside the tuff), full iron worn and a shield in the off hand.
// The cases (DIA1 a comma list, default all; DIA1_REPS the reps of each arm, default 3):
//   between  34 stacks (2 free), 18 diamonds, an iron sword, an iron and a stone pickaxe, a table, wood and 3 sticks: the reflexes
//            on, no program (the quiet moment between programs). The line: the room's chore asks the model and throws the 18
//            diamonds. The fix: the diamond gear first (the boots, the sword, the chestplate, the pickaxe: 17 diamonds; the iron
//            pieces replaced thrown while room is short, the iron pickaxe kept), then the room's chore throws what the model names
//            of the rest (the last diamond).
//   nether   the same in the Nether, the golden helmet worn and the iron one carried, 11 diamonds: the line throws them; the fix
//            makes the boots and the sword and a diamond helmet that is carried (the golden one stays on), 0 left.
//   program  36 stacks (0 free), 18 diamonds: a program's craft with no room for its result (20f2's net, z22a's room need inside
//            a call), the reflexes off; then the quiet moment. The line: the model's answer throws the diamonds in the program.
//            The fix: the request does not show them and the throw keeps them; the quiet moment after makes the gear.
// The arms: DIA1_ARM "line", "fix" or "both" (default both): diamondGearKnobs.make and .room both off or both on.
// Measured (one MEASURE line a rep): the armour worn, the diamond gear made and its diamonds, the diamonds carried and on the
// ground, what else lies there, the model's requests, the reactions' words, the seconds to the end.
// Run with: npm run test:file -- --keep src/body/diamondGearDia1.itest.ts (DIA1=..., DIA1_ARM=..., DIA1_REPS=... before it)
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { LlmClient, LlmRequest, LlmResponse } from "../brain/llm/types";
import { ModelRoomAdvisor } from "../brain/roomAdvisor";
import { normalizeDimension } from "../core/worldState";
import { bowKitKnobs } from "./bowKit";
import { forgetDiamondFailures } from "./diamondGear";
import { diamondGearKnobs } from "./diamondPlan";
import { forgetRoom } from "./makeRoom";
import { roomKitKnobs, setRoomAdvisor } from "./roomChoice";
import { openArena, type Arena } from "./testing/arena";
import { fillIn, inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";

// room1 (roomChoice.ts roomKitKnobs, bowKit.ts bowKitKnobs): this file pins older rounds' cases on their own inventories (bones,
// spider eyes, plain blocks between the kit's 32 and 192, string and no bow in the End run), so room1's rules are at their line
// here; room1.itest.ts measures them against it.
roomKitKnobs.plain = false;
roomKitKnobs.junkFirst = false;
bowKitKnobs.anywhere = false;
bowKitKnobs.string = false;
bowKitKnobs.bow = false;

const TAG = "[dia1]";
const ONLY = (process.env.DIA1 ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.DIA1_REPS ?? 3);
const ARMS = ((): Array<"line" | "fix"> => {
  const a = (process.env.DIA1_ARM ?? "both").trim().toLowerCase();
  return a === "line" ? ["line"] : a === "fix" ? ["fix"] : ["line", "fix"];
})();

/** 34 stacks: z22a's gear at 83 min (full iron worn, an iron pickaxe and sword, a stone pickaxe), its 18 diamonds, a table, wood. */
const BETWEEN: Array<[string, number]> = [
  ["diamond", 18], ["iron_sword", 1], ["iron_pickaxe", 1], ["stone_pickaxe", 1], ["crafting_table", 1], ["oak_log", 10], ["oak_planks", 19], ["stick", 3],
  ["iron_ingot", 13], ["coal", 15], ["cooked_porkchop", 20], ["cooked_beef", 5], ["cooked_chicken", 5], ["cooked_mutton", 8], ["shield", 1], ["shield", 1],
  ["oak_door", 3], ["oak_boat", 1], ["oak_boat", 1], ["flint", 5], ["water_bucket", 1], ["cobblestone", 64], ["cobblestone", 64], ["lapis_lazuli", 23],
  ["redstone", 30], ["feather", 3], ["flint_and_steel", 1], ["clay_ball", 16], ["bone", 6], ["amethyst_shard", 4], ["copper_ingot", 5], ["paper", 3],
  ["sugar_cane", 4], ["brick", 4]
];
/** The Nether's 34: 11 diamonds, the iron helmet carried (the golden one worn) in the brick's place. */
const NETHER: Array<[string, number]> = BETWEEN.map(([n, c]): [string, number] => (n === "diamond" ? [n, 11] : n === "brick" ? ["iron_helmet", 1] : [n, c]));
/** 36 stacks, no free slot. */
const FULL: Array<[string, number]> = [...BETWEEN, ["leather", 3], ["string", 2]];

const IRON: Array<[string, string]> = [["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]];
const NETHER_WORN: Array<[string, string]> = IRON.map(([s, i]): [string, string] => (s === "armor.head" ? [s, "golden_helmet"] : [s, i]));

/** The Nether site: a netherrack floor 2·half+1 across at top-1, air to top+8, barriers round and over it (goldHelmet8r.itest.ts's). */
const SITE = { x: 1760, z: 1760, top: 40, half: 8 };

/** The room's model, scripted: every diamond the request shows, the lapis and the redstone (z22a named the diamonds beside the tuff). */
class RoomModel implements LlmClient {
  readonly name = "fake:dia1";
  requests = 0;
  shown: string[] = [];
  async complete(request: LlmRequest): Promise<LlmResponse> {
    this.requests += 1;
    const text = request.items.map((i) => (i.type === "user" ? i.text : "")).join("\n");
    const line = /Inventory, slot by slot: (.*)\.$/m.exec(text)?.[1] ?? "";
    const inv: Record<string, number> = {};
    for (const part of line.split("; ")) {
      const m = /^([a-z0-9_]+) (\d+)/.exec(part.trim());
      if (m) inv[m[1]] = (inv[m[1]] ?? 0) + Number(m[2]);
    }
    this.shown.push(`diamond ${inv.diamond ?? 0}`);
    const items = ["diamond", "lapis_lazuli", "redstone"].filter((n) => (inv[n] ?? 0) > 0).map((n) => ({ item: n, count: inv[n] }));
    const usage = { inputTokens: 2000, outputTokens: 80, cachedInputTokens: 0 };
    return { items: [{ type: "tool_call", callId: `room_${this.requests}`, name: "throw_out", arguments: JSON.stringify({ items, reason: "not used by the goal, plan, base kit, or pack kit lines" }) }], usage } as LlmResponse;
  }
}

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);

/** The 36 slots by name. */
function carried(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of arena.bot.inventory.items()) out[item.name] = (out[item.name] ?? 0) + item.count;
  return out;
}

const free = (): number => {
  let n = 0;
  for (let i = arena.bot.inventory.inventoryStart; i < arena.bot.inventory.inventoryEnd; i++) if (!arena.bot.inventory.slots[i]) n++;
  return n;
};

const worn = (): Record<string, string | null> => {
  const at = (i: number): string | null => arena.bot.inventory.slots[i]?.name ?? null;
  return { head: at(5), torso: at(6), legs: at(7), feet: at(8), offhand: at(45) };
};

function onTheGround(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const e of Object.values(arena.bot.entities)) {
    if (e.name !== "item" || !arena.bot.entity || e.position.distanceTo(arena.bot.entity.position) > 24) continue;
    const it = (e as unknown as { getDroppedItem?: () => { name: string; count: number } | null }).getDroppedItem?.();
    if (it) out[it.name] = (out[it.name] ?? 0) + it.count;
  }
  return out;
}

const COST: Readonly<Record<string, number>> = { diamond_boots: 4, diamond_sword: 2, diamond_chestplate: 8, diamond_leggings: 7, diamond_helmet: 5, diamond_pickaxe: 3 };

/** The diamond gear held (worn and carried) and the diamonds it took. */
function gear(): { pieces: string[]; diamonds: number } {
  const names = [...Object.values(worn()), ...arena.bot.inventory.items().map((i) => i.name)].filter((n): n is string => !!n && n in COST);
  return { pieces: names.sort(), diamonds: names.reduce((s, n) => s + COST[n], 0) };
}

before(async () => {
  arena = await openArena("DiamondBotDia1");
  useArena(arena);
  await cmd("difficulty easy");
  await cmd("gamerule spawn_mobs false");
});

after(async () => {
  diamondGearKnobs.make = true;
  diamondGearKnobs.room = true;
  arena?.body.reflexes.stop();
  if (arena) setRoomAdvisor(arena.bot, null);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await inDim("the_nether", `forceload remove ${SITE.x - SITE.half - 1} ${SITE.z - SITE.half - 1} ${SITE.x + SITE.half + 1} ${SITE.z + SITE.half + 1}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function toNether(): Promise<void> {
  const { x, z, top, half } = SITE;
  await inDim("the_nether", `forceload add ${x - half - 1} ${z - half - 1} ${x + half + 1} ${z + half + 1}`);
  await fillIn("the_nether", { x: x - half - 1, y: top - 2, z: z - half - 1 }, { x: x + half + 1, y: top + 9, z: z + half + 1 }, "minecraft:barrier");
  await fillIn("the_nether", { x: x - half, y: top, z: z - half }, { x: x + half, y: top + 8, z: z + half }, "minecraft:air");
  await fillIn("the_nether", { x: x - half, y: top - 1, z: z - half }, { x: x + half, y: top - 1, z: z + half }, "minecraft:netherrack");
  const inSite = `x=${x - half - 1},y=${top - 2},z=${z - half - 1},dx=${2 * half + 2},dy=12,dz=${2 * half + 2}`;
  await inDim("the_nether", `kill @e[type=!minecraft:player,${inSite}]`);
  const bot = arena.bot;
  await inDim("the_nether", `tp ${bot.username} ${x + 0.5} ${top} ${z + 0.5} -90 0`);
  await eventually(() => normalizeDimension(bot.game.dimension) === "the_nether" && Math.abs(bot.entity.position.x - (x + 0.5)) < 0.6 && bot.entity.onGround, "at the Nether site", 20000);
  await eventually(() => bot.blockAt(bot.entity.position.offset(0, -1, 0).floored())?.name === "netherrack", "the site's floor", 10000);
  await sleep(500);
}

/** The inventory given (the worn pieces put on), checked to the free slots; then the items on the ground cleared. */
async function kit(items: Array<[string, number]>, wornItems: Array<[string, string]>, freeWanted: number): Promise<void> {
  const wanted: Record<string, number> = {};
  for (const [name, n] of items) {
    await cmd(`give {bot} minecraft:${name} ${n}`);
    wanted[name] = (wanted[name] ?? 0) + n;
  }
  for (const [slot, item] of wornItems) await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  await eventually(() => Object.entries(wanted).every(([name, n]) => (carried()[name] ?? 0) === n) && arena.bot.inventory.slots[8]?.name === "iron_boots", "the kit", 10000);
  await eventually(() => free() === freeWanted, `${freeWanted} free slots (${free()})`, 5000);
  await cmd("kill @e[type=item]");
  await sleep(800);
}

/**
 * The reflexes on, no program, until nothing has reacted for QUIET_MS after at least MIN_MS (the diamond gear's look comes every
 * 5 s), or MAX_MS; the reflex events meanwhile.
 */
async function quietMoment(): Promise<string[]> {
  const QUIET_MS = 7000;
  const MIN_MS = 10000;
  const MAX_MS = 110000;
  // The room's chore waits a minute after its last (reflexes.ts ROOM_AGAIN_MS): a rep is a fresh start.
  (arena.body.reflexes as unknown as { roomQuietUntil: number; junkQuietUntil: number }).roomQuietUntil = 0;
  (arena.body.reflexes as unknown as { roomQuietUntil: number; junkQuietUntil: number }).junkQuietUntil = 0;
  const cursor = arena.body.events.cursor();
  const t0 = Date.now();
  let calmSince = Date.now();
  arena.body.reflexes.start();
  try {
    while (Date.now() - t0 < MAX_MS) {
      if (arena.body.reflexes.reacting !== null) calmSince = Date.now();
      else if (Date.now() - t0 >= MIN_MS && Date.now() - calmSince >= QUIET_MS) break;
      await sleep(100);
    }
  } finally {
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
  return arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`.slice(0, 600)] : []));
}

type Case = "between" | "nether" | "program";

async function rep(c: Case, arm: "line" | "fix", n: number): Promise<Record<string, unknown>> {
  const bot = arena.bot;
  const on = arm === "fix";
  diamondGearKnobs.make = on;
  diamondGearKnobs.room = on;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
  if (c === "nether") await toNether();
  await kit(c === "nether" ? NETHER : c === "program" ? FULL : BETWEEN, c === "nether" ? NETHER_WORN : IRON, c === "program" ? 0 : 2);
  forgetRoom(bot);
  forgetDiamondFailures(bot);
  const model = new RoomModel();
  const advisor = new ModelRoomAdvisor({ llm: model, signal: new AbortController().signal, context: () => ({ goal: "Kill the ender dragon.", plan: "", step: "4. Find lava for the portal cast", packs: [] }), count: () => undefined, trace: () => undefined });
  setRoomAdvisor(bot, advisor);
  const diamondsBefore = carried().diamond ?? 0;
  const freeBefore = free();
  const t0 = Date.now();
  let program: Record<string, unknown> | null = null;
  let events: string[] = [];
  try {
    if (c === "program") {
      const cursor = arena.body.events.cursor();
      const r = await arena.body.runProgram("const p = await mc.craft('oak_pressure_plate', 1); return p;", { timeoutMs: 120000 });
      await sleep(1500);
      program = {
        status: r.status,
        error: r.error ? `${r.error.code}: ${r.error.message}`.slice(0, 300) : null,
        room: r.events.flatMap((e) => (e.type === "reflex" && e.name === "room" ? [e.detail.slice(0, 300)] : [])),
        events: arena.body.events.since(cursor).length,
        diamonds: carried().diamond ?? 0,
        ground: onTheGround()
      };
    }
    events = await quietMoment();
  } finally {
    setRoomAdvisor(bot, null);
  }
  await sleep(1500);
  const have = carried();
  const ground = onTheGround();
  const g = gear();
  const data = {
    secs: Math.round((Date.now() - t0) / 1000),
    freeBefore,
    freeAfter: free(),
    diamondsBefore,
    ...(program ? { program } : {}),
    worn: worn(),
    gear: g.pieces,
    gearDiamonds: g.diamonds,
    diamonds: have.diamond ?? 0,
    groundDiamonds: ground.diamond ?? 0,
    carried: Object.fromEntries(["iron_sword", "iron_pickaxe", "stone_pickaxe", "iron_helmet", "iron_chestplate", "iron_leggings", "iron_boots", "golden_helmet", "crafting_table", "stick", "lapis_lazuli", "redstone"].map((w) => [w, have[w] ?? 0])),
    ground,
    requests: model.requests,
    shown: model.shown,
    events: events.filter((e) => /^(diamond_gear|room|better_sword|early_gear|junk_out):/.test(e))
  };
  console.log(`MEASURE ${TAG} ${arm} ${c} ${n} ${JSON.stringify(data)}`);
  return data;
}

for (const c of ["between", "nether", "program"] as Case[]) {
  const what = c === "between" ? "18 diamonds and 2 free slots between programs" : c === "nether" ? "11 diamonds in the Nether, the golden helmet worn" : "18 diamonds and no free slot, a program's craft first";
  test(`dia1 ${c}: ${what}, line against fix`, { skip: !want(c), timeout: REPS * ARMS.length * 200000 + 60000 }, async (t) => {
    for (const arm of ARMS) {
      for (let n = 1; n <= REPS; n++) {
        const d = await rep(c, arm, n);
        t.diagnostic(`${arm} ${n} ${JSON.stringify(d)}`);
        const w = d.worn as Record<string, string | null>;
        const k = d.carried as Record<string, number>;
        const before = c === "nether" ? 11 : 18;
        assert.equal(d.diamondsBefore, before);
        assert.ok((d.requests as number) >= 1, "the model asked");
        assert.equal(k.lapis_lazuli, 0, "the lapis named and thrown");
        if (arm === "line") {
          // The line: the model's throw takes them (7a's better sword, after the room's chore in the tick, at most a sword's 2).
          assert.ok((d.gearDiamonds as number) <= 2, "no diamond gear on the line but 7a's sword");
          assert.equal(d.diamonds, 0, "the line throws the diamonds the model names");
          assert.ok((d.groundDiamonds as number) >= before - 2, "thrown");
        } else if (c === "nether") {
          assert.deepEqual(d.gear, ["diamond_boots", "diamond_helmet", "diamond_sword"], "the boots, the sword, the helmet of 11");
          assert.equal(w.head, "golden_helmet", "the golden helmet stays the Nether's head");
          assert.equal(w.feet, "diamond_boots");
          assert.equal(d.diamonds, 0);
          assert.equal(d.groundDiamonds, 0, "no diamond thrown");
        } else {
          assert.deepEqual(d.gear, ["diamond_boots", "diamond_chestplate", "diamond_pickaxe", "diamond_sword"], "the boots, the sword, the chestplate, the pickaxe of 18");
          assert.deepEqual([w.head, w.torso, w.legs, w.feet], ["iron_helmet", "diamond_chestplate", "iron_leggings", "diamond_boots"]);
          assert.equal(k.iron_pickaxe, 1, "the iron pickaxe kept (the spare)");
          assert.ok((d.diamonds as number) + (d.groundDiamonds as number) === 1, "the last diamond carried or thrown");
          if (c === "program") assert.equal((d.program as { diamonds: number }).diamonds, 18, "the program's room kept the diamonds");
        }
      }
    }
  });
}
