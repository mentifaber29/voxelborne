// Round 16b on the server (docs/phases/16b.md): the owner's word of 2026-12-01, the iron reserve raised by 2 to 10 so that a new
// iron sword can be made when the sword breaks in the Nether (ironReserve.ts ironReserveKnobs.sword; off: the line's 8 and 12x's
// order). The place is z15g-s9's crimson slope (fixture 15f-z15g-s9-slope, read offline from server 9's death world by
// regionSite.ts for round 15f, laid by its differences as 15f2's drill lays it, fire as air), the bot where 15f2's z15g case
// stands, z15g-s9's kit at 230.39 min (the run's state: a golden helmet and the iron pieces worn at their uses, a shield, a
// wooden pickaxe, 1 stick, a crimson and a birch plank, a crafting table carried) and its second iron sword with 1 use left.
// Easy, natural spawning off, vanilla perception, the reflexes on, no program (between programs).
// The blazes are summoned without their AI, so that every rep meets the same (they stay where they are, never shoot nor fly).
// Cases (S16B_CASES, default "break,stay,quiet,first"), the arms line (the knob off) and fix (on) in turn, the order turned
// every other rep:
//  - "break": the run's moment at 230.43 to 230.48: the defend at a blaze 2.5 blocks off, the sword broken by its blow, the
//    blaze out of the defend's reach after it ("the blaze went out of reach after 2 hits"), arm_up at the one 3.5 off ("no
//    weapon and blaze 3.5 blocks away"). Here the first blaze (its health 1) dies of the blow that breaks the sword, the second
//    stands 4 to 5 off (out of the defend's 3.5, within the unarmed bot's 6). Ingots: the line the run's 0 (8 at the way in:
//    two iron pickaxes and the model's spare sword), the fix 2 (the reserve's two more, all else as the run).
//  - "stay": one blaze 2.5 off that stays in the defend's reach: the defend goes on with the bare hand when the sword breaks;
//    the same ingots.
//  - "quiet": the moment after the break with nothing at hand (the sword gone, no mob): both arms 2 ingots; what the quiet
//    moments make of them (12x's sword waits for the iron pickaxe on the line).
//  - "first": the first break with the gate's count (an iron pickaxe carried at 60 %): line 8, fix 10; the blazes as in
//    "break". What is left for the pickaxes after the new sword.
// One MEASURE line a rep: the sword at the start and the one made after the break, the seconds from the break to it, the
// reaction that made it, the ingots before and after, the blaze's death and when, the lowest health, the reactions.
// Env: S16B_CASES, S16B_REPS (default 1), S16B_MS (a rep's time after the break, default 40 s), S16B_LOG (an event log).
// Run: S16B_REPS=4 npx tsx tools/coordinator/lockrun.ts 8 "16b drill" --limit 90 -- npx tsx --test --test-concurrency=1
// --test-force-exit src/body/ironSword16b.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { countInventory } from "../core/worldState";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { ironReserveKnobs } from "./ironReserve";
import { swordKnobs } from "./swordBreak";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite, unloadSite } from "./testing/siteFixture";

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

const SITE = "15f-z15g-s9-slope";
/** Where 15f2's z15g case stands the bot on the slope. */
const START: P = { x: -1666.5, y: 62, z: -533.5 };
/** The run's blaze at the break: "blaze 2.5 blocks away". */
const BLAZE_OFF = 2.5;

interface Case {
  name: "break" | "stay" | "quiet" | "first";
  ingots: { line: number; fix: number };
  /** The iron sword with 1 use left in the hand (else none). */
  sword: boolean;
  /** The blazes: how far off, and a health of their own (1: dies of the blow that breaks the sword). */
  blazes: Array<{ off: number; health?: number }>;
  pickaxe: "wooden_pickaxe" | "iron_pickaxe";
}
/** The run's pair: the one the sword breaks on, then the one at hand out of the defend's reach. */
const RUN_BLAZES = [{ off: BLAZE_OFF, health: 1 }, { off: 4.5 }];
const CASES: Case[] = [
  { name: "break", ingots: { line: 0, fix: 2 }, sword: true, blazes: RUN_BLAZES, pickaxe: "wooden_pickaxe" },
  { name: "stay", ingots: { line: 0, fix: 2 }, sword: true, blazes: [{ off: BLAZE_OFF }], pickaxe: "wooden_pickaxe" },
  { name: "quiet", ingots: { line: 2, fix: 2 }, sword: false, blazes: [], pickaxe: "wooden_pickaxe" },
  { name: "first", ingots: { line: 8, fix: 10 }, sword: true, blazes: RUN_BLAZES, pickaxe: "iron_pickaxe" }
];
const ONLY = (process.env.S16B_CASES ?? "break,stay,quiet,first").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.S16B_REPS ?? 1));
const AFTER_MS = Number(process.env.S16B_MS ?? 40_000);
const LOG = process.env.S16B_LOG ?? "";
const TAG = "s16b";
const ARMS = ["line", "fix"] as const;

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const log = (line: string): void => {
  if (LOG) fs.appendFileSync(LOG, `${line}\n`);
};
let deaths = 0;
let laid = false;
const knobsWere = { ...ironReserveKnobs };
// 16i: pinned on 16b's tree (swordKnobs off: no sword first, no rearm in the defend, no pickaxe for a weapon), the tree its arms
// were measured on; 16i's own arms are ironSword16i.itest.ts's.
const swordWere = { ...swordKnobs };

before(async () => {
  Object.assign(swordKnobs, { first: false, rearm: false, nextBest: false, axeSword: false });
  arena = await openArena("Sword16b");
  useArena(arena);
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  if (LOG) fs.writeFileSync(LOG, "");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  Object.assign(ironReserveKnobs, knobsWere);
  Object.assign(swordKnobs, swordWere);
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

/** Every mob and item of the box and round it (the run's own mobs may still be in this world). */
async function clearBox(site: SiteFixture): Promise<void> {
  const K = site.kept;
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 32},y=${K.y0 - 24},z=${K.z0 - 32},dx=${K.x1 - K.x0 + 64},dy=${K.y1 - K.y0 + 48},dz=${K.z1 - K.z0 + 64}]`).catch(() => undefined);
}

// ---- the place laid by its differences (15f2's drill: 14u's layDiff) ----

function stateString(b: { name: string; getProperties?: () => Record<string, unknown> } | null): string | null {
  if (!b) return null;
  const props = Object.entries((b.getProperties?.() ?? {}) as Record<string, unknown>)
    .map(([k, v]) => `${k}=${String(v)}`)
    .sort();
  return `minecraft:${b.name}${props.length ? `[${props.join(",")}]` : ""}`;
}
const liquidOf = (s: string): string | null => (/^minecraft:(lava|water)/.test(s) ? s.replace(/\[.*$/, "") : null);
const vineOf = (s: string): string | null => (/^minecraft:(weeping|twisting)_vines/.test(s) ? s.replace(/_plant/, "").replace(/\[.*$/, "") : null);
const fireOf = (s: string): boolean => /^minecraft:(soul_)?fire/.test(s);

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
        const want = fireOf(raw) ? "minecraft:air" : raw;
        const have = stateString(bot.blockAt(new Vec3(x, y, z)) as never);
        if (have === null) throw new Error(`the site is not loaded at the client at ${x},${y},${z}`);
        const same = liquidOf(want) ? liquidOf(want) === liquidOf(have) : vineOf(want) ? vineOf(want) === vineOf(have) : want === have || (want === "minecraft:air" && have === "minecraft:cave_air") || (want === "minecraft:cave_air" && have === "minecraft:air");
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
  await arena.cmd("effect clear {bot} minecraft:resistance");
}

function worn(item: string, usesLeft?: number): string {
  if (usesLeft === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - usesLeft)}]`;
}

/**
 * z15g-s9's kit at 230.39 (the state and equipment records: the golden helmet at 56 %, the chestplate 52 %, the leggings 49 %,
 * the boots 41 %, the shield 72 %), the hotbar's order kept loosely; `ingots` iron ingots, the iron sword with 1 use or none,
 * the pickaxe of the case.
 */
async function kit(c: Case, ingots: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item, share] of [["head", "golden_helmet", 0.56], ["chest", "iron_chestplate", 0.52], ["legs", "iron_leggings", 0.49], ["feet", "iron_boots", 0.41]] as Array<[string, string, number]>) {
    const max = bot.registry.itemsByName[item]?.maxDurability ?? 0;
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, Math.round(max * share))}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", Math.round(336 * 0.72))}`);
  const hotbar: Array<[string, number, number?]> = [
    c.sword ? ["iron_sword", 1, 1] : ["netherrack", 64],
    [c.pickaxe, 1, c.pickaxe === "iron_pickaxe" ? 150 : undefined],
    ["netherrack", 64],
    ["cooked_mutton", 21],
    ["cooked_beef", 8],
    ["water_bucket", 1],
    ["crafting_table", 1],
    ["netherrack", 8],
    ["gravel", 16]
  ];
  for (let i = 0; i < hotbar.length; i++) await arena.cmd(`item replace entity {bot} hotbar.${i} with ${worn(hotbar[i][0], hotbar[i][2])} ${hotbar[i][1]}`);
  const more: Array<[string, number]> = [
    ["stick", 1], ["crimson_planks", 1], ["birch_planks", 1], ["ender_pearl", 4], ["blaze_rod", 3], ["ender_eye", 10], ["oak_door", 3], ["spruce_boat", 2],
    ["iron_helmet", 1], ["flint_and_steel", 1], ["gold_ingot", 4], ["coal", 6], ["flint", 2], ["feather", 11], ["white_wool", 2], ["furnace", 18]
  ];
  if (ingots > 0) more.push(["iron_ingot", ingots]);
  for (const [item, n] of more) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && (countInventory(bot.inventory.slots).iron_ingot ?? 0) === ingots && (countInventory(bot.inventory.slots).furnace ?? 0) === 18, "the kit", 10000);
  bot.setQuickBarSlot(0);
  await readyShield(bot).catch(() => false);
}

/** Whether the straight line from the bot's eyes to `p` (a blaze's middle) passes through no block. */
function inSight(p: P): boolean {
  const bot = arena.bot;
  const eye = bot.entity.position.offset(0, 1.62, 0);
  const to = new Vec3(p.x, p.y + 0.9, p.z);
  const steps = Math.ceil(eye.distanceTo(to) / 0.2);
  for (let i = 1; i < steps; i++) {
    const q = eye.plus(to.minus(eye).scaled(i / steps));
    if (bot.blockAt(q.floored())?.boundingBox === "block") return false;
  }
  return true;
}

/**
 * A cell `off` blocks off the bot (within 0.7) on its level (or one up or down), a floor under it, room for a blaze and in the
 * bot's sight, not one of `taken`: the nearest to `off`.
 */
function blazeCell(off: number, taken: P[] = []): P {
  const bot = arena.bot;
  const at = bot.entity.position;
  const solid = (x: number, y: number, z: number): boolean => bot.blockAt(new Vec3(x, y, z))?.boundingBox === "block";
  const free = (x: number, y: number, z: number): boolean => {
    const b = bot.blockAt(new Vec3(x, y, z));
    return !!b && b.boundingBox === "empty" && !/lava|water|fire/.test(b.name);
  };
  let best: P | null = null;
  let bestScore = Infinity;
  for (let dx = -6; dx <= 6; dx++) {
    for (let dz = -6; dz <= 6; dz++) {
      for (const dy of [0, 1, -1]) {
        const x = Math.floor(at.x) + dx;
        const y = Math.floor(at.y) + dy;
        const z = Math.floor(at.z) + dz;
        if (!solid(x, y - 1, z) || !free(x, y, z) || !free(x, y + 1, z)) continue;
        const d = Math.hypot(x + 0.5 - at.x, z + 0.5 - at.z);
        if (Math.abs(d - off) > 0.7) continue;
        if (taken.some((t) => Math.hypot(t.x - x - 0.5, t.z - z - 0.5) < 1.5)) continue;
        if (!inSight({ x: x + 0.5, y, z: z + 0.5 })) continue;
        const score = Math.abs(d - off) + Math.abs(dy) * 0.3;
        if (score < bestScore) {
          bestScore = score;
          best = { x: x + 0.5, y, z: z + 0.5 };
        }
      }
    }
  }
  if (!best) throw new Error(`no cell for the blaze near ${fmt(at)}`);
  return best;
}

const swords = (): Record<string, number> => Object.fromEntries(Object.entries(countInventory(arena.bot.inventory.slots)).filter(([n]) => n.endsWith("_sword")));

interface Outcome {
  case: string;
  arm: string;
  rep: number;
  ingotsBefore: number;
  brokeAt: number | null;
  made: string | null;
  madeAfter: number | null;
  by: string | null;
  ingotsAfter: number;
  blazeDead: number | null;
  lowest: number;
  died: boolean;
  reactions: string;
  ends: string[];
  seconds: number;
}

async function runRep(c: Case, arm: (typeof ARMS)[number], rep: number): Promise<Outcome> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await layPlace();
  Object.assign(ironReserveKnobs, { ...knobsWere, sword: arm === "fix" });
  const ingots = c.ingots[arm];
  await kit(c, ingots);
  await nether(`tp {bot} ${START.x} ${START.y} ${START.z} 0 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(START.x, START.y, START.z)) < 0.8 && bot.entity.onGround, "the bot in its place", 20000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and food", 8000);
  await clearBox(readSite(SITE));
  for (const e of Object.values(bot.entities)) if (e !== bot.entity && e.name === "blaze") delete bot.entities[e.id];
  if (arena.body.busy) {
    arena.body.interrupt("the rep's start");
    await eventually(() => !arena.body.busy, "the rep before's program ended", 20000).catch(() => undefined);
  }
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const deathsBefore = deaths;
  let lowest = bot.health;
  const reactions: Record<string, number> = {};
  const ends: string[] = [];
  let lastStart = "";
  let by: string | null = null;
  const onStart = (d: { name: string; why: string }): void => {
    reactions[d.name] = (reactions[d.name] ?? 0) + 1;
    lastStart = d.name;
    log(`${sec().toFixed(2)} START ${d.name}: ${d.why}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    const text = String(d.outcome ?? "");
    if (ends.length < 10) ends.push(`${sec().toFixed(1)} ${d.name}: ${text.slice(0, 180)}`);
    log(`${sec().toFixed(2)} END ${d.name}: ${text}`);
  };
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("health", onHealth);
  let blazeId: number | null = null;
  let blazeDead: number | null = null;
  const onDead = (e: { id: number; name?: string }): void => {
    if (e.name !== "blaze") return;
    log(`${sec().toFixed(2)} BLAZE DEAD ${e.id}${e.id === blazeId ? " (the last summoned)" : ""}`);
    if (blazeId !== null && e.id === blazeId && blazeDead === null) blazeDead = r1(sec());
  };
  bot.on("entityDead", onDead as never);
  log(`==== ${c.name} rep ${rep} arm ${arm} knobs ${JSON.stringify(ironReserveKnobs)} ingots ${ingots} swords ${JSON.stringify(swords())} at ${fmt(bot.entity.position)}`);
  const taken: P[] = [];
  for (const b of c.blazes) {
    const p = blazeCell(b.off, taken);
    taken.push(p);
    const health = b.health !== undefined ? `,Health:${b.health}f` : "";
    const out = await nether(`summon minecraft:blaze ${p.x} ${p.y} ${p.z} {NoAI:1b,PersistenceRequired:1b${health},Tags:["${TAG}"]}`);
    assert.match(out, /Summoned/, out);
    const n = taken.length;
    await eventually(() => Object.values(bot.entities).filter((e) => e.name === "blaze").length >= n, "the blaze at the client", 5000);
    log(`${sec().toFixed(2)} BLAZE at ${fmt(p)}, ${r1(Math.hypot(p.x - bot.entity.position.x, p.z - bot.entity.position.z))} off${b.health !== undefined ? `, health ${b.health}` : ""}`);
  }
  // The one at hand looked at (the vanilla profile knows a mob in sight; the first is within the sword's reach anyway).
  const last = taken[taken.length - 1];
  if (last) await bot.lookAt(new Vec3(last.x, last.y + 0.9, last.z), true);
  const blazeIds = Object.values(bot.entities).filter((e) => e.name === "blaze").map((e) => e.id);
  blazeId = blazeIds.length > 0 ? Math.max(...blazeIds) : null;
  let brokeAt: number | null = c.sword ? null : 0;
  let made: string | null = null;
  let madeAfter: number | null = null;
  arena.body.reflexes.start();
  try {
    while (deaths === deathsBefore) {
      const s = swords();
      if (brokeAt === null && !s.iron_sword) {
        brokeAt = r1(sec());
        log(`${sec().toFixed(2)} BROKE (${JSON.stringify(s)})`);
      }
      if (brokeAt !== null && made === null && Object.keys(s).length > 0) {
        made = Object.keys(s).join(",");
        madeAfter = r1(sec() - brokeAt);
        by = arena.body.reflexes.reacting ?? lastStart;
        log(`${sec().toFixed(2)} MADE ${made} by ${by}`);
      }
      const doneAt = brokeAt === null ? 20 : brokeAt + AFTER_MS / 1000;
      if (sec() > doneAt) break;
      if (made !== null && sec() > (madeAfter ?? 0) + (brokeAt ?? 0) + 5) break;
      await sleep(100);
    }
  } finally {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("entityDead", onDead as never);
  }
  const seconds = r1(sec());
  const died = deaths !== deathsBefore;
  arena.body.interrupt("the rep's end");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  const out: Outcome = {
    case: c.name,
    arm,
    rep,
    ingotsBefore: ingots,
    brokeAt,
    made,
    madeAfter,
    by,
    ingotsAfter: countInventory(bot.inventory.slots).iron_ingot ?? 0,
    blazeDead,
    lowest: died ? 0 : r1(lowest),
    died,
    reactions: Object.entries(reactions)
      .map(([k, v]) => `${k} ${v}`)
      .join(", "),
    ends,
    seconds
  };
  const line = `MEASURE ${JSON.stringify(out)}`;
  console.log(line);
  log(line);
  return out;
}

test("16b: the iron sword broken in the Nether, the reserve's 2 more (line against fix) on z15g-s9's slope", { timeout: 6 * 3600_000 }, async (t) => {
  const all: Outcome[] = [];
  const cases = CASES.filter((c) => ONLY.includes(c.name));
  for (let rep = 1; rep <= REPS; rep++) {
    for (const c of cases) {
      for (const a of rep % 2 === 1 ? ARMS : [...ARMS].reverse()) all.push(await runRep(c, a, rep));
    }
  }
  for (const c of cases) {
    for (const a of ARMS) {
      const of = all.filter((o) => o.case === c.name && o.arm === a);
      const line = `SUMMARY ${c.name} ${a}: ${of.length} reps, made ${of.map((o) => o.made ?? "none").join("/")} after ${of.map((o) => o.madeAfter ?? "-").join("/")} s by ${of.map((o) => o.by ?? "-").join("/")}, ingots ${of.map((o) => `${o.ingotsBefore}->${o.ingotsAfter}`).join("/")}, blaze dead ${of.map((o) => o.blazeDead ?? "-").join("/")}, lowest ${of.map((o) => o.lowest).join("/")}, died ${of.filter((o) => o.died).length}`;
      console.log(line);
      log(line);
      t.diagnostic(line);
    }
  }
  // What the round claims: the fix makes an iron sword of the 2 (break, quiet) and keeps 8 of the 10 (first); the line's 0
  // make none of iron at the break, its quiet moments none of the 2.
  for (const o of all) {
    if (o.died) continue;
    if (o.arm === "fix") {
      assert.equal(o.made, "iron_sword", JSON.stringify(o));
      if (o.case === "first") assert.equal(o.ingotsAfter, 8, JSON.stringify(o));
    } else if (o.case === "break" || o.case === "stay") assert.notEqual(o.made, "iron_sword", JSON.stringify(o));
    else if (o.case === "quiet") assert.equal(o.made, null, JSON.stringify(o));
  }
});
