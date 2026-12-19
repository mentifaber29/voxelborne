// Round dia1, part two on the server (docs/phases/dia1.md, roomReserves.ts): the owner's word of 2026-12-07, the reserves are
// never thrown, and z22a's loop (snap-69573e66): the room's model named a spare pickaxe, the throw took it, the body made it
// again (earlyGear.ts's spare: 3 stone, two sticks, a table set down), and the model named it again. At 133.2 min in the Nether
// the model named "iron_pickaxe 1" beside an iron pickaxe of 51 %, one of 4 % and a stone one of 76 %; the throw took the one of
// 51 % (the name's first slot), a new spare was made at 134.4, thrown at 137.1, made again at 139.1.
// The case: the walled netherrack site in the Nether (diamondGearDia1.itest.ts's), z22a's 36 stacks at 133.0 min (0 free) with its
// three pickaxes worn as they were, the golden helmet on, iron below, a shield in the off hand; its allium, fungus, smoker and raw
// porkchop and the gravel swapped for things no rule keeps (paper, brick, bone, clay, sugar cane, leather), so that only the
// room's chore throws (no cook, no junk). Then RR_ROUNDS room needs (default 4): the inventory filled to 0 free again with such
// things and the reflexes on until quiet (the room's chore asks, the spare rule makes what is missing). The room's model is the
// test's own (ReservesModel: ModelRoomAdvisor over a scripted client) and names what z22a's named: every such thing it is shown,
// and with three pickaxes or more shown one pickaxe of the kind shown most (ties: iron), "keep two pickaxes for the required kit".
// It does not read the reserves' lines: the words are a unit test's (roomReservesDia1.test.ts), the throw's check this one's.
// The arms: RR_ARM "line", "fix" or "both" (default both): roomReserveKnobs.check "off" with no words, or "on" with them.
// Measured (one MEASURE line a round, one for the arm): the pickaxes carried with their uses, what the room threw and kept, the
// spares the body made (the remakes), the stone and sticks they took, the model's requests.
// Run with: npm run test:file -- --keep src/body/roomReservesDia1.itest.ts (RR_ARM=..., RR_ROUNDS=... before it)
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { LlmClient, LlmRequest, LlmResponse } from "../brain/llm/types";
import { ModelRoomAdvisor } from "../brain/roomAdvisor";
import { normalizeDimension } from "../core/worldState";
import { bowKitKnobs } from "./bowKit";
import { forgetRoom } from "./makeRoom";
import { roomKitKnobs, setRoomAdvisor } from "./roomChoice";
import { roomReserveKnobs } from "./roomReserves";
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

const TAG = "[dia1r]";
const ROUNDS = Number(process.env.RR_ROUNDS ?? 4);
const ARMS = ((): Array<"line" | "fix"> => {
  const a = (process.env.RR_ARM ?? "both").trim().toLowerCase();
  return a === "line" ? ["line"] : a === "fix" ? ["fix"] : ["line", "fix"];
})();

/** Things no rule of the body keeps, for the model to name: the fillers of each room need. */
const FILLERS = ["paper", "brick", "bone", "clay_ball", "sugar_cane", "leather", "glass_bottle", "book", "bowl", "snowball", "wheat", "egg"];

/**
 * z22a's 36 stacks at 133.0 min (state and hotbar records), its fillers swapped in. Given in this order: the first ones fill the
 * hotbar (the iron pickaxe of 4 % among them, its slot 44 in z22a), the iron one of 51 % lands in the main inventory, a slot
 * before it (the line's throw takes the name's first slot, as z22a's took the one of 51 %). The 71 cobbled deepslate given as 7
 * and 64 make two stacks; the 14 cobblestone are one (z22a: 12 and 2), an egg in the other's place.
 */
const Z133: Array<[string, number]> = [
  ["cobbled_deepslate", 7], ["cooked_chicken", 1], ["stone_pickaxe[damage=31]", 1], ["cobblestone", 14], ["cobbled_deepslate", 64],
  ["clay_ball", 1], ["egg", 1], ["iron_pickaxe[damage=240]", 1], ["oak_log", 6], ["iron_pickaxe[damage=122]", 1], ["oak_planks", 7], ["flint", 4], ["paper", 3], ["stick", 3],
  ["iron_sword[damage=50]", 1], ["feather", 3], ["iron_helmet", 1], ["coal", 13], ["raw_gold", 9], ["cooked_porkchop", 28], ["shield", 1], ["shield", 1],
  ["oak_door", 3], ["brick", 4], ["cooked_beef", 5], ["furnace", 1], ["oak_boat", 1], ["oak_boat", 1], ["iron_ingot", 10], ["flint_and_steel", 1],
  ["crafting_table", 2], ["netherrack", 41], ["cooked_mutton", 6], ["bone", 2], ["water_bucket", 1], ["leather", 2]
];
const WORN: Array<[string, string]> = [["armor.head", "golden_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]];

/** The Nether site: a netherrack floor 2·half+1 across at top-1, air to top+8, barriers round and over it (goldHelmet8r.itest.ts's). */
const SITE = { x: 1790, z: 1760, top: 40, half: 8 };

/** The room's model, scripted as z22a's named: the fillers shown, and with 3 pickaxes or more one of the kind shown most. */
class ReservesModel implements LlmClient {
  readonly name = "fake:dia1r";
  requests = 0;
  named: string[] = [];
  async complete(request: LlmRequest): Promise<LlmResponse> {
    this.requests += 1;
    const text = request.items.map((i) => (i.type === "user" ? i.text : "")).join("\n");
    const line = /Inventory, slot by slot: (.*)\.$/m.exec(text)?.[1] ?? "";
    const inv: Record<string, number> = {};
    for (const part of line.split("; ")) {
      const m = /^([a-z0-9_]+) (\d+)/.exec(part.trim());
      if (m) inv[m[1]] = (inv[m[1]] ?? 0) + Number(m[2]);
    }
    const items = FILLERS.filter((n) => (inv[n] ?? 0) > 0).map((n) => ({ item: n, count: inv[n] }));
    const picks = Object.entries(inv).filter(([n]) => n.endsWith("_pickaxe"));
    if (picks.reduce((s, [, c]) => s + c, 0) >= 3) {
      const most = picks.sort((a, b) => b[1] - a[1] || (b[0] === "iron_pickaxe" ? 1 : 0) - (a[0] === "iron_pickaxe" ? 1 : 0))[0][0];
      items.push({ item: most, count: 1 });
    }
    this.named.push(items.map((i) => `${i.count} ${i.item}`).join(", "));
    const usage = { inputTokens: 2000, outputTokens: 80, cachedInputTokens: 0 };
    return { items: [{ type: "tool_call", callId: `room_${this.requests}`, name: "throw_out", arguments: JSON.stringify({ items, reason: "keep two pickaxes for the required kit" }) }], usage } as LlmResponse;
  }
}

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const base = (name: string): string => name.replace(/\[.*$/, "");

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

/** The pickaxes carried, each with its uses left ("iron_pickaxe 128/250"), by slot. */
function pickaxes(): string[] {
  const out: string[] = [];
  for (let i = arena.bot.inventory.inventoryStart; i < arena.bot.inventory.inventoryEnd; i++) {
    const it = arena.bot.inventory.slots[i] as (NonNullable<(typeof arena.bot.inventory.slots)[number]> & { maxDurability?: number; durabilityUsed?: number }) | null;
    if (it?.name.endsWith("_pickaxe")) out.push(`${it.name} ${(it.maxDurability ?? 0) - (it.durabilityUsed ?? 0)}/${it.maxDurability ?? 0}`);
  }
  return out;
}

before(async () => {
  arena = await openArena("ReserveBotDia1");
  useArena(arena);
  await cmd("difficulty easy");
  await cmd("gamerule spawn_mobs false");
});

after(async () => {
  roomReserveKnobs.words = true;
  roomReserveKnobs.check = "on";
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

/** z22a's kit, given one by one (the slots as said), the worn pieces put on, 0 free; the ground cleared. */
async function kit(): Promise<void> {
  const wanted: Record<string, number> = {};
  for (const [name, n] of Z133) {
    await cmd(`give {bot} minecraft:${name} ${n}`);
    wanted[base(name)] = (wanted[base(name)] ?? 0) + n;
    await sleep(60);
  }
  for (const [slot, item] of WORN) await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  await eventually(() => Object.entries(wanted).every(([name, n]) => (carried()[name] ?? 0) === n) && arena.bot.inventory.slots[8]?.name === "iron_boots" && arena.bot.inventory.slots[5]?.name === "golden_helmet", "the kit", 10000);
  await eventually(() => free() === 0, `0 free slots (${free()})`, 5000);
  await cmd("kill @e[type=item]");
  await sleep(800);
}

/** The free slots filled again with fillers not carried, one stack each, to 0 free. */
async function refill(): Promise<string[]> {
  const given: string[] = [];
  for (const name of FILLERS) {
    if (free() === 0) break;
    if ((carried()[name] ?? 0) > 0) continue;
    const before = free();
    await cmd(`give {bot} minecraft:${name} 1`);
    await eventually(() => free() === before - 1, `${name} given`, 5000);
    given.push(name);
  }
  assert.equal(free(), 0, "full again");
  return given;
}

/** The reflexes on, no program, until nothing has reacted for QUIET_MS after at least MIN_MS, or MAX_MS; their events. */
async function quietMoment(): Promise<string[]> {
  const QUIET_MS = 8000;
  const MIN_MS = 12000;
  const MAX_MS = 110000;
  // The room's chore waits a minute after its last (reflexes.ts ROOM_AGAIN_MS): each room need its own.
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
  return arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`.slice(0, 700)] : []));
}

async function runArm(arm: "line" | "fix"): Promise<Record<string, unknown>> {
  const bot = arena.bot;
  roomReserveKnobs.words = arm === "fix";
  roomReserveKnobs.check = arm === "fix" ? "on" : "off";
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
  await toNether();
  await kit();
  forgetRoom(bot);
  const model = new ReservesModel();
  const advisor = new ModelRoomAdvisor({ llm: model, signal: new AbortController().signal, context: () => ({ goal: "Kill the ender dragon.", plan: "", step: "4. Enter the Nether, find a fortress, and obtain 7 blaze rods and 14 ender pearls", packs: [] }), count: () => undefined, trace: () => undefined });
  setRoomAdvisor(bot, advisor);
  const start = { pickaxes: pickaxes(), stone: (carried().cobblestone ?? 0) + (carried().cobbled_deepslate ?? 0), sticks: carried().stick ?? 0, planks: carried().oak_planks ?? 0 };
  const t0 = Date.now();
  let remakes = 0;
  const made: string[] = [];
  const thrownPicks: string[] = [];
  const keptWords: string[] = [];
  try {
    for (let r = 1; r <= ROUNDS; r++) {
      const given = r === 1 ? [] : await refill();
      const events = await quietMoment();
      await sleep(1000);
      const spares = events.flatMap((e) => /^early_gear: .*made a spare (\w+_pickaxe)/.exec(e)?.[1] ?? []);
      remakes += spares.length;
      made.push(...spares);
      const room = events.filter((e) => e.startsWith("room:"));
      for (const e of room) {
        const threw = /threw out (.*?), free slots/.exec(e)?.[1] ?? "";
        thrownPicks.push(...threw.split(", ").filter((w) => w.endsWith("_pickaxe")));
        const k = /kept by the body: (.*)$/.exec(e)?.[1] ?? /named only reserves the body keeps \((.*)\)/.exec(e)?.[1];
        if (k) keptWords.push(k.slice(0, 200));
      }
      const data = { round: r, given, pickaxes: pickaxes(), spares, room: room.map((e) => e.slice(0, 400)), freeAfter: free(), named: model.named.slice(-2) };
      console.log(`MEASURE ${TAG} ${arm} round ${JSON.stringify(data)}`);
    }
  } finally {
    setRoomAdvisor(bot, null);
  }
  const end = { pickaxes: pickaxes(), stone: (carried().cobblestone ?? 0) + (carried().cobbled_deepslate ?? 0), sticks: carried().stick ?? 0, planks: carried().oak_planks ?? 0 };
  const data = {
    secs: Math.round((Date.now() - t0) / 1000),
    rounds: ROUNDS,
    remakes,
    made,
    thrownPicks,
    keptWords,
    start,
    end,
    requests: model.requests,
    named: model.named
  };
  console.log(`MEASURE ${TAG} ${arm} arm ${JSON.stringify(data)}`);
  return data;
}

test(`dia1 reserves: z22a's inventory at 133.2 in the Nether, ${ROUNDS} room needs, line against fix: the spares thrown and made again, or kept`, { timeout: ARMS.length * ROUNDS * 130000 + 120000 }, async (t) => {
  for (const arm of ARMS) {
    const d = await runArm(arm);
    t.diagnostic(`${arm} ${JSON.stringify(d)}`);
    const end = (d.end as { pickaxes: string[] }).pickaxes;
    assert.ok((d.requests as number) >= ROUNDS, "the model asked at each need");
    if (arm === "line") {
      assert.ok((d.remakes as number) >= 1, "the line: a spare thrown and made again (z22a's loop)");
    } else {
      assert.equal(d.remakes, 0, "the fix: nothing made again");
      assert.ok(end.some((p) => /^iron_pickaxe 128\//.test(p)), `the iron pickaxe of 51 % stays (${end.join(", ")})`);
      assert.ok(end.some((p) => p.startsWith("stone_pickaxe")), "the stone one stays");
      assert.ok(!end.some((p) => /^iron_pickaxe 10\//.test(p)), "the iron one of 4 % went, the most worn");
    }
  }
});
