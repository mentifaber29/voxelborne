// Round 12u (docs/phases/12u.md): z11p-s3's death in mc.castPortal, the lava poured into the bot's own cell from the stand
// (0,3,2) at a 3-long edge ("making the edge 4 long"), on the death's place in server 3's world (fixture 12u-z11p-s3-cast,
// testing/cast12u.ts). Cases (CAST12U_CASE, a comma list, default cast):
//  - click: the pour of (1,3,1) from where the bot stood (AT_POUR) by the tree's own castPortal emptyInto (CAST12U_CLICK=own,
//    the default; the line's scratch tree exports it, its only change) or the line's click step by step (replica), at moments
//    after the sneak key went down (CAST12U_DELAYS, ms, default 0,20,60,120; "crouched": after the client has the crouch):
//    where the lava lands, (1,3,1) as aimed or the bot's own cell (0,3,2). Fire resistance on; each click's lava cleared.
//  - cast: mc.castPortal on the place as before the call (beforeTheCast, put back cell by cell before each rep), the run's
//    kit, the bot where the call began, reflexes on, no fire resistance: lit, dead, the lava hurts, where the bot was.
//  - escape: the place at the pour (atThePour), the run's kit, health 20, the bot at its stand (AT_POUR), reflexes on, no
//    program; a lava source set into its cell (0,3,2) as the bucket did: escape_lava's ways, the time in lava, alive.
//  - pocket: z11v-s6's place (fixture 12u-z11v-s6-cast, laid into this server's world at its own place the first time, put
//    back after), the bot at its tunnel's end (963.5, -54, -13255.5) with z11v-s6's kit, reflexes on, no program; the model's
//    pour set as a source 2.5 east of it: when its run comes in, the escape's ways, the time in lava, how far the body moved.
// One CAST12U line a click or rep. CAST12U_REPS (default 1), CAST12U_TREE names the tree in the log, CAST12U_ASSERT=0 logs
// only. Mobs off (spawn_mobs false, set back after). Needs a running server whose world is z11p-s3's (MC_SERVER=3, lockrun), or
// CAST12U_LAY=1 (13c): the place laid from its fixture into the server's world at its own place first.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import type { Block } from "prismarine-block";
import { forgetCasts } from "./castMemory";
import { forgetLavaEscapes } from "./lavaEscape";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { eyesOf, faceSight } from "./vanilla";
import { openArena, type Arena } from "./testing/arena";
import { AT_CALL, AT_POUR, atThePour, beforeTheCast, beforeThePour6, STAND, W, Z11V } from "./testing/cast12u";
import { boxInLava } from "./lavaFlow";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite, readSite, siteCells } from "./testing/siteFixture";
import { iron1Knobs } from "./ironReserve";

// iron1: this file measures the cast's pours, not the iron reserve: the top-up before the lava search (ironTopUp.ts) off.
iron1Knobs.topUp = false;

const REPS = Number(process.env.CAST12U_REPS ?? 1);
const CHECK = process.env.CAST12U_ASSERT !== "0";
const TREE = process.env.CAST12U_TREE ?? "fix";
const CASES = (process.env.CAST12U_CASE ?? "cast").split(",").map((s) => s.trim()).filter(Boolean);
/** click: "own" calls the tree's own emptyInto; "replica" the line's click step by step (the first measurements). */
const CLICK = process.env.CAST12U_CLICK === "replica" ? "replica" : "own";
const DELAYS = (process.env.CAST12U_DELAYS ?? "0,20,60,120").split(",").map((s) => s.trim()).filter(Boolean);

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;
const run = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const site = readSite("12u-z11p-s3-cast");
const before12u = beforeTheCast(site);
const pour12u = atThePour(site);
const site6 = readSite("12u-z11v-s6-cast");
const before6 = beforeThePour6(site6);
let laid6 = false;
const K = site.kept;
const AREA = `x=${K.x0},y=${K.y0},z=${K.z0},dx=${K.x1 - K.x0},dy=${K.y1 - K.y0 + 10},dz=${K.z1 - K.z0}`;
const short = (s: string): string => s.replace(/^minecraft:/, "").replace(/\[.*$/, "");
const at1 = (n: number): number => Math.round(n * 10) / 10;

before(async () => {
  arena = await openArena("CastPourBot");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  await arena.cmd("gamerule spawn_mobs false");
  await run(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await run(`forceload remove ${K.x0} ${K.z0} ${K.x1} ${K.z1}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  await arena.reset();
  forgetLavaEscapes(arena.bot);
  forgetCasts(arena.bot);
});

/** The bot over the place (in the cave west of the frame) until the client has the box. */
/** 13c: on a server whose world is not z11p-s3's (CAST12U_LAY=1), the place laid from the fixture once, before the first rep. */
let laid11p = false;
async function toPlace(): Promise<void> {
  const bot = arena.bot;
  if (process.env.CAST12U_LAY === "1" && !laid11p) {
    await laySite(run, before12u);
    laid11p = true;
  }
  await run(`tp {bot} ${AT_CALL.x} ${AT_CALL.y} ${AT_CALL.z}`);
  // At the place first (the arena's reset took the bot far off), then every chunk of the box loaded in the client.
  await eventually(() => bot.entity.position.distanceTo(new Vec3(AT_CALL.x, AT_CALL.y, AT_CALL.z)) < 3, "at the place", 30000);
  const corners: Vec3[] = [];
  for (let x = K.x0; x <= K.x1 + 15; x += 16) for (let z = K.z0; z <= K.z1 + 15; z += 16) corners.push(new Vec3(Math.min(x, K.x1), K.y0, Math.min(z, K.z1)));
  await eventually(() => corners.every((c) => bot.blockAt(c) !== null), "the box seen", 60000);
  await sleep(2500);
}

/**
 * The place as before the call, cell by cell where the world holds otherwise: blocks bottom up, then still lava, the
 * flowing lava not in the fixture taken out (top down first, so nothing runs on). Rounds until nothing is off.
 */
async function putBack(want = before12u): Promise<number[]> {
  const bot = arena.bot;
  const cells = siteCells(want);
  const rounds: number[] = [];
  for (let round = 0; round < 5; round++) {
    let n = 0;
    const lava: Array<{ p: Vec3; state: string }> = [];
    const out: Vec3[] = [];
    for (const { p, state } of cells.sort((a, b) => a.p.y - b.p.y)) {
      const b = bot.blockAt(p);
      if (!b) continue;
      const level = Number((b.getProperties?.() as { level?: number | string } | undefined)?.level ?? 0);
      const wantLava = short(state) === "lava";
      const wantLevel = Number(/level=(\d+)/.exec(state)?.[1] ?? 0);
      if (b.name === short(state) && (!wantLava || level === wantLevel)) continue;
      if (/air$/.test(b.name) && /air$/.test(short(state))) continue;
      if (wantLava) lava.push({ p, state });
      else if (b.name === "lava" || b.name === "water") out.push(p);
      else {
        await run(`setblock ${p.x} ${p.y} ${p.z} ${state}`);
        n++;
      }
    }
    for (const p of out.sort((a, b) => b.y - a.y)) {
      const st = cells.find((c) => c.p.equals(p))!.state;
      await run(`setblock ${p.x} ${p.y} ${p.z} ${st}`);
      n++;
    }
    for (const { p, state } of lava) {
      await run(`setblock ${p.x} ${p.y} ${p.z} ${state}`);
      n++;
    }
    rounds.push(n);
    if (n === 0) break;
    await sleep(2500);
  }
  return rounds;
}

/** The cells of the box the client sees otherwise than `want`. */
function offCells(want = before12u): string[] {
  const off: string[] = [];
  for (const { p, state } of siteCells(want)) {
    const b = arena.bot.blockAt(p);
    if (!b) {
      off.push(`(${p.x}, ${p.y}, ${p.z}) unloaded`);
      continue;
    }
    if (b.name === short(state) || (/air$/.test(b.name) && /air$/.test(short(state)))) continue;
    off.push(`(${p.x}, ${p.y}, ${p.z}) ${b.name} not ${short(state)}`);
  }
  return off;
}

const FACES = [new Vec3(0, 1, 0), new Vec3(0, -1, 0), new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1)];

if (CASES.includes("click")) {
  test("the click of the lava pour into (1,3,1) from the stand (0,3,2), at moments after the sneak", { timeout: 600_000 }, async (t) => {
    const bot = arena.bot;
    await toPlace();
    // The moment of the pour: the row's far end dug, the pour's lava out.
    const cleared = [STAND, W(1, 3, 2), W(1, 2, 2), W(1, 3, 1), W(1, 4, 2), W(-1, 3, 2), W(0, 2, 2), W(0, 4, 2)];
    const clear = async (): Promise<void> => {
      for (let i = 0; i < 3; i++) {
        for (const c of [...cleared].sort((a, b) => b.y - a.y)) {
          const was = bot.blockAt(c)?.name;
          if (was === "lava" || was === "obsidian" || was === "cobblestone" || (c.equals(W(1, 3, 1)) && was !== "air")) await run(`setblock ${c.x} ${c.y} ${c.z} minecraft:air`);
        }
        await sleep(300);
      }
    };
    await clear();
    await arena.cmd("effect give {bot} minecraft:fire_resistance 900 0 true");
    const tally = new Map<string, number>();
    for (const delay of DELAYS) {
      for (let rep = 1; rep <= REPS; rep++) {
        await clear();
        await arena.cmd("clear {bot}");
        await h.give("lava_bucket");
        bot.setControlState("sneak", false);
        await run(`tp {bot} ${AT_POUR.x} ${AT_POUR.y} ${AT_POUR.z} 180 30`);
        await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - AT_POUR.x) < 0.05 && Math.abs(bot.entity.position.z - AT_POUR.z) < 0.05, "at the stand", 8000);
        await bot.equip(bot.inventory.items().find((i) => i.name === "lava_bucket")!, "hand");
        await eventually(() => bot.heldItem?.name === "lava_bucket", "the lava bucket held");
        await eventually(() => Math.abs(((bot.entity as { eyeHeight?: number }).eyeHeight ?? 1.62) - 1.62) < 0.01, "upright", 3000);
        await sleep(500);
        // As emptyInto: the sneak key down, then the sight from eyesOf, the look, the crosshair checked, the click.
        bot.setControlState("sneak", true);
        if (delay === "crouched") await eventually(() => ((bot.entity as { eyeHeight?: number }).eyeHeight ?? 1.62) < 1.4, "crouched", 3000).catch(() => undefined);
        else if (Number(delay) > 0) await sleep(Number(delay));
        const cell = W(1, 3, 1);
        let said = "no face in sight";
        if (CLICK === "own") {
          // The tree's own emptyInto (castPortal.ts; the line's scratch tree has only `export` added before it).
          const mod = (await import("./castPortal")) as unknown as { emptyInto?: (ctx: unknown, item: string, cell: Vec3) => Promise<boolean> };
          if (!mod.emptyInto) throw new Error("castPortal.ts exports no emptyInto in this tree");
          const eh0 = (bot.entity as { eyeHeight?: number }).eyeHeight ?? 1.62;
          const t1 = Date.now();
          const ok = await mod.emptyInto(arena.body.context(), "lava_bucket", cell);
          said = `emptyInto ${ok ? "clicked" : "did not click"} in ${Date.now() - t1} ms, the client's eye ${eh0} as it began, ${(bot.entity as { eyeHeight?: number }).eyeHeight ?? 1.62} after`;
        }
        const eye = eyesOf(bot);
        const supports = CLICK === "own" ? [] : FACES.map((f) => cell.minus(f)).filter((p) => bot.blockAt(p)?.boundingBox === "block");
        for (const support of supports) {
          const face = cell.minus(support);
          const seen = faceSight(bot.world, eye, support, face);
          if (!("sight" in seen)) continue;
          await bot.lookAt(seen.sight.point, true);
          const cursor = bot.blockAtCursor(4.5) as (Block & { face?: number }) | null;
          const eh = (bot.entity as { eyeHeight?: number }).eyeHeight ?? 1.62;
          bot.activateItem();
          said = `support ${bot.blockAt(support)?.name} (${support.x}, ${support.y}, ${support.z}) face (${face.x}, ${face.y}, ${face.z}), the client's eye ${eh} at the click (${eye.y - bot.entity.position.y === eh ? "as aimed" : `aimed from ${(eye.y - bot.entity.position.y).toFixed(2)}`}), the crosshair on ${cursor ? `${cursor.name} (${cursor.position.x}, ${cursor.position.y}, ${cursor.position.z}) face ${cursor.face}` : "nothing"}`;
          break;
        }
        await sleep(400);
        const where = [cell, STAND, W(1, 3, 2), W(0, 4, 2), W(0, 2, 2), W(-1, 3, 2)].filter((c) => bot.blockAt(c)?.name === "lava");
        const landed = where.some((c) => c.equals(cell)) ? "aimed (1,3,1)" : where.some((c) => c.equals(STAND)) ? "own cell (0,3,2)" : where.length ? `elsewhere (${where.map((c) => `${c.x},${c.y},${c.z}`).join(" ")})` : bot.inventory.items().some((i) => i.name === "lava_bucket") ? "not poured" : "unseen";
        tally.set(`${delay} ${landed}`, (tally.get(`${delay} ${landed}`) ?? 0) + 1);
        t.diagnostic(`CAST12U click tree=${TREE} delay=${delay} rep=${rep}: lava ${landed}; ${said}`);
        bot.setControlState("sneak", false);
      }
    }
    await clear();
    t.diagnostic(`CAST12U click tally tree=${TREE}: ${[...tally.entries()].map(([k, n]) => `${k}: ${n}`).join("; ")}`);
  });
}

if (CASES.includes("escape")) {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`escape_lava at z11p-s3's stand ${rep}: a lava source let into the bot's cell (0,3,2) as the pour did, out alive`, { timeout: 240_000 }, async (t) => {
      const bot = arena.bot;
      await toPlace();
      const set = await putBack(pour12u);
      const off = offCells(pour12u);
      await run(`kill @e[type=!minecraft:player,${AREA}]`);
      await kit();
      await run(`tp {bot} ${AT_POUR.x} ${AT_POUR.y} ${AT_POUR.z} -90 40`);
      await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - AT_POUR.x) < 0.1 && Math.abs(bot.entity.position.z - AT_POUR.z) < 0.1, "at the stand", 10000);
      await arena.cmd("effect clear {bot}");
      await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
      await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
      await sleep(1000);
      const deathsBefore = deaths;
      arena.body.reflexes.start();
      await sleep(1000);
      const lines: string[] = [];
      const reactions: string[] = [];
      let t0 = Date.now();
      const onEscape = (what: string): void => {
        if (lines.length < 40) lines.push(`${at1((Date.now() - t0) / 1000)} s ${what}`);
      };
      const onReaction = (r: { name?: string; why?: string }): void => {
        if (reactions.length < 20) reactions.push(`${at1((Date.now() - t0) / 1000)} s ${r?.name}: ${r?.why}`);
      };
      bot.on("lava_escape" as never, onEscape as never);
      bot.on("reaction_start" as never, onReaction as never);
      let inLava = 0;
      let firstIn: number | null = null;
      let outAt: number | null = null;
      let outHealth: number | null = null;
      let standSince: number | null = null;
      let lastIn = 0;
      let lowest = bot.health;
      const onTick = (): void => {
        const now = Date.now();
        lowest = Math.min(lowest, bot.health);
        const inside = boxInLava((p) => bot.blockAt(p), bot.entity.position);
        if (inside) {
          inLava++;
          firstIn ??= now;
          lastIn = now;
          standSince = null;
        } else if (firstIn !== null && outAt === null) {
          if (bot.entity.onGround) standSince ??= now;
          if (standSince !== null && now - standSince >= 400) {
            outAt = standSince;
            outHealth = bot.health;
          }
        }
      };
      bot.on("physicsTick", onTick);
      try {
        t0 = Date.now();
        // The bucket's lava: a source in the bot's own cell.
        await run(`setblock ${STAND.x} ${STAND.y} ${STAND.z} minecraft:lava`);
        const end = Date.now() + 25_000;
        while (Date.now() < end && deaths === deathsBefore) {
          if (lastIn && Date.now() - lastIn > 16_000) break;
          await sleep(100);
        }
      } finally {
        bot.removeListener("physicsTick", onTick);
        bot.removeListener("lava_escape" as never, onEscape as never);
        bot.removeListener("reaction_start" as never, onReaction as never);
        arena.body.reflexes.stop();
      }
      const died = deaths > deathsBefore;
      const p = bot.entity.position;
      t.diagnostic(
        `CAST12U escape tree=${TREE} rep=${rep}: dead=${died} inLava=${(inLava / 20).toFixed(2)} s out=${outAt !== null && firstIn !== null ? `${((outAt - firstIn) / 1000).toFixed(1)} s at health ${at1(outHealth ?? 0)}` : "never"} lowest=${at1(died ? 0 : lowest)} end=${at1(bot.health)} at (${at1(p.x)}, ${at1(p.y)}, ${at1(p.z)}); put back ${set.join("/")} (off ${off.length}${off.length ? `: ${off.slice(0, 6).join("; ")}` : ""})`
      );
      t.diagnostic(`CAST12U escape lines rep=${rep}: ${[...reactions, ...lines].join(" | ")}`);
      if (died) await sleep(3000);
      // The lava out again for the next rep (the source and what ran from it).
      if (CHECK) assert.equal(died, false, "the bot died");
    });
  }
}

if (CASES.includes("pocket")) {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`escape_lava at z11v-s6's tunnel end ${rep}: the model's pour 2.5 off, its run into the bot's cell, out alive`, { timeout: 300_000 }, async (t) => {
      const bot = arena.bot;
      const K6 = site6.kept;
      await run(`forceload add ${K6.x0} ${K6.z0} ${K6.x1} ${K6.z1}`);
      await run(`tp {bot} ${Z11V.AT.x} ${Z11V.AT.y + 30} ${Z11V.AT.z}`);
      if (!laid6) {
        await laySite(run, before6);
        laid6 = true;
      }
      await eventually(() => bot.entity.position.distanceTo(new Vec3(Z11V.AT.x, Z11V.AT.y + 30, Z11V.AT.z)) < 3, "over the place", 30000).catch(() => undefined);
      await run(`tp {bot} ${Z11V.AT.x} ${Z11V.AT.y} ${Z11V.AT.z}`);
      await eventually(() => bot.blockAt(new Vec3(K6.x0, K6.y0, K6.z0)) !== null && bot.blockAt(new Vec3(K6.x1, K6.y1, K6.z1)) !== null, "the box seen", 60000);
      await sleep(2500);
      const set = await putBack(before6);
      const off = offCells(before6);
      await run(`kill @e[type=!minecraft:player,x=${K6.x0},y=${K6.y0},z=${K6.z0},dx=${K6.x1 - K6.x0},dy=${K6.y1 - K6.y0 + 10},dz=${K6.z1 - K6.z0}]`);
      // z11v-s6's kit: full iron, a shield on, an iron sword, a diamond pickaxe, an empty bucket, the blocks, food.
      for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
      await h.give("shield");
      await readyShield(bot);
      for (const [item, n] of [["cobblestone", 64], ["cobblestone", 61], ["cobbled_deepslate", 58], ["iron_sword", 1], ["diamond_pickaxe", 1], ["iron_pickaxe", 1], ["stone_pickaxe", 1], ["bucket", 1], ["flint_and_steel", 1], ["cooked_chicken", 8], ["cooked_porkchop", 7], ["oak_door", 3], ["oak_boat", 2], ["crafting_table", 1], ["furnace", 1]] as Array<[string, number]>) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
      await run(`tp {bot} ${Z11V.AT.x} ${Z11V.AT.y} ${Z11V.AT.z} 90 0`);
      await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - Z11V.AT.x) < 0.1 && Math.abs(bot.entity.position.z - Z11V.AT.z) < 0.1, "at the tunnel's end", 10000);
      await arena.cmd("effect clear {bot}");
      await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
      await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
      await sleep(1000);
      const deathsBefore = deaths;
      arena.body.reflexes.start();
      await sleep(1000);
      const lines: string[] = [];
      let t0 = Date.now();
      const onEscape = (what: string): void => {
        if (lines.length < 40) lines.push(`${at1((Date.now() - t0) / 1000)} s ${what}`);
      };
      const onReaction = (r: { name?: string; why?: string }): void => {
        if (lines.length < 40) lines.push(`${at1((Date.now() - t0) / 1000)} s ${r?.name}: ${r?.why}`);
      };
      bot.on("lava_escape" as never, onEscape as never);
      bot.on("reaction_start" as never, onReaction as never);
      let inLava = 0;
      let firstIn: number | null = null;
      let outAt: number | null = null;
      let outHealth: number | null = null;
      let standSince: number | null = null;
      let lastIn = 0;
      let lowest = bot.health;
      const start = bot.entity.position.clone();
      let moved = 0;
      const onTick = (): void => {
        const now = Date.now();
        lowest = Math.min(lowest, bot.health);
        moved = Math.max(moved, bot.entity.position.distanceTo(start));
        const inside = boxInLava((p) => bot.blockAt(p), bot.entity.position);
        if (inside) {
          inLava++;
          firstIn ??= now;
          lastIn = now;
          standSince = null;
        } else if (firstIn !== null && outAt === null) {
          if (bot.entity.onGround) standSince ??= now;
          if (standSince !== null && now - standSince >= 400) {
            outAt = standSince;
            outHealth = bot.health;
          }
        }
      };
      bot.on("physicsTick", onTick);
      try {
        t0 = Date.now();
        // The model's pour: a source into the tunnel's air 2.5 east of the bot; its run comes west along the floor.
        await run(`setblock ${Z11V.POUR.x} ${Z11V.POUR.y} ${Z11V.POUR.z} minecraft:lava`);
        const end = Date.now() + 40_000;
        while (Date.now() < end && deaths === deathsBefore) {
          if (lastIn && Date.now() - lastIn > 16_000) break;
          await sleep(100);
        }
      } finally {
        bot.removeListener("physicsTick", onTick);
        bot.removeListener("lava_escape" as never, onEscape as never);
        bot.removeListener("reaction_start" as never, onReaction as never);
        arena.body.reflexes.stop();
      }
      const died = deaths > deathsBefore;
      const p = bot.entity.position;
      t.diagnostic(
        `CAST12U pocket tree=${TREE} rep=${rep}: dead=${died} lavaAfter=${firstIn !== null ? `${((firstIn - t0) / 1000).toFixed(1)} s` : "never"} inLava=${(inLava / 20).toFixed(2)} s out=${outAt !== null && firstIn !== null ? `${((outAt - firstIn) / 1000).toFixed(1)} s at health ${at1(outHealth ?? 0)}` : "never"} lowest=${at1(died ? 0 : lowest)} end=${at1(bot.health)} moved=${at1(moved)} at (${at1(p.x)}, ${at1(p.y)}, ${at1(p.z)}); put back ${set.join("/")} (off ${off.length}${off.length ? `: ${off.slice(0, 6).join("; ")}` : ""})`
      );
      t.diagnostic(`CAST12U pocket lines rep=${rep}: ${lines.join(" | ")}`);
      if (died) await sleep(3000);
      if (CHECK) assert.equal(died, false, "the bot died");
    });
  }
}

/**
 * 13c: the client's view of the box round a failed cast's frame (castPortal's "cast_fail", before its catch takes the water back)
 * as a site fixture in CAST12U_DUMP's folder, with the event's step, why, frame, feet and trail beside it (json).
 */
function dumpAtFail(name: string): () => void {
  const dir = process.env.CAST12U_DUMP;
  const bot = arena.bot;
  if (!dir) return () => undefined;
  const onFail = (e: { step: string; why: string; at: Vec3; lake: Vec3; along: Vec3; feet: Vec3; trail: string[] }): void => {
    const kept = { x0: e.at.x - 18, x1: e.at.x + 18, y0: e.at.y - 4, y1: e.at.y + 10, z0: e.at.z - 18, z1: e.at.z + 18 };
    const palette: string[] = [];
    const index = new Map<string, number>();
    const rows: Array<[number, number, Array<[number, number, number]>]> = [];
    for (let y = kept.y0; y <= kept.y1; y++) {
      for (let z = kept.z0; z <= kept.z1; z++) {
        const runs: Array<[number, number, number]> = [];
        let last = -1;
        for (let x = kept.x0; x <= kept.x1; x++) {
          const b = bot.blockAt(new Vec3(x, y, z));
          const props = b ? Object.entries((b.getProperties?.() ?? {}) as Record<string, unknown>).map(([k, v]) => `${k}=${v}`).sort() : [];
          const st = b ? `minecraft:${b.name}${props.length ? `[${props.join(",")}]` : ""}` : "minecraft:void_air";
          let i = index.get(st);
          if (i === undefined) {
            i = palette.length;
            palette.push(st);
            index.set(st, i);
          }
          if (i === last) runs[runs.length - 1][1]++;
          else runs.push([x - kept.x0, 1, i]);
          last = i;
        }
        rows.push([y, z, runs]);
      }
    }
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fsx = require("node:fs") as typeof import("node:fs");
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const zlib = require("node:zlib") as typeof import("node:zlib");
    const stamp = `${name}-${Date.now()}`;
    fsx.mkdirSync(dir, { recursive: true });
    fsx.writeFileSync(`${dir}/${stamp}.json.gz`, zlib.gzipSync(JSON.stringify({ name: stamp, dim: "overworld", kept, from: `the client at ${e.step}`, palette, rows })));
    fsx.writeFileSync(`${dir}/${stamp}.json`, JSON.stringify(e, null, 1));
  };
  bot.on("cast_fail" as never, onFail as never);
  return () => bot.removeListener("cast_fail" as never, onFail as never);
}

/** z11p-s3's kit at the call: full iron, a shield on, the pickaxes, the blocks, one water bucket, flint and steel, food. */
async function kit(): Promise<void> {
  for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await h.give("shield");
  await readyShield(arena.bot);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield", "the shield on");
  for (const [item, n] of [
    ["cobblestone", 64],
    ["cobblestone", 17],
    ["cobbled_deepslate", 64],
    ["cobbled_deepslate", 43],
    ["iron_pickaxe", 1],
    ["stone_pickaxe", 1],
    ["water_bucket", 1],
    ["flint_and_steel", 1],
    ["crafting_table", 1],
    ["iron_sword", 1],
    ["cooked_mutton", 13],
    ["cooked_porkchop", 7],
    ["spruce_door", 3],
    ["spruce_boat", 2],
    ["shield", 3],
    ["coal", 13],
    ["raw_iron", 8],
    ["raw_gold", 14],
    ["furnace", 1],
    ["golden_helmet", 1]
  ] as Array<[string, number]>) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await sleep(1000);
}

if (CASES.includes("cast")) {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`castPortal at z11p-s3's 3-long edge ${rep}: lit, no lava poured into the bot's cell, alive`, { timeout: 600_000 }, async (t) => {
      const bot = arena.bot;
      await toPlace();
      const set = await putBack();
      const off = offCells();
      await run(`kill @e[type=!minecraft:player,${AREA}]`);
      await kit();
      await run(`tp {bot} ${AT_CALL.x} ${AT_CALL.y} ${AT_CALL.z} 90 0`);
      await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - AT_CALL.x) < 0.3 && Math.abs(bot.entity.position.z - AT_CALL.z) < 0.3, "at the call's start", 10000);
      await arena.cmd("effect clear {bot}");
      await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
      await sleep(800);
      const deathsBefore = deaths;
      arena.body.reflexes.start();
      const t0 = Date.now();
      const hurts: string[] = [];
      let lowest = bot.health;
      let lastHealth = bot.health;
      let ownCellLava = 0;
      const lines: string[] = [];
      const onHealth = (): void => {
        if (bot.health < lastHealth) {
          const p = bot.entity.position;
          const feet = bot.blockAt(p.floored());
          hurts.push(`${at1((Date.now() - t0) / 1000)} s ${at1(lastHealth)}->${at1(bot.health)} at (${at1(p.x)}, ${at1(p.y)}, ${at1(p.z)}) ${feet?.name ?? "?"}`);
        }
        lowest = Math.min(lowest, bot.health);
        lastHealth = bot.health;
      };
      bot.on("health", onHealth);
      const onLine = (kind: string) => (what: string): void => {
        if (lines.length < 60) lines.push(`${at1((Date.now() - t0) / 1000)} s ${kind}: ${what}`);
      };
      const escape = onLine("lava_escape");
      bot.on("lava_escape" as never, escape as never);
      const watch = setInterval(() => {
        const feet = bot.entity.position.floored();
        if (bot.blockAt(feet)?.name === "lava" || bot.blockAt(feet.offset(0, 1, 0))?.name === "lava") ownCellLava++;
      }, 100);
      const outcomes: string[] = [];
      let trail: string[] = [];
      const reactions: string[] = [];
      const onReaction = (r: { name?: string; why?: string }): void => {
        if (reactions.length < 20) reactions.push(`${at1((Date.now() - t0) / 1000)} s ${r?.name}: ${r?.why}`);
      };
      bot.on("reaction_start" as never, onReaction as never);
      // As in the run: the call in a program (the bucket fill and the other idle reflexes keep off it), cut by a reflex as there;
      // called again 3 s after a cut (the model's next turn), up to 3 calls, until lit, failed or dead.
      const undump = dumpAtFail(`z11p-${TREE}-${rep}`);
      const code = "try { const r = await mc.castPortal({ maxSeconds: 480 }); return { lit: r.lit, steps: r.steps, lava: r.lava, water: r.water, seconds: r.seconds }; } catch (e) { return { error: String((e && e.message) || e), trail: ((e && e.data && e.data.trail) || []).slice(-12).map((x) => String(x).slice(0, 140)) }; }";
      try {
        for (let call = 1; call <= 3 && deaths === deathsBefore; call++) {
          await arena.body.reflexes.settled();
          const out = await arena.body.runProgram(code, { timeoutMs: 560_000 });
          const raw = typeof out.value === "string" ? (() => { try { return JSON.parse(out.value as string); } catch { return { error: String(out.value) }; } })() : out.value;
          const v = ((raw as { truncated?: boolean; preview?: string } | null)?.truncated ? { error: (raw as { preview: string }).preview } : raw ?? { error: `status ${out.status}: ${out.error?.message ?? ""}` }) as { lit?: boolean; steps?: string[]; lava?: number; water?: number; seconds?: number; error?: string; trail?: string[]; layout?: unknown };
          if (out.status !== "ok" && out.status !== "interrupted") outcomes.push(`call ${call}: status ${out.status} ${out.error?.code ?? ""} ${out.error?.message?.slice(0, 300) ?? ""}`);
          if (out.status === "interrupted") outcomes.push(`call ${call}: interrupted (${out.error?.message?.slice(0, 160)})`);
          else if (v.error) {
            outcomes.push(`call ${call}: error: ${v.error.slice(0, 500)}`);
            trail = v.trail ?? [];
            if (v.layout) trail.push(`layout ${JSON.stringify(v.layout)}`);
          } else outcomes.push(`call ${call}: lit ${v.lit}, ${(v.steps ?? []).join("; ")}, lava ${v.lava}, water ${v.water}, ${v.seconds} s`);
          if (out.status !== "interrupted") break;
          await sleep(3000);
        }
        // The burning out, the escape's end.
        await sleep(6000);
      } finally {
        clearInterval(watch);
        bot.removeListener("health", onHealth);
        bot.removeListener("lava_escape" as never, escape as never);
        bot.removeListener("reaction_start" as never, onReaction as never);
        arena.body.reflexes.stop();
        undump();
      }
      const died = deaths > deathsBefore;
      const lit = [W(1, 1, 1), W(1, 2, 2)].some((c) => bot.blockAt(c)?.name === "nether_portal");
      const lavaHurts = hurts.length;
      t.diagnostic(
        `CAST12U cast tree=${TREE} rep=${rep}: lit=${lit} dead=${died} hurts=${lavaHurts} lowest=${at1(lowest)} inLavaSamples=${ownCellLava} ${Math.round((Date.now() - t0) / 1000)} s; put back ${set.join("/")} (off ${off.length}${off.length ? `: ${off.slice(0, 6).join("; ")}` : ""}); ${outcomes.join(" | ")}`
      );
      if (hurts.length) t.diagnostic(`CAST12U hurts rep=${rep}: ${hurts.slice(0, 20).join(" | ")}`);
      if (reactions.length) t.diagnostic(`CAST12U reactions rep=${rep}: ${reactions.join(" | ")}`);
      if (lines.length) t.diagnostic(`CAST12U escape rep=${rep}: ${lines.join(" | ")}`);
      if (trail.length) t.diagnostic(`CAST12U trail rep=${rep}: ${trail.join(" | ")}`);
      if (died) await sleep(3000);
      if (CHECK) {
        assert.equal(died, false, "the bot died");
        assert.equal(ownCellLava, 0, "lava at the bot's feet or head during the cast");
      }
    });
  }
}
