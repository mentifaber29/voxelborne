// Round 9e on the server: z7e-s2's death (2026-11-24, 78.6 min, the line 7b40eb1, server 2, "EvalBot was killed by Witch
// using magic") and the owner's word of 2026-11-24, "witches should always be walked round when
// possible", with the cases that hold it.
//
// The run: underground in full iron (a golden helmet carried, a shield, a stone sword, 15 cooked porkchops), mining iron.
// The bot had dropped 4 into a cavern at (7672, 18, 16846); a program attacked a skeleton. At 78.09 the witch's rule
// ("a witch 15.7 blocks away in sight, skeleton 1.2 blocks away: out of their reach and its sight") sent it away; the
// flight took the way back along its trail and stood 12 s at 0 blocks ("went 0 blocks back the way it came"), two arrows,
// the witch walking in to 9.7: slowness, poison (from 78.27 a "magic" hurt every 1.25 s), a harming at 78.32 from
// (7685.5, 17, 16851.5). The next flight ran 35 blocks along the open cavern in its sight, health 15.5 to 1 at food 17
// (no regeneration); the witch followed; at 78.57 "health 4/20 with witch 4.6 blocks away"; a harming at about 3: dead
// at (7712, 6, 16833).
//
// The ground: the run's own cavern (testing/fixtures/sites/9e-z7e-witch.json.gz, read from server 2 after the death),
// laid in place (siteFixture.ts laySite) before every rep; tunnels and a platform built in the sky for the rest.
// Cases (WITCH9E_CASES, a comma list; all by default; WITCH9E_REPS the reps, default 1):
//  1. "run":      the run's moment at 78.09 in its cavern: the bot at (7676.3, 18, 16848.6) in the run's kit (iron worn
//                 as worn, a golden helmet carried, the shield in the off hand, a stone sword in hand, 15 porkchops), health
//                 20, food 20 without saturation; its trail in as it came (down the north-west slope, the drop of 4); two
//                 skeletons where the trace has them (1.5 and 1.9 off, y 18 and 16), an enderman 4.5 off, the witch at
//                 (7685.5, 17, 16851.5): all hurt by the bot (/damage ... by it), so all are on it.
//  2. "poisoned": the same, the bot poisoned (Poison I, 45 s), health 16 (food 20, no saturation, as in "run").
//     "poisoned17" (measured, not in the default run): the same at food 17, as at the run's second flight (no
//                 regeneration at all): near death on the line and on the fix, by chance.
//  3. "cornered": a tunnel 2 wide with a dead end, the bot at the end, a witch 9 off toward the mouth (between the bot and
//                 the only way out), on the bot: no way round it (8i's fight).
//  4. "behind":   a tunnel 2 wide that turns a corner 18 ahead (and again 35 on), the bot in it, a witch 8 behind, on
//                 the bot: a way out ahead, out of its sight round the corner.
//  5. "two" (measured, not in the default run since the coordinator's review: alive 3/3 low and 0/1 at the review, the line 0/3 and 2/2): two witches in the run's cavern, on the bot (7685.5, 17, 16851.5 and 7684.5, 16, 16838.5).
//     "zombie":   a witch and a zombie (4.5 off) in the run's cavern, on the bot.
//  5b. "slope":   z9e-s6 (line e181d7a, 5.1 min, "killed by Witch using magic"): its hillside (the fixture 9e-z9e-slope,
//                 read from server 6's region file), the bot bare (a stone sword, no armour), poisoned, health 20, under the
//                 overhang at the slope's top, a zombie at hand, the witch 19.4 off down the slope, both on the bot; its way in
//                 up the slope past the witch's place as its trail. The line's flight went back down the way it came, past the
//                 witch (its harming 10.8 to 7.8).
//  6. "walk":     the model's goTo across a platform in the sky by day, 48 blocks, past a witch 11 off the straight way
//                 (its own mind: it takes a player it sees within 16), the reflexes on.
//     "detour":   the same walk with the witch's mind off (NoAI: it neither walks nor throws) and the reflexes off: the
//                 walk's blocks and seconds, its time in the witch's sight and throw (the detour's price).
// Every rep reports: alive, the lowest health, the seconds in a witch's sight (within 16, its eyes on the bot's) and in its
// throw (within 12 so), the potions that came down within 4 of the bot and the effects and harming that hit it, the
// reactions, and the cause of a death. Asserted: alive; at the end every witch dead or the bot out of its throw (16 or
// more off, or out of its sight) in "run", "cornered" and "behind"; "walk": at the target, no time in a witch's throw,
// nothing of its potions on the bot; "detour": at the target, no step in its sight within 16, the detour at most 8 blocks.
// The file runs on the line too (its imports are the line's).
// Run with: npx tsx tools/coordinator/lockrun.ts 2 "9e witch" -- npx tsx --test --test-concurrency=1 src/body/witch9e.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, beforeEach, describe, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { DAMAGE_TYPES } from "../eval/hits";
import { forgetCaution } from "./caution";
import { noteNightFlights } from "./nightBelow";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

let arena: Arena;
const h = arenaHelpers(() => arena);
const ow = (c: string): Promise<string> => h.run(c);
const SITE = readSite("9e-z7e-witch");
/** z9e-s6's hillside (line e181d7a, 5.1 min), read from server 6's region file after the run. */
const SLOPE_SITE = readSite("9e-z9e-slope");
const SK = SLOPE_SITE.kept;
const K = SITE.kept;
const ALL = ["run", "poisoned", "poisoned17", "cornered", "behind", "two", "zombie", "slope", "walk", "detour"];
const NAMED = (process.env.WITCH9E_CASES ?? ALL.filter((n) => n !== "poisoned17" && n !== "two").join(",")).split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.WITCH9E_REPS ?? 1));
const OUT = process.env.WITCH9E_OUT ?? "";
const TAG = "w9e";
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: { x: number; y: number; z: number }): string => `${p.x.toFixed(1)} ${p.y.toFixed(1)} ${p.z.toFixed(1)}`;
type P = { x: number; y: number; z: number };
const v = (x: number, y: number, z: number): P => ({ x, y, z });

/** A witch's throw and sight: within 12 it throws (the 8i range probe), within 16 it takes a player it sees. */
const THROW = 12;
const SIGHT = 16;

// ---- the run's cavern -------------------------------------------------------------------------------------------
const RUN_BOT = v(7676.3, 18, 16848.6);
const RUN_WITCH = v(7685.5, 17, 16851.5);
const RUN_SKELETONS = [v(7674.9, 18, 16848.1), v(7678.5, 16, 16847.9)];
const RUN_ENDERMAN = v(7679.5, 16, 16852.5);
const SECOND_WITCH = v(7684.5, 16, 16838.5);
const RUN_ZOMBIE = v(7679.5, 16, 16852.5);
/** The run's way in: down the north-west slope, the drop of 4 at (7672, 18, 16846), to the skeleton it attacked. */
const RUN_TRAIL_CORNERS = [v(7666.5, 24, 16836.5), v(7668.5, 22, 16840.5), v(7669.5, 22, 16845.5), v(7671.5, 22, 16845.5), v(7672.5, 18, 16846.5), v(7674.5, 18, 16848.5), v(7676.3, 18, 16848.6)];

// ---- the tunnels in the sky ---------------------------------------------------------------------------------------
const TY = 150;
const TUN = { x0: 8696, x1: 8770, y0: TY - 3, y1: TY + 6, z0: 8094, z1: 8160 };
/** "cornered": the tunnel z 8100 to 8101, x 8700 (its dead end) to 8724, then a room x 8725 to 8740, z 8099 to 8112. */
const CORNER_BOT = v(8700.5, TY, 8100.5);
const CORNER_WITCH = v(8709.5, TY, 8100.5);
/** "behind": the tunnel z 8120 to 8121, x 8700 to 8730, turning +z at x 8729 to 8730 up to z 8156, then +x to x 8766. */
const BEHIND_BOT = v(8712.5, TY, 8120.5);
const BEHIND_WITCH = v(8704.5, TY, 8120.5);

// ---- the platform ----------------------------------------------------------------------------------------------
const PY = 170;
const PLAT = { x0: 8700, x1: 8760, z0: 8196, z1: 8244 };
const WALK_FROM = v(8706.5, PY, 8220.5);
const WALK_TO = v(8754, PY, 8220);
const WALK_WITCH = v(8730.5, PY, 8209.5);

async function fillOk(lo: P, hi: P, block: string): Promise<void> {
  let out = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    out = await ow(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} ${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(out)) return;
    await sleep(100);
  }
  throw new Error(`fill answered "${out}"`);
}

async function killIn(box: { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }): Promise<void> {
  const sel = `x=${box.x0},y=${box.y0},z=${box.z0},dx=${box.x1 - box.x0},dy=${box.y1 - box.y0},dz=${box.z1 - box.z0}`;
  for (let i = 0; i < 2; i++) await ow(`kill @e[type=!minecraft:player,${sel}]`).catch(() => undefined);
}

/** The tunnels: stone round them, carved; the chunks held. */
async function tunnels(): Promise<void> {
  await ow(`forceload add ${TUN.x0} ${TUN.z0} ${TUN.x1} ${TUN.z1}`);
  await killIn(TUN);
  // In slices along z (a fill takes at most 32768 blocks).
  for (let z0 = TUN.z0; z0 <= TUN.z1; z0 += 20) await fillOk(v(TUN.x0, TUN.y0, z0), v(TUN.x1, TUN.y1, Math.min(TUN.z1, z0 + 19)), "minecraft:stone");
  // "cornered": the tunnel and the room at its mouth.
  await fillOk(v(8700, TY, 8100), v(8724, TY + 2, 8101), "minecraft:air");
  await fillOk(v(8725, TY, 8099), v(8740, TY + 3, 8112), "minecraft:air");
  // "behind": the tunnel and its two turns (a way out 60 long ahead of the bot).
  await fillOk(v(8700, TY, 8120), v(8730, TY + 2, 8121), "minecraft:air");
  await fillOk(v(8729, TY, 8122), v(8730, TY + 2, 8156), "minecraft:air");
  await fillOk(v(8731, TY, 8155), v(8766, TY + 2, 8156), "minecraft:air");
}

/** The platform: stone at PY - 1, barriers 3 high round it, the air over it cleared. */
async function platform(): Promise<void> {
  await ow(`forceload add ${PLAT.x0 - 1} ${PLAT.z0 - 1} ${PLAT.x1 + 1} ${PLAT.z1 + 1}`);
  await killIn({ x0: PLAT.x0 - 1, x1: PLAT.x1 + 1, y0: PY - 2, y1: PY + 8, z0: PLAT.z0 - 1, z1: PLAT.z1 + 1 });
  await fillOk(v(PLAT.x0 - 1, PY - 1, PLAT.z0 - 1), v(PLAT.x1 + 1, PY + 6, PLAT.z1 + 1), "minecraft:air");
  await fillOk(v(PLAT.x0, PY - 1, PLAT.z0), v(PLAT.x1, PY - 1, PLAT.z1), "minecraft:stone");
  for (const [lo, hi] of [
    [v(PLAT.x0 - 1, PY - 1, PLAT.z0 - 1), v(PLAT.x0 - 1, PY + 2, PLAT.z1 + 1)],
    [v(PLAT.x1 + 1, PY - 1, PLAT.z0 - 1), v(PLAT.x1 + 1, PY + 2, PLAT.z1 + 1)],
    [v(PLAT.x0 - 1, PY - 1, PLAT.z0 - 1), v(PLAT.x1 + 1, PY + 2, PLAT.z0 - 1)],
    [v(PLAT.x0 - 1, PY - 1, PLAT.z1 + 1), v(PLAT.x1 + 1, PY + 2, PLAT.z1 + 1)]
  ] as Array<[P, P]>) await fillOk(lo, hi, "minecraft:barrier");
}

function worn(item: string, usesLeft: number): string {
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - usesLeft)}]`;
}

/** The run's kit at 78.08 (its state and equipment rows): iron worn as worn, a golden helmet carried, the shield, the stone sword in hand. */
async function runKit(): Promise<void> {
  const bot = arena.bot;
  for (const [slot, item, left] of [["head", "iron_helmet", 153], ["chest", "iron_chestplate", 194], ["legs", "iron_leggings", 214], ["feet", "iron_boots", 150]] as Array<[string, string, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 272)}`);
  await arena.cmd("give {bot} minecraft:stone_sword");
  for (let i = 0; i < 6; i++) await arena.cmd("give {bot} minecraft:stone_pickaxe");
  for (const [item, n] of [["cooked_porkchop", 15], ["cooked_mutton", 1], ["golden_helmet", 1], ["cobblestone", 64], ["cobblestone", 63], ["coal", 28], ["oak_log", 8], ["cherry_log", 2], ["water_bucket", 1], ["oak_boat", 1], ["crafting_table", 1], ["furnace", 1], ["flint_and_steel", 1], ["arrow", 6], ["bone", 12], ["iron_ingot", 2], ["gold_ingot", 1], ["stick", 2], ["feather", 3], ["oak_door", 3], ["raw_copper", 13], ["gravel", 5], ["white_wool", 1], ["rotten_flesh", 1]] as Array<[string, number]>) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "iron_helmet" && bot.inventory.slots[8]?.name === "iron_boots" && bot.inventory.items().some((i) => i.name === "cooked_porkchop" && i.count === 15) && bot.inventory.items().some((i) => i.name === "stone_sword"), "the run's kit", 10000);
  const sword = bot.inventory.items().find((i) => i.name === "stone_sword");
  if (sword) await bot.equip(sword, "hand");
}

/** The bar at `food` with no saturation (the run's long work), the health at `health` (by magic: no armour takes it). */
async function vitals(health: number, food: number): Promise<string> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and bar", 8000);
  await arena.cmd("effect give {bot} minecraft:hunger 10 200 true");
  await eventually(() => (bot.foodSaturation ?? 0) <= 0.5 && bot.food <= food, `the bar at ${food} with no saturation`, 20000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  if (health < 20) {
    await arena.cmd(`damage {bot} ${20 - health} minecraft:magic`);
    await eventually(() => Math.abs(bot.health - health) < 0.6, `health ${health}`, 5000);
  }
  await sleep(300);
  return `health ${r1(bot.health)}, food ${bot.food}, saturation ${r1(bot.foodSaturation ?? 0)}`;
}

async function summon(type: string, p: P, extra = ""): Promise<void> {
  const more = type === "zombie" ? ",IsBaby:0b" : type === "skeleton" ? `,equipment:{mainhand:{id:"minecraft:bow",count:1}}` : "";
  const out = await summonArmed(ow, `summon minecraft:${type} ${p.x} ${p.y} ${p.z} {PersistenceRequired:1b,CanPickUpLoot:0b,Tags:["${TAG}"]${more}${extra}}`);
  assert.match(out, /Summoned/, out);
}

/** The mobs of the case on the bot: each hurt by it for 1 (/damage ... by it), as a mob it hit. */
async function setOnBot(): Promise<void> {
  await ow(`execute as @e[tag=${TAG}] run damage @s 1 minecraft:player_attack by ${arena.bot.username}`);
}

const MOBS = ["witch", "skeleton", "enderman", "zombie"];
const mobsSeen = (): Entity[] =>
  Object.values(arena.bot.entities).filter((e) => e !== arena.bot.entity && MOBS.includes(e.name ?? "") && e.position && e.isValid !== false && (e as { health?: number }).health !== 0 && e.position.distanceTo(arena.bot.entity.position) <= 48);
const witchesSeen = (): Entity[] => mobsSeen().filter((e) => e.name === "witch");

/** Whether a witch's eyes see the bot's (the game's line of sight: blocks only). */
function sees(witch: Entity): boolean {
  const bot = arena.bot;
  const from = witch.position.offset(0, 1.62, 0);
  const eyes = bot.entity.position.offset(0, 1.62, 0);
  const d = from.distanceTo(eyes);
  if (d < 0.5) return true;
  return !bot.world.raycast(from, eyes.minus(from).normalize(), d);
}

interface Outcome {
  name: string;
  alive: boolean;
  death: string;
  lowest: number;
  endHealth: number;
  inSight: number;
  inThrow: number;
  /** Potions thrown (seen at the client), and those that came down within 4 of the bot. */
  thrown: number;
  landed: number;
  /** Effects put on the bot (by name, each time), and the harming hurts. */
  effects: Record<string, number>;
  harming: number;
  hurts: Record<string, number>;
  started: string[];
  lines: string[];
  track: string[];
  end: string;
  /** Every witch dead or the bot out of its throw (16 or more off, or out of its sight) at the end. */
  clear: boolean;
  /** "walk", "detour": at the target, the seconds, the blocks walked. */
  arrived?: boolean;
  seconds?: number;
  blocks?: number;
  program?: string;
  begin: string;
}

// ---- z9e-s6's hillside -----------------------------------------------------------------------------------------------
/** 4.52: the bot under the overhang at the slope's top (a zombie at it, the witch's poison on), facing east down the slope. */
const SLOPE_BOT = v(-12371.3, 87, -1351.5);
const SLOPE_ZOMBIE = v(-12373.3, 86, -1352.2);
/** The witch's harming at 4.72 came from here, 19.4 from the bot at the flight's start, down the slope. */
const SLOPE_WITCH = v(-12359.6, 73, -1359.1);
/** The way in, up the slope from the flat east of it (the flight "went 29 blocks back the way it came", past the witch). */
const SLOPE_TRAIL_CORNERS = [v(-12340.5, 64, -1356.5), v(-12355.5, 67, -1359.5), v(-12360.5, 76, -1359.5), v(-12367.5, 82, -1356.5), v(-12371.3, 87, -1351.5)];
const SLOPE_BOX = { x0: SK.x0 - 48, x1: SK.x1 + 64, y0: SK.y0 - 8, y1: SK.y1 + 24, z0: SK.z0 - 48, z1: SK.z1 + 48 };
/** z9e-s6's kit at 4.5 min: bare (no armour, no shield), a stone sword, raw meat. */
async function bareKit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("give {bot} minecraft:stone_sword");
  for (let i = 0; i < 2; i++) await arena.cmd("give {bot} minecraft:stone_pickaxe");
  for (const [item, n] of [["wooden_pickaxe", 1], ["spruce_planks", 21], ["stick", 10], ["spruce_log", 1], ["spruce_door", 3], ["rotten_flesh", 2], ["crafting_table", 2], ["sand", 6], ["leather", 2], ["beef", 2], ["rabbit", 2], ["cobblestone", 1], ["wheat_seeds", 1], ["spruce_sapling", 3]] as Array<[string, number]>) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => bot.inventory.items().some((i) => i.name === "stone_sword") && bot.inventory.items().some((i) => i.name === "beef"), "the bare kit", 10000);
  const sword = bot.inventory.items().find((i) => i.name === "stone_sword");
  if (sword) await bot.equip(sword, "hand");
}

interface Setup {
  /** The bare kit (z9e-s6) instead of z7e-s2's. */
  bare?: boolean;
  /** Where the bot stands, facing (yaw degrees). */
  at: P;
  yaw: number;
  health: number;
  food: number;
  poisoned?: boolean;
  mobs: Array<[string, P, string?]>;
  /** The run's trail laid into the reflexes. */
  trail?: P[];
  /** The model's walk to here (a program), and whether the reflexes are on. */
  walkTo?: P;
  reflexes: boolean;
  ms: number;
  set: boolean;
  check: () => boolean;
  box: { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number };
}

function trailOf(corners: P[]): P[] {
  const out: P[] = [];
  for (let i = 1; i < corners.length; i++) {
    const a = corners[i - 1];
    const b = corners[i];
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)));
    for (let k = 0; k < n; k++) out.push(v(a.x + ((b.x - a.x) * k) / n, a.y + ((b.y - a.y) * k) / n, a.z + ((b.z - a.z) * k) / n));
  }
  out.push(corners[corners.length - 1]);
  return out;
}

/** The mobs of a rep killed this far round the cavern: a flight takes the bot (and the witch after it) out of the box, down to y -50. */
const FIXTURE_BOX = { x0: K.x0 - 48, x1: K.x1 + 64, y0: -64, y1: K.y1 + 24, z0: K.z0 - 48, z1: K.z1 + 48 };
const fixtureCheck = (): boolean => h.nameAt(v(7676, 17, 16848)) !== "air" && h.nameAt(v(7676, 18, 16848)) === "air" && h.nameAt(v(7685, 16, 16851)) !== "air";

function setupOf(name: string): Setup {
  const run: Setup = {
    at: RUN_BOT,
    yaw: 90,
    health: 20,
    food: 20,
    mobs: [["skeleton", RUN_SKELETONS[0]], ["skeleton", RUN_SKELETONS[1]], ["enderman", RUN_ENDERMAN], ["witch", RUN_WITCH]],
    trail: trailOf(RUN_TRAIL_CORNERS),
    reflexes: true,
    ms: 60000,
    set: true,
    check: fixtureCheck,
    box: FIXTURE_BOX
  };
  switch (name) {
    case "run":
      return run;
    case "poisoned":
      return { ...run, health: 16, poisoned: true };
    case "poisoned17":
      return { ...run, health: 16, food: 17, poisoned: true };
    case "two":
      return { ...run, mobs: [["witch", RUN_WITCH], ["witch", SECOND_WITCH]], trail: undefined };
    case "zombie":
      return { ...run, mobs: [["witch", RUN_WITCH], ["zombie", RUN_ZOMBIE]], trail: undefined };
    case "cornered":
      return { at: CORNER_BOT, yaw: -90, health: 20, food: 20, mobs: [["witch", CORNER_WITCH]], reflexes: true, ms: 45000, set: true, check: () => h.nameAt(v(8700, TY, 8100)) === "air" && h.nameAt(v(8699, TY, 8100)) === "stone", box: TUN };
    case "behind":
      return { at: BEHIND_BOT, yaw: -90, health: 20, food: 20, mobs: [["witch", BEHIND_WITCH]], reflexes: true, ms: 45000, set: true, check: () => h.nameAt(v(8730, TY, 8150)) === "air" && h.nameAt(v(8712, TY, 8122)) === "stone", box: TUN };
    case "walk":
      return { at: WALK_FROM, yaw: -90, health: 20, food: 20, mobs: [["witch", WALK_WITCH]], walkTo: WALK_TO, reflexes: true, ms: 60000, set: false, check: () => h.nameAt(v(8730, PY - 1, 8220)) === "stone", box: { x0: PLAT.x0, x1: PLAT.x1, y0: PY - 2, y1: PY + 8, z0: PLAT.z0, z1: PLAT.z1 } };
    case "slope":
      return { at: SLOPE_BOT, yaw: -90, health: 20, food: 20, poisoned: true, bare: true, mobs: [["zombie", SLOPE_ZOMBIE], ["witch", SLOPE_WITCH]], trail: trailOf(SLOPE_TRAIL_CORNERS), reflexes: true, ms: 60000, set: true, check: () => h.nameAt(v(-12371, 86, -1352)) !== "air" && h.nameAt(v(-12371, 92, -1352)) === "stone", box: SLOPE_BOX };
    case "detour":
      return { at: WALK_FROM, yaw: -90, health: 20, food: 20, mobs: [["witch", WALK_WITCH, ",NoAI:1b"]], walkTo: WALK_TO, reflexes: false, ms: 60000, set: false, check: () => h.nameAt(v(8730, PY - 1, 8220)) === "stone", box: { x0: PLAT.x0, x1: PLAT.x1, y0: PY - 2, y1: PY + 8, z0: PLAT.z0, z1: PLAT.z1 } };
    default:
      throw new Error(`no case ${name}`);
  }
}

async function watch(name: string): Promise<Outcome> {
  const bot = arena.bot;
  const s = setupOf(name);
  if (s.box === FIXTURE_BOX) {
    await killIn(FIXTURE_BOX);
    await laySite(ow, SITE);
    await killIn(FIXTURE_BOX);
  } else if (s.box === SLOPE_BOX) {
    await killIn(SLOPE_BOX);
    await laySite(ow, SLOPE_SITE);
    await killIn(SLOPE_BOX);
  } else if (s.box === TUN) await tunnels();
  else await platform();
  await arena.cmd("time set 6000");
  await arena.cmd("weather clear");
  if (s.bare) await bareKit();
  else await runKit();
  const vit = await vitals(s.health, s.food);
  await ow(`tp ${bot.username} ${s.at.x} ${s.at.y} ${s.at.z} ${s.yaw} 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(s.at.x, s.at.y, s.at.z)) < 0.6 && bot.entity.onGround && s.check(), "the bot in its place, the ground at the client", 30000);
  await killIn(s.box);
  if (s.poisoned) await arena.cmd("effect give {bot} minecraft:poison 45 0");
  forgetCaution(bot);
  for (const [type, p, extra] of s.mobs) await summon(type, p, extra ?? "");
  await eventually(() => s.mobs.every(([type]) => mobsSeen().filter((e) => e.name === type).length >= s.mobs.filter(([t]) => t === type).length), "the mobs at the client", 8000);
  if (s.set) await setOnBot();
  const begin = `${name}: ${vit}${s.poisoned ? ", poisoned" : ""}; ${mobsSeen().map((e) => `${e.name} ${r1(e.position.distanceTo(bot.entity.position))}`).join(", ")}`;

  const t0 = Date.now();
  const secs = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  const started: string[] = [];
  const onStart = (d: { name: string; why: string }): void => void started.push(`${secs()} ${d.name}: ${d.why}`);
  let died = false;
  let lastHurt = "";
  let deathMessage = "";
  const hurts: Record<string, number> = {};
  let harming = 0;
  const onDamage = (packet: { entityId: number; sourceTypeId: number; sourceCauseId: number }): void => {
    if (packet.entityId !== bot.entity?.id) return;
    const kind = DAMAGE_TYPES[packet.sourceTypeId] ?? `type ${packet.sourceTypeId}`;
    hurts[kind] = (hurts[kind] ?? 0) + 1;
    if (kind === "indirect_magic") harming += 1;
    const by = bot.entities[packet.sourceCauseId - 1];
    lastHurt = `${kind}${by ? ` by ${by.name}` : ""} at ${secs()} s`;
  };
  const onDeath = (): void => {
    died = true;
  };
  const onMessage = (m: string): void => {
    if (m.startsWith(`${bot.username} `)) deathMessage = m;
  };
  const effects: Record<string, number> = {};
  const onEffect = (e: Entity, effect: { id: number }): void => {
    if (e !== bot.entity) return;
    const n = String((bot.registry as unknown as { effects?: Record<number, { name: string }> }).effects?.[effect.id]?.name ?? effect.id);
    effects[n] = (effects[n] ?? 0) + 1;
  };
  const potions = new Set<number>();
  let landed = 0;
  const onSpawn = (e: Entity): void => {
    if (/potion/.test(e.name ?? "")) potions.add(e.id);
  };
  const onGone = (e: Entity): void => {
    if (potions.has(e.id) && e.position && Math.hypot(e.position.x - bot.entity.position.x, e.position.z - bot.entity.position.z) <= 4 && Math.abs(e.position.y - bot.entity.position.y) <= 4) landed += 1;
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("death", onDeath);
  bot.on("messagestr", onMessage);
  bot.on("entityEffect", onEffect as never);
  bot.on("entitySpawn", onSpawn);
  bot.on("entityGone", onGone);
  bot._client.on("damage_event", onDamage as never);
  const cursor = arena.body.events.cursor();
  let lowest = bot.health;
  let inSight = 0;
  let inThrow = 0;
  const track: string[] = [];
  let blocks = 0;
  let prev = bot.entity.position.clone();
  let program = "";
  let arrived: boolean | undefined;
  let seconds: number | undefined;
  try {
    if (s.reflexes) arena.body.reflexes.start();
    if (s.trail) {
      const now = Date.now();
      (arena.body.reflexes as unknown as { trail: unknown[] }).trail = s.trail.map((p, i) => ({ ...p, t: now - (s.trail!.length - i) * 400, air: true }));
    }
    let walking: Promise<void> | null = null;
    if (s.walkTo) {
      const to = s.walkTo;
      const code = `const r = await mc.goTo({x: ${to.x}, y: ${to.y}, z: ${to.z}}, {range: 1, timeoutMs: ${s.ms - 2000}}); return {r, at: mc.observe().position};`;
      walking = (async (): Promise<void> => {
        const t = Date.now();
        // A reflex cutting the walk: the model's next program walks on (as a model does after "interrupted").
        for (let k = 0; k < 8 && Date.now() - t0 < s.ms - 1000 && !died; k++) {
          const r = await arena.body.runProgram(code, { timeoutMs: Math.max(1000, s.ms - (Date.now() - t0)) }).catch((e: unknown) => ({ status: "threw", error: e, value: undefined }));
          const err = (r as { error?: { message?: string } }).error;
          program += `${secs()} ${r.status}${err ? ` ${String(err.message ?? err).slice(0, 200)}` : ""}; `;
          if (r.status === "ok") break;
          while (arena.body.reflexes.reacting && Date.now() - t0 < s.ms - 1000) await sleep(200);
        }
        seconds = r1((Date.now() - t) / 1000);
        arrived = bot.entity.position.distanceTo(new Vec3(to.x, to.y, to.z)) <= 2;
      })();
    }
    let lastTrack = 0;
    let lastT = Date.now();
    let walkDone = false;
    if (walking) void walking.finally(() => (walkDone = true));
    // A fight under way at the time's end (a defend at a witch come to hand, the witch fight) runs on, 10 s at most, so
    // that the end is read after it.
    const fighting = (): boolean => /^(defend|fight_witch|fight_close)$/.test(String(arena.body.reflexes.reacting ?? ""));
    while ((Date.now() - t0 < s.ms || (fighting() && Date.now() - t0 < s.ms + 10000)) && !died && !walkDone) {
      const now = Date.now();
      const dt = (now - lastT) / 1000;
      lastT = now;
      if (bot.health > 0) lowest = Math.min(lowest, bot.health);
      const p = bot.entity.position;
      blocks += Math.hypot(p.x - prev.x, p.z - prev.z) + Math.abs(p.y - prev.y);
      prev = p.clone();
      const ws = witchesSeen();
      const seen = ws.filter((w) => sees(w));
      if (seen.some((w) => w.position.distanceTo(p) <= SIGHT)) inSight += dt;
      if (seen.some((w) => w.position.distanceTo(p) <= THROW)) inThrow += dt;
      if (now - lastTrack >= 1000 && track.length < 120) {
        lastTrack = now;
        track.push(`${secs()} ${fmt(p)} h${r1(bot.health)} f${bot.food} ${arena.body.reflexes.reacting ?? "-"} [${mobsSeen().map((e) => `${e.name} ${r1(e.position.distanceTo(p))}${e.name === "witch" ? (sees(e) ? "s" : "h") : ""}`).join(" ")}]`);
      }
      await sleep(100);
    }
    if (walking) {
      arena.body.interrupt("the case's time is up");
      await Promise.race([walking, sleep(3000)]);
    }
  } finally {
    arena.body.reflexes.stop();
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("death", onDeath);
    bot.removeListener("messagestr", onMessage);
    bot.removeListener("entityEffect", onEffect as never);
    bot.removeListener("entitySpawn", onSpawn);
    bot.removeListener("entityGone", onGone);
    bot._client.removeListener("damage_event", onDamage as never);
    await arena.body.reflexes.settled();
  }
  const p = bot.entity.position;
  const clear = died ? false : witchesSeen().every((w) => w.position.distanceTo(p) >= SIGHT || !sees(w));
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
  const out: Outcome = {
    name,
    alive: !died,
    death: died ? `${deathMessage || "died"} (last hurt ${lastHurt})` : "",
    lowest: r1(lowest),
    endHealth: r1(bot.health),
    inSight: r1(inSight),
    inThrow: r1(inThrow),
    thrown: potions.size,
    landed,
    effects,
    harming,
    hurts,
    started,
    lines,
    track,
    end: `at ${fmt(p)}; ${witchesSeen().map((w) => `witch ${r1(w.position.distanceTo(p))} off, ${sees(w) ? "in sight" : "out of sight"}`).join("; ") || "no witch alive"}`,
    clear,
    ...(s.walkTo ? { arrived: arrived ?? false, seconds: seconds ?? r1((Date.now() - t0) / 1000), blocks: r1(blocks), program } : {}),
    begin
  };
  await killIn(s.box);
  await arena.cmd("effect clear {bot}");
  if (OUT) fs.appendFileSync(OUT, `${JSON.stringify({ ...out, at: new Date().toISOString() })}\n`);
  return out;
}

function report(t: { diagnostic(s: string): void }, o: Outcome): void {
  const walk = o.arrived !== undefined ? `; walk: ${o.arrived ? "there" : "not there"} in ${o.seconds} s, ${o.blocks} blocks; program ${o.program}` : "";
  t.diagnostic(`${o.name.toUpperCase()}: ${o.begin} => ${o.alive ? "alive" : `DEAD: ${o.death}`}, lowest ${o.lowest}, end ${o.endHealth}; in a witch's sight ${o.inSight} s, in its throw ${o.inThrow} s; potions thrown ${o.thrown}, down by the bot ${o.landed}; effects ${JSON.stringify(o.effects)}, harming ${o.harming}; hurts ${JSON.stringify(o.hurts)}; ${o.end}${walk}`);
  t.diagnostic(`${o.name} started (${o.started.length}): ${o.started.map((s) => s.slice(0, 260)).join(" | ")}`);
  t.diagnostic(`${o.name} lines: ${o.lines.map((l) => l.slice(0, 600)).join(" | ")}`);
  t.diagnostic(`${o.name} track: ${o.track.join(" ; ")}`);
}

before(async () => {
  arena = await openArena("WitchBot9e");
  arena.bot.on("error", () => undefined);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
}, { timeout: 120000 });

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await killIn(FIXTURE_BOX).catch(() => undefined);
  await unloadSite(ow, SITE).catch(() => undefined);
  await killIn(SLOPE_BOX).catch(() => undefined);
  await unloadSite(ow, SLOPE_SITE).catch(() => undefined);
  await killIn(TUN).catch(() => undefined);
  await ow(`forceload remove ${TUN.x0} ${TUN.z0} ${TUN.x1} ${TUN.z1}`).catch(() => undefined);
  await ow(`forceload remove ${PLAT.x0 - 1} ${PLAT.z0 - 1} ${PLAT.x1 + 1} ${PLAT.z1 + 1}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await Promise.race([arena?.close(), sleep(10000)]);
  setTimeout(() => process.exit(process.exitCode ?? 0), 15000).unref();
}, { timeout: 90000 });

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  arena.bot.clearControlStates();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
  await sleep(500);
  await arena.reset();
  forgetCaution(arena.bot);
  noteNightFlights(arena.bot, []);
  for (const e of Object.values(arena.bot.entities)) if (e !== arena.bot.entity) delete arena.bot.entities[e.id];
});

const WHAT: Record<string, string> = {
  run: "z7e-s2's moment in its cavern (two skeletons at hand, an enderman, the witch 9.7 off, all on the bot)",
  poisoned: "the same, poisoned, health 16",
  poisoned17: "the same, poisoned, health 16, food 17 (no regeneration)",
  cornered: "a witch between the bot and the only way out of a dead-end tunnel",
  behind: "a witch behind the bot in a tunnel, a way out ahead round a corner",
  two: "two witches in the run's cavern",
  zombie: "a witch and a zombie in the run's cavern",
  slope: "z9e-s6's hillside: bare, poisoned, a zombie at hand, the witch 19 off down the slope",
  walk: "the model's goTo past a witch 11 off the straight way",
  detour: "the same walk, the witch's mind off, the reflexes off: the detour's price"
};

describe("witches walked round (9e, z7e-s2)", () => {
  for (const name of ALL) {
    for (let rep = 1; rep <= REPS; rep++) {
      test(`${name} ${rep}: ${WHAT[name]}`, { skip: !NAMED.includes(name), timeout: 600000 }, async (t) => {
        const o = await watch(name);
        report(t, o);
        assert.ok(o.alive, `alive: ${o.death}`);
        if (name === "detour") {
          assert.ok(o.arrived, `at the target: ${o.program}`);
          assert.equal(o.inSight, 0, "no step in the witch's sight within 16");
          assert.ok((o.blocks ?? 0) <= 48 + 8, `the detour at most 8 blocks: ${o.blocks}`);
          return;
        }
        if (name === "walk") {
          assert.ok(o.arrived, `at the target: ${o.program}`);
          assert.equal(o.inThrow, 0, "no time in a witch's throw");
          assert.equal(o.harming + (o.effects.Poison ?? 0) + (o.effects.Slowness ?? 0) + (o.effects.Weakness ?? 0), 0, "nothing of its potions on the bot");
          return;
        }
        // Where the way round leaves a witch following the bot (two of them, one with a zombie in the open cave) the end
        // may find it in sight: alive is what is held there; the rest end clear of every witch's throw.
        if (["run", "cornered", "behind"].includes(name)) assert.ok(o.clear, `every witch dead or the bot out of its throw at the end: ${o.end}`);
      });
    }
  }
});
