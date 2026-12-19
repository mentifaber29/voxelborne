// Round 7z on the server: the crowd of zombies in a cave room (the death of z1y-s4, 2026-11-22, 97.5 min, the line d29cd2a).
// By day in a cave at y 2 to 6 with a golden helmet, an iron chestplate and iron boots (10 armour points), a shield and a
// stone sword: the defend reflex fought four zombies at hand one at a time (a skeleton 4 off, another 8 off, more
// heard), 20 to 12 in 11 s, then the low-health flight "went 6 blocks back the way it came; still 6 hostiles within 14",
// then 2; health 11 to 1.3 in 4 s, dead. The group read never ran its flight: zombies are the "plain" kind, and with
// armour on (by day, below ground) plain mobs weigh nothing in it (reflexes.ts readDanger; caution.ts).
//
// The site (S: a barrier box x -24..24, y -2..14, z -24..14 filled with stone, high in the air at y 150 so that the world's
// own caves spawn nothing near it (a first try at y 4, the death's own height, had a zombie of the world's 25 off outside
// the box), under 9 blocks of stone (below ground for the reads: no sky within 24), lit by light blocks so that nothing
// spawns inside): a room 11 by 9 and 4 high round the bot (x -6..4, z -4..4); the way the bot came, a
// tunnel 2 wide east from the room (x 5..10, z -1..0), a stair 2 wide up north from its end (5 up) and a hall above
// (x 0..22, z -22..-7, feet 5); a passage 2 wide west from the room (x -14..-7, z 0..1), where more zombies come from.
// Cases (ZOMBIECROWD7Z names them, a comma list; all but "twoshooter" by default; ZOMBIECROWD7Z_REPS the reps, 3):
//  1. "room": z1y-s4's spot: the bot by the room's east end in z1y-s4's kit at health 20, its trail the walk from the
//     hall down the stair and the tunnel; four zombies at hand (1.2 to 1.6 off, west, north, south), a skeleton with a
//     bow 8 off at the room's west end, two more zombies in the west passage 15 off (coming). The reflexes on for 40 s.
//  2. "one": one zombie 3 off in the room, z1y-s4's kit, health 20: fought, not fled.
//  3. "twoiron": two zombies 3 and 3.5 off in the room, full iron (z1w-s1's kit: a golden helmet, iron chestplate,
//     leggings and boots, a shield, a stone sword), health 20: fought, not fled.
//  4. "twoshooter" (only when named): two zombies at hand and a skeleton 8 off, z1y-s4's kit, health 20: a measure.
//  5. "drop": the death's own way in: z1y-s4 came down a drop of 6 into its room (the trace: at y 9 at 97.21, "recentre_kept
//     in the air", at y 3 at 97.24), so "the way it came" was a wall. The site's drop variant: the tunnel at feet 5 (x
//     5..10, z -1..0, flat to the hall), ending over the room's east end in a shaft down to its floor (x 3..4, z -1..0);
//     no stair; the west passage on to a west hall (x -23..-15, z -20..12, feet 0), the one way out on foot. The trail
//     along the tunnel and down the drop; the crowd of case 1 at health 20; 40 s.
//  6. "droplow" (only when named): the same at health 11, food 16 (the low-health flight's moment in z1y-s4): a measure.
//  7. "threeiron" (only when named): three zombies at hand (1.2 to 1.6 off) in the room, full iron (z1w-s1's kit), health
//     20, 40 s: a measure of the fight one by one (the line) against the crowd's flight, in the best gear the runs have.
//     "threepart": the same three in z1y-s4's kit (10 points); "fourfull": four (case 1's places) in full iron.
//  8. "droptwo" (only when named): the drop variant at health 11, food 16, two zombies at hand (no crowd: the low-health
//     flight's, its way back along the trail up the drop), z1y-s4's kit; 30 s. Asserted: alive.
// ZOMBIECROWD7Z_LOG a file for the tick log (keys, goal, the plugin's state, the flight's events).
// Round 20a5 (docs/phases/20a5.md; the owner's 162: 20a4's step to the nook's middle in the other callers of 19c's dig-in): one
// MEASURE line a rep, "MEASURE crowd7z <arm> <case> <rep> {...}", with the nooks the bot got into (testing/nooks20a5.ts: the
// caller, how far off its middle at the step in and at the walls' plan, the sneak, the walls' end, the mouth left open, the hurts
// in it); the arm is the knob as the process has it (caveFlightKnobs.nookMiddleAll: `middle` on, run with CAVE20A5_MIDDLE=on; `main` off, the default since the review; run
// with CAVE20A5_MIDDLE=off, 20a5's line).
// Round 7j2 (docs/phases/7j2.md): `room` failed on main (20a2's skeleton in sight no longer a bar: the first pick's split read
// the tunnel's mouth as a dead end 3.3 from the zombies, the walls among them; flightWay.ts deadEndHeldSeenKnobs). The arms:
// FLIGHT7J2_SEEN=off the line, on (the default) the fix; the MEASURE line carries the knob (`seen7j2`), the tick log the dead
// end reads (flight_dead_end, flight_dead_end_held). The last rep's mobs reached the client after ready()'s check (main's room
// rep 4 began with 10 zombies and 2 skeletons at the client, 7 of them gone within the second; a fresh process's rep 1 with 13,
// the last job's): the check waits for none a second and a half on end.
// Run with: npx tsx tools/coordinator/lockrun.ts 4 7z -- npx tsx --test --test-concurrency=1 src/body/zombieCrowd7z.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, beforeEach, describe, test } from "node:test";
import { stopHits, watchHits } from "../eval/hits";
import { walledCells, watchHealthLoss } from "./breakOff";
import { caveFlightKnobs } from "./caveFlight";
import { deadEndHeldSeenKnobs } from "./flightWay";
import { forgetCaution } from "./caution";
import { placedBlocks } from "./placed";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { watchNooks, type NookSeen } from "./testing/nooks20a5";
import { summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.ZOMBIECROWD7Z ?? "room,one,twoiron").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
const REPS = Number(process.env.ZOMBIECROWD7Z_REPS ?? 3);
const LOG = process.env.ZOMBIECROWD7Z_LOG ?? "";

let arena: Arena;
const h = arenaHelpers(() => arena);

/** The site's origin: x east, z south; the bot's feet at S.y, the floor's top one below. */
const S = { x: 7640, y: 150, z: 7920 };
const at = (x: number, y: number, z: number): { x: number; y: number; z: number } => ({ x: S.x + x, y: S.y + y, z: S.z + z });
const BOX = { x0: -24, x1: 24, y0: -2, y1: 14, z0: -24, z1: 14 };

before(async () => {
  arena = await openArena("ZombieCrowdBot");
  watchHealthLoss(arena.bot);
});

after(async () => {
  arena?.body.reflexes.stop();
  await killInSite().catch(() => undefined);
  const a = at(BOX.x0, 0, BOX.z0);
  const b = at(BOX.x1, 0, BOX.z1);
  await h.run(`forceload remove ${a.x} ${a.z} ${b.x} ${b.z}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  await nextRep();
});

/** The reflexes off, the respawn waited for, the arena as at a test's start, the client's entities forgotten. */
async function nextRep(): Promise<void> {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  arena.bot.clearControlStates();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
  await sleep(500);
  await arena.reset();
  walledCells(arena.bot).length = 0;
  placedBlocks(arena.bot).length = 0;
  for (const e of Object.values(arena.bot.entities)) if (e !== arena.bot.entity) delete arena.bot.entities[e.id];
  forgetCaution(arena.bot);
}

async function fillSite(lo: { x: number; y: number; z: number }, hi: { x: number; y: number; z: number }, block: string): Promise<void> {
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await h.run(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} ${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error(`fill answered "${reply}"`);
}
const fillRel = (lo: [number, number, number], hi: [number, number, number], block: string): Promise<void> => fillSite(at(...lo), at(...hi), `minecraft:${block}`);

async function killInSite(): Promise<void> {
  const a = at(BOX.x0, BOX.y0, BOX.z0);
  const b = at(BOX.x1, BOX.y1, BOX.z1);
  await h.run(`kill @e[type=!minecraft:player,x=${a.x},y=${a.y},z=${a.z},dx=${b.x - a.x},dy=${b.y - a.y},dz=${b.z - a.z}]`).catch(() => undefined);
}

/** The light blocks that keep the mobs from spawning: under the room's roof, in the tunnel, the stair, the hall, the passage. */
const LIGHTS: Array<[number, number, number]> = [
  [-4, 3, -3], [-4, 3, 3], [0, 3, -3], [0, 3, 3], [3, 3, 0],
  [8, 2, 0], [10, 6, -5],
  [2, 8, -20], [8, 8, -20], [14, 8, -20], [20, 8, -20], [2, 8, -14], [8, 8, -14], [14, 8, -14], [20, 8, -14], [2, 8, -8], [14, 8, -8], [20, 8, -8],
  [-10, 2, 0], [-14, 2, 1]
];

/** The drop variant's lights: the shaft, the tunnel at 5, the way to the hall, the west hall. */
const DROP_LIGHTS: Array<[number, number, number]> = [[4, 7, 0], [8, 7, 0], [10, 7, -4], [-19, 3, -16], [-19, 3, -8], [-19, 3, 0], [-19, 3, 8]];

/**
 * The site: barriers on its six faces, stone inside, the room, the tunnel, the stair, the hall and the passage cut out; lit.
 * `drop`: the tunnel at feet 5 over a shaft down into the room, flat to the hall, no stair; the passage on to the west hall.
 */
async function site(drop = false): Promise<void> {
  const a = at(BOX.x0, 0, BOX.z0);
  const b = at(BOX.x1, 0, BOX.z1);
  await h.run(`forceload add ${a.x} ${a.z} ${b.x} ${b.z}`);
  const { x0, x1, y0, y1, z0, z1 } = BOX;
  for (const [lo, hi] of [
    [[x0, y0, z0], [x1, y0, z1]],
    [[x0, y1, z0], [x1, y1, z1]],
    [[x0, y0, z0], [x0, y1, z1]],
    [[x1, y0, z0], [x1, y1, z1]],
    [[x0, y0, z0], [x1, y1, z0]],
    [[x0, y0, z1], [x1, y1, z1]]
  ] as Array<[[number, number, number], [number, number, number]]>) await fillRel(lo, hi, "barrier");
  for (const [ya, yb] of [[y0 + 1, 5], [6, y1 - 1]]) await fillRel([x0 + 1, ya, z0 + 1], [x1 - 1, yb, z1 - 1], "stone");
  await killInSite();
  // The room, the tunnel east (the way the bot came), the stair up north from its end, the hall, the passage west.
  await fillRel([-6, 0, -4], [4, 3, 4], "air");
  if (drop) {
    await fillRel([3, 4, -1], [4, 7, 0], "air");
    await fillRel([5, 5, -1], [10, 7, 0], "air");
    await fillRel([9, 5, -6], [10, 7, -2], "air");
    await fillRel([-23, 0, -20], [-15, 3, 12], "air");
  } else {
    await fillRel([5, 0, -1], [10, 2, 0], "air");
    for (let k = 1; k <= 5; k++) await fillRel([9, k, -1 - k], [10, k + 2, -1 - k], "air");
  }
  await fillRel([0, 5, -22], [22, 8, -7], "air");
  await fillRel([-14, 0, 0], [-7, 2, 1], "air");
  for (const c of drop ? [...LIGHTS.filter(([x, y]) => !(x === 8 && y === 2) && !(x === 10 && y === 6)), ...DROP_LIGHTS] : LIGHTS) {
    const p = at(...c);
    await h.run(`setblock ${p.x} ${p.y} ${p.z} minecraft:light[level=15]`);
  }
}

/** The site as the client sees it, once the bot is in it. */
async function siteSeen(drop = false): Promise<void> {
  const variant = (): boolean => (drop ? h.nameAt(at(4, 5, 0)) === "air" && h.nameAt(at(8, 1, 0)) === "stone" && h.nameAt(at(-19, 1, 0)) === "air" : h.nameAt(at(8, 1, 0)) === "air" && h.nameAt(at(10, 6, -6)) === "air");
  await eventually(() => h.nameAt(at(0, 1, 0)) === "air" && h.nameAt(at(0, 4, 0)) === "stone" && h.nameAt(at(-12, 1, 0)) === "air" && h.nameAt(at(-12, 1, 3)) === "stone" && variant(), "the site at the client", 10000);
}

/** An item with `left` of its durability (a fraction), as an item argument. */
function worn(item: string, left?: number): string {
  if (left === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, Math.round(max * (1 - left)))}]`;
}

/**
 * z1y-s4's kit at the defend's start (the trace's "Tool wear"): a golden helmet (99 %), an iron chestplate (97 %) and iron
 * boots (96 %), no leggings, a shield in the off hand (98 %); a stone sword (38 of 131 uses left), an iron helmet carried,
 * stone pickaxes, an iron pickaxe (8 of 250), a stone axe, 128 cobblestone, 34 spruce planks, cooked beef and mutton.
 * `full`: z1w-s1's (7s) instead: a golden helmet and iron chestplate, leggings and boots, the same shield and sword.
 */
async function kit(full = false): Promise<void> {
  const pieces: Array<[string, string, number]> = full
    ? [["head", "golden_helmet", 0.92], ["chest", "iron_chestplate", 0.95], ["legs", "iron_leggings", 0.95], ["feet", "iron_boots", 0.94]]
    : [["head", "golden_helmet", 0.99], ["chest", "iron_chestplate", 0.97], ["feet", "iron_boots", 0.96]];
  for (const [slot, item, left] of pieces) await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 0.98)}`);
  await arena.cmd(`give {bot} ${worn("stone_sword", 38 / 131)}`);
  if (!full) await arena.cmd(`give {bot} ${worn("iron_helmet", 163 / 165)}`);
  await arena.cmd(`give {bot} ${worn("stone_pickaxe", 107 / 131)}`);
  await arena.cmd(`give {bot} ${worn("stone_pickaxe", 19 / 131)}`);
  await arena.cmd(`give {bot} ${worn("iron_pickaxe", 8 / 250)}`);
  await arena.cmd(`give {bot} ${worn("stone_axe", 76 / 131)}`);
  await h.give("cobblestone", 64);
  await h.give("cobblestone", 64);
  await h.give("spruce_planks", 34);
  await h.give("cooked_beef", 8);
  await h.give("cooked_mutton", 7);
  await readyShield(arena.bot);
  await eventually(
    () => arena.bot.inventory.slots[45]?.name === "shield" && arena.bot.inventory.slots[5]?.name === "golden_helmet" && arena.bot.inventory.slots[6]?.name === "iron_chestplate" && arena.bot.inventory.items().some((i) => i.name === "stone_sword") && (!full || arena.bot.inventory.slots[7]?.name === "iron_leggings"),
    "the kit on"
  );
  forgetCaution(arena.bot);
}

async function tpTo(x: number, y: number, z: number, yaw = 0, drop = false): Promise<void> {
  const p = at(x, y, z);
  await h.run(`tp ${arena.bot.username} ${p.x} ${p.y} ${p.z} ${yaw} 0`);
  await eventually(() => Math.abs(arena.bot.entity.position.x - p.x) < 0.3 && Math.abs(arena.bot.entity.position.z - p.z) < 0.3 && Math.abs(arena.bot.entity.position.y - p.y) < 0.6 && arena.bot.entity.onGround, "the bot in its place", 8000);
  await siteSeen(drop);
}

const BOW = `,equipment:{mainhand:{id:"minecraft:bow",count:1}}`;

async function summon(type: string, x: number, y: number, z: number, data = ""): Promise<void> {
  const p = at(x, y, z);
  const out = await summonArmed(h.run, `summon minecraft:${type} ${p.x} ${p.y} ${p.z} {PersistenceRequired:1b,CanPickUpLoot:0b${data}}`);
  assert.match(out, /Summoned/, out);
}

const r1 = (v: number): number => Math.round(v * 10) / 10;
const rel = (p: { x: number; y: number; z: number }): string => `(${r1(p.x - S.x)},${r1(p.y - S.y)},${r1(p.z - S.z)})`;
const living = (names: string[]) =>
  Object.values(arena.bot.entities).filter((e) => e !== arena.bot.entity && names.includes(e.name ?? "") && e.position && e.isValid !== false && (e as { health?: number }).health !== 0 && e.position.distanceTo(arena.bot.entity.position) <= 40);

// ---- the watch: the reflexes on, every reaction, hurt and flight event noted ---------------------------------

interface Watch {
  alive: boolean;
  lowest: number;
  started: string[];
  lines: string[];
  track: string[];
  hurts: string[];
  /** Hurts by what dealt them: "zombie", "skeleton" (arrows). */
  by: Record<string, number>;
  /** The seconds and health at the first flight (flee, flee_group), if any. */
  firstFlight: { t: number; health: number; name: string } | null;
  /** The longest the bot stood (moved under 0.3 in 1 s windows, summed) in a flight with a zombie within 2. */
  stoodInFlight: number;
  stalls: number;
  zombiesLeft: number;
  end: { x: number; y: number; z: number };
  nearestAtEnd: number;
  /** 20a5: the nooks the bot got into (testing/nooks20a5.ts). */
  nooks: NookSeen[];
}

const FLIGHTS = new Set(["flee", "flee_group"]);

async function watch(ms: number, label: string, start: () => void): Promise<Watch> {
  const bot = arena.bot;
  let lowest = bot.health;
  let died = false;
  const onDeath = (): void => {
    died = true;
  };
  const t0 = Date.now();
  const secs = (): string => ((Date.now() - t0) / 1000).toFixed(2);
  const started: string[] = [];
  const ticks: string[] = [];
  const note = (line: string): void => {
    if (ticks.length < 5000) ticks.push(`${secs()} ${line}`);
  };
  let firstFlight: Watch["firstFlight"] = null;
  const onStart = (data: { name: string; why: string }): void => {
    started.push(`${secs()} ${data.name} (h${r1(bot.health)}): ${data.why.slice(0, 240)}`);
    if (!firstFlight && FLIGHTS.has(data.name)) firstFlight = { t: Number(secs()), health: r1(bot.health), name: data.name };
    note(`REACTION ${data.name}: ${data.why.slice(0, 300)}`);
  };
  const hurts: string[] = [];
  const by: Record<string, number> = {};
  watchHits(bot, (type, data) => {
    if (type !== "hurt" || !data) return;
    const d = data as { damage: string; cause: { name?: string } | null; health: number[]; reaction: string | null; at: number[] };
    const who = d.cause?.name ?? d.damage;
    by[who] = (by[who] ?? 0) + 1;
    const p = { x: d.at[0], y: d.at[1], z: d.at[2] };
    const text = `${secs()}s ${d.damage} by ${who} ${d.health[0]}->${d.health[1]} at ${rel(p)} ${d.reaction ?? "-"}`;
    hurts.push(text);
    note(`HURT ${text}`);
  });
  let last = "";
  let n = 0;
  let standing = 0;
  let stoodInFlight = 0;
  let windowFrom: { t: number; x: number; y: number; z: number } | null = null;
  const onTick = (): void => {
    const p = bot.entity.position;
    const now = Date.now();
    const reacting = arena.body.reflexes.reacting ?? "-";
    if (LOG) {
      const c = bot.controlState;
      const keys = (["forward", "back", "left", "right", "jump", "sprint", "sneak"] as const).filter((k) => c[k]).map((k) => k[0]).join("") || "-";
      const pf = bot.pathfinder;
      const goal = pf.goal as unknown as { x?: number; y?: number; z?: number } | null;
      const g = goal ? `goal ${typeof goal.x === "number" ? rel({ x: goal.x, y: goal.y ?? S.y, z: goal.z ?? S.z }) : "?"}` : "no goal";
      const state = `${pf.isMoving() ? "M" : ""}${pf.isBuilding() ? "B" : ""}${pf.isMining() ? "D" : ""}${bot.usingHeldItem ? "U" : ""}` || "-";
      const line = `keys ${keys} ${state} ${g} held ${bot.heldItem?.name ?? "-"} ${reacting}`;
      if (line !== last || n % 10 === 0) note(`${rel(p)} h${r1(bot.health)} ${line}; zombies ${living(["zombie"]).map((e) => r1(e.position.distanceTo(p))).join(" ")}`);
      last = line;
    }
    n += 1;
    if (FLIGHTS.has(reacting) && living(["zombie"]).some((e) => e.position.distanceTo(p) <= 2)) {
      if (!windowFrom) windowFrom = { t: now, x: p.x, y: p.y, z: p.z };
      else if (now - windowFrom.t >= 1000) {
        if (Math.hypot(p.x - windowFrom.x, p.y - windowFrom.y, p.z - windowFrom.z) < 0.3) {
          standing += 1;
          stoodInFlight = Math.max(stoodInFlight, standing);
        } else standing = 0;
        windowFrom = { t: now, x: p.x, y: p.y, z: p.z };
      }
    } else {
      windowFrom = null;
      standing = 0;
    }
  };
  let stalls = 0;
  const onStall = (why: unknown): void => {
    stalls += 1;
    note(`EVENT flight_stall ${JSON.stringify(why)}`);
  };
  const events = ["flight_plan", "staged_walk", "onto_its_block", "recentre_kept", "step_held", "edge_hold", "wedged_replan", "pillar", "flight_dead_end", "flight_dead_end_held"];
  const listeners = events.map((name) => {
    const fn = (...a: unknown[]): void => note(`EVENT ${name} ${JSON.stringify(a[0] ?? null)?.slice(0, 300)}`);
    bot.on(name as never, fn as never);
    return [name, fn] as const;
  });
  bot.on("flight_stall" as never, onStall as never);
  bot.once("death", onDeath);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("physicsTick", onTick);
  const nookWatch = watchNooks(bot, arena.body);
  const cursor = arena.body.events.cursor();
  const track: string[] = [];
  try {
    start();
    let lastTrack = 0;
    while (Date.now() - t0 < ms && !died) {
      lowest = Math.min(lowest, bot.health);
      if (Date.now() - lastTrack >= 1000 && track.length < 70) {
        lastTrack = Date.now();
        const p = bot.entity.position;
        const near = living(["zombie", "skeleton"]).map((e) => `${e.name![0]}${r1(e.position.distanceTo(p))}`).join(" ");
        track.push(`${((Date.now() - t0) / 1000).toFixed(0)}s ${rel(p)} h${r1(bot.health)} ${arena.body.reflexes.reacting ?? "-"} [${near}]`);
      }
      await sleep(100);
    }
  } finally {
    bot.removeListener("death", onDeath);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("flight_stall" as never, onStall as never);
    for (const [name, fn] of listeners) bot.removeListener(name as never, fn as never);
    stopHits(bot);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    nookWatch.stop();
    bot.clearControlStates();
  }
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
  if (LOG) fs.appendFileSync(LOG, `\n==== ${label} ====\n${started.join("\n")}\n-- lines\n${lines.join("\n")}\n-- ticks\n${ticks.join("\n")}\n`);
  const end = bot.entity.position.clone();
  const zs = living(["zombie"]);
  const nearestAtEnd = zs.length ? r1(Math.min(...zs.map((e) => e.position.distanceTo(end)))) : 99;
  return { alive: !died, lowest: died ? 0 : r1(lowest), started, lines, track, hurts, by, firstFlight, stoodInFlight, stalls, zombiesLeft: zs.length, end, nearestAtEnd, nooks: nookWatch.nooks };
}

function report(t: { diagnostic(s: string): void }, label: string, o: Watch): void {
  const ff = o.firstFlight ? `first flight ${o.firstFlight.name} at ${o.firstFlight.t} s, health ${o.firstFlight.health}` : "no flight";
  t.diagnostic(`${label}: ${o.alive ? `alive, lowest ${o.lowest}` : "DEAD"}; ${ff}; ${o.hurts.length} hurts (${Object.entries(o.by).map(([k, v]) => `${v} ${k}`).join(", ")}); stood in a flight up to ${o.stoodInFlight} s with a zombie within 2; ${o.stalls} stalls cut; ${o.zombiesLeft} zombies left, nearest ${o.nearestAtEnd} at the end ${rel(o.end)}`);
  t.diagnostic(`${label} started: ${o.started.join(" | ")}`);
  t.diagnostic(`${label} lines: ${o.lines.map((l) => l.slice(0, 600)).join(" | ") || "none"}`);
  t.diagnostic(`${label} track: ${o.track.join("; ")}`);
  t.diagnostic(`${label} hurts: ${o.hurts.join("; ") || "none"}`);
  // 20a5: one MEASURE line a rep (the label "<case> rep <n>").
  const [kind, rep] = label.split(" rep ");
  console.log(`MEASURE crowd7z ${caveFlightKnobs.nookMiddleAll ? "middle" : "main"} ${kind} ${rep ?? 1} ${JSON.stringify({ died: !o.alive, minHealth: o.lowest, hits: o.hurts.length, way: "-", nooks: o.nooks, nookMiddleAll: caveFlightKnobs.nookMiddleAll, seen7j2: deadEndHeldSeenKnobs.seen, lines: [...o.started, ...o.lines.map((l) => l.slice(0, 900))] })}`);
}

function summary(t: { diagnostic(s: string): void }, name: string, outcomes: Watch[]): void {
  const lost = outcomes.map((o) => r1(20 - o.lowest));
  t.diagnostic(`SUMMARY ${name}: alive ${outcomes.filter((o) => o.alive).length}/${outcomes.length}; health lost ${lost.join(", ")} (${r1(lost.reduce((a, b) => a + b, 0))} in all); hurts ${outcomes.map((o) => o.hurts.length).join(", ")}; first flight ${outcomes.map((o) => (o.firstFlight ? `${o.firstFlight.name}@${o.firstFlight.t}s/h${o.firstFlight.health}` : "none")).join(", ")}; stood ${outcomes.map((o) => o.stoodInFlight).join(", ")} s; zombies left ${outcomes.map((o) => o.zombiesLeft).join(", ")}`);
}

// ---- the spot -----------------------------------------------------------------------------------------------

/** The bot's feet by the room's east end, facing west into it. */
const SPOT = { x: 2.5, y: 0, z: 0.5 };

/**
 * The trail as the reflexes note it (a point each block walked): from the hall to the stair's top, down the stair, west
 * along the tunnel into the room to the spot; a point every 0.3 s, the last where the bot stands.
 */
function crowdTrail(drop = false): Array<{ x: number; y: number; z: number; t: number; air: boolean }> {
  const points: Array<[number, number, number]> = [];
  if (drop) {
    // Along the hall, south to the tunnel at 5, west along it, off its end and down the shaft (a point a block of the fall).
    for (let z = -16; z <= -1; z++) points.push([9.5, 5, z + 0.5]);
    for (let x = 8; x >= 4; x--) points.push([x + 0.5, 5, -0.5]);
    for (let y = 4; y >= 0; y--) points.push([3.5, y, -0.5]);
  } else {
    for (let z = -16; z <= -8; z++) points.push([9.5, 5, z + 0.5]);
    for (let k = 5; k >= 1; k--) points.push([9.5, k, -1 - k + 0.5]);
    for (let x = 9; x >= 3; x--) points.push([x + 0.5, 0, -0.5]);
  }
  points.push([SPOT.x, SPOT.y, SPOT.z]);
  const now = Date.now();
  return points.map(([x, y, z], i) => ({ ...at(x, y, z), t: now - (points.length - 1 - i) * 300, air: true }));
}

/** The reflexes on with the trail laid (the start empties it; the first tick is 250 ms on). */
function startWithTrail(drop = false): void {
  arena.body.reflexes.start();
  const r = arena.body.reflexes as unknown as { trail: unknown[] };
  r.trail = crowdTrail(drop);
}

/** The site, the day (below ground: the day's care), the bot at its spot in the kit, health and food full. */
async function ready(full = false, drop = false): Promise<void> {
  await site(drop);
  await arena.cmd("time set 6000");
  await tpTo(SPOT.x, SPOT.y, SPOT.z, 90, drop);
  // The last rep's mobs, killed by site(), reach the client as it comes back still dying (sent, then removed a second
  // later): the first read of a rep counted four such ghosts at hand. None left before the next crowd.
  // 7j2: none a second and a half on end (they came after a check that passed at once).
  let noneSince = 0;
  await eventually(() => {
    if (living(["zombie", "skeleton"]).length > 0) noneSince = 0;
    else if (noneSince === 0) noneSince = Date.now();
    return noneSince > 0 && Date.now() - noneSince >= 1500;
  }, "no mob of the last rep at the client", 10000);
  await kit(full);
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => arena.bot.health >= 20 && arena.bot.food >= 20, "health and food full", 5000);
}

/** The hunger bar to 16 (no regeneration), then the health to `to` (magic, from full; armour takes none of it). */
async function hurtTo(to: number): Promise<void> {
  await arena.cmd("effect give {bot} minecraft:hunger 4 255 true");
  await eventually(() => arena.bot.food <= 16, "food down", 15000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await eventually(() => arena.bot.health >= 20, "full health", 8000);
  await arena.cmd(`damage {bot} ${20 - to} minecraft:magic`);
  await eventually(() => arena.bot.health <= to + 0.5, `health ${to}`, 5000);
}

/** z1y-s4's crowd: four zombies at hand, a skeleton 8 off at the room's west end, two more zombies coming from the west passage. */
async function crowd(): Promise<void> {
  await summon("zombie", 1.3, 0, 0.5);
  await summon("zombie", 1.6, 0, 1.7);
  await summon("zombie", 1.6, 0, -0.7);
  await summon("zombie", 3.2, 0, 1.8);
  await summon("skeleton", -5.5, 0, 2.5, BOW);
  await summon("zombie", -13.5, 0, 0.5);
  await summon("zombie", -12.5, 0, 1.5);
  await eventually(() => living(["zombie"]).length >= 6 && living(["skeleton"]).length >= 1, "the crowd at the client", 8000);
}

describe("the crowd of zombies in a cave room (7z)", () => {
  test("z1y-s4's room: four zombies at hand, a skeleton 8 off, two more coming, z1y-s4's kit (10 armour points, a shield, a stone sword), health 20: alive", { skip: !want("room") }, async (t) => {
    const outcomes: Watch[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      if (rep > 0) await nextRep();
      await ready();
      await crowd();
      const o = await watch(40000, `room rep ${rep + 1}`, startWithTrail);
      report(t, `room rep ${rep + 1}`, o);
      outcomes.push(o);
    }
    summary(t, "room", outcomes);
    for (const o of outcomes) {
      assert.ok(o.alive, `alive: ${o.started.join(" | ")} || ${o.lines.join(" | ")}`);
      assert.ok(o.stoodInFlight < 2, `no 2 s standing in a flight with a zombie within 2 (${o.stoodInFlight} s): ${o.lines.join(" | ")}`);
    }
  });

  test("one zombie 3 off in the room, z1y-s4's kit, health 20: fought, not fled", { skip: !want("one") }, async (t) => {
    const outcomes: Watch[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      if (rep > 0) await nextRep();
      await ready();
      await summon("zombie", -0.5, 0, 0.5);
      await eventually(() => living(["zombie"]).length >= 1, "the zombie at the client", 8000);
      const o = await watch(25000, `one rep ${rep + 1}`, startWithTrail);
      report(t, `one rep ${rep + 1}`, o);
      outcomes.push(o);
    }
    summary(t, "one", outcomes);
    for (const o of outcomes) {
      assert.ok(o.alive, "alive");
      assert.ok(!o.started.some((s) => / (flee|flee_group) /.test(s)), `no flight: ${o.started.join(" | ")}`);
      assert.equal(o.zombiesLeft, 0, `the zombie killed: ${o.lines.join(" | ")}`);
    }
  });

  test("two zombies 3 and 3.5 off in the room, full iron (z1w-s1's kit), health 20: fought, not fled", { skip: !want("twoiron") }, async (t) => {
    const outcomes: Watch[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      if (rep > 0) await nextRep();
      await ready(true);
      await summon("zombie", -0.5, 0, 0.5);
      await summon("zombie", -0.5, 0, 2.5);
      await eventually(() => living(["zombie"]).length >= 2, "the zombies at the client", 8000);
      const o = await watch(30000, `twoiron rep ${rep + 1}`, startWithTrail);
      report(t, `twoiron rep ${rep + 1}`, o);
      outcomes.push(o);
    }
    summary(t, "twoiron", outcomes);
    for (const o of outcomes) {
      assert.ok(o.alive, "alive");
      assert.ok(!o.started.some((s) => / flee_group /.test(s)), `no group flight: ${o.started.join(" | ")}`);
    }
  });

  for (const [name, full, n] of [["threeiron", true, 3], ["threepart", false, 3], ["fourfull", true, 4]] as const) {
    test(`${n} zombies at hand in the room, ${full ? "full iron (z1w-s1's kit)" : "z1y-s4's kit"}, health 20: a measure`, { skip: !want(name) }, async (t) => {
      const outcomes: Watch[] = [];
      for (let rep = 0; rep < REPS; rep++) {
        if (rep > 0) await nextRep();
        await ready(full);
        await summon("zombie", 1.3, 0, 0.5);
        await summon("zombie", 1.6, 0, 1.7);
        await summon("zombie", 1.6, 0, -0.7);
        if (n > 3) await summon("zombie", 3.2, 0, 1.8);
        await eventually(() => living(["zombie"]).length >= n, "the zombies at the client", 8000);
        const o = await watch(40000, `${name} rep ${rep + 1}`, startWithTrail);
        report(t, `${name} rep ${rep + 1}`, o);
        outcomes.push(o);
      }
      summary(t, name, outcomes);
      for (const o of outcomes) assert.ok(o.alive, "alive");
    });
  }

  for (const [name, health] of [["drop", 20], ["droplow", 11]] as const) {
    test(`z1y-s4's way in, a drop of 5 into the room (the way back a wall), the crowd of the room case, health ${health}${name === "drop" ? ": alive" : ": a measure"}`, { skip: !want(name) }, async (t) => {
      const outcomes: Watch[] = [];
      for (let rep = 0; rep < REPS; rep++) {
        if (rep > 0) await nextRep();
        await ready(false, true);
        if (health < 20) await hurtTo(health);
        await crowd();
        const o = await watch(40000, `${name} rep ${rep + 1}`, () => startWithTrail(true));
        report(t, `${name} rep ${rep + 1}`, o);
        outcomes.push(o);
      }
      summary(t, name, outcomes);
      if (name === "drop") for (const o of outcomes) assert.ok(o.alive, `alive: ${o.started.join(" | ")} || ${o.lines.join(" | ")}`);
    });
  }

  test("the drop at health 11 with two zombies at hand (the low-health flight's way back up the drop), z1y-s4's kit: alive", { skip: !want("droptwo") }, async (t) => {
    const outcomes: Watch[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      if (rep > 0) await nextRep();
      await ready(false, true);
      await hurtTo(11);
      await summon("zombie", 1.3, 0, 0.5);
      await summon("zombie", 1.6, 0, 1.7);
      await eventually(() => living(["zombie"]).length >= 2, "the zombies at the client", 8000);
      const o = await watch(30000, `droptwo rep ${rep + 1}`, () => startWithTrail(true));
      report(t, `droptwo rep ${rep + 1}`, o);
      outcomes.push(o);
    }
    summary(t, "droptwo", outcomes);
    for (const o of outcomes) assert.ok(o.alive, `alive: ${o.started.join(" | ")} || ${o.lines.join(" | ")}`);
  });

  test("two zombies at hand and a skeleton 8 off, z1y-s4's kit, health 20: a measure", { skip: !want("twoshooter") }, async (t) => {
    const outcomes: Watch[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      if (rep > 0) await nextRep();
      await ready();
      await summon("zombie", 1.3, 0, 0.5);
      await summon("zombie", 1.6, 0, 1.7);
      await summon("skeleton", -5.5, 0, 2.5, BOW);
      await eventually(() => living(["zombie"]).length >= 2 && living(["skeleton"]).length >= 1, "the mobs at the client", 8000);
      const o = await watch(35000, `twoshooter rep ${rep + 1}`, startWithTrail);
      report(t, `twoshooter rep ${rep + 1}`, o);
      outcomes.push(o);
    }
    summary(t, "twoshooter", outcomes);
    for (const o of outcomes) assert.ok(o.alive, "alive");
  });
});
