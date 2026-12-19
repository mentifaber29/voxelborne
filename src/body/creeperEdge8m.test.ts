// Round 8m (docs/phases/8m.md): z4a-s1's fall from a perch (19.49 min, the line 05dbfd9). The creeper reaction's sprint
// by it pressed forward, sprint and the jump between two ticks; the step guard (nav.ts keepStepsOnTheirLanding) weighs
// keys after a tick, on the ground, and never saw them before the take-off. Here, offline: the captured place
// (fixtures/sites/8m-z4a-perch) and built ones in the client's world, the body's own physics (prismarine-physics, as
// mineflayer moves the bot), sprintOut's loop and the guard's tick emulated.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { BLAST_EDGE_KEEP, SAFE_AT, bestRun, blastPushesOver, clearStand, heldAtTheRim, runGuard, type CellAt } from "./creeper";
import { holdTheDriftAtEdges, keepStepsOnTheirLanding } from "./nav";
import { setReacting } from "./reacting";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite } from "./testing/siteFixture";
import { siteWorld, type SiteWorld } from "./testing/siteWorld";

/* eslint-disable @typescript-eslint/no-require-imports */
const mcData = require("minecraft-data")("1.21.11");
const physicsModule = require(require.resolve("prismarine-physics", { paths: [require.resolve("mineflayer")] })) as {
  Physics: (data: unknown, world: unknown) => { simulatePlayer: (s: unknown, w: unknown) => void };
  PlayerState: new (bot: unknown, control: Record<string, boolean>) => { apply: (bot: unknown) => void };
};
/* eslint-enable @typescript-eslint/no-require-imports */

type Keys = { forward: boolean; back: boolean; left: boolean; right: boolean; jump: boolean; sprint: boolean; sneak: boolean };
const NONE: Keys = { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false };

/** A bot in `world` with mineflayer's physics, its keys as mineflayer keeps them (a jump queued when pressed), in the creeper reaction. */
function physicsBot(world: SiteWorld, at: Vec3, yaw: number): Bot & { tick: () => void } {
  const physics = physicsModule.Physics(mcData, world);
  const controlState: Keys = { ...NONE };
  const bot = Object.assign(new EventEmitter(), {
    version: "1.21.11",
    registry: mcData,
    entity: { position: at.clone(), velocity: new Vec3(0, 0, 0), onGround: true, isInWater: false, isInLava: false, isInWeb: false, isCollidedHorizontally: false, isCollidedVertically: true, elytraFlying: false, yaw, pitch: 0, attributes: {}, effects: {}, height: 1.8 },
    jumpTicks: 0,
    jumpQueued: false,
    fireworkRocketDuration: 0,
    inventory: { slots: [] },
    physics,
    controlState,
    food: 20,
    blockAt: (p: Vec3) => world.getBlock(p),
    setControlState(control: keyof Keys, state: boolean): void {
      if (controlState[control] === state) return;
      controlState[control] = state;
      if (control === "jump" && state) (bot as unknown as { jumpQueued: boolean }).jumpQueued = true;
    },
    clearControlStates(): void {
      for (const k of Object.keys(controlState) as Array<keyof Keys>) controlState[k] = false;
    },
    tick(): void {
      const state = new physicsModule.PlayerState(bot, { ...controlState });
      physics.simulatePlayer(state, { getBlock: (p: Vec3) => world.getBlock(p) });
      state.apply(bot);
    }
  });
  setReacting(bot as unknown as Bot, "creeper_blast");
  return bot as unknown as Bot & { tick: () => void };
}

/**
 * sprintOut's loop over `ticks` ticks, one loop turn before each tick (the jump pressed again with `leap`), the keys
 * pressed first as it presses them; `weigh` its 8m weighing (heldAtTheRim, the run's end once forward is let go), else
 * the line's (pressed again whatever the guard did). After each tick the body's own tick listener (setupNavigation's):
 * the step guard, then the drift's hold. The feet's lowest y, whether it was held at a rim, and the track.
 */
function emulateSprint(bot: Bot & { tick: () => void }, ticks: number, leap: boolean, weigh: boolean): { lowest: number; held: boolean; track: string[] } {
  const guard = runGuard(bot);
  const drift = holdTheDriftAtEdges(bot);
  const stepHold = keepStepsOnTheirLanding(bot, () => 3, () => drift.holding());
  bot.setControlState("forward", true);
  bot.setControlState("sprint", true);
  let lowest = bot.entity.position.y;
  let held = false;
  const track: string[] = [];
  for (let i = 0; i < ticks; i++) {
    if (!held) {
      if (weigh && !bot.controlState.forward) held = true;
      else {
        bot.setControlState("jump", leap);
        if (weigh && heldAtTheRim(bot, guard)) held = true;
      }
      if (held) {
        bot.setControlState("forward", false);
        bot.setControlState("sprint", false);
        bot.setControlState("jump", false);
      }
    }
    bot.tick();
    stepHold();
    drift();
    const p = bot.entity.position;
    lowest = Math.min(lowest, p.y);
    track.push(`${p.x.toFixed(2)} ${p.y.toFixed(2)} ${p.z.toFixed(2)} ${bot.entity.onGround ? "g" : "a"} ${(Object.keys(bot.controlState) as Array<keyof Keys>).filter((k) => bot.controlState[k]).map((k) => (k === "sneak" ? "c" : k[0])).join("") || "-"}`);
  }
  return { lowest, held, track };
}

const PERCH_SITE = readSite("8m-z4a-perch");
/** Where the reaction began (the fall's "from"): the perch, its floor (-10025, 1, 5540); a wall east and south, a drop of 26 north and west. */
const PERCH = new Vec3(-10024.5, 2, 5540.4);
/** Within the trace's rounding of it, where bestRun gives the trace's runs. */
const PERCH_RUN = new Vec3(-10024.48, 2, 5540.42);
/** The creeper on the ledge 2 over it to the south-west, 2.74 off (the trace's "fusing 2.7 blocks away"). */
const CREEPER = { x: -10026.0, y: 4, z: 5541.4 };
/** The run's own ticks of the take-off (its fall record: the 1st, 5th, 10th and 12th from 1167589 ms). */
const RUN_TRACK: Array<[number, number, number, number]> = [[0, -10024.3, 2.4, 5540.2], [4, -10024.3, 3.2, 5539.7], [9, -10024.0, 2.5, 5538.9], [11, -10023.8, 1.7, 5538.6]];
/** bestRun's 64 ways past it: the k-th. */
const WAY = (k: number): number => (k * 2 * Math.PI) / 64;

function perchWorld(): SiteWorld {
  return siteWorld(PERCH_SITE, () => "minecraft:stone");
}

const cellsOf = (world: SiteWorld): CellAt => (x, y, z) => {
  const b = world.getBlock(new Vec3(x, y, z));
  return b ? { name: b.name, boundingBox: b.boundingBox } : null;
};

/** A built place as a fixture: stone where `solid`, else air, in the box. */
function built(name: string, box: SiteFixture["kept"], solid: (x: number, y: number, z: number) => string | null): SiteFixture {
  const palette = ["minecraft:air", "minecraft:stone", "minecraft:water[level=0]"];
  const rows: SiteFixture["rows"] = [];
  for (let y = box.y0; y <= box.y1; y++) {
    for (let z = box.z0; z <= box.z1; z++) {
      const runs: Array<[number, number, number]> = [];
      for (let x = box.x0; x <= box.x1; x++) {
        const s = solid(x, y, z);
        const i = s === null ? 0 : palette.indexOf(`minecraft:${s}`);
        const last = runs[runs.length - 1];
        if (last && last[2] === i) last[1]++;
        else runs.push([x - box.x0, 1, i]);
      }
      rows.push([y, z, runs]);
    }
  }
  return { name, dim: "overworld", kept: box, from: "built", palette, rows } as SiteFixture;
}

const BOX = { x0: -8, x1: 24, y0: 40, y1: 70, z0: -8, z1: 8 };
/** Stone to y 63 (the feet at 64), and from x `rimX` on a pit `deep` deep (its lowest 2 water when `water`). */
function rimPlace(rimX: number, deep: number, water = false): SiteWorld {
  const fixture = built("rim", BOX, (x, y) => {
    if (x >= rimX && y > 63 - deep && y <= 63) return water && y <= 63 - deep + 2 ? "water[level=0]" : null;
    return y <= 63 ? "stone" : null;
  });
  return siteWorld(fixture, (_x, y) => (y <= 63 ? "minecraft:stone" : "minecraft:air"));
}

test("8m: z4a-s1's perch (the captured place): bestRun gives the trace's runs and its way past the creeper is sound cell by cell; the line's sprint by it there falls 26, along the run's own track", () => {
  const world = perchWorld();
  const cells = cellsOf(world);
  const straight = bestRun(cells, PERCH_RUN, CREEPER, SAFE_AT, []);
  assert.deepEqual([straight?.blocks, straight?.jumps, straight?.out], [1.5, 0, false], `the trace's straight run: ${JSON.stringify(straight)}`);
  const past = bestRun(cells, PERCH_RUN, CREEPER, SAFE_AT, [], { past: true });
  assert.ok(past?.out, JSON.stringify(past));
  assert.equal(past!.blocks, 4.5, "the trace's sprint by it: 4.5 blocks");
  assert.ok(Math.abs(past!.yaw - WAY(54)) < 1e-9, `east-north-east: ${past!.yaw}`);
  // Its line's cells: a floor 2 under the feet at most all the way (down one, then up): the drop is off the line.
  let fy = 2;
  for (let s = 0.5; s <= past!.blocks; s += 0.5) {
    const x = Math.floor(PERCH_RUN.x - Math.sin(past!.yaw) * s);
    const z = Math.floor(PERCH_RUN.z - Math.cos(past!.yaw) * s);
    let under = 0;
    while (under < 30 && world.getBlock(new Vec3(x, fy - 1 - under, z))?.boundingBox !== "block") under++;
    assert.ok(under <= 2, `a drop of ${under} under the line at ${s}`);
    if (world.getBlock(new Vec3(x, fy, z))?.boundingBox === "block") fy += 1;
    else fy -= under;
  }
  // The line's sprint by it (its keys pressed again every turn, nothing weighed before a tick): the body slides north
  // along the east wall the line clips, and the jump's arc comes down over the drop beside the line.
  const line = emulateSprint(physicsBot(world, PERCH_RUN, past!.yaw), 60, true, false);
  assert.ok(line.lowest < PERCH.y - 20, `the line's jump: lowest ${line.lowest.toFixed(1)}\n${line.track.join("\n")}`);
  // The run's own track is the next way's (55 of 64) from the perch, to the trace's rounding.
  const run = emulateSprint(physicsBot(world, PERCH, WAY(55)), 60, true, false);
  for (const [i, x, y, z] of RUN_TRACK) {
    const [px, py, pz] = run.track[i].split(" ").map(Number);
    assert.ok(Math.abs(px - x) < 0.08 && Math.abs(py - y) < 0.08 && Math.abs(pz - z) < 0.08, `tick ${i + 1}: ${run.track[i]}, the run's ${x} ${y} ${z}`);
  }
  assert.ok(run.lowest < PERCH.y - 20);
});

test("8m: the sprint by it from the perch with its keys weighed before each tick: never a drop that hurts, held at the rim on the trace's ways", () => {
  const world = perchWorld();
  for (const at of [PERCH, PERCH_RUN]) {
    for (const k of [50, 52, 53, 54, 55, 56, 57, 58, 60]) {
      const fixed = emulateSprint(physicsBot(world, at, WAY(k)), 60, true, true);
      assert.ok(fixed.lowest >= PERCH.y - 3 - 1e-6, `way ${k}: lowest ${fixed.lowest.toFixed(1)}\n${fixed.track.join("\n")}`);
      if (k === 54 || k === 55) assert.ok(fixed.held, `way ${k}: held at the rim`);
    }
  }
});

test("8m: on open ground the keys pass as pressed; a sprint toward a deep drop is held at its rim (its jumps from anywhere, its steps from the rim's last hair), on toward a step down of 2 or into water", () => {
  // Open ground: the sprint's jumps by it as on the line.
  const open = rimPlace(100, 0);
  const a = physicsBot(open, new Vec3(0.5, 64, 0.5), -Math.PI / 2);
  a.setControlState("forward", true);
  a.setControlState("sprint", true);
  a.setControlState("jump", true);
  assert.equal(heldAtTheRim(a, runGuard(a)), false);
  assert.deepEqual([a.controlState.forward, a.controlState.sprint, a.controlState.jump], [true, true, true]);
  const far = emulateSprint(physicsBot(open, new Vec3(0.5, 64, 0.5), -Math.PI / 2), 40, true, true);
  assert.equal(far.held, false);
  assert.ok(far.lowest >= 64 - 1e-6);
  // A drop of 10 from x 4 on, the sprint east (yaw -90 degrees).
  for (const x of [0.5, 3.5, 4.2]) {
    for (const leap of [true, false]) {
      const deep = emulateSprint(physicsBot(rimPlace(4, 10), new Vec3(x, 64, 0.5), -Math.PI / 2), 60, leap, true);
      assert.ok(deep.held, `from ${x}, leap ${leap}: held`);
      assert.ok(deep.lowest >= 64 - 1e-6, `from ${x}, leap ${leap}: lowest ${deep.lowest.toFixed(1)}\n${deep.track.join("\n")}`);
      // The line: its jumps over the rim from anywhere; its steps (the guard after each tick) only from the last hair,
      // the body half over the rim (the first tick's step is the guard's blind one).
      const line = emulateSprint(physicsBot(rimPlace(4, 10), new Vec3(x, 64, 0.5), -Math.PI / 2), 60, leap, false);
      assert.equal(line.lowest < 60, leap || x > 4, `from ${x}, leap ${leap}, the line: lowest ${line.lowest.toFixed(1)}`);
    }
  }
  // A step down of 2 (bestRun's own, a drop that does not hurt): on.
  const two = emulateSprint(physicsBot(rimPlace(4, 2), new Vec3(0.5, 64, 0.5), -Math.PI / 2), 40, false, true);
  assert.equal(two.held, false, two.track.join("\n"));
  assert.ok(two.lowest >= 62 - 1e-6);
  // A drop of 10 into water 2 deep at its bottom: no drop that hurts (the guard's own: a landing in water lands).
  const wet = emulateSprint(physicsBot(rimPlace(4, 10, true), new Vec3(0.5, 64, 0.5), -Math.PI / 2), 40, false, true);
  assert.equal(wet.held, false, wet.track.join("\n"));
});

// ---- the owner's rule (2026-11-23): at the blast at least 2 blocks from a deep edge along its push ----------------

/** A platform in the air (y 63 its floor, the feet at 64): x -8 to `rim`, z -4 to 4, nothing round or under it; `extra` cells by name. */
function platform(rim = 0, extra: Record<string, string> = {}): SiteWorld {
  const fixture = built("platform", { x0: -10, x1: 4, y0: 20, y1: 70, z0: -6, z1: 6 }, (x, y, z) => {
    const own = extra[`${x},${y},${z}`];
    if (own !== undefined) return own === "air" ? null : own;
    return y === 63 && x >= -8 && x <= rim && Math.abs(z) <= 4 ? "stone" : null;
  });
  return siteWorld(fixture, () => "minecraft:air");
}

const look = (world: SiteWorld) => (p: Vec3) => {
  const b = world.getBlock(p);
  return b ? { name: b.name, boundingBox: b.boundingBox } : null;
};

test("8m, the owner's rule: the blast's push over a deep drop within 2 along the line from the creeper through the bot; a wall, water, a shallow drop or a drop further off is none", () => {
  const air = look(platform());
  const bot = { x: -0.5, y: 64, z: 0.5 };
  const creeper = { x: -2.5, y: 64, z: 0.5 };
  // A block from the rim (the rim cell x 0, the drop from x 1), the creeper 2 off on the far side: over.
  assert.equal(blastPushesOver(air, bot, creeper, 20), true);
  // The creeper on the rim's side: the push away from the drop.
  assert.equal(blastPushesOver(air, bot, { x: 1.5, y: 64, z: 0.5 }, 20), false);
  // Along the rim (the creeper north): the push south, 4 of floor.
  assert.equal(blastPushesOver(air, bot, { x: -0.5, y: 64, z: -1.5 }, 20), false);
  // 3 from the rim's edge: further than the owner's 2.
  assert.equal(blastPushesOver(air, { x: -2.5, y: 64, z: 0.5 }, { x: -4.5, y: 64, z: 0.5 }, 20), false);
  assert.equal(BLAST_EDGE_KEEP, 2);
  // A wall at the feet's height on the line before the drop stops the push.
  assert.equal(blastPushesOver(look(platform(0, { "1,64,0": "stone" })), bot, creeper, 20), false);
  // Water 3 under the rim breaks the fall.
  const wet: Record<string, string> = {};
  for (let x = 1; x <= 4; x++) for (let z = -6; z <= 6; z++) wet[`${x},60,${z}`] = "water[level=0]";
  assert.equal(blastPushesOver(look(platform(0, wet)), bot, creeper, 20), false);
  // A floor 5 under the rim: a drop the health outlives at 20 (7b's margin), not at 6.
  const ledge: Record<string, string> = {};
  for (let x = 1; x <= 4; x++) for (let z = -6; z <= 6; z++) ledge[`${x},58,${z}`] = "stone";
  assert.equal(blastPushesOver(look(platform(0, ledge)), bot, creeper, 20), false);
  assert.equal(blastPushesOver(look(platform(0, ledge)), bot, creeper, 6), true);
});

test("8m, the owner's rule: the stand clear of the push nearest the bot, no nearer the creeper, reached straight on its level; none where none is", () => {
  const world = platform();
  const air = look(world);
  const bot = { x: -0.5, y: 64, z: 0.5 };
  const creeper = { x: -2.5, y: 64, z: 0.5 };
  const to = clearStand(air, bot, creeper, 20);
  assert.ok(to, "a stand");
  assert.equal(blastPushesOver(air, to!, creeper, 20), false);
  assert.ok(Math.hypot(to!.x - creeper.x, to!.z - creeper.z) >= 2 - 1e-9, `no nearer the creeper: ${to}`);
  assert.ok(Math.hypot(to!.x - bot.x, to!.z - bot.z) <= 2 + 1e-9, `a step or two: ${to}`);
  assert.ok(to!.x - 0.5 >= -8 && to!.x - 0.5 <= 0 && Math.abs(to!.z - 0.5) <= 4, "on the platform");
  // A strip one wide (x 0 alone), the creeper 2 west of the bot on it: every stand of the strip has the drop in its push.
  const gone: Record<string, string> = {};
  for (let x = -8; x <= -1; x++) for (let z = -4; z <= 4; z++) gone[`${x},63,${z}`] = "air";
  const strip = look(platform(0, gone));
  const onStrip = { x: 0.5, y: 64, z: 0.5 };
  assert.equal(blastPushesOver(strip, onStrip, { x: -1.5, z: 0.5 }, 20), true);
  assert.equal(clearStand(strip, onStrip, { x: -1.5, y: 64, z: 0.5 }, 20), null);
  // z4a-s1's place: where the sprint by it was held (on the lower block's north edge, the body's middle over the drop
  // beside it) the push goes over the drop; the lower block's middle, 0.7 off, is clear (its push runs over the next
  // block's top into the stone at the feet's height).
  const perch = siteWorld(PERCH_SITE, () => "minecraft:stone");
  const rim = { x: -10024.08, y: 1, z: 5539.21 };
  assert.equal(blastPushesOver(look(perch), rim, CREEPER, 19.3), true);
  const middle = clearStand(look(perch), rim, CREEPER, 19.3);
  assert.deepEqual(middle && [middle.x, middle.z], [-10023.5, 5539.5]);
  // On the perch itself the push runs over the lower block and the ground beyond: none.
  assert.equal(blastPushesOver(look(perch), PERCH_RUN, CREEPER, 19.3), false);
});
