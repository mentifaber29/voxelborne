// Round wolf1 on the server (docs/phases/wolf1.md): local-tobycm10 run 02 (the line 8c79cd7b, 8.1 min, "slain by Wolf"). A stone
// sword's sweep at a pig hurt a wolf of a pack of four (the client read it 0.35 outside the sweep's reach; it walked in); two of
// three angry wolves fell to the defend reflex, the bot fled at health 8 with no armour, and the third wolf hunted it for three
// minutes: angry in the game all that time, a wolf like any other to the body 30 s after its last bite.
//
// Cases (WOLF1, a comma list; all by default), each its own knob off (the line) against on (the fix), WOLF1_KNOBS "off,on":
//   sweep     neutralSwing.ts sweepKnobs.wolf. In the arena a pen of fences 7 by 7 round a pig held still (1000 health), a
//             sheep of 1000 health and a wild wolf in it: the wolf hunts the sheep and runs about the pig. The bot, in the pen
//             with a stone sword 3 from the pig, strikes the pig (shield.ts strike: the guard) whenever its charge is full and
//             the wolf reads outside the sweep's exact reach and within a block of it. One MEASURE line a rep: the blows by the
//             wolf's read ("edge": within 18l's margin of 0.5; "near": beyond it, within 1), the wolves the bot hurt of each.
//             A hurt wolf is taken away and a calm one put in. WOLF1_SWEEP_MS a rep's time (default 150 s).
//   chase     wolfAnger.ts wolfAngerKnobs.keep. The bot on a pillar 3 high in the arena, out of a wolf's reach; a wolf angry
//             at the bot from its summon, the body told as by its own blow (threats.ts provoke). For 70 s the body's read of
//             the wolf (threats.ts isProvoked) against the game's anger mark, each half second; then the bot 60 blocks off,
//             until the mark goes (the wolf has lost it): the body's read when it goes.
//   skeleton  the same knob: a wild wolf hunting a skeleton held still (1000 health) beside the bot for 30 s: the mark stands,
//             the body's read stays "animal" on both arms.
//   matrix    wolf1b (wolfPack.ts wolfPackKnobs, the owner's word: "test with different numbers, health and swords what is best,
//             and what helps best against the flight"): on the open floor below, WOLF1_COUNTS wolves (1,2,3) 4 off angry at
//             the bot (as chase), the bot at WOLF1_HEALTHS (6,10,20) and food 16, run 02's kit with each of WOLF1_SWORDS (wooden, stone,
//             iron) and no armour, the reflexes on, for each of WOLF1_WAYS: "line" (before wolf1b: 21b, the flight), "stand"
//             (wolf1's lone stand only), "fight" (every wolf fought where it stands), "pillar" (up a pillar from any count,
//             fought from its top), "rule" (one fought, more from a pillar), "two" (up to two fought). One MEASURE line a trial
//             (JSON; WOLF1_OUT appends them to a file): won, died or time up (WOLF1_STAND_MS), the wolves killed, the lowest and
//             the last health, the bites, how high the bot stood, the reactions begun.
//   stand     loneFast.ts loneFastKnobs.wolfAnySword. On an open floor 121 by 121 in the sky, the bot at health WOLF1_HEALTH
//             (8) and food 16 (no healing), no armour, the kit WOLF1_KIT ("run": run 02's inventory at 301 s, a stone sword and
//             42 blocks among it; "bare": the stone sword alone); a wolf 4 off angry at the bot (as chase); the reflexes on, until
//             the wolf or the bot is dead or WOLF1_STAND_MS (180 s). One MEASURE line a rep: the outcome, the lowest health,
//             the bites, the reactions begun.
// WOLF1_REPS the pairs (default 1). Run with:
//   WOLF1=stand WOLF1_REPS=4 npm run test:file -- src/body/wolf1.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, beforeEach, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { loneFastKnobs } from "./loneFast";
import { lagRead, sweepKnobs, sweepWouldHit } from "./neutralSwing";
import { nearbyEntities } from "./observe";
import { setReacting } from "./reacting";
import { strike } from "./shield";
import { isDead, isProvoked, provoke } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";
import { wolfAngerKnobs, wolfMarked } from "./wolfAnger";
import { wolfPackKnobs } from "./wolfPack";

const ONLY = (process.env.WOLF1 ?? "sweep,chase,skeleton,stand,matrix").split(",").map((s) => s.trim());
const KNOBS = (process.env.WOLF1_KNOBS ?? "off,on").split(",").map((s) => s.trim()).filter((s) => s === "on" || s === "off");
const REPS = Math.max(1, Number(process.env.WOLF1_REPS ?? 1));
const SWEEP_MS = Number(process.env.WOLF1_SWEEP_MS ?? 150_000);
const STAND_MS = Number(process.env.WOLF1_STAND_MS ?? 180_000);
const HEALTH = Number(process.env.WOLF1_HEALTH ?? 8);
const KIT = process.env.WOLF1_KIT ?? "run";
const TAG = "w1";
/** The stone sword's full charge (attack speed 1.6: 12.5 ticks), with a tick to spare. */
const CHARGE_MS = 700;

let arena: Arena;
const h = arenaHelpers(() => arena);
const knobsWere = { sweep: { ...sweepKnobs }, anger: { ...wolfAngerKnobs }, lone: { ...loneFastKnobs }, pack: { ...wolfPackKnobs } };
const r1 = (v: number): number => Math.round(v * 10) / 10;

before(async () => {
  arena = await openArena("Wolf1Bot");
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  Object.assign(sweepKnobs, knobsWere.sweep);
  Object.assign(wolfAngerKnobs, knobsWere.anger);
  Object.assign(loneFastKnobs, knobsWere.lone);
  Object.assign(wolfPackKnobs, knobsWere.pack);
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (ONLY.includes("stand") || ONLY.includes("matrix")) await clearFloor().catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  arena.bot.clearControlStates();
  await arena.reset();
});

const wolves = (): Entity[] => Object.values(arena.bot.entities).filter((e) => e.name === "wolf" && e.isValid !== false && !isDead(arena.bot, e));
const kindOfWolf = (id: number): string => nearbyEntities(arena.bot, { name: "wolf" }).find((e) => e.id === id)?.kind ?? "gone";
/** A summon of a mob of 1000 health with the round's tag. */
const tough = (extra = ""): string => `{Tags:["${TAG}"],Health:1000f,attributes:[{id:"minecraft:max_health",base:1000}]${extra}}`;
/**
 * The body told of the wolf's anger as its own blow tells it (threats.ts provoke: the wolf and its pack). The game's side is the
 * summon's (`summonWolf(p, true)`): the `damage ... by` command angers no wolf in 1.21.11 (the probe: "Applied 0.5 damage", the
 * wolf stood 4.5 off for 12 s with no mark; a blow of the bot's fist brought it in at once).
 */
const provokeWolf = async (w: Entity): Promise<void> => provoke(arena.bot, w);

/** The bot's UUID as the game's int array (angry_at). */
function uuidInts(uuid: string): string {
  const hex = uuid.replace(/-/g, "");
  const ints = [0, 8, 16, 24].map((i) => parseInt(hex.slice(i, i + 8), 16) | 0);
  return `[I;${ints.join(",")}]`;
}

/** A wolf with the round's tag; `angry`: angry at the bot from the start (angry_at and the anger's end, as a saved world has them). */
async function summonWolf(p: Vec3Like, angry = false): Promise<Entity> {
  const before = new Set(wolves().map((e) => e.id));
  const bot = arena.bot;
  const anger = angry ? `,angry_at:${uuidInts(bot.player.uuid)},anger_end_time:${Number(bot.time.age) + 2400}L,AngerTime:2400` : "";
  await h.run(`summon minecraft:wolf ${p.x + 0.5} ${p.y} ${p.z + 0.5} {Tags:["${TAG}"]${anger}}`);
  await eventually(() => wolves().some((e) => !before.has(e.id)), "the wolf at the client", 5000);
  return wolves().find((e) => !before.has(e.id))!;
}

// --- sweep ---------------------------------------------------------------------------------------------------------------

/** Where the wolf reads against the sweep's reach about `target` (neutralSwing.ts sweepWouldHit's box): in, the margin, a block beyond, out. */
function readOf(target: Entity, e: Entity): "in" | "edge" | "near" | "out" {
  const bot = arena.bot;
  const tw = (target.width ?? 0.9) / 2;
  const ew = (e.width ?? 0.6) / 2;
  const across = Math.max(Math.abs(e.position.x - target.position.x), Math.abs(e.position.z - target.position.z)) - (tw + 1 + ew);
  const up = Math.max(e.position.y - (target.position.y + (target.height ?? 0.9) + 0.25), target.position.y - 0.25 - (e.position.y + (e.height ?? 0.85)));
  const from = e.position.distanceTo(bot.entity.position) - 3;
  const beyond = Math.max(across, up, from);
  if (beyond < 0) return "in";
  if (beyond < 0.5) return "edge";
  if (beyond < 1) return "near";
  return "out";
}

if (ONLY.includes("sweep")) {
  for (let rep = 1; rep <= REPS; rep++) {
    for (const arm of KNOBS) {
      test(`wolf1 sweep ${rep} ${arm}: a stone sword's blows at a pig with a wolf running about it`, { timeout: SWEEP_MS + 120_000 }, async (t) => {
        sweepKnobs.wolf = arm === "on";
        const bot = arena.bot;
        await arena.cmd("item replace entity {bot} weapon.mainhand with minecraft:stone_sword");
        await eventually(() => bot.heldItem?.name === "stone_sword", "the sword in the hand", 5000);
        // The pen: fences round x -4..4, z -7..1 (the bot at its south side, the pig 3 north of it).
        const fence = (a: Vec3Like, b: Vec3Like): Promise<void> => h.fill(a, b, "oak_fence");
        await fence(arena.at(-4, 0, -7), arena.at(4, 0, -7));
        await fence(arena.at(-4, 0, 1), arena.at(4, 0, 1));
        await fence(arena.at(-4, 0, -7), arena.at(-4, 0, 1));
        await fence(arena.at(4, 0, -7), arena.at(4, 0, 1));
        const pp = arena.at(0, 0, -3);
        await h.run(`summon minecraft:pig ${pp.x + 0.5} ${pp.y} ${pp.z + 0.5} ${tough(",NoAI:1b,Silent:1b")}`);
        const sp = arena.at(2, 0, -5);
        await h.run(`summon minecraft:sheep ${sp.x + 0.5} ${sp.y} ${sp.z + 0.5} ${tough()}`);
        await eventually(() => Object.values(bot.entities).some((e) => e.name === "pig") && Object.values(bot.entities).some((e) => e.name === "sheep"), "the pig and the sheep", 5000);
        const pig = Object.values(bot.entities).find((e) => e.name === "pig")!;
        let wolf = await summonWolf(arena.at(-2, 0, -5));
        const counts = { edge: 0, near: 0, edgeHurt: 0, nearHurt: 0, held: 0, guardOn: 0 };
        let hurtNow = false;
        const onHurt = (e: Entity, source?: Entity): void => {
          if (e?.name === "wolf" && source === bot.entity) hurtNow = true;
        };
        bot.on("entityHurt" as never, onHurt as never);
        const t0 = Date.now();
        let lastBlow = 0;
        try {
          while (Date.now() - t0 < SWEEP_MS) {
            await sleep(50);
            if (!wolf.isValid || isDead(bot, wolf)) wolf = await summonWolf(arena.at(-2, 0, -5));
            if (Date.now() - lastBlow < CHARGE_MS || !bot.entity.onGround) continue;
            const read = readOf(pig, wolf);
            if (read !== "edge" && read !== "near") continue;
            await bot.lookAt(pig.position.offset(0, 0.45, 0), true);
            if (sweepWouldHit(bot, pig)) counts.guardOn += 1;
            hurtNow = false;
            // The guard: on the ground with a wolf in its read it jumps and strikes in the air (no sweep there).
            const until = Date.now() + 1500;
            let struck = false;
            while (Date.now() < until && !(struck = strike(bot, pig))) await sleep(50);
            if (!struck) {
              counts.held += 1;
              bot.setControlState("jump", false);
              continue;
            }
            lastBlow = Date.now();
            counts[read] += 1;
            await sleep(400);
            if (hurtNow) {
              counts[read === "edge" ? "edgeHurt" : "nearHurt"] += 1;
              t.diagnostic(`${r1((Date.now() - t0) / 1000)} s: the wolf hurt by a blow read "${read}"`);
              await h.run(`kill @e[type=minecraft:wolf,tag=${TAG}]`);
              await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
              await eventually(() => wolves().length === 0, "the hurt wolf gone", 5000).catch(() => undefined);
              wolf = await summonWolf(arena.at(-2, 0, -5));
            }
          }
        } finally {
          bot.removeListener("entityHurt" as never, onHurt as never);
          bot.clearControlStates();
        }
        t.diagnostic(`MEASURE wolf1 sweep rep=${rep} arm=${arm} lagRead=${lagRead("wolf")} edge=${counts.edge} edgeHurt=${counts.edgeHurt} near=${counts.near} nearHurt=${counts.nearHurt} guardJumped=${counts.guardOn} held=${counts.held}`);
        if (arm === "on") assert.equal(counts.edgeHurt, 0, "the fix: no wolf hurt by a blow at the margin's edge");
      });
    }
  }
}

// --- chase ---------------------------------------------------------------------------------------------------------------

if (ONLY.includes("chase")) {
  for (let rep = 1; rep <= REPS; rep++) {
    for (const arm of KNOBS) {
      test(`wolf1 chase ${rep} ${arm}: a wolf angry at the bot on a pillar, past 30 s, then left`, { timeout: 300_000 }, async (t) => {
        wolfAngerKnobs.keep = arm === "on";
        const bot = arena.bot;
        await h.fill(arena.at(0, 0, 0), arena.at(0, 2, 0), "stone");
        const top = arena.at(0, 3, 0);
        await arena.cmd(`tp {bot} ${top.x + 0.5} ${top.y} ${top.z + 0.5}`);
        await eventually(() => bot.entity.position.y >= top.y - 0.01 && bot.entity.onGround, "the bot on the pillar", 5000);
        const wolf = await summonWolf(arena.at(5, 0, 3), true);
        let bites = 0;
        const onHurt = (e: Entity, source?: Entity): void => {
          if (e === bot.entity && source?.name === "wolf") bites += 1;
        };
        bot.on("entityHurt" as never, onHurt as never);
        try {
          await provokeWolf(wolf);
          const t0 = Date.now();
          const line: string[] = [];
          let markLeft = -1;
          let readLeft = -1;
          let markMissing = 0;
          while (Date.now() - t0 < 70_000) {
            await sleep(500);
            const s = (Date.now() - t0) / 1000;
            const marked = wolfMarked(bot, wolf);
            const read = isProvoked(bot, wolf);
            if (!marked) markMissing += 1;
            if (!read && readLeft < 0) readLeft = s;
            if (!marked && markLeft < 0) markLeft = s;
            if (Math.round(s * 2) % 10 === 0) line.push(`${r1(s)}:${marked ? "M" : "-"}${read ? "H" : "a"}`);
          }
          t.diagnostic(`chase samples (M the game's mark, H hostile to the body): ${line.join(" ")}`);
          // Off: 60 blocks away on a block of its own; the wolf loses the bot, the game's anger runs out.
          const far = arena.at(60, 0, 0);
          await h.setBlock({ x: far.x, y: far.y - 1, z: far.z }, "stone");
          await arena.cmd(`tp {bot} ${far.x + 0.5} ${far.y} ${far.z + 0.5}`);
          await eventually(() => bot.entity.position.distanceTo(new Vec3(far.x + 0.5, far.y, far.z + 0.5)) < 1, "the bot off", 5000);
          const t1 = Date.now();
          let goneAt = -1;
          let readAtGone: boolean | null = null;
          let readAfter: boolean | null = null;
          while (Date.now() - t1 < 90_000) {
            await sleep(250);
            if (!wolfMarked(bot, wolf)) {
              goneAt = (Date.now() - t1) / 1000;
              readAtGone = isProvoked(bot, wolf);
              await sleep(1000);
              readAfter = isProvoked(bot, wolf);
              break;
            }
          }
          await h.run(`setblock ${far.x} ${far.y - 1} ${far.z} air`);
          t.diagnostic(`MEASURE wolf1 chase rep=${rep} arm=${arm} markGapsIn70s=${markMissing} firstMarkGap=${markLeft} bodyHostileUntil=${readLeft < 0 ? ">70" : readLeft} bites=${bites} markGoneAfterLeaving=${goneAt} bodyAtGone=${readAtGone} bodyAfter1s=${readAfter}`);
          if (arm === "on" && markMissing === 0) assert.ok(readLeft < 0, "the fix: hostile while the mark stands");
          if (arm === "off") assert.ok(readLeft > 0 && readLeft < 33, "the line: forgotten after 30 s");
          if (goneAt >= 0) assert.equal(readAfter, false, "the mark gone: no longer hostile");
        } finally {
          bot.removeListener("entityHurt" as never, onHurt as never);
        }
      });
    }
  }
}

// --- skeleton ------------------------------------------------------------------------------------------------------------

if (ONLY.includes("skeleton")) {
  for (let rep = 1; rep <= REPS; rep++) {
    for (const arm of KNOBS) {
      test(`wolf1 skeleton ${rep} ${arm}: a wolf hunting a skeleton stays an animal to the body`, { timeout: 120_000 }, async (t) => {
        wolfAngerKnobs.keep = arm === "on";
        const bot = arena.bot;
        const sp = arena.at(6, 0, -6);
        await summonArmed(h.run, `summon minecraft:skeleton ${sp.x + 0.5} ${sp.y} ${sp.z + 0.5} ${tough(",NoAI:1b,Silent:1b")}`);
        const wolf = await summonWolf(arena.at(-6, 0, 6));
        let marked = 0;
        let hostile = 0;
        let samples = 0;
        const t0 = Date.now();
        while (Date.now() - t0 < 30_000) {
          await sleep(500);
          samples += 1;
          if (wolfMarked(bot, wolf)) marked += 1;
          if (kindOfWolf(wolf.id) === "hostile") hostile += 1;
        }
        t.diagnostic(`MEASURE wolf1 skeleton rep=${rep} arm=${arm} samples=${samples} marked=${marked} hostileToBody=${hostile}`);
        assert.ok(marked > 0, "the wolf hunted the skeleton (the mark stood)");
        assert.equal(hostile, 0, "no cause of the bot's: an animal");
      });
    }
  }
}

// --- stand ---------------------------------------------------------------------------------------------------------------

/** The open floor's middle: 200 east of the arena, at its floor's height. */
const FLOOR_HALF = 60;
const floorMid = (): Vec3Like => ({ x: arena.origin.x + 200, y: arena.origin.y, z: arena.origin.z });
const onFloor = (dx: number, dy: number, dz: number): Vec3Like => ({ x: floorMid().x + dx, y: floorMid().y + dy, z: floorMid().z + dz });
let floorBuilt = false;

async function buildFloor(): Promise<void> {
  if (floorBuilt) return;
  const lo = onFloor(-FLOOR_HALF - 1, 0, -FLOOR_HALF - 1);
  const hi = onFloor(FLOOR_HALF + 1, 0, FLOOR_HALF + 1);
  await h.run(`forceload add ${lo.x} ${lo.z} ${hi.x} ${hi.z}`);
  for (let y = 0; y <= 6; y += 2) await h.fill(onFloor(-FLOOR_HALF - 1, y, -FLOOR_HALF - 1), onFloor(FLOOR_HALF + 1, y + 1, FLOOR_HALF + 1), "air");
  await h.fill(onFloor(-FLOOR_HALF, -1, -FLOOR_HALF), onFloor(FLOOR_HALF, -1, FLOOR_HALF), "grass_block");
  await h.fill(onFloor(-FLOOR_HALF - 1, -1, -FLOOR_HALF - 1), onFloor(FLOOR_HALF + 1, 6, -FLOOR_HALF - 1), "barrier");
  await h.fill(onFloor(-FLOOR_HALF - 1, -1, FLOOR_HALF + 1), onFloor(FLOOR_HALF + 1, 6, FLOOR_HALF + 1), "barrier");
  await h.fill(onFloor(-FLOOR_HALF - 1, -1, -FLOOR_HALF - 1), onFloor(-FLOOR_HALF - 1, 6, FLOOR_HALF + 1), "barrier");
  await h.fill(onFloor(FLOOR_HALF + 1, -1, -FLOOR_HALF - 1), onFloor(FLOOR_HALF + 1, 6, FLOOR_HALF + 1), "barrier");
  floorBuilt = true;
}

async function clearFloor(): Promise<void> {
  if (!floorBuilt) return;
  const lo = onFloor(-FLOOR_HALF - 1, -1, -FLOOR_HALF - 1);
  const hi = onFloor(FLOOR_HALF + 1, 7, FLOOR_HALF + 1);
  await h.run(`kill @e[type=!minecraft:player,x=${lo.x},y=${lo.y},z=${lo.z},dx=${hi.x - lo.x},dy=${hi.y - lo.y + 20},dz=${hi.z - lo.z}]`);
  for (let y = -1; y <= 7; y += 2) await h.fill({ ...lo, y: floorMid().y + y }, { ...hi, y: floorMid().y + y + 1 }, "air");
  await h.run(`forceload remove ${lo.x} ${lo.z} ${hi.x} ${hi.z}`);
  floorBuilt = false;
}

/** Run 02's inventory at 301 s (its trace's state), no armour. */
const RUN_KIT: Array<[string, number]> = [
  ["stone_sword", 1], ["oak_log", 20], ["oak_planks", 3], ["stick", 1], ["oak_door", 3], ["cobblestone", 33], ["porkchop", 3],
  ["stone_pickaxe", 2], ["stone_axe", 1], ["birch_log", 7], ["sand", 1], ["oak_sapling", 1], ["dirt", 9], ["wooden_pickaxe", 1],
  ["crafting_table", 1], ["leaf_litter", 3]
];

/** Food down to `target` (no natural healing under 18) by a short strong hunger, cleared at once. */
async function foodTo(target: number): Promise<void> {
  const bot = arena.bot;
  const until = Date.now() + 20_000;
  while (bot.food > target && Date.now() < until) {
    await arena.cmd("effect give {bot} minecraft:hunger 1 100 true");
    await sleep(100);
  }
  await arena.cmd("effect clear {bot} minecraft:hunger");
}

/** The ways of the matrix: the knobs of wolfPack.ts (and loneFast.ts's stand) for a rep. */
const WAYS: Record<string, () => void> = {
  // The line before wolf1b (wolf1's anger and sweep kept): 7l's stand with iron or better only, 21b's walls or pillar, the flight.
  line: () => {
    Object.assign(wolfPackKnobs, { on: false });
    loneFastKnobs.wolfAnySword = false;
  },
  // wolf1's stand alone: a lone wolf stood against with any sword, after 21b's walls or pillar; a pack the line's.
  stand: () => {
    Object.assign(wolfPackKnobs, { on: false });
    loneFastKnobs.wolfAnySword = true;
  },
  // Every wolf fought where the bot stands, at any count.
  fight: () => Object.assign(wolfPackKnobs, { on: true, fightUpTo: 99, more: "fight" }),
  // Up a pillar from any count, fought from its top.
  pillar: () => Object.assign(wolfPackKnobs, { on: true, fightUpTo: 0, more: "pillar" }),
  // The owner's rule: one fought, more from a pillar.
  rule: () => Object.assign(wolfPackKnobs, { on: true, fightUpTo: 1, more: "pillar" }),
  // One or two fought, more from a pillar.
  two: () => Object.assign(wolfPackKnobs, { on: true, fightUpTo: 2, more: "pillar" })
};
const list = (name: string, fallback: string): string[] => (process.env[name] ?? fallback).split(",").map((x) => x.trim()).filter(Boolean);
const COUNTS = list("WOLF1_COUNTS", "1,2,3").map(Number);
const HEALTHS = list("WOLF1_HEALTHS", "6,10,20").map(Number);
const SWORDS = list("WOLF1_SWORDS", "wooden_sword,stone_sword,iron_sword");
const MATRIX_WAYS = list("WOLF1_WAYS", "line,fight,pillar").filter((w) => w in WAYS);
const OUT = process.env.WOLF1_OUT ?? "";
/** The reflexes begun only once the nearest wolf is this near (the wolves at the bot already, as after their first bites); 0: at once. */
const GO = Number(process.env.WOLF1_GO ?? 0);
const FACE = (process.env.WOLF1_FACE ?? "on") !== "off";

if (ONLY.includes("matrix")) {
  for (let rep = 1; rep <= REPS; rep++) {
    for (const count of COUNTS) {
      for (const health of HEALTHS) {
        for (const sword of SWORDS) {
          for (const way of MATRIX_WAYS) {
            test(`wolf1 matrix ${rep}: ${count} wolves, health ${health}, ${sword}, ${way}`, { timeout: STAND_MS + 120_000 }, async (t) => {
              Object.assign(wolfPackKnobs, knobsWere.pack);
              Object.assign(loneFastKnobs, knobsWere.lone);
              WAYS[way]();
              const r = await wolfTrial(count, health, sword, t);
              const line = { rep, count, health, sword, way, go: GO, face: FACE, ...r };
              t.diagnostic(`MEASURE ${JSON.stringify(line)}`);
              if (OUT) fs.appendFileSync(OUT, `${JSON.stringify(line)}\n`);
            });
          }
        }
      }
    }
  }
}

/** The round's wolves alive on the server (`execute if entity`: "Test passed. Count: N" in 1.21.11). */
async function serverWolves(): Promise<number> {
  const said = await h.run(`execute if entity @e[type=minecraft:wolf,tag=${TAG}]`);
  const m = /count: (\d+)/i.exec(said);
  return m ? Number(m[1]) : 0;
}

/**
 * One trial on the open floor: the bot at `health` and food 16, run 02's kit with `sword`, no armour; `count` wolves 4 off angry
 * at the bot (the summon's anger, the body told); the reflexes on until every wolf is dead, the bot is dead or STAND_MS.
 */
async function wolfTrial(count: number, health: number, sword: string, t: { diagnostic(s: string): void }): Promise<Record<string, unknown>> {
  const bot = arena.bot;
  await buildFloor();
  const lo = onFloor(-FLOOR_HALF, -1, -FLOOR_HALF);
  await h.run(`kill @e[type=!minecraft:player,x=${lo.x},y=${lo.y},z=${lo.z},dx=${2 * FLOOR_HALF},dy=30,dz=${2 * FLOOR_HALF}]`);
  // The pillars of earlier trials taken away (a layer of air over the floor).
  for (let y = 0; y <= 4; y += 2) await h.fill(onFloor(-FLOOR_HALF, y, -FLOOR_HALF), onFloor(FLOOR_HALF, y + 1, FLOOR_HALF), "air");
  const mid = onFloor(0, 0, 0);
  await arena.cmd(`tp {bot} ${mid.x + 0.5} ${mid.y} ${mid.z + 0.5}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(mid.x + 0.5, mid.y, mid.z + 0.5)) < 1 && bot.entity.onGround, "the bot on the floor", 8000);
  for (const [item, n] of RUN_KIT) await arena.cmd(`give {bot} minecraft:${item === "stone_sword" ? sword : item} ${n}`);
  await eventually(() => bot.inventory.items().some((i) => i.name === sword), "the kit", 5000);
  await foodTo(16);
  if (health < 20) await arena.cmd(`damage {bot} ${20 - health} minecraft:generic`);
  await eventually(() => Math.abs(bot.health - health) < 0.6, `health ${health}`, 5000);
  const pack: Entity[] = [];
  for (let i = 0; i < count; i++) pack.push(await summonWolf(onFloor(4, 0, i * 1.5 - (count - 1) * 0.75), true));
  // Facing the pack (WOLF1_FACE, on by default), as after the bot's own blow that angered them (run 02): the body knows a mob in
  // its view (mobKnown.ts); turned away it knows each wolf only by its bite. The matrix's first tables (docs/phases/wolf1.md section 8) ran turned away.
  if (FACE) await bot.lookAt(new Vec3(mid.x + 4.5, mid.y + 0.5, mid.z + 0.5), true);
  let t0 = Date.now();
  let died = false;
  let bites = 0;
  let lowest = bot.health;
  const started: string[] = [];
  const onStart = (r: { name?: string; why?: string }): void => {
    started.push(`${r1((Date.now() - t0) / 1000)} ${r?.name ?? "?"}${r?.why ? ` (${r.why.slice(0, 110)})` : ""}`);
  };
  const onHurt = (e: Entity, source?: Entity): void => {
    if (e === bot.entity && source?.name === "wolf") bites += 1;
  };
  const onHealth = (): void => {
    if (bot.health < lowest) lowest = bot.health;
  };
  const onDeath = (): void => {
    died = true;
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("entityHurt" as never, onHurt as never);
  bot.on("health", onHealth);
  bot.on("death", onDeath);
  const cursor = arena.body.events.cursor();
  const alive = (): Entity[] => pack.filter((w) => w.isValid !== false && !isDead(bot, w) && bot.entities[w.id] === w);
  let end = "time up";
  let maxUp = 0;
  let askAgain = 0;
  t0 = Date.now();
  try {
    for (const w of pack) await provokeWolf(w);
    if (GO > 0) await eventually(() => pack.some((w) => w.position.distanceTo(bot.entity.position) <= GO), `a wolf within ${GO}`, 10_000).catch(() => undefined);
    arena.body.reflexes.start();
    while (Date.now() - t0 < STAND_MS) {
      await sleep(100);
      if (!died && bot.entity) maxUp = Math.max(maxUp, bot.entity.position.y - mid.y);
      if (died) {
        end = "died";
        break;
      }
      // The client's count, checked by the server's (a wolf out of the client's tracking is not dead).
      if (alive().length === 0 && Date.now() >= askAgain) {
        if ((await serverWolves()) === 0) {
          end = "won";
          break;
        }
        askAgain = Date.now() + 1000;
      }
    }
  } finally {
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("entityHurt" as never, onHurt as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("death", onDeath);
  }
  const left = await serverWolves();
  const secs = r1((Date.now() - t0) / 1000);
  const reflexLines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`.slice(0, 260)] : []));
  for (const line of reflexLines.slice(0, 30)) t.diagnostic(`  ${line}`);
  const kinds = [...new Set(started.map((s) => s.split(" ")[1]))];
  const out = { end, secs, killed: count - left, left, lowest: died ? 0 : r1(lowest), endHealth: died ? 0 : r1(bot.health), bites, maxUp: r1(maxUp), reactions: started.length, kinds: kinds.join("+") };
  if (died) await eventually(() => bot.health > 0, "the respawn", 15000).catch(() => undefined);
  return out;
}

// probe: does a wolf come at the bot? (no reflexes) On the floor and in the arena; WOLF1_PROBE "nbt" (angry from its summon), "damage"
// (the command: no anger in 1.21.11), "blow" (the bot's own blow from 3 off).
if (ONLY.includes("probe")) {
  for (const where of ["floor", "arena"]) {
    for (const how of (process.env.WOLF1_PROBE ?? "nbt").split(",")) {
      test(`wolf1 probe ${where} ${how}`, { timeout: 120_000 }, async (t) => {
        const bot = arena.bot;
        let base: Vec3Like;
        if (where === "floor") {
          await buildFloor();
          base = onFloor(0, 0, 0);
          await arena.cmd(`tp {bot} ${base.x + 0.5} ${base.y} ${base.z + 0.5}`);
          await eventually(() => bot.entity.position.distanceTo(new Vec3(base.x + 0.5, base.y, base.z + 0.5)) < 1 && bot.entity.onGround, "the bot on the floor", 8000);
        } else base = arena.at(0, 0, 0);
        await arena.cmd("item replace entity {bot} weapon.mainhand with minecraft:wooden_sword");
        const wolf = await summonWolf({ x: base.x + 3, y: base.y, z: base.z }, how === "nbt");
        let bites = 0;
        const onHurt = (e: Entity, source?: Entity): void => {
          if (e === bot.entity && source?.name === "wolf") bites += 1;
        };
        bot.on("entityHurt" as never, onHurt as never);
        if (how === "damage") t.diagnostic(`damage said: ${await h.run(`damage @e[type=minecraft:wolf,tag=${TAG},limit=1] 0.5 minecraft:player_attack by ${bot.username}`)}`);
        else if (how === "nbt") await provokeWolf(wolf);
        else {
          await bot.lookAt(wolf.position.offset(0, 0.4, 0), true);
          bot.attack(wolf);
        }
        const t0 = Date.now();
        const line: string[] = [];
        while (Date.now() - t0 < 12_000) {
          await sleep(1000);
          const d = wolf.position.distanceTo(bot.entity.position);
          line.push(`${r1((Date.now() - t0) / 1000)}s d=${r1(d)} M=${wolfMarked(bot, wolf) ? 1 : 0} H=${isProvoked(bot, wolf) ? 1 : 0} valid=${wolf.isValid !== false} meta=${JSON.stringify(wolf.metadata?.[21] ?? null)} age=${String(bot.time.age)}`);
        }
        bot.removeListener("entityHurt" as never, onHurt as never);
        t.diagnostic(`count said: ${await h.run(`execute if entity @e[type=minecraft:wolf,tag=${TAG}]`)}`);
        t.diagnostic(`direct count said: ${await arena.cmd(`execute if entity @e[type=minecraft:wolf,tag=${TAG}]`)}`);
        for (const l of line) t.diagnostic(l);
        t.diagnostic(`MEASURE probe where=${where} how=${how} bites=${bites}`);
        await h.run(`kill @e[type=minecraft:wolf,tag=${TAG}]`);
      });
    }
  }
}

if (ONLY.includes("stand")) {
  for (let rep = 1; rep <= REPS; rep++) {
    for (const arm of KNOBS) {
      test(`wolf1 stand ${rep} ${arm}: an angry wolf against a bot at health ${HEALTH}, a stone sword, no armour (kit ${KIT})`, { timeout: STAND_MS + 120_000 }, async (t) => {
        loneFastKnobs.wolfAnySword = arm === "on";
        const bot = arena.bot;
        await buildFloor();
        const lo = onFloor(-FLOOR_HALF, -1, -FLOOR_HALF);
        await h.run(`kill @e[type=!minecraft:player,x=${lo.x},y=${lo.y},z=${lo.z},dx=${2 * FLOOR_HALF},dy=30,dz=${2 * FLOOR_HALF}]`);
        const mid = onFloor(0, 0, 0);
        await arena.cmd(`tp {bot} ${mid.x + 0.5} ${mid.y} ${mid.z + 0.5}`);
        await eventually(() => bot.entity.position.distanceTo(new Vec3(mid.x + 0.5, mid.y, mid.z + 0.5)) < 1 && bot.entity.onGround, "the bot on the floor", 8000);
        for (const [item, n] of KIT === "bare" ? RUN_KIT.slice(0, 1) : RUN_KIT) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
        await eventually(() => bot.inventory.items().some((i) => i.name === "stone_sword"), "the kit", 5000);
        await foodTo(16);
        await arena.cmd(`damage {bot} ${20 - HEALTH} minecraft:generic`);
        await eventually(() => Math.abs(bot.health - HEALTH) < 0.6, `health ${HEALTH}`, 5000);
        const wolf = await summonWolf(onFloor(4, 0, 0), true);
        let t0 = Date.now();
        let died = false;
        let bites = 0;
        let lowest = bot.health;
        const started: string[] = [];
        const onStart = (r: { name?: string; why?: string } | string): void => {
          const name = typeof r === "string" ? r : `${r?.name ?? "?"}${r?.why ? ` (${r.why.slice(0, 120)})` : ""}`;
          started.push(`${r1((Date.now() - t0) / 1000)} ${name}`);
        };
        const onHurt = (e: Entity, source?: Entity): void => {
          if (e === bot.entity && source?.name === "wolf") bites += 1;
        };
        const onHealth = (): void => {
          if (bot.health < lowest) lowest = bot.health;
        };
        const onDeath = (): void => {
          died = true;
        };
        bot.on("reaction_start" as never, onStart as never);
        bot.on("entityHurt" as never, onHurt as never);
        bot.on("health", onHealth);
        bot.on("death", onDeath);
        const cursor = arena.body.events.cursor();
        t0 = Date.now();
        let end = "time up";
        try {
          await provokeWolf(wolf);
          arena.body.reflexes.start();
          while (Date.now() - t0 < STAND_MS) {
            await sleep(100);
            if (died) {
              end = "the bot died";
              break;
            }
            if (!wolf.isValid || isDead(bot, wolf)) {
              end = "the wolf killed";
              break;
            }
          }
        } finally {
          arena.body.reflexes.stop();
          await arena.body.reflexes.settled();
          bot.removeListener("reaction_start" as never, onStart as never);
          bot.removeListener("entityHurt" as never, onHurt as never);
          bot.removeListener("health", onHealth);
          bot.removeListener("death", onDeath);
        }
        const secs = r1((Date.now() - t0) / 1000);
        const reflexLines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`.slice(0, 300)] : []));
        for (const line of reflexLines) t.diagnostic(`  ${line}`);
        t.diagnostic(`  begun: ${started.join(" | ")}`);
        t.diagnostic(`MEASURE wolf1 stand rep=${rep} arm=${arm} kit=${KIT} health0=${HEALTH} end="${end}" secs=${secs} lowest=${died ? 0 : r1(lowest)} endHealth=${died ? 0 : r1(bot.health)} bites=${bites} reactions=${started.length} wolfLeft=${wolves().length}`);
        if (died) await eventually(() => bot.health > 0, "the respawn", 15000).catch(() => undefined);
      });
    }
  }
}
