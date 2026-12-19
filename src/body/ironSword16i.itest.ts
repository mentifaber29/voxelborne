// Round 16i on the server (docs/phases/16i.md): the owner's word of 2026-12-01 on 16b's open points (swordBreak.ts, rearm.ts):
// the iron sword before the iron pickaxe with no usable sword (swordKnobs.first), the defend's sword remade at once out of the
// mobs' reach and the fight on (swordKnobs.rearm), the next best weapon (an axe, else a pickaxe) with no sword to be made
// (swordKnobs.nextBest), and the owner's answers: the pickaxe "only in the fight under way", a sword made beside an axe
// ("Yes, make a sword", swordKnobs.axeSword). The arms: line (all four knobs off: 16b's tree) and fix (on),
// in turn, the order turned every other rep.
// The place is z15g-s9's crimson slope (fixture 15f-z15g-s9-slope, laid by its differences as 16b's drill lays it, fire as air),
// the bot where 15f2's z15g case stands, z15g-s9's kit at 230.39 min (16b's: a golden helmet and the iron pieces worn at their
// uses, a shield, a wooden pickaxe, 1 stick, a crimson and a birch plank, a crafting table carried) and its iron sword with 1 use
// left. Easy, natural spawning off, vanilla perception, the reflexes on, no program (between programs).
// Cases (S16I_CASES, default all):
//  - "break": 16b's: the defend's blow at a blaze 2.5 off (health 1) breaks the sword and kills it, a second blaze 4.5 off; 2
//    ingots (the reserve's two, 16b's tree). The new sword at once on both; the fix steps back from the second first.
//  - "stay": 16b's: one blaze 2.5 off that stays in the defend's reach; 2 ingots. The line fights on with the bare hand.
//  - "zombie": a zombie with its AI 2.5 off (the sword's last use on it, it lives on): the blows taken while the sword is made.
//  - "quiet": the moment with nothing at hand, no sword, 3 ingots (16b's replay of z15g-s9's second break) beside the wooden
//    pickaxe: what the quiet moments make of them.
//  - "axe": no sword to be made (the planks, the stick and the ingots out of the kit), a stone axe carried; one blaze 2.5 off.
//  - "pickaxe": the same with only the kit's wooden pickaxe.
//  - "axe-makings": the kit's makings of a sword (2 planks, a stick, the table) and a stone axe; one blaze 2.5 off: the axe in
//    hand at the break, the wooden sword made at once all the same ("Yes, make a sword").
//  - "axe-quiet": no sword, the kit's makings and a stone axe, nothing at hand: the quiet moment's sword.
//  - "pickaxe-new": no sword, no makings, the wooden pickaxe; a zombie with its AI comes from 4.5 off: no new fight with the
//    pickaxe ("only in the fight under way"), the line's choices.
// The blazes are summoned without their AI (they stay, never shoot nor fly), as in 16b's drill.
// One MEASURE line a rep: the break, the sword made after it and by what, the item in hand a second after the break, the
// bot's step back before the sword, the blows taken from the break to the sword and to the mob's death, its death and when,
// the lowest health, the reactions.
// Env: S16I_CASES, S16I_REPS (default 1), S16I_MS (a rep's time after the break, default 40 s), S16I_LOG (an event log).
// Run: S16I_REPS=3 npx tsx tools/coordinator/lockrun.ts 8 "16i drill" --limit 120 -- npx tsx --test --test-concurrency=1
// --test-force-exit src/body/ironSword16i.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { countInventory } from "../core/worldState";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { readyShield } from "./shield";
import { swordKnobs } from "./swordBreak";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite, unloadSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

const SITE = "15f-z15g-s9-slope";
/** Where 15f2's z15g case stands the bot on the slope. */
const START: P = { x: -1666.5, y: 62, z: -533.5 };
/** The run's blaze at the break: "blaze 2.5 blocks away". */
const BLAZE_OFF = 2.5;

type Name = "break" | "stay" | "zombie" | "quiet" | "axe" | "pickaxe" | "axe-makings" | "axe-quiet" | "pickaxe-new";
interface Mob {
  kind: "blaze" | "zombie";
  off: number;
  /** A health of its own (1: dies of the blow that breaks the sword). */
  health?: number;
  /** Its AI on (the blazes' off). */
  ai?: boolean;
}
interface Case {
  name: Name;
  ingots: number;
  /** The iron sword with 1 use left in the hand (else none). */
  sword: boolean;
  mobs: Mob[];
  /** No sword to be made: the planks, the stick and the ingots out of the kit. */
  noMakings?: boolean;
  /** More carried. */
  more?: Array<[string, number]>;
  /** The rep ends this long after the break (or the start), whatever is made. */
  endAfter?: number;
}
const CASES: Case[] = [
  { name: "break", ingots: 2, sword: true, mobs: [{ kind: "blaze", off: BLAZE_OFF, health: 1 }, { kind: "blaze", off: 4.5 }] },
  { name: "stay", ingots: 2, sword: true, mobs: [{ kind: "blaze", off: BLAZE_OFF }] },
  { name: "zombie", ingots: 2, sword: true, mobs: [{ kind: "zombie", off: BLAZE_OFF, ai: true }] },
  { name: "quiet", ingots: 3, sword: false, mobs: [], endAfter: 30 },
  { name: "axe", ingots: 0, sword: true, mobs: [{ kind: "blaze", off: BLAZE_OFF }], noMakings: true, more: [["stone_axe", 1]] },
  { name: "pickaxe", ingots: 0, sword: true, mobs: [{ kind: "blaze", off: BLAZE_OFF }], noMakings: true },
  { name: "axe-makings", ingots: 0, sword: true, mobs: [{ kind: "blaze", off: BLAZE_OFF }], more: [["stone_axe", 1]] },
  { name: "axe-quiet", ingots: 0, sword: false, mobs: [], more: [["stone_axe", 1]], endAfter: 30 },
  { name: "pickaxe-new", ingots: 0, sword: false, mobs: [{ kind: "zombie", off: 4.5, ai: true }], noMakings: true, endAfter: 15 }
];
const ONLY = (process.env.S16I_CASES ?? CASES.map((c) => c.name).join(",")).split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.S16I_REPS ?? 1));
const AFTER_MS = Number(process.env.S16I_MS ?? 40_000);
const LOG = process.env.S16I_LOG ?? "";
const TAG = "s16i";
const ARMS = ["line", "fix"] as const;

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const log = (line: string): void => {
  if (LOG) fs.appendFileSync(LOG, `${line}\n`);
};
let deaths = 0;
let laid = false;
const knobsWere = { ...swordKnobs };

before(async () => {
  arena = await openArena("Sword16i");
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
  Object.assign(swordKnobs, knobsWere);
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
 * z15g-s9's kit at 230.39 (16b's: the golden helmet at 56 %, the chestplate 52 %, the leggings 49 %, the boots 41 %, the shield
 * 72 %); `c.ingots` iron ingots, the iron sword with 1 use or none; with `noMakings` no planks, no stick.
 */
async function kit(c: Case): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item, share] of [["head", "golden_helmet", 0.56], ["chest", "iron_chestplate", 0.52], ["legs", "iron_leggings", 0.49], ["feet", "iron_boots", 0.41]] as Array<[string, string, number]>) {
    const max = bot.registry.itemsByName[item]?.maxDurability ?? 0;
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, Math.round(max * share))}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", Math.round(336 * 0.72))}`);
  const hotbar: Array<[string, number, number?]> = [
    c.sword ? ["iron_sword", 1, 1] : ["netherrack", 64],
    ["wooden_pickaxe", 1],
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
    ...(c.noMakings ? [] : ([["stick", 1], ["crimson_planks", 1], ["birch_planks", 1]] as Array<[string, number]>)),
    ["ender_pearl", 4], ["blaze_rod", 3], ["ender_eye", 10], ["oak_door", 3], ["spruce_boat", 2],
    ["iron_helmet", 1], ["flint_and_steel", 1], ["gold_ingot", 4], ["coal", 6], ["flint", 2], ["feather", 11], ["white_wool", 2], ["furnace", 18],
    ...(c.more ?? [])
  ];
  if (c.ingots > 0) more.push(["iron_ingot", c.ingots]);
  for (const [item, n] of more) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && (countInventory(bot.inventory.slots).iron_ingot ?? 0) === c.ingots && (countInventory(bot.inventory.slots).furnace ?? 0) === 18, "the kit", 10000);
  bot.setQuickBarSlot(0);
  await readyShield(bot).catch(() => false);
}

/** Whether the straight line from the bot's eyes to `p` (a mob's middle) passes through no block. */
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
 * A cell `off` blocks off the bot (within 0.7) on its level (or one up or down), a floor under it, room for a mob and in the
 * bot's sight, not one of `taken`: the nearest to `off`.
 */
function mobCell(off: number, taken: P[] = []): P {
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
  if (!best) throw new Error(`no cell for the mob near ${fmt(at)}`);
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
  /** The item in hand a second after the break (or at the start without a sword). */
  heldAfter: string | null;
  /** How far the bot stood from where it was at the break when the sword came (its step back). */
  backedOff: number | null;
  /** The blows taken (health lost to a hit) from the break to the sword, and to the fought mob's death (or the rep's end). */
  hurtsToSword: number;
  hurtsToKill: number;
  ingotsAfter: number;
  mobDead: number | null;
  /** The fought mob's death after the break. */
  killAfter: number | null;
  lowest: number;
  died: boolean;
  /** The tools and swords made in the rep. */
  made2: string[];
  /** A fight reaction (defend, fight_close, answer_hit) started in the rep, and the first reaction. */
  fought: boolean;
  first: string | null;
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
  const on = arm === "fix";
  Object.assign(swordKnobs, { first: on, rearm: on, nextBest: on, axeSword: on });
  await kit(c);
  await nether(`tp {bot} ${START.x} ${START.y} ${START.z} 0 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(START.x, START.y, START.z)) < 0.8 && bot.entity.onGround, "the bot in its place", 20000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and food", 8000);
  await clearBox(readSite(SITE));
  for (const e of Object.values(bot.entities)) if (e !== bot.entity && (e.name === "blaze" || e.name === "zombie")) delete bot.entities[e.id];
  if (arena.body.busy) {
    arena.body.interrupt("the rep's start");
    await eventually(() => !arena.body.busy, "the rep before's program ended", 20000).catch(() => undefined);
  }
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const deathsBefore = deaths;
  let lowest = bot.health;
  let lastHealth = bot.health;
  const hurts: number[] = [];
  const reactions: Record<string, number> = {};
  const ends: string[] = [];
  let lastStart = "";
  let by: string | null = null;
  let firstReaction: string | null = null;
  const onStart = (d: { name: string; why: string }): void => {
    reactions[d.name] = (reactions[d.name] ?? 0) + 1;
    firstReaction ??= `${d.name}: ${d.why}`.slice(0, 120);
    lastStart = d.name;
    log(`${sec().toFixed(2)} START ${d.name}: ${d.why}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    const text = String(d.outcome ?? "");
    if (ends.length < 10) ends.push(`${sec().toFixed(1)} ${d.name}: ${text.slice(0, 260)}`);
    log(`${sec().toFixed(2)} END ${d.name}: ${text}`);
  };
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
    if (bot.health < lastHealth - 0.01) {
      hurts.push(sec());
      log(`${sec().toFixed(2)} HURT ${r1(lastHealth)} to ${r1(bot.health)}`);
    }
    lastHealth = bot.health;
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("health", onHealth);
  let foughtId: number | null = null;
  let mobDead: number | null = null;
  const onDead = (e: { id: number; name?: string }): void => {
    if (e.name !== "blaze" && e.name !== "zombie") return;
    log(`${sec().toFixed(2)} DEAD ${e.name} ${e.id}${e.id === foughtId ? " (the fought one)" : ""}`);
    if (foughtId !== null && e.id === foughtId && mobDead === null) mobDead = r1(sec());
  };
  bot.on("entityDead", onDead as never);
  log(`==== ${c.name} rep ${rep} arm ${arm} knobs ${JSON.stringify(swordKnobs)} ingots ${c.ingots} swords ${JSON.stringify(swords())} at ${fmt(bot.entity.position)}`);
  const taken: P[] = [];
  const ids: number[] = [];
  for (const m of c.mobs) {
    const p = mobCell(m.off, taken);
    taken.push(p);
    const health = m.health !== undefined ? `,Health:${m.health}f` : "";
    const ai = m.ai ? "" : "NoAI:1b,";
    const extra = m.kind === "zombie" ? ",IsBaby:0b,CanPickUpLoot:0b" : "";
    const known = new Set(Object.values(bot.entities).filter((e) => e.name === m.kind).map((e) => e.id));
    const out = await summonArmed(nether, `summon minecraft:${m.kind} ${p.x} ${p.y} ${p.z} {${ai}PersistenceRequired:1b${health}${extra},Tags:["${TAG}"]}`);
    assert.match(out, /Summoned/, out);
    if (m.kind === "zombie") {
      // Bare-handed and unarmoured whatever its spawn gave it.
      for (const slot of ["weapon.mainhand", "weapon.offhand", "armor.head", "armor.chest", "armor.legs", "armor.feet"]) await nether(`item replace entity @e[tag=${TAG},type=minecraft:zombie] ${slot} with minecraft:air`).catch(() => undefined);
    }
    await eventually(() => Object.values(bot.entities).some((e) => e.name === m.kind && !known.has(e.id)), `the ${m.kind} at the client`, 5000);
    ids.push(Object.values(bot.entities).filter((e) => e.name === m.kind && !known.has(e.id)).map((e) => e.id)[0]);
    log(`${sec().toFixed(2)} ${m.kind.toUpperCase()} at ${fmt(p)}, ${r1(Math.hypot(p.x - bot.entity.position.x, p.z - bot.entity.position.z))} off${m.health !== undefined ? `, health ${m.health}` : ""}${m.ai ? ", its AI on" : ""}`);
  }
  // The one at hand looked at (the vanilla profile knows a mob in sight; the first is within the sword's reach anyway).
  const last = taken[taken.length - 1];
  if (last) await bot.lookAt(new Vec3(last.x, last.y + 0.9, last.z), true);
  // The fought mob: the case's last (break: none; its first blaze dies of the blow, the second is not at hand).
  foughtId = c.name === "break" ? null : (ids[ids.length - 1] ?? null);
  let brokeAt: number | null = c.sword ? null : 0;
  let made: string | null = null;
  let madeAfter: number | null = null;
  let heldAfter: string | null = null;
  let backedOff: number | null = null;
  let at: Vec3 | null = c.sword ? null : bot.entity.position.clone();
  const made2: string[] = [];
  const before0 = countInventory(bot.inventory.slots);
  arena.body.reflexes.start();
  try {
    while (deaths === deathsBefore) {
      const s = swords();
      if (brokeAt === null && !s.iron_sword) {
        brokeAt = r1(sec());
        at = bot.entity.position.clone();
        log(`${sec().toFixed(2)} BROKE (${JSON.stringify(s)})`);
      }
      if (brokeAt !== null && heldAfter === null && sec() >= brokeAt + 1) {
        heldAfter = bot.heldItem?.name ?? "hand";
        log(`${sec().toFixed(2)} HELD ${heldAfter}`);
      }
      if (brokeAt !== null && made === null && Object.keys(s).length > 0) {
        made = Object.keys(s).join(",");
        madeAfter = r1(sec() - brokeAt);
        by = arena.body.reflexes.reacting ?? lastStart;
        backedOff = at ? r1(Math.hypot(bot.entity.position.x - at.x, bot.entity.position.z - at.z)) : null;
        log(`${sec().toFixed(2)} MADE ${made} by ${by}, ${backedOff} from the break's place`);
      }
      const doneAt = brokeAt === null ? 20 : brokeAt + AFTER_MS / 1000;
      if (sec() > doneAt) break;
      // Done: the sword (or, with no sword to be made, none awaited) and the fought mob dead (or none fought), plus 3 s; the
      // quiet case after 30 s.
      const swordDone = made !== null || c.noMakings === true;
      const mobDone = foughtId === null || mobDead !== null;
      const lastAt = Math.max(made !== null && madeAfter !== null && brokeAt !== null ? brokeAt + madeAfter : 0, mobDead ?? 0);
      const quietDone = c.endAfter !== undefined && brokeAt !== null && sec() > brokeAt + c.endAfter;
      if (brokeAt !== null && c.endAfter === undefined && swordDone && mobDone && sec() > lastAt + 3) break;
      if (quietDone) break;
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
  const after0 = countInventory(bot.inventory.slots);
  const fightNames = ["defend", "fight_close", "answer_hit"];
  for (const item of ["iron_sword", "stone_sword", "wooden_sword", "iron_pickaxe", "stone_pickaxe"]) {
    const was = (before0[item] ?? 0) - (item === "iron_sword" && c.sword ? 1 : 0);
    if ((after0[item] ?? 0) > was) made2.push(item);
  }
  const b0 = brokeAt ?? 0;
  const out: Outcome = {
    case: c.name,
    arm,
    rep,
    ingotsBefore: c.ingots,
    brokeAt,
    made,
    madeAfter,
    by,
    heldAfter,
    backedOff,
    hurtsToSword: hurts.filter((t) => t >= b0 && (madeAfter === null || t <= b0 + madeAfter)).length,
    hurtsToKill: hurts.filter((t) => t >= b0 && (mobDead === null || t <= mobDead)).length,
    ingotsAfter: after0.iron_ingot ?? 0,
    mobDead,
    killAfter: mobDead !== null && brokeAt !== null ? r1(mobDead - brokeAt) : null,
    lowest: died ? 0 : r1(lowest),
    died,
    made2,
    fought: Object.keys(reactions).some((k) => fightNames.includes(k)),
    first: firstReaction,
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

test("16i: the sword first, the sword remade at once out of the mobs' reach, the next best weapon (line against fix) on z15g-s9's slope", { timeout: 6 * 3600_000 }, async (t) => {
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
      const line = `SUMMARY ${c.name} ${a}: ${of.length} reps, first ${of.map((o) => o.first ?? "-").join(" / ")}, fought ${of.filter((o) => o.fought).length}, sword ${of.map((o) => o.made ?? "none").join("/")} after ${of.map((o) => o.madeAfter ?? "-").join("/")} s by ${of.map((o) => o.by ?? "-").join("/")}, held ${of.map((o) => o.heldAfter ?? "-").join("/")}, stepped back ${of.map((o) => o.backedOff ?? "-").join("/")}, hurts to the sword ${of.map((o) => o.hurtsToSword).join("/")} to the kill ${of.map((o) => o.hurtsToKill).join("/")}, kill after ${of.map((o) => o.killAfter ?? "-").join("/")} s, made ${of.map((o) => o.made2.join("+") || "-").join("/")}, ingots ${of.map((o) => `${o.ingotsBefore}->${o.ingotsAfter}`).join("/")}, lowest ${of.map((o) => o.lowest).join("/")}, died ${of.filter((o) => o.died).length}`;
      console.log(line);
      log(line);
      t.diagnostic(line);
    }
  }
  // What the round claims (the fix): a sword at once after a break in the defend (break, stay, zombie), an iron sword of 3 in
  // the quiet moment, the axe and the pickaxe taken at the break with no sword to be made; the line: the bare hand there.
  for (const o of all) {
    if (o.died) continue;
    if (o.arm === "fix") {
      if (o.case === "break" || o.case === "stay" || o.case === "zombie") assert.equal(o.made, "iron_sword", JSON.stringify(o));
      if (o.case === "stay" || o.case === "zombie") assert.ok(o.madeAfter !== null && o.madeAfter < 8, JSON.stringify(o));
      if (o.case === "quiet") assert.ok(o.made2.includes("iron_sword") && !o.made2.includes("iron_pickaxe"), JSON.stringify(o));
      if (o.case === "axe") assert.equal(o.heldAfter, "stone_axe", JSON.stringify(o));
      if (o.case === "pickaxe") assert.equal(o.heldAfter, "wooden_pickaxe", JSON.stringify(o));
      if (o.case === "axe-makings") assert.equal(o.made, "wooden_sword", JSON.stringify(o));
      if (o.case === "axe-quiet") assert.ok(o.made2.includes("wooden_sword"), JSON.stringify(o));
    } else {
      if (o.case === "axe-quiet") assert.equal(o.made2.length, 0, JSON.stringify(o));
      if (o.case === "quiet") assert.ok(!o.made2.includes("iron_sword"), JSON.stringify(o));
      if (o.case === "axe" || o.case === "pickaxe") assert.equal(o.heldAfter, "hand", JSON.stringify(o));
    }
    // "Only in the fight under way": no new fight with only a pickaxe, on either tree.
    if (o.case === "pickaxe-new") assert.ok(!o.fought && o.heldAfter !== "wooden_pickaxe", JSON.stringify(o));
  }
});
