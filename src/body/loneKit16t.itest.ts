// Round 16t on the server (docs/phases/16t.md): z16d-s5's death (the line ad423e5a, server 5, 139.9 min, "burned to a crisp while
// fighting Blaze") on its own place. The full kit (a golden helmet, iron chestplate, leggings and boots, a shield, an iron sword),
// 8 blaze rods, food 20 just after a meal; one wither skeleton came within 3.2 by the fortress's blaze spawner with two blazes in
// sight 7.4 and 7.5 off; its first blow (20 to 17.5, the wither on) cut the defend for the group's flight (11g's read: a blaze
// within 10 weighs beside a lone wither skeleton), and the skeleton followed the flight and struck it to death with the blazes.
// The fix (loneStriker.ts loneKitKnobs, farFromKitLone): in the full kit above the defend's low-health cut a blaze beyond the
// defend's reach weighs nothing beside the lone skeleton; the defend fights it.
// The place: the fixture 16t-z16d-s5-fortress, read offline (regionSite.ts) from a copy of the death world's region file and laid
// by its differences (15f2's layDiff), fire as air, the spawner as nether bricks (its blazes are no part of the measure). The
// wither skeleton summoned with a stone sword and the attack's base of 4 (15f2's: a summon with data keeps the monsters' 2, blows of
// 1.9 through the iron, the run's 2.5); the two blazes summoned where the run's could be (in sight, 7 to 7.5 off). Natural spawning
// off, easy, vanilla perception. The model's rhythm: 4 s of the model's turn, then a program (mc.wait 6 s), again; the reflexes cut
// it as they would the model's.
// Cases (W16T_CASES, default "run,struck"):
//  - "run": the moment before the defend: the bot where the interrupted program's observation had it, (-2326.7, 58, 730.4) (here
//    -2326.75: the body's edge 0.05 over the block), on the east rim of its cage's door (the cobblestone (-2328, 57, 730) under its
//    heel, the platform's step 3 below), looking down south
//    (the run's look: yaw -11.7, pitch 70), health 20; the skeleton below on the step 3.3 off, where the run had #23823
//    (-2326.5, 55, 731.4); the blazes in the crossing east of the corridor at the door's height, 7.3 and 7.5 off, known at the
//    start as the run's were (a look at each, then the run's look: `glance`).
//  - "live": "struck" with the spawner live as in the run (its blazes came at the bot again and again in the minute before).
//  - "struck": the moment of the cut: the bot on the platform's step at (-2326.6, 55, 730.5) facing east, health 17.5 and the
//    wither on (10 s, as the first blow gave it), the skeleton 1.8 off in the corridor (the run's 1 to 1.9 at its cuts), the blazes in
//    the corridor and the crossing 7.2 and 7.3 off.
// Arms (W16T_ARMS, run in turn in each rep, the order turned every other rep): "line" (loneKitKnobs.on false: 11g's read) and
// "fix" (on).
// One MEASURE line a rep: dead (and by what), the lowest health, the skeleton's blows (the shield down; up but raised under 250 ms;
// up with it more than 90 degrees off the look; up and in front), blocked, the wither's hurts, the blazes' hits (fireballs, punches,
// the burning's ticks), killed and when, the health at the kill and at the end, the group flights, the reactions and their ends.
// Env: W16T_CASES, W16T_ARMS (default "line,fix"), W16T_REPS (default 1), W16T_MS (a rep's longest, default 45 s), W16T_LOG (an
// event and tick log), W16T_STOP (a file whose presence stops before the next rep).
// Run (line against fix, 8 reps a case): W16T_REPS=8 npx tsx tools/coordinator/lockrun.ts 5 "16t drill" --limit 240 -- npx tsx
// --test --test-concurrency=1 --test-force-exit src/body/loneKit16t.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { soundName } from "./hearing";
import * as loneModule from "./loneStriker";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { noteSight } from "./mobKnown";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite, unloadSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

const SITE = "16t-z16d-s5-fortress";
/** The fortress's blaze spawner (laid as nether bricks but in "live"). */
const SPAWNER = { x: -2331, y: 57, z: 731 };

interface Case {
  name: string;
  bot: P;
  /** The look at the start (the game's degrees: yaw 0 south, -90 east; pitch down positive). */
  yaw: number;
  pitch: number;
  skeleton: P;
  blazes: P[];
  /** The health at the start (by magic, through the armour) with the wither on for 10 s, as after a blow; else 20. */
  struck?: number;
  /**
   * The blazes known at the start, as the run's were (heard and seen in the seconds before: its sound turns, guards and defends at
   * them): a look at each and the reflexes' note of the sight (mobKnown.ts noteSight, kept KEPT_MS), then the run's look again.
   */
  glance?: boolean;
  /** The fortress's spawner live, a blaze spawner as the run's (set just before the mobs, its first spawn 2 s on); else nether bricks. */
  live?: boolean;
}
const CASES: Case[] = [
  { name: "run", bot: { x: -2326.75, y: 58, z: 730.4 }, yaw: -11.7, pitch: 70, skeleton: { x: -2326.5, y: 55, z: 731.4 }, blazes: [{ x: -2319.5, y: 58, z: 729.5 }, { x: -2319.5, y: 58, z: 732.5 }], glance: true },
  { name: "struck", bot: { x: -2326.6, y: 55, z: 730.5 }, yaw: -90, pitch: 0, skeleton: { x: -2325.1, y: 54, z: 730.9 }, blazes: [{ x: -2319.5, y: 55.5, z: 731.5 }, { x: -2320.5, y: 55, z: 734.5 }], struck: 17.5 },
  { name: "live", bot: { x: -2326.6, y: 55, z: 730.5 }, yaw: -90, pitch: 0, skeleton: { x: -2325.1, y: 54, z: 730.9 }, blazes: [{ x: -2319.5, y: 55.5, z: 731.5 }, { x: -2320.5, y: 55, z: 734.5 }], struck: 17.5, live: true }
];
const ONLY = (process.env.W16T_CASES ?? "run,struck").split(",").map((s) => s.trim()).filter(Boolean);

const ARMS = (process.env.W16T_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.W16T_REPS ?? 1));
const CASE_MS = Number(process.env.W16T_MS ?? 45_000);
const LOG = process.env.W16T_LOG ?? "";
const STOP = process.env.W16T_STOP ?? "";
const TAG = "w16t";
const PROGRAM_MS = 6000;
const MODEL_TURN_MS = 4000;
/** A rep ends this long after the skeleton died. */
const AFTER_KILL_MS = 5000;
/** The server's shield blocks from this long after its raise (the shield's block delay of 5 ticks). */
const BLOCK_DELAY_MS = 250;
/** The run's bar before its last meal (meal_start at -28.35 s): a cooked mutton then (6 food, 9.6 saturation) made it 20. */
const FOOD_BEFORE_MEAL = 17;

// The round's knob, when the tree has it (the line has none: "line" only there).
const knobs = (loneModule as unknown as { loneKitKnobs?: { on: boolean } }).loneKitKnobs ?? null;
const knobsWere = knobs ? { ...knobs } : null;

function setArm(arm: string): void {
  if (!knobs || !knobsWere) return;
  if (arm === "line") knobs.on = false;
  else if (arm === "fix") knobs.on = true;
  else throw new Error(`no arm ${arm} (line, fix)`);
}

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
let deaths = 0;
let laid = false;

before(async () => {
  arena = await openArena("Kit16t");
  useArena(arena);
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  if (LOG) {
    logFile = LOG;
    fs.writeFileSync(logFile, "");
  }
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (knobs && knobsWere) Object.assign(knobs, knobsWere);
  if (arena) setPerception(arena.bot, OPEN);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  if (laid) {
    await clearBox(readSite(SITE)).catch(() => undefined);
    await unloadSite(nether, readSite(SITE)).catch(() => undefined);
  }
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** Every mob and item of the box and round it (the world's own blazes and skeletons of the fortress too). */
async function clearBox(site: SiteFixture): Promise<void> {
  const K = site.kept;
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 32},y=${K.y0 - 24},z=${K.z0 - 32},dx=${K.x1 - K.x0 + 64},dy=${K.y1 - K.y0 + 48},dz=${K.z1 - K.z0 + 64}]`).catch(() => undefined);
}

function stateString(b: { name: string; getProperties?: () => Record<string, unknown> } | null): string | null {
  if (!b) return null;
  const props = Object.entries((b.getProperties?.() ?? {}) as Record<string, unknown>)
    .map(([k, v]) => `${k}=${String(v)}`)
    .sort();
  return `minecraft:${b.name}${props.length ? `[${props.join(",")}]` : ""}`;
}
const liquidOf = (s: string): string | null => (/^minecraft:(lava|water)/.test(s) ? s.replace(/\[.*$/, "") : null);
const fireOf = (s: string): boolean => /^minecraft:(soul_)?fire/.test(s);

/** The fixture's cells the client sees otherwise, set (solids first, liquids last): 15f2's layDiff, the spawner as nether bricks. */
async function layDiff(site: SiteFixture, seen: string[] = []): Promise<number> {
  const bot = arena.bot;
  const K = site.kept;
  const solids: string[] = [];
  const liquids: string[] = [];
  let cells = 0;
  for (const [y, z, runs] of site.rows) {
    let run: { x0: number; x1: number; state: string } | null = null;
    const flush = (): void => {
      if (!run) return;
      const cmd = run.x0 === run.x1 ? `setblock ${run.x0} ${y} ${z} ${run.state}` : `fill ${run.x0} ${y} ${z} ${run.x1} ${y} ${z} ${run.state}`;
      (liquidOf(run.state) ? liquids : solids).push(cmd);
      run = null;
    };
    for (const [dx, length, i] of runs) {
      for (let k = 0; k < length; k++) {
        const x = K.x0 + dx + k;
        const raw = site.palette[i];
        const want = fireOf(raw) ? "minecraft:air" : raw === "minecraft:spawner" ? "minecraft:nether_bricks" : raw;
        const have = stateString(bot.blockAt(new Vec3(x, y, z)) as never);
        if (have === null) throw new Error(`the site is not loaded at the client at ${x},${y},${z}`);
        const same = liquidOf(want) ? liquidOf(want) === liquidOf(have) : want === have || (want === "minecraft:air" && have === "minecraft:cave_air") || (want === "minecraft:cave_air" && have === "minecraft:air");
        if (same) {
          flush();
          continue;
        }
        cells++;
        if (seen.length < 12) seen.push(`${x},${y},${z} ${have.replace("minecraft:", "")} -> ${want.replace("minecraft:", "")}`);
        if (run && run.state === want && run.x1 === x - 1) run.x1 = x;
        else {
          flush();
          run = { x0: x, x1: x, state: want };
        }
      }
    }
    flush();
  }
  let n = 0;
  for (const cmd of [...solids, ...liquids]) {
    await nether(cmd);
    if (++n % 400 === 0) await new Promise((r) => setImmediate(r));
  }
  return cells;
}

/** The place laid in place (the bot on the Nether's roof over it meanwhile, its chunks at the client). */
async function layPlace(): Promise<void> {
  const bot = arena.bot;
  const site = readSite(SITE);
  const K = site.kept;
  const cx = Math.floor((K.x0 + K.x1) / 2);
  const cz = Math.floor((K.z0 + K.z1) / 2);
  await arena.cmd("effect give {bot} minecraft:resistance 600 4 true");
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  laid = true;
  await nether(`tp {bot} ${cx + 0.5} 128 ${cz + 0.5}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.y > 127 && Math.abs(bot.entity.position.x - cx - 0.5) < 2, "the bot on the Nether's roof", 30000);
  await sleep(1000);
  await eventually(() => !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x0, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x1, K.y0, K.z0)), "the site at the client", 60000);
  const t = Date.now();
  const passes: number[] = [];
  let left: string[] = [];
  for (let pass = 0; pass < 6; pass++) {
    left = [];
    const n = await layDiff(site, left);
    passes.push(n);
    if (n === 0) break;
    await sleep(2000);
  }
  log(`laid ${site.name} in ${((Date.now() - t) / 1000).toFixed(1)} s (passes ${passes.join(", ")})${left.length ? `; the last pass: ${left.join(" | ")}` : ""}`);
  if (passes[passes.length - 1] > 50) throw new Error(`the place did not settle: ${passes.join(", ")} cells set in the passes`);
  await clearBox(site);
}

function worn(item: string, usesLeft?: number): string {
  if (usesLeft === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - usesLeft)}]`;
}

/** The run's kit at -20.69 s (the interrupted program's observation: the pieces' uses left), the iron sword in the hand. */
async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item, left] of [["head", "golden_helmet", 28], ["chest", "iron_chestplate", 189], ["legs", "iron_leggings", 174], ["feet", "iron_boots", 144]] as Array<[string, string, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 262)}`);
  const hotbar: Array<[string, number, number?]> = [["iron_pickaxe", 1, 6], ["iron_sword", 1, 231], ["cooked_mutton", 11], ["netherrack", 33], ["cobblestone", 23], ["cooked_porkchop", 20], ["water_bucket", 1], ["oak_log", 16], ["granite", 14]];
  for (let i = 0; i < hotbar.length; i++) await arena.cmd(`item replace entity {bot} hotbar.${i} with ${worn(hotbar[i][0], hotbar[i][2])} ${hotbar[i][1]}`);
  for (const [item, n, left] of [["coal", 18], ["iron_ingot", 11], ["blaze_rod", 8], ["stick", 7], ["ender_pearl", 5], ["oak_door", 3], ["oak_planks", 3], ["warped_wart_block", 3], ["arrow", 2], ["nether_bricks", 2], ["oak_boat", 2], ["raw_gold", 2], ["shield", 1], ["stone_pickaxe", 1, 128], ["stone_pickaxe", 1, 21], ["warped_nylium", 2], ["bone", 1], ["crimson_fungus", 1], ["flint_and_steel", 1, 63], ["furnace", 1], ["iron_helmet", 1, 163], ["string", 1]] as Array<[string, number, number?]>) {
    await arena.cmd(`give {bot} ${worn(item, left)} ${n}`);
  }
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.items().some((i) => i.name === "blaze_rod"), "the kit", 10000);
  bot.setQuickBarSlot(1);
  await readyShield(bot).catch(() => false);
}

/**
 * A wither skeleton as the fortress makes one: its stone sword, and the attack's base of 4 its spawn sets (15f2's summon: a
 * summon with data skips its spawn setup and keeps the monsters' 2, blows of 1.9 through the iron as against the run's 2.5).
 */
async function summon(kind: string, p: P, name: string): Promise<void> {
  const gear = kind === "wither_skeleton" ? `,equipment:{mainhand:{id:"minecraft:stone_sword",count:1}},attributes:[{id:"minecraft:attack_damage",base:4.0}]` : "";
  // The places with their decimals (a whole number is centred in its block by the command).
  const out = await summonArmed(nether, `summon minecraft:${kind} ${p.x.toFixed(2)} ${p.y.toFixed(2)} ${p.z.toFixed(2)} {PersistenceRequired:1b,Tags:["${TAG}","${TAG}${name}"]${gear}}`);
  assert.match(out, /Summoned/, out);
}

/** The registry's damage types in id order (12x's list). */
const DAMAGE_TYPES = ["arrow", "bad_respawn_point", "cactus", "campfire", "cramming", "dragon_breath", "drown", "dry_out", "ender_pearl", "explosion", "fall", "falling_anvil", "falling_block", "falling_stalactite", "fireball", "fireworks", "fly_into_wall", "freeze", "generic", "generic_kill", "hot_floor", "in_fire", "in_wall", "indirect_magic", "lava", "lightning_bolt", "mace_smash", "magic", "mob_attack", "mob_attack_no_aggro", "mob_projectile", "on_fire", "out_of_world", "outside_border", "player_attack", "player_explosion", "sonic_boom", "spear", "spit", "stalagmite", "starve", "sting", "sweet_berry_bush", "thorns", "thrown", "trident", "unattributed_fireball", "wind_charge", "wither", "wither_skull"];

const mobsOf = (name: string): Array<{ id: number; position: Vec3 }> =>
  Object.values(arena.bot.entities).filter((e) => e !== arena.bot.entity && e.name === name && e.position && e.isValid !== false && (e as { health?: number }).health !== 0) as Array<{ id: number; position: Vec3 }>;

/** The angle in degrees between the bot's look across (mineflayer's yaw: the look (-sin, -cos)) and the way to `p`. */
function offLook(p: P): number {
  const e = arena.bot.entity;
  const dx = p.x - e.position.x;
  const dz = p.z - e.position.z;
  const len = Math.hypot(dx, dz) || 1;
  const dot = (-Math.sin(e.yaw) * dx - Math.cos(e.yaw) * dz) / len;
  return Math.round((Math.acos(Math.max(-1, Math.min(1, dot))) * 180) / Math.PI);
}

interface Outcome {
  case: string;
  arm: string;
  died: boolean;
  by: string;
  lowest: number;
  /** The skeleton's blows by the shield as the body had it (15f2's classes). */
  blows: { down: number; early: number; behind: number; front: number };
  blowLines: string[];
  blocked: number;
  witherHurts: number;
  /** The blazes' hits: fireballs (their damage events), punches, the burning's ticks (on_fire, in_fire). */
  fireballs: number;
  punches: number;
  burning: number;
  other: string[];
  killed: boolean;
  killedAt: number;
  healthAtKill: number;
  healthAtEnd: number;
  flights: number;
  cuts: number;
  strikes: number;
  reactions: string;
  ends: string[];
  where: string;
  seconds: number;
}

async function runRep(c: Case, arm: string, rep: number): Promise<Outcome> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  const site = readSite(SITE);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await layPlace();
  await kit();
  const start = c.bot;
  await nether(`tp {bot} ${start.x.toFixed(2)} ${start.y.toFixed(2)} ${start.z.toFixed(2)} ${c.yaw} ${c.pitch}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(start.x, start.y, start.z)) < 0.8 && bot.entity.onGround, "the bot in its place", 20000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and food", 8000);
  // The run's bar: 17 and no saturation (Hunger CXCIX drains the saturation first, then the bar), then its meal, a cooked mutton:
  // food 20 and the saturation 9.6, as at the defend (8 s after the meal, at full health: nothing spent).
  await arena.cmd("effect give {bot} minecraft:hunger 10 199 true");
  await eventually(() => bot.food <= FOOD_BEFORE_MEAL, `the bar down to ${FOOD_BEFORE_MEAL}`, 15000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await sleep(300);
  bot.setQuickBarSlot(2);
  await eventually(() => bot.heldItem?.name === "cooked_mutton", "the mutton in the hand", 3000);
  await bot.consume();
  bot.setQuickBarSlot(1);
  await eventually(() => bot.heldItem?.name === "iron_sword", "the sword in the hand", 3000);
  if (c.struck !== undefined) {
    await arena.cmd(`damage {bot} ${20 - c.struck} minecraft:magic`);
    await arena.cmd("effect give {bot} minecraft:wither 10 0");
    await eventually(() => bot.health <= c.struck! + 0.1, `health ${c.struck}`, 5000);
  }
  await clearBox(site);
  for (const e of Object.values(bot.entities)) if (e !== bot.entity && (e.name === "wither_skeleton" || e.name === "blaze")) delete bot.entities[e.id];
  setArm(arm);
  if (arena.body.busy) {
    arena.body.interrupt("the rep's start");
    await eventually(() => !arena.body.busy, "the rep before's program ended", 20000).catch(() => undefined);
  }
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const deathsBefore = deaths;
  let lowest = bot.health;
  const blows = { down: 0, early: 0, behind: 0, front: 0 };
  const blowLines: string[] = [];
  let blocked = 0;
  let witherHurts = 0;
  let fireballs = 0;
  let punches = 0;
  let burning = 0;
  let strikes = 0;
  let flights = 0;
  let cuts = 0;
  let by = "";
  const other: string[] = [];
  const ends: string[] = [];
  const reactions: Record<string, number> = {};
  // The shield's raise as the body sends it: when the use began (a use sent while one is under way does not begin anew).
  let usingSince = 0;
  const realActivate = bot.activateItem.bind(bot) as (offHand?: boolean) => void;
  const realDeactivate = bot.deactivateItem.bind(bot) as () => void;
  (bot as unknown as { activateItem: (offHand?: boolean) => void }).activateItem = (offHand?: boolean): void => {
    if (!usingSince) usingSince = Date.now();
    realActivate(offHand);
  };
  (bot as unknown as { deactivateItem: () => void }).deactivateItem = (): void => {
    usingSince = 0;
    realDeactivate();
  };
  const onStart = (d: { name: string; why: string }): void => {
    reactions[d.name] = (reactions[d.name] ?? 0) + 1;
    if (d.name === "flee_group") flights += 1;
    log(`${sec().toFixed(2)} START ${d.name}: ${d.why}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    const text = String(d.outcome ?? "");
    if (/dangerous group near/.test(text)) cuts += 1;
    if (ends.length < 12) ends.push(`${sec().toFixed(1)} ${d.name}: ${text.slice(0, 160)}`);
    log(`${sec().toFixed(2)} END ${d.name}: ${text}`);
  };
  const onLetGo = (d: Record<string, unknown>): void => log(`${sec().toFixed(2)} LET_GO ${JSON.stringify(d)}`);
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceCauseId?: number }): void => {
    if (p.entityId !== bot.entity?.id) return;
    const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
    const type = DAMAGE_TYPES[p.sourceTypeId] ?? String(p.sourceTypeId);
    if (type === "mob_attack" && cause?.name === "wither_skeleton") {
      const up = usingSince > 0;
      const upMs = up ? Date.now() - usingSince : -1;
      const off = offLook(cause.position);
      const kind = !up ? "down" : upMs < BLOCK_DELAY_MS ? "early" : off > 90 ? "behind" : "front";
      blows[kind] += 1;
      const line = `${sec().toFixed(2)} ${kind}${up ? ` up ${upMs} ms` : ""} off ${off} from ${r1(cause.position.distanceTo(bot.entity.position))} h ${r1(bot.health)} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")}`;
      if (blowLines.length < 12) blowLines.push(line);
      log(`BLOW ${line} at ${fmt(bot.entity.position)} from ${fmt(cause.position)}`);
    } else if (type === "wither") witherHurts += 1;
    else {
      if (type === "fireball") fireballs += 1;
      else if (type === "mob_attack" && cause?.name === "blaze") punches += 1;
      else if (type === "on_fire" || type === "in_fire") burning += 1;
      else if (other.length < 8) other.push(`${sec().toFixed(1)} ${type}${cause?.name ? `:${cause.name}` : ""}`);
      log(`${sec().toFixed(2)} HURT ${type} ${cause?.name ?? "-"} shield ${usingSince > 0 ? "up" : "down"} h ${r1(bot.health)} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")} at ${fmt(bot.entity.position)}`);
    }
  };
  const onSound = (p: { sound?: unknown; soundId?: number; x: number; y: number; z: number }): void => {
    const name = soundName(bot, p.sound as never, p.soundId) ?? "";
    if (!/shield\.block/.test(name) || !bot.entity) return;
    if (Math.hypot(p.x / 8 - bot.entity.position.x, p.z / 8 - bot.entity.position.z) <= 2) {
      blocked += 1;
      log(`${sec().toFixed(2)} BLOCKED`);
    }
  };
  const onChat = (msg: { toString(): string }): void => {
    const text = msg.toString();
    if (text.includes(bot.username) && /slain|shot|fell|died|killed|doomed|hit the ground|blown|burn|lava|withered|fireball|flames/.test(text)) by = text;
  };
  const attack = bot.attack.bind(bot) as unknown as (...args: unknown[]) => unknown;
  (bot as unknown as { attack: (...args: unknown[]) => unknown }).attack = (...args: unknown[]): unknown => {
    if ((args[0] as { name?: string })?.name === "wither_skeleton") {
      strikes += 1;
      log(`${sec().toFixed(2)} STRIKE shield ${usingSince > 0 ? "up" : "down"}`);
    }
    return attack(...args);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("let_go_hold" as never, onLetGo as never);
  bot.on("health", onHealth);
  bot.on("message", onChat as never);
  bot._client.on("damage_event", onDamage);
  bot._client.on("sound_effect", onSound);
  log(`==== ${c.name} rep ${rep} arm ${arm} knobs ${JSON.stringify(knobs)} at ${fmt(bot.entity.position)} health ${r1(bot.health)} food ${bot.food} saturation ${r1(bot.foodSaturation ?? -1)}`);
  await summon("wither_skeleton", c.skeleton, "a");
  if (c.live) {
    const out = await nether(`setblock ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} minecraft:spawner{SpawnData:{entity:{id:"minecraft:blaze"}},Delay:40s} replace`);
    log(`SPAWNER ${out}`);
  }
  for (let i = 0; i < c.blazes.length; i++) await summon("blaze", c.blazes[i], `z${i}`);
  if (rep === 1) {
    // What a summoned one strikes with (the run's 2.5 through the iron: 5 on easy, the base 4 and a stone sword's 4).
    const probe = [await arena.cmd("difficulty"), await nether(`attribute @e[tag=${TAG}a,limit=1] minecraft:attack_damage get`)];
    log(`PROBE ${probe.join(" | ")}`);
  }
  await eventually(() => mobsOf("wither_skeleton").length >= 1 && mobsOf("blaze").length >= 2, "the mobs at the client", 5000).catch(() => undefined);
  if (c.glance) {
    const yaw = bot.entity.yaw;
    const pitch = bot.entity.pitch;
    for (const b of mobsOf("blaze")) {
      await bot.lookAt(b.position.offset(0, 0.9, 0), true);
      await sleep(100);
      noteSight(bot);
    }
    await bot.look(yaw, pitch, true);
  }
  const ids = new Set(mobsOf("wither_skeleton").map((s) => s.id));
  let killed = false;
  let killedAt = -1;
  let healthAtKill = -1;
  const onDead = (e: { id: number; position?: P }): void => {
    if (ids.has(e.id)) {
      ids.delete(e.id);
      killed = true;
      killedAt = r1(sec());
      healthAtKill = r1(bot.health);
      log(`${sec().toFixed(2)} KILLED ${e.id} at ${e.position ? fmt(e.position) : "?"} h ${r1(bot.health)}`);
    }
  };
  bot.on("entityDead", onDead as never);
  let over = false;
  arena.body.reflexes.start();
  // The model's rhythm: its turn and a wait, again (the run's turn after the cut was an mc.attack that found none in sight).
  const model = (async (): Promise<void> => {
    while (!over && deaths === deathsBefore) {
      await sleep(MODEL_TURN_MS);
      if (over || deaths !== deathsBefore) break;
      await arena.body.runProgram(`await mc.wait(${PROGRAM_MS}); return "waited";`, { timeoutMs: 60000 }).catch(() => undefined);
    }
  })();
  let tick = 0;
  try {
    while (sec() * 1000 < CASE_MS && deaths === deathsBefore && !(killedAt >= 0 && sec() > killedAt + AFTER_KILL_MS / 1000)) {
      const p = bot.entity.position;
      const mobs = [...mobsOf("wither_skeleton"), ...mobsOf("blaze")]
        .map((s) => `${(s as { name?: string }).name === "blaze" ? "B" : "W"}${s.id}@${fmt(s.position)}/${r1(s.position.distanceTo(p))}`)
        .join(" ");
      if (tick % 2 === 0 || sec() < 6) log(`${sec().toFixed(2)} T ${fmt(p)} h${r1(bot.health)} ${bot.entity.onGround ? "G" : "A"} ${usingSince > 0 ? `USE ${Date.now() - usingSince}` : ""} hand ${bot.heldItem?.name ?? "-"} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")} | ${mobs}`);
      tick++;
      await sleep(sec() < 6 ? 100 : 250);
    }
  } finally {
    over = true;
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("let_go_hold" as never, onLetGo as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("message", onChat as never);
    bot._client.removeListener("damage_event", onDamage);
    bot._client.removeListener("sound_effect", onSound);
    bot.removeListener("entityDead", onDead as never);
    (bot as unknown as { attack: unknown }).attack = attack;
    (bot as unknown as { activateItem: unknown }).activateItem = realActivate;
    (bot as unknown as { deactivateItem: unknown }).deactivateItem = realDeactivate;
  }
  const seconds = sec();
  const died = deaths !== deathsBefore;
  const where = fmt(bot.entity.position);
  const healthAtEnd = died ? 0 : r1(bot.health);
  arena.body.interrupt("the rep's end");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await Promise.race([model, sleep(10000)]);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  const out: Outcome = {
    case: c.name,
    arm,
    died,
    by,
    lowest: died ? 0 : r1(lowest),
    blows,
    blowLines,
    blocked,
    witherHurts,
    fireballs,
    punches,
    burning,
    other,
    killed,
    killedAt,
    healthAtKill,
    healthAtEnd,
    flights,
    cuts,
    strikes,
    reactions: Object.entries(reactions)
      .map(([k, v]) => `${k} ${v}`)
      .join(", "),
    ends,
    where,
    seconds: r1(seconds)
  };
  const line = `MEASURE rep ${rep} ${JSON.stringify(out)}`;
  console.log(line);
  log(line);
  return out;
}

test("16t: one wither skeleton in the full kit with two blazes 7 off on z16d-s5's place, line against fix", { timeout: 12 * 3600_000 }, async (t) => {
  if (ARMS.some((a) => a !== "line") && !knobs) {
    t.skip("the tree has no 16t knob");
    return;
  }
  const all: Outcome[] = [];
  const cases = CASES.filter((c) => ONLY.includes(c.name));
  let stopped = false;
  for (let rep = 1; rep <= REPS && !stopped; rep++) {
    for (const c of cases) {
      for (const arm of rep % 2 === 1 ? ARMS : [...ARMS].reverse()) {
        if (STOP && fs.existsSync(STOP)) {
          console.log(`STOP file ${STOP}: stopped before ${c.name} rep ${rep} ${arm}`);
          stopped = true;
          break;
        }
        all.push(await runRep(c, arm, rep));
      }
      if (stopped) break;
    }
  }
  for (const c of cases) {
    for (const arm of ARMS) {
      const of = all.filter((o) => o.arm === arm && o.case === c.name);
      if (of.length === 0) continue;
      const sum = (f: (o: Outcome) => number): number => of.reduce((n, o) => n + f(o), 0);
      const line = `SUMMARY ${c.name} ${arm}: ${of.length} reps, ${of.filter((o) => o.died).length} died, lowest ${of.map((o) => o.lowest).join("/")}, blows ${of.map((o) => o.blows.down + o.blows.early + o.blows.behind + o.blows.front).join("/")} (down ${sum((o) => o.blows.down)}, early ${sum((o) => o.blows.early)}, behind ${sum((o) => o.blows.behind)}, front ${sum((o) => o.blows.front)}), wither ${sum((o) => o.witherHurts)}, fireballs ${sum((o) => o.fireballs)}, punches ${sum((o) => o.punches)}, burning ${sum((o) => o.burning)}, killed ${of.filter((o) => o.killed).length} at ${of.map((o) => o.killedAt).join("/")}, flights ${sum((o) => o.flights)}, cuts ${sum((o) => o.cuts)}`;
      console.log(line);
      log(line);
      t.diagnostic(line);
    }
  }
});
