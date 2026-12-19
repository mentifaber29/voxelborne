// Round 11v on the server (docs/phases/11v.md): the owner's words of 2026-11-27 watching z11c-s2r's pearl hunt (no lock on
// an enderman through walls, none on one behind the bot, a natural turn instead of an aimbot's, endermen seen in front
// only, a look round while searching). The same file runs on the line and on the fix: it reads only what both have
// (mc.pearlHunt, the gaze guard's view of the sent look, aim.ts's last written rotation, the bot's events) and prints a
// RESULT line per case and rep; FRONT11V_ASSERT=0 for the line (it reports, asserts nothing).
// A warped-forest box in the Nether's sky (10l's), the vanilla profile, the run's Nether kit with a Looting III sword:
//  - open: a calm enderman 20 east and 8 south (22 degrees right of the look): seen, stared at, killed; the time to the
//    stare, the largest turn of a tick before it, the time to the kill, the pearls.
//  - behind: the same 20 west, behind the bot: the line sees it at once and snaps round; the fix only once a look round
//    brings it into view, then a turn of a hand's speed.
//    near1c (nearEnderman.ts NEAR_WITHIN 24, the owner's word of 2026-12-16): a calm one 20 to 22 off is walked to and
//    struck, its eyes never looked into. So open and behind run twice: the stare arm with near1's walk off (the line's
//    look: 11v's measure of the stare and the turn, as the walls' cases keep it), the walk arm with near1c as it plays (the
//    kill after a walk to it, no stare).
//  - wall-move: a still enderman (NoAI) 16 east in the open, a wall one thick beside the line to it: the moment the stare
//    is on its eyes it is put 5 south behind the wall; the time the sent look stays on its eyes (within the gaze guard's
//    cone) with them out of sight.
//  - wall-static: the still enderman behind a wall of obsidian across the whole box (the kit's iron pickaxe does not dig
//    it; the bot cannot get round it), its feet seen under it, its eyes not: no stare, no look held on it.
// Run: npx tsx tools/coordinator/lockrun.ts <n> "11v" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/frontSight11v.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { sentRotation } from "./aim";
import { resetEndermanWatch } from "./endermen";
import { nearKnobs } from "./nearEnderman";
import { forgetSearch } from "./fortressSearch";
import { gazeAt } from "./gaze";
import { forgetPearlHunt, type PearlHuntResult } from "./pearlHunt";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { fillIn, inDim, useArena } from "./testing/falls";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { resetWarpedForest } from "./warpedForest";

const ONLY = (process.env.FRONT11V ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.FRONT11V_REPS ?? 1);
const CHECK = process.env.FRONT11V_ASSERT !== "0";
const TREE = process.env.FRONT11V_TREE ?? "fix";

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;

const S = { x: 5600, y: 150, z: -5600 };
const BOX = { x0: S.x - 30, x1: S.x + 40, y0: S.y - 2, y1: S.y + 12, z0: S.z - 14, z1: S.z + 14 };
const BOX_SEL = `x=${BOX.x0},y=${BOX.y0},z=${BOX.z0},dx=${BOX.x1 - BOX.x0},dy=${BOX.y1 - BOX.y0 + 20},dz=${BOX.z1 - BOX.z0}`;
const TAG = "front11v";
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const N = (dx: number, dy: number, dz: number): Vec3Like => ({ x: S.x + dx, y: S.y + dy, z: S.z + dz });
const fillN = (a: Vec3Like, b: Vec3Like, block: string): Promise<void> => fillIn("the_nether", a, b, `minecraft:${block}`);
const at1 = (n: number): number => Math.round(n * 10) / 10;
const DEG = Math.PI / 180;

before(async () => {
  arena = await openArena("FrontBot");
  useArena(arena);
  arena.bot.on("death", () => {
    deaths += 1;
  });
});

after(async () => {
  arena?.body.reflexes.stop();
  setPerception(arena.bot, OPEN);
  await nether(`kill @e[type=!minecraft:player,${BOX_SEL}]`).catch(() => undefined);
  await nether(`forceload remove ${BOX.x0} ${BOX.z0} ${BOX.x1} ${BOX.z1}`).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  setPerception(arena.bot, OPEN);
  await arena.reset();
  forgetPearlHunt(arena.bot);
  forgetSearch(arena.bot);
  resetWarpedForest(arena.bot);
  resetEndermanWatch(arena.bot);
});

async function buildBox(): Promise<void> {
  const { x0, x1, y0, y1, z0, z1 } = BOX;
  await nether(`forceload add ${x0} ${z0} ${x1} ${z1}`);
  for (const [a, b] of [[y0, y0], [y1, y1]]) await fillN({ x: x0, y: a, z: z0 }, { x: x1, y: b, z: z1 }, "barrier");
  await fillN({ x: x0, y: y0, z: z0 }, { x: x0, y: y1, z: z1 }, "barrier");
  await fillN({ x: x1, y: y0, z: z0 }, { x: x1, y: y1, z: z1 }, "barrier");
  await fillN({ x: x0, y: y0, z: z0 }, { x: x1, y: y1, z: z0 }, "barrier");
  await fillN({ x: x0, y: y0, z: z1 }, { x: x1, y: y1, z: z1 }, "barrier");
  await fillN({ x: x0 + 1, y: y0 + 1, z: z0 + 1 }, { x: x1 - 1, y: y1 - 1, z: z1 - 1 }, "air");
  await nether(`kill @e[type=!minecraft:player,${BOX_SEL}]`);
  await fillN({ x: x0 + 1, y: S.y - 1, z: z0 + 1 }, { x: x1 - 1, y: S.y - 1, z: z1 - 1 }, "warped_nylium");
  await nether(`fillbiome ${x0} ${y0} ${z0} ${x1} ${y1} ${z1} minecraft:warped_forest`);
}

/** The bot in the box at (dx, dz), facing east (the game's yaw -90). */
async function toBox(dx = 0, dz = 0): Promise<void> {
  const bot = arena.bot;
  const p = N(dx, 0, dz);
  await nether(`tp ${bot.username} ${p.x + 0.5} ${p.y} ${p.z + 0.5} -90 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.onGround && Math.abs(bot.entity.position.x - (p.x + 0.5)) < 0.5 && bot.blockAt(bot.entity.position.offset(0, -1, 0))?.name === "warped_nylium", "in the box", 30000);
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await sleep(800);
}

let lootingSword: string | null = null;
async function giveLootingSword(): Promise<void> {
  const forms = lootingSword ? [lootingSword] : ['diamond_sword[minecraft:enchantments={"minecraft:looting":3}]', 'diamond_sword[minecraft:enchantments={levels:{"minecraft:looting":3}}]'];
  for (const form of forms) {
    const out = await arena.cmd(`give {bot} minecraft:${form} 1`);
    if (/Gave/.test(out)) {
      lootingSword = form;
      await eventually(() => arena.bot.inventory.items().some((i) => i.name === "diamond_sword"), "the sword");
      return;
    }
  }
  await h.give("diamond_sword");
}

/** The Nether kit (armour worn by command, the shield in the off hand), a Looting III sword, 16 meals. */
async function kit(): Promise<void> {
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await giveLootingSword();
  await h.give("iron_pickaxe");
  await h.give("shield", 3);
  await h.give("cooked_beef", 16);
  await h.give("cobblestone", 48);
  await readyShield(arena.bot);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield", "the shield on");
}

let summons = 0;
async function summonEnderman(p: Vec3Like, extra = ""): Promise<{ entity: Entity; tag: string }> {
  const bot = arena.bot;
  const before = new Set(Object.values(bot.entities).filter((e) => e.name === "enderman").map((e) => e.id));
  const tag = `${TAG}_${++summons}`;
  await nether(`summon minecraft:enderman ${p.x + 0.5} ${p.y} ${p.z + 0.5} {PersistenceRequired:1b,Tags:["${TAG}","${tag}"]${extra ? `,${extra}` : ""}}`);
  let found: Entity | undefined;
  await eventually(() => !!(found = Object.values(bot.entities).find((e) => e.name === "enderman" && !before.has(e.id) && e.position && e.position.distanceTo(new Vec3(p.x + 0.5, p.y, p.z + 0.5)) < 4)), "the enderman at the client", 10000);
  return { entity: found!, tag };
}

const pearls = (): number => arena.bot.inventory.items().filter((i) => i.name === "ender_pearl").reduce((n, i) => n + i.count, 0);

/** The Nether's own mobs in the box swept; its endermen (not the test's) sent down into the void. */
async function sweepBox(): Promise<void> {
  await nether(`kill @e[type=!minecraft:player,type=!minecraft:item,type=!minecraft:enderman,type=!#minecraft:boat,${BOX_SEL}]`).catch(() => undefined);
  await nether(`execute as @e[type=minecraft:enderman,tag=!${TAG},${BOX_SEL}] at @s run tp @s ~ -100 ~`).catch(() => undefined);
}

/** mc.pearlHunt as the model calls it: again whenever a reflex cut it, until it ends other than "time", `ms` is over, or `done` says. */
async function hunt(options: string, ms: number, done: () => boolean = () => false): Promise<{ results: PearlHuntResult[]; cuts: string[] }> {
  const out = { results: [] as PearlHuntResult[], cuts: [] as string[] };
  const t0 = Date.now();
  const deathsBefore = deaths;
  const sweeper = setInterval(() => void sweepBox(), 3000);
  arena.body.reflexes.start();
  try {
    while (Date.now() - t0 < ms && deaths === deathsBefore && !done()) {
      const left = ms - (Date.now() - t0);
      const program = arena.body.runProgram(`return await mc.pearlHunt(${options});`, { timeoutMs: Math.min(600_000, left + 5000) });
      // Stopped from outside once `done` holds or the time is over (the hunt itself runs for minutes).
      const watcher = setInterval(() => {
        if (done() || Date.now() - t0 >= ms) arena.body.interrupt("the case is over");
      }, 250);
      let r: Awaited<typeof program>;
      try {
        r = await program;
      } finally {
        clearInterval(watcher);
      }
      if (r.status === "ok" && r.value && typeof r.value === "object") {
        out.results.push(r.value as PearlHuntResult);
        if ((r.value as PearlHuntResult).stoppedBecause !== "time") break;
      } else out.cuts.push(`${Math.round((Date.now() - t0) / 1000)}s ${r.status}: ${r.error ? `${r.error.code}: ${r.error.message.slice(0, 140)}` : ""}`);
      await sleep(500);
    }
  } finally {
    clearInterval(sweeper);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
  return out;
}

interface Sample {
  t: number;
  /** The rotation last written (aim.ts: the packets' degrees, before the gaze guard). */
  yaw: number;
  pitch: number;
  /** The look the server has against the target's eyes (gaze.ts gazeAt): its angle, the stare's and guard's cones, the eyes' line of sight. */
  angle: number | null;
  stareCone: number | null;
  guardCone: number | null;
  sight: boolean | null;
}

/** The sent look, tick by tick, against `target`'s eyes. */
function traceLooks(target: () => Entity | undefined): { samples: Sample[]; stop: () => void } {
  const bot = arena.bot;
  const samples: Sample[] = [];
  const onTick = (): void => {
    const r = sentRotation(bot);
    if (!r) return;
    const e = target();
    const g = e && bot.entities[e.id] ? gazeAt(bot, e) : null;
    if (samples.length < 20000) samples.push({ t: Date.now(), yaw: r.yaw, pitch: r.pitch, angle: g?.angle ?? null, stareCone: g?.stareCone ?? null, guardCone: g?.guardCone ?? null, sight: g?.sight ?? null });
  };
  bot.on("physicsTick", onTick);
  return { samples, stop: () => bot.removeListener("physicsTick", onTick) };
}

/** The angle between two packet rotations (degrees). */
function between(a: Sample, b: Sample): number {
  const v = (s: Sample): Vec3 => {
    const yaw = Math.PI - s.yaw * DEG;
    const pitch = -s.pitch * DEG;
    return new Vec3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
  };
  return Math.acos(Math.max(-1, Math.min(1, v(a).dot(v(b))))) / DEG;
}

/** The first sample with the look on the target's eyes (within the game's stare cone, the eyes in sight), or -1. */
const stareOn = (samples: Sample[], from = 0): number => samples.findIndex((s, i) => i >= from && s.angle !== null && s.stareCone !== null && s.angle <= s.stareCone && s.sight === true);

/** The largest turn of a tick in the samples [from, to). */
function largestTick(samples: Sample[], from: number, to: number): number {
  let most = 0;
  for (let i = Math.max(1, from); i < Math.min(samples.length, to); i++) most = Math.max(most, between(samples[i - 1], samples[i]));
  return Math.round(most * 10) / 10;
}

/**
 * The sent look within the guard's cone of the target's eyes with them out of sight, from sample `from`: in all (ms) and
 * the longest stretch of it (ms; a look round's turn passes over its place in a tick or two, a held look stays).
 */
function heldThroughWall(samples: Sample[], from = 0): { ms: number; longest: number } {
  let ms = 0;
  let run = 0;
  let longest = 0;
  for (let i = Math.max(1, from); i < samples.length; i++) {
    const s = samples[i];
    const dt = Math.min(200, s.t - samples[i - 1].t);
    if (s.angle !== null && s.guardCone !== null && s.angle <= s.guardCone && s.sight === false) {
      ms += dt;
      run += dt;
      longest = Math.max(longest, run);
    } else run = 0;
  }
  return { ms, longest };
}

interface Watch {
  lines: string[];
  watch: Array<Record<string, unknown>>;
  reactions: string[];
  stop(): void;
}

function watchBot(): Watch {
  const bot = arena.bot;
  const w: Watch = { lines: [], watch: [], reactions: [], stop: () => undefined };
  const t0 = Date.now();
  const s = (): string => `${Math.round((Date.now() - t0) / 100) / 10}s`;
  const onLine = (line: string): void => void (w.lines.length < 300 && w.lines.push(`${s()} ${line}`));
  const onWatch = (d: Record<string, unknown>): void => void (w.watch.length < 300 && w.watch.push(d));
  const onReaction = (d: { name: string; why: string }): void => void (w.reactions.length < 100 && w.reactions.push(`${s()} ${d.name}: ${d.why.slice(0, 140)}`));
  bot.on("pearl_hunt" as never, onLine as never);
  bot.on("enderman_watch" as never, onWatch as never);
  bot.on("reaction_start" as never, onReaction as never);
  w.stop = (): void => {
    bot.removeListener("pearl_hunt" as never, onLine as never);
    bot.removeListener("enderman_watch" as never, onWatch as never);
    bot.removeListener("reaction_start" as never, onReaction as never);
  };
  return w;
}

function result(name: string, rep: number, data: Record<string, unknown>): void {
  console.log(`RESULT ${name} ${TREE} ${rep}: ${JSON.stringify(data)}`);
}

describe("11v: endermen seen in front, no look through walls, a natural turn, a look round", () => {
  for (const where of ["open", "behind"] as const) {
    for (const arm of ["stare", "walk"] as const) for (let rep = 1; rep <= REPS; rep++) {
      const what = arm === "stare" ? "near1's walk off: the stare, the turn to it, the kill, the pearls" : "near1c: walked to and struck, its eyes never looked into";
      test(`${where} ${arm} ${rep}: a calm enderman ${where === "open" ? "in front, 22 degrees right of the look" : "20 behind the bot"}, ${what}`, { skip: !want(where), timeout: 240_000 }, async () => {
        await buildBox();
        await toBox();
        await kit();
        const bot = arena.bot;
        setPerception(bot, VANILLA);
        const before = pearls();
        const { entity: e } = await summonEnderman(where === "open" ? N(20, 0, 8) : N(-20, 0, 0));
        const w = watchBot();
        const looks = traceLooks(() => e);
        const t0 = Date.now();
        let gone = 0;
        const onGone = (g: Entity): void => {
          if (g.id === e.id && !gone) gone = Date.now() - t0;
        };
        bot.on("entityGone", onGone);
        // near1c: 20 to 22 off is within NEAR_WITHIN; the stare arm keeps the line's look for 11v's measure.
        const nearWas = nearKnobs.near;
        nearKnobs.near = arm === "walk";
        let run: Awaited<ReturnType<typeof hunt>>;
        try {
          run = await hunt(`{ pearls: ${before + 8}, minutes: 1.5 }`, 100_000, () => gone > 0 && Date.now() - t0 > gone + 6000);
        } finally {
          nearKnobs.near = nearWas;
          bot.removeListener("entityGone", onGone);
          looks.stop();
          w.stop();
          setPerception(bot, OPEN);
        }
        const smp = looks.samples;
        const on = stareOn(smp);
        const stareMs = on >= 0 ? smp[on].t - t0 : null;
        // The turn to it: the largest of a tick in the 2 s before the look was on its eyes.
        const turnFrom = on >= 0 ? smp.findIndex((s) => s.t >= smp[on].t - 2000) : 0;
        const turnMost = on >= 0 ? largestTick(smp, turnFrom, on + 1) : null;
        // Where it stood against the look at the start (degrees off the look's middle).
        const startAngle = smp.find((s) => s.angle !== null)?.angle ?? null;
        const hunts = w.watch.filter((d) => d.hunt && d.target === e.id);
        const gained = pearls() - before;
        result(`${where}-${arm}`, rep, {
          stareMs,
          turnMost,
          startAngle,
          killed: gone > 0 && !!hunts.some((d) => d.killed),
          goneMs: gone || null,
          pearls: gained,
          fights: hunts.length,
          heldThroughWallMs: heldThroughWall(smp),
          looksRound: w.lines.filter((l) => /looked round/.test(l)).length,
          died: deaths > 0,
          hunts: hunts.map((d) => ({ killed: d.killed, stared: d.stared, walked: d.walked ?? false, s: d.seconds, left: d.left, stopped: d.stopped, fight: d.fight ?? null })),
          lines: w.lines.slice(0, 16),
          cuts: run.cuts.slice(0, 4)
        });
        await nether(`kill @e[type=minecraft:item,${BOX_SEL}]`).catch(() => undefined);
        await nether(`kill @e[type=minecraft:enderman,tag=${TAG},${BOX_SEL}]`).catch(() => undefined);
        if (CHECK && arm === "stare") {
          assert.ok(stareMs !== null, "the look on its eyes");
          assert.ok(turnMost !== null && turnMost <= 13, `the turn to it at a hand's speed (largest tick ${turnMost})`);
          assert.ok(gone > 0, "killed");
        }
        if (CHECK && arm === "walk") {
          assert.ok(gone > 0 && hunts.some((d) => d.killed), "killed");
          assert.ok(hunts.some((d) => d.walked === true), "walked to");
          assert.ok(!hunts.some((d) => d.stared), "its eyes never looked into");
        }
      });
    }
  }

  for (const kind of ["wall-move", "wall-static"] as const) {
    for (let rep = 1; rep <= REPS; rep++) {
      test(`${kind} ${rep}: ${kind === "wall-move" ? "a still enderman put behind a wall the moment the stare is on its eyes" : "a still enderman behind a wall one thick, its feet seen under it"}: no look held on its eyes through the wall`, { skip: !want(kind), timeout: 180_000 }, async () => {
        await buildBox();
        await toBox();
        await kit();
        const bot = arena.bot;
        // The wall one thick, 13 east, its foot a block up (the feet seen under it) and 4 high: from 2 to 8 south beside the
        // way to it (wall-move), or of obsidian across the whole box (wall-static: no walk round it, no dig through it).
        const wall = kind === "wall-move" ? "netherrack" : "obsidian";
        await fillN(N(13, 1, kind === "wall-move" ? 2 : -13), N(13, 4, kind === "wall-move" ? 8 : 13), wall);
        // Under the static wall the floor too (else the walk on digs the nylium under the gap and goes through).
        if (kind === "wall-static") await fillN(N(13, -1, -13), N(13, -1, 13), "obsidian");
        await eventually(() => bot.blockAt(new Vec3(S.x + 13, S.y + 2, S.z + 5))?.name === wall, "the wall at the client", 8000);
        setPerception(bot, VANILLA);
        const { entity: e, tag } = await summonEnderman(kind === "wall-move" ? N(16, 0, 0) : N(17, 0, 5), "NoAI:1b");
        const w = watchBot();
        const looks = traceLooks(() => e);
        const t0 = Date.now();
        let movedAt = -1;
        let moving = false;
        const mover = setInterval(() => {
          if (kind !== "wall-move" || movedAt >= 0 || moving) return;
          const i = stareOn(looks.samples);
          if (i < 0) return;
          moving = true;
          movedAt = looks.samples.length;
          void nether(`tp @e[type=minecraft:enderman,tag=${tag},limit=1] ${S.x + 17.5} ${S.y} ${S.z + 5.5}`).catch(() => undefined);
        }, 50);
        // near1 (nearEnderman.ts `near`): one 16 off is walked to and struck, never stared at; the case is 11v's stare at a far
        // one, so it keeps the look (the line) for its 16.
        const nearWas = nearKnobs.near;
        nearKnobs.near = false;
        try {
          await hunt(`{ pearls: 30, minutes: 0.5 }`, kind === "wall-move" ? 25_000 : 18_000);
        } finally {
          nearKnobs.near = nearWas;
          clearInterval(mover);
          looks.stop();
          w.stop();
          setPerception(bot, OPEN);
        }
        const smp = looks.samples;
        // From when the client has it behind the wall (its eyes out of sight) on.
        const hiddenFrom = kind === "wall-move" ? smp.findIndex((s, i) => i >= movedAt && movedAt >= 0 && s.sight === false) : 0;
        const held = hiddenFrom >= 0 ? heldThroughWall(smp, hiddenFrom) : null;
        const onAfter = hiddenFrom >= 0 ? smp.slice(hiddenFrom).filter((s) => s.angle !== null && s.guardCone !== null && s.angle <= s.guardCone).length : null;
        const hunts = w.watch.filter((d) => d.hunt && d.target === e.id);
        result(kind, rep, {
          stared: stareOn(smp) >= 0,
          moved: movedAt >= 0,
          heldThroughWallMs: held,
          ticksOnItsEyesAfter: onAfter,
          closestAngleAfter: hiddenFrom >= 0 ? Math.min(...smp.slice(hiddenFrom).map((s) => s.angle ?? 180)) : null,
          seconds: Math.round((Date.now() - t0) / 1000),
          hunts: hunts.map((d) => ({ stared: d.stared, s: d.seconds, left: d.left, stopped: d.stopped })),
          lines: w.lines.slice(0, 12)
        });
        await nether(`kill @e[type=minecraft:enderman,tag=${TAG},${BOX_SEL}]`).catch(() => undefined);
        if (CHECK) {
          if (kind === "wall-move") {
            assert.ok(movedAt >= 0, "the stare came, the enderman put behind the wall");
            assert.ok(held !== null && held.longest <= 300, `no look held on its eyes through the wall (${JSON.stringify(held)})`);
          } else {
            assert.equal(stareOn(smp), -1, "no stare");
            assert.equal(hunts.filter((d) => d.stared).length, 0, "no stare begun");
            assert.ok(heldThroughWall(smp).longest <= 300, `no look held on it (${JSON.stringify(heldThroughWall(smp))})`);
          }
        }
      });
    }
  }
});
