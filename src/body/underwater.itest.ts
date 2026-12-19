// Under water (phase 4o). Part A: the game's rules as the 1.21.11 server has them, measured in a
// basin 30 deep: which placed blocks hold no water (an air pocket a player breathes in), how fast
// the air comes back there, the bubble columns, how fast the bot sinks, rises and swims, and what
// the pathfinder does in deep water. The measurements are diagnostics; the asserts only say the
// measurement ran.
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { eyeWater, holdsWater } from "./breathing";
import { goTo } from "./nav";
import { wantSwimming } from "./underwater";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);

/** The basin's floor (stone) is at y 100; water from 101 to 130, 30 deep; its surface at 130.89. */
const B = { x: 8300, y: 100, z: 8200 };
const HALF = 7;
const DEPTH = 30;
const at = (dx: number, dy: number, dz: number): Vec3Like => ({ x: B.x + dx, y: B.y + dy, z: B.z + dz });

async function basin(): Promise<void> {
  await h.fill(at(-HALF - 1, -1, -HALF - 1), at(HALF + 1, DEPTH + 4, HALF + 1), "barrier outline");
  await h.fill(at(-HALF, 0, -HALF), at(HALF, 0, HALF), "stone");
  await h.fill(at(-HALF, 1, -HALF), at(HALF, DEPTH, HALF), "water");
  await h.fill(at(-HALF, DEPTH + 1, -HALF), at(HALF, DEPTH + 3, HALF), "air");
  await h.run(`kill @e[type=item,x=${B.x - HALF},y=${B.y},z=${B.z - HALF},dx=${2 * HALF},dy=${DEPTH + 4},dz=${2 * HALF}]`);
}

async function tpTo(p: Vec3Like): Promise<void> {
  await h.run(`tp {bot} ${p.x + 0.5} ${p.y} ${p.z + 0.5} 0 0`);
  await eventually(() => Math.abs(arena.bot.entity.position.x - (p.x + 0.5)) < 0.3 && Math.abs(arena.bot.entity.position.z - (p.z + 0.5)) < 0.3 && Math.abs(arena.bot.entity.position.y - p.y) < 1.5, `at ${p.x},${p.y},${p.z}`, 10000);
  await eventually(() => arena.bot.blockAt(new Vec3(p.x, B.y, p.z)) !== null, "the basin loaded", 10000);
}

/** The server's air of the bot (0 to 300 ticks). */
async function serverAir(): Promise<number> {
  const out = await arena.cmd("data get entity {bot} Air");
  return Number(/(-?\d+)s?$/.exec(out.trim())?.[1] ?? NaN);
}

async function serverY(): Promise<number> {
  const out = await arena.cmd("data get entity {bot} Pos[1]");
  return Number(/(-?[\d.]+)d?$/.exec(out.trim())?.[1] ?? NaN);
}

/** y every 100 ms for `ms` with the given controls; returns the speeds over the steady part. */
async function track(ms: number, controls: Partial<Record<"jump" | "forward" | "sprint" | "sneak", boolean>>, stop?: () => boolean): Promise<{ samples: Array<{ t: number; x: number; y: number; z: number; air: number }>; vy: number; vxz: number }> {
  const bot = arena.bot;
  const samples: Array<{ t: number; x: number; y: number; z: number; air: number }> = [];
  const start = Date.now();
  for (const [k, v] of Object.entries(controls)) bot.setControlState(k as "jump", v === true);
  try {
    while (Date.now() - start < ms && !(stop?.() ?? false)) {
      // The swimming pose is the swim's to ask for (underwater.ts); a sprint here asks for it.
      if (controls.sprint) wantSwimming(bot);
      const p = bot.entity.position;
      samples.push({ t: Date.now() - start, x: p.x, y: p.y, z: p.z, air: bot.oxygenLevel ?? 20 });
      await sleep(100);
    }
  } finally {
    bot.clearControlStates();
  }
  // The steady part: from the second second on.
  const steady = samples.filter((s) => s.t >= 1000);
  const a = steady[0] ?? samples[0];
  const b = steady[steady.length - 1] ?? samples[samples.length - 1];
  const dt = Math.max(0.001, (b.t - a.t) / 1000);
  return { samples, vy: (b.y - a.y) / dt, vxz: Math.hypot(b.x - a.x, b.z - a.z) / dt };
}

const r2 = (n: number): number => Math.round(n * 100) / 100;

before(async () => {
  arena = await openArena("WaterTestBot");
  await h.run(`forceload add ${B.x - HALF - 1} ${B.z - HALF - 1} ${B.x + HALF + 1} ${B.z + HALF + 1}`);
});

after(async () => {
  arena?.body.reflexes.stop();
  await h.run(`forceload remove ${B.x - HALF - 1} ${B.z - HALF - 1} ${B.x + HALF + 1} ${B.z + HALF + 1}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
  await basin();
});

describe("A: the game's rules under water", () => {
  test("A: placed under water, which blocks hold no water (an air pocket), and which are waterlogged", async (t) => {
    const bot = arena.bot;
    await arena.cmd("effect give {bot} minecraft:water_breathing 120 0 true");
    const candidates = ["oak_door", "iron_door", "oak_trapdoor", "oak_fence_gate", "oak_sign", "oak_fence", "glass_pane", "oak_slab", "chest", "oak_pressure_plate", "torch", "white_carpet", "white_bed", "lantern", "ladder"];
    for (const c of candidates) await h.give(c, 1);
    await tpTo(at(0, 1, 0));
    await eventually(() => bot.entity.onGround, "on the floor", 10000);
    // Cells around the bot on the floor, each against the floor's top.
    const spots = [[2, 0], [-2, 0], [0, 2], [0, -2], [2, 2], [-2, -2], [2, -2], [-2, 2], [3, 0], [-3, 0], [0, 3], [0, -3], [3, 1], [-3, -1], [1, 3]];
    const lines: string[] = [];
    for (let i = 0; i < candidates.length; i++) {
      const item = candidates[i];
      const [dx, dz] = spots[i];
      const cell = new Vec3(B.x + dx, B.y + 1, B.z + dz);
      const floor = bot.blockAt(cell.offset(0, -1, 0)) as Block;
      let outcome = "";
      try {
        await bot.equip(bot.inventory.items().find((it) => it.name === item)!, "hand");
        await bot.lookAt(cell.offset(0.5, 0.1, 0.5), true);
        await bot.placeBlock(floor, new Vec3(0, 1, 0));
        outcome = "placed";
      } catch (error) {
        outcome = `not placed (${error instanceof Error ? error.message.slice(0, 80) : String(error)})`;
      }
      await sleep(400);
      const describe = (p: Vec3): string => {
        const b = bot.blockAt(p);
        const props = (b as unknown as { getProperties?: () => Record<string, unknown> })?.getProperties?.() ?? {};
        return `${b?.name}${props.waterlogged !== undefined ? ` waterlogged=${String(props.waterlogged)}` : ""} water=${holdsWater(b)}`;
      };
      // A bed takes the cell beside too, along the bot's look; a door the cell above.
      lines.push(`${item}: ${outcome}; cell ${describe(cell)}; above ${describe(cell.offset(0, 1, 0))}`);
    }
    t.diagnostic(lines.join(" | "));
    assert.equal(lines.length, candidates.length);
  });

  test("A: in a door placed in its own cell on the floor, how fast the air comes back; and the door taken back", async (t) => {
    const bot = arena.bot;
    await h.give("oak_door", 2);
    await h.give("iron_axe", 1);
    await tpTo(at(0, 1, 0));
    await eventually(() => bot.entity.onGround, "on the floor", 10000);
    // Down to 4 of 20 air (the server's air under 60 of 300).
    const lowFrom = Date.now();
    while ((bot.oxygenLevel ?? 20) > 4 && Date.now() - lowFrom < 20000) await sleep(100);
    const airBefore = await serverAir();
    const placeAt = Date.now();
    const feet = bot.entity.position.floored();
    await bot.equip(bot.inventory.items().find((it) => it.name === "oak_door")!, "hand");
    await bot.lookAt(feet.offset(0.5, 0, 1.5), true);
    let placed = "placed";
    try {
      await bot.placeBlock(bot.blockAt(feet.offset(0, -1, 0)) as Block, new Vec3(0, 1, 0));
    } catch (error) {
      placed = `not placed: ${error instanceof Error ? error.message : String(error)}`;
    }
    const placeMs = Date.now() - placeAt;
    const eyes = eyeWater((p) => bot.blockAt(p), bot.entity.position);
    // The air every 100 ms, on the client and (every 500 ms) on the server, until full.
    const series: string[] = [];
    const start = Date.now();
    let full = 0;
    while (Date.now() - start < 8000) {
      const air = bot.oxygenLevel ?? 20;
      if (series.length % 5 === 0) series.push(`${Date.now() - start}ms client ${air} server ${await serverAir()}`);
      else series.push(`${Date.now() - start}ms ${air}`);
      if (air >= 20 && full === 0) full = Date.now() - start;
      if (full && Date.now() - start > full + 600) break;
      await sleep(100);
    }
    // Taken back: dug from inside (the eyes in air), with the axe; the item picked up?
    const doorsBefore = bot.inventory.items().filter((i) => i.name === "oak_door").reduce((n, i) => n + i.count, 0);
    await bot.equip(bot.inventory.items().find((it) => it.name === "iron_axe")!, "hand");
    const digAt = Date.now();
    let dug = "dug";
    try {
      await bot.dig(bot.blockAt(feet) as Block, true);
    } catch (error) {
      dug = `not dug: ${error instanceof Error ? error.message : String(error)}`;
    }
    const digMs = Date.now() - digAt;
    let back = false;
    const pickFrom = Date.now();
    while (Date.now() - pickFrom < 4000 && !back) {
      back = bot.inventory.items().filter((i) => i.name === "oak_door").reduce((n, i) => n + i.count, 0) > doorsBefore;
      await sleep(100);
    }
    t.diagnostic(`door ${placed} in ${placeMs} ms at the feet cell ${feet}; eyes in water after: ${eyes.inWater}; the server's air before ${airBefore}/300; full (20) after ${full} ms; ${series.join(", ")}; dug from inside with an iron axe: ${dug} in ${digMs} ms; the door back in the inventory within 4 s: ${back} (${Date.now() - pickFrom} ms)`);
    assert.ok(series.length > 0);
  });

  test("A: how fast the bot sinks, rises and swims in deep water, and what the server sees", async (t) => {
    const bot = arena.bot;
    await arena.cmd("effect give {bot} minecraft:water_breathing 120 0 true");
    // Sinking from just under the surface, no controls.
    await tpTo(at(0, DEPTH - 2, 0));
    const sink = await track(5000, {}, () => bot.entity.onGround);
    const yClientAfterSink = bot.entity.position.y;
    const yServerAfterSink = await serverY();
    // Down with shift held (the game's client swims down so; body.ts adds it to the physics), and
    // down with shift while swimming across.
    await tpTo(at(0, DEPTH - 2, 0));
    const shiftDown = await track(8000, { sneak: true }, () => bot.entity.onGround);
    const yShiftServer = await serverY();
    const yShiftClient = bot.entity.position.y;
    await tpTo(at(-HALF + 1, DEPTH - 2, 0));
    await bot.look(-Math.PI / 2, 0, true);
    const shiftAcross = await track(4000, { sneak: true, forward: true }, () => bot.entity.onGround);
    // Rising from the floor, jump held.
    await tpTo(at(0, 1, 0));
    await sleep(500);
    const rise = await track(30000, { jump: true }, () => !eyeWater((p) => bot.blockAt(p), bot.entity.position).inWater);
    const riseTime = rise.samples[rise.samples.length - 1]?.t ?? 0;
    // Across at mid-depth: forward only (it sinks as it goes), forward and jump, forward and sprint.
    await tpTo(at(-HALF + 1, 15, 0));
    await bot.look(-Math.PI / 2, 0, true); // east
    const across = await track(4000, { forward: true });
    await tpTo(at(-HALF + 1, 15, 0));
    await bot.look(-Math.PI / 2, 0, true);
    const acrossUp = await track(4000, { forward: true, jump: true });
    await tpTo(at(-HALF + 1, 15, 0));
    await bot.look(-Math.PI / 2, 0, true);
    const acrossSprint = await track(4000, { forward: true, sprint: true });
    const yServer = await serverY();
    // Sprint-swimming (the swimming pose) under water, looking level, 45° down, 45° up, straight down.
    const swim = async (pitch: number, fromY: number): Promise<string> => {
      await tpTo(at(-HALF + 1, fromY, 0));
      await bot.look(-Math.PI / 2, pitch, true);
      const r = await track(3500, { forward: true, sprint: true }, () => bot.entity.onGround || bot.entity.position.x > B.x + HALF - 1.5);
      const sy = await serverY();
      return `${r2(r.vxz)} across, ${r2(r.vy)} up (client y ${r2(bot.entity.position.y)}, server ${r2(sy)})`;
    };
    const swimLevel = await swim(0, 15);
    const swimDown = await swim(-Math.PI / 4, 25);
    const swimUp = await swim(Math.PI / 4, 4);
    const swimStraightDown = await swim(-Math.PI / 2 + 0.01, 27);
    t.diagnostic(`shift down ${r2(shiftDown.vy)} b/s (client y ${r2(yShiftClient)}, server ${r2(yShiftServer)}); shift down and forward ${r2(shiftAcross.vy)} down, ${r2(shiftAcross.vxz)} across; sink ${r2(sink.vy)} b/s (client y ${r2(yClientAfterSink)}, server ${r2(yServerAfterSink)}); rise (jump) ${r2(rise.vy)} b/s, the floor to the surface (29 up) in ${riseTime} ms, air from ${rise.samples[0]?.air} to ${rise.samples[rise.samples.length - 1]?.air}; across, forward: ${r2(across.vxz)} b/s across, ${r2(across.vy)} b/s up; forward and jump: ${r2(acrossUp.vxz)} across, ${r2(acrossUp.vy)} up; forward and sprint from mid-depth after a teleport: ${r2(acrossSprint.vxz)} across, ${r2(acrossSprint.vy)} up (server y ${r2(yServer)}); swimming (sprint, the eyes under water) level: ${swimLevel}; 45° down: ${swimDown}; 45° up: ${swimUp}; straight down: ${swimStraightDown}`);
    assert.ok(rise.samples.length > 0);
  });

  test("A: digging stone with an iron pickaxe: dry, standing in water, floating in water, in a door's air", async (t) => {
    const bot = arena.bot;
    await h.give("iron_pickaxe", 1);
    await h.give("oak_door", 1);
    await bot.equip(bot.inventory.items().find((i) => i.name === "iron_pickaxe")!, "hand");
    const dig = async (p: Vec3Like): Promise<number> => {
      await h.setBlock(p, "stone");
      const b = bot.blockAt(new Vec3(p.x, p.y, p.z)) as Block;
      await bot.equip(bot.inventory.items().find((i) => i.name === "iron_pickaxe")!, "hand");
      const start = Date.now();
      await bot.dig(b, true);
      return Date.now() - start;
    };
    // Dry, in the arena: the block beside the feet.
    const dry = await dig(arena.at(1, 0, 0));
    // Standing on the basin's floor, the eyes in water: the floor beside.
    await tpTo(at(0, 1, 0));
    await eventually(() => bot.entity.onGround, "on the floor", 10000);
    const standing = await dig(at(1, 0, 0));
    // Floating mid-water: a block placed beside at mid-depth.
    await arena.cmd("effect give {bot} minecraft:water_breathing 120 0 true");
    await tpTo(at(0, 15, 0));
    const floating = await dig(at(1, 15, 0));
    // In a door on the floor (the eyes in its air): the floor's block beside.
    await tpTo(at(-3, 1, -3));
    await eventually(() => bot.entity.onGround, "on the floor", 10000);
    await bot.equip(bot.inventory.items().find((i) => i.name === "oak_door")!, "hand");
    await bot.look(Math.PI / 2, -Math.PI / 2 + 0.2, true);
    const placeWith = (bot as unknown as { _placeBlockWithOptions: (b: Block, f: Vec3, o: object) => Promise<void> })._placeBlockWithOptions.bind(bot);
    await placeWith(bot.blockAt(new Vec3(B.x - 3, B.y, B.z - 3)) as Block, new Vec3(0, 1, 0), { forceLook: "ignore" });
    const eyes = eyeWater((p) => bot.blockAt(p), bot.entity.position).inWater;
    const inDoor = await dig(at(-3, 0, -2));
    t.diagnostic(`stone, iron pickaxe: dry ${dry} ms; standing in water ${standing} ms (x${r2(standing / dry)}); floating in water ${floating} ms (x${r2(floating / dry)}); in a door's air (eyes in water: ${eyes}) ${inDoor} ms (x${r2(inDoor / dry)})`);
    assert.ok(dry > 0);
  });

  test("A: the air under water without a pocket: how fast it goes, and the hurt after", async (t) => {
    const bot = arena.bot;
    await tpTo(at(0, 1, 0));
    await eventually(() => bot.entity.onGround, "on the floor", 10000);
    const start = Date.now();
    const marks: string[] = [];
    let last = bot.oxygenLevel ?? 20;
    const healthBefore = bot.health;
    while (Date.now() - start < 22000 && bot.health > healthBefore - 4) {
      const air = bot.oxygenLevel ?? 20;
      if (air !== last) marks.push(`${Date.now() - start}ms ${air}`);
      last = air;
      await sleep(50);
    }
    t.diagnostic(`air marks ${marks.join(", ")}; health ${healthBefore} → ${bot.health} after ${Date.now() - start} ms; server air ${await serverAir()}`);
    await arena.cmd("effect give {bot} minecraft:instant_health 1 3 true");
    assert.ok(marks.length > 0);
  });

  test("A: bubble columns: over soul sand up, over magma down; the speed and the air", async (t) => {
    const bot = arena.bot;
    await h.setBlock(at(-4, 0, 0), "soul_sand");
    await h.setBlock(at(4, 0, 0), "magma_block");
    // The columns grow from the block up, one cell a tick or so after a block update.
    await h.setBlock(at(-4, 1, 0), "bubble_column[drag=false]");
    await h.setBlock(at(4, 1, 0), "bubble_column[drag=true]");
    await eventually(() => h.nameAt(at(-4, DEPTH, 0)) === "bubble_column" && h.nameAt(at(4, DEPTH, 0)) === "bubble_column", "both columns to the top", 15000);
    // Up: at the soul sand's column, from the floor, after the air ran down a little.
    await tpTo(at(-4, 1, 0));
    const up = await track(20000, {}, () => !eyeWater((p) => bot.blockAt(p), bot.entity.position).inWater && bot.entity.position.y > B.y + DEPTH - 1);
    const upTime = up.samples[up.samples.length - 1]?.t ?? 0;
    // Down: at the magma's column, from just under the surface.
    await arena.cmd("effect give {bot} minecraft:fire_resistance 60 0 true");
    await tpTo(at(4, DEPTH - 2, 0));
    const down = await track(12000, {}, () => bot.entity.position.y < B.y + 1.5);
    const downTime = down.samples[down.samples.length - 1]?.t ?? 0;
    // In the down column at the floor: is air lost?
    const airIn: number[] = [];
    for (let i = 0; i < 40; i++) {
      airIn.push(bot.oxygenLevel ?? 20);
      await sleep(100);
    }
    t.diagnostic(`up over soul sand: ${r2(up.vy)} b/s steady, the floor to the surface in ${upTime} ms, air ${up.samples.map((s) => s.air).join("/")}; down over magma: ${r2(down.vy)} b/s, the top to the floor in ${downTime} ms; in the column at the floor 4 s: air ${airIn.join("/")}; health ${bot.health}`);
    assert.ok(up.samples.length > 0 && down.samples.length > 0);
  });

  test("A: the pathfinder in deep water: goTo a point 20 down and 12 across, as it is", async (t) => {
    const bot = arena.bot;
    await arena.cmd("effect give {bot} minecraft:water_breathing 120 0 true");
    await tpTo(at(-6, DEPTH - 1, -6));
    await sleep(800);
    const statuses: string[] = [];
    const onPath = (r: { status: string; path: unknown[] }): void => {
      if (statuses.length < 30) statuses.push(`${r.status}/${r.path.length}`);
    };
    bot.on("path_update", onPath);
    const target = at(5, DEPTH - 20, 5);
    const start = Date.now();
    let outcome = "";
    try {
      const r = await goTo(arena.body.context(), target, { range: 1.5, timeoutMs: 30000 });
      outcome = `reached: ${JSON.stringify(r)}`;
    } catch (error) {
      outcome = `failed: ${error instanceof Error ? error.message.slice(0, 200) : String(error)}`;
    } finally {
      bot.off("path_update", onPath);
    }
    const p = bot.entity.position;
    t.diagnostic(`goTo (${target.x}, ${target.y}, ${target.z}) from (${B.x - 6}, ${B.y + DEPTH - 1}, ${B.z - 6}): ${outcome} after ${Date.now() - start} ms; the bot at (${r2(p.x)}, ${r2(p.y)}, ${r2(p.z)}), ${r2(p.distanceTo(new Vec3(target.x, target.y, target.z)))} off; paths ${statuses.join(" ")}`);
    assert.ok(outcome.length > 0);
  });
});

const reflexLines = (cursor: number): Array<{ name: string; detail: string }> =>
  arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [{ name: e.name, detail: e.detail }] : []));

/** Watches the bot while `run` goes: the least air, the health lost, whether it died. */
async function watched<T>(run: () => Promise<T>): Promise<{ value: T; leastAir: number; healthLost: number; ms: number }> {
  const bot = arena.bot;
  const before = bot.health;
  let leastAir = 20;
  let watching = true;
  const watch = (async () => {
    while (watching) {
      leastAir = Math.min(leastAir, bot.oxygenLevel ?? 20);
      await sleep(100);
    }
  })();
  const start = Date.now();
  try {
    const value = await run();
    return { value, leastAir, healthLost: Math.round((before - bot.health) * 10) / 10, ms: Date.now() - start };
  } finally {
    watching = false;
    await watch;
  }
}

describe("B: the air reflex with doors", () => {
  test("B: on the floor 30 deep with a door and an axe, the reflex breathes from a door instead of swimming up, and carries the door on", async (t) => {
    const bot = arena.bot;
    await h.give("oak_door", 1);
    await h.give("iron_axe", 1);
    await tpTo(at(0, 1, 0));
    await eventually(() => bot.entity.onGround, "on the floor", 10000);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    const w = await watched(async () => {
      const deadline = Date.now() + 30000;
      while (Date.now() < deadline && !reflexLines(cursor).some((e) => e.name === "surface")) await sleep(100);
    });
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    const lines = reflexLines(cursor).filter((e) => e.name === "surface").map((e) => e.detail);
    const doors = bot.inventory.items().filter((i) => i.name === "oak_door").length;
    // The air after: full, and going down again from there (the server's air too).
    const after: number[] = [];
    for (let i = 0; i < 20; i++) {
      after.push(bot.oxygenLevel ?? 20);
      await sleep(100);
    }
    t.diagnostic(`least air ${w.leastAir}, health lost ${w.healthLost}, the bot at y ${r2(bot.entity.position.y)}, doors now ${doors}; the air in the 2 s after ${after.join("/")}, the server's ${await serverAir()}/300; ${lines.join(" | ")}`);
    assert.ok(lines.some((l) => /air from a door/.test(l)), lines.join(" | "));
    assert.ok(w.healthLost <= 0, `no harm: ${w.healthLost}`);
    assert.ok(bot.entity.position.y < B.y + 5, "it stayed down");
    assert.equal(doors, 1, "the door taken back");
  });

  test("B: on the floor 30 deep without doors, the reflex swims up as before 4o", async (t) => {
    const bot = arena.bot;
    await tpTo(at(0, 1, 0));
    await eventually(() => bot.entity.onGround, "on the floor", 10000);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    const w = await watched(async () => {
      const deadline = Date.now() + 40000;
      while (Date.now() < deadline && !reflexLines(cursor).some((e) => e.name === "surface")) await sleep(100);
    });
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    const lines = reflexLines(cursor).filter((e) => e.name === "surface").map((e) => e.detail);
    t.diagnostic(`least air ${w.leastAir}, health lost ${w.healthLost} (the swim of 29 up from 6 of 20 air), the bot at y ${r2(bot.entity.position.y)}; ${lines.join(" | ")}`);
    // As before 4o: swimUp's own lines, and the bot at the surface.
    assert.ok(lines.length > 0 && lines.every((l) => /swam up to air|still under water/.test(l) && !/door/.test(l)), lines.join(" | "));
    assert.ok(bot.entity.position.y > B.y + DEPTH - 2, `at the surface: y ${r2(bot.entity.position.y)}`);
    await arena.cmd("effect give {bot} minecraft:instant_health 1 3 true");
  });
});

describe("B: when no door goes in", () => {
  test("B: in a hole of its own on a slab (no door stands on it), the reflex seals the hole over its head and breathes", async (t) => {
    const bot = arena.bot;
    // A shaft 1 by 1 and 3 deep on the floor, its floor a bottom slab: the client takes it for a
    // block to stand a door on, the server does not (its top is not a full face).
    // The shaft's water flows in from the sea over it (a dug shaft's is so, not sources).
    await h.fill(at(-1, 1, -1), at(1, 3, 1), "stone");
    await h.setBlock(at(0, 0, 0), "smooth_stone_slab[type=bottom]");
    await h.fill(at(0, 1, 0), at(0, 3, 0), "air");
    await eventually(() => h.nameAt(at(0, 1, 0)) === "water", "the sea flowed into the shaft", 8000);
    await h.give("oak_door", 1);
    await h.give("cobblestone", 8);
    await tpTo(at(0, 1, 0));
    await eventually(() => bot.entity.onGround, "on the slab", 10000);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    const w = await watched(async () => {
      const deadline = Date.now() + 30000;
      while (Date.now() < deadline && !reflexLines(cursor).some((e) => e.name === "surface")) await sleep(100);
    });
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    const lines = reflexLines(cursor).filter((e) => e.name === "surface").map((e) => e.detail);
    t.diagnostic(`least air ${w.leastAir}, health lost ${w.healthLost}; ${lines.join(" | ")}`);
    assert.ok(lines.some((l) => /sealed the hole over the head/.test(l)), lines.join(" | "));
    assert.ok(w.healthLost <= 0, `no harm: ${w.healthLost}`);
  });
});

/** A gold block on a 3 by 3 stone pillar from the floor, its top 20 under the surface. */
async function pillarCourse(): Promise<Vec3Like> {
  await h.fill(at(2, 1, 2), at(4, 10, 4), "stone");
  await h.setBlock(at(3, 10, 3), "gold_block");
  return at(3, 10, 3);
}

/** A roof at 20 down over all of the basin but its south edge (z 5 to 7), the gold on the floor under its far corner. */
async function roofCourse(): Promise<Vec3Like> {
  await h.fill(at(-HALF, 10, -HALF), at(HALF, 10, 4), "stone");
  await h.setBlock(at(6, 1, -6), "gold_block");
  return at(6, 1, -6);
}

async function course(gold: Vec3Like, doors: number, t: { diagnostic: (s: string) => void }): Promise<{ ok: boolean; healthLost: number; leastAir: number; text: string }> {
  const bot = arena.bot;
  await h.give("iron_pickaxe", 1);
  if (doors > 0) {
    await h.give("oak_door", doors);
    await h.give("iron_axe", 1);
  }
  // At the surface in the north-west, floating.
  await tpTo(at(-6, DEPTH, 6));
  await sleep(1000);
  const cursor = arena.body.events.cursor();
  arena.body.reflexes.start();
  const code = `const gold = ${JSON.stringify(gold)};
if (!(mc.inventory().gold_block > 0)) {
  const down = await mc.goTo({ x: gold.x + 0.5, y: gold.y + 1, z: gold.z + 0.5 }, { range: 2 });
  log("down", down);
  const mined = await mc.mine(gold);
  log("mined", mined.mined ?? mined);
}
const up = await mc.goTo({ x: ${B.x - 6} + 0.5, y: ${B.y + DEPTH}, z: ${B.z + 6} + 0.5 }, { range: 1.5 });
log("up", up);
return { gold: mc.inventory().gold_block ?? 0 };`;
  // Run again after an interruption by a reflex, as the model does: up to four times.
  const w = await watched(async () => {
    let last: unknown = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      await arena.body.reflexes.settled();
      last = await arena.body.runProgram(code, { timeoutMs: 150000 });
      if ((last as { status: string }).status !== "interrupted") break;
      await sleep(500);
    }
    return last;
  });
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  const r = w.value as unknown as { status: string; value?: unknown; error?: string; logs?: unknown[] };
  const got = bot.inventory.items().some((i) => i.name === "gold_block");
  const lines = reflexLines(cursor).map((e) => `${e.name}: ${e.detail}`);
  const text = `${got ? "gold taken" : "no gold"}; status ${r.status}; health lost ${w.healthLost}; least air ${w.leastAir}; ${Math.round(w.ms / 1000)} s; the bot at y ${r2(bot.entity.position.y)}; result ${JSON.stringify(r.value ?? r.error).slice(0, 300)}; logs ${JSON.stringify(r.logs ?? []).slice(0, 900)}; reflexes ${lines.join(" | ").slice(0, 600)}`;
  t.diagnostic(text);
  await arena.cmd("effect give {bot} minecraft:instant_health 1 3 true");
  return { ok: got, healthLost: w.healthLost, leastAir: w.leastAir, text };
}

describe("C: the way under water", () => {
  test("C: a gold block on a pillar 20 down: swum to, mined and back up without doors, no harm", async (t) => {
    const r = await course(await pillarCourse(), 0, t);
    assert.ok(r.ok, r.text);
    assert.ok(r.healthLost <= 0, r.text);
  });

  test("C: the same with a door: no harm, the air from the door if it was needed", async (t) => {
    const r = await course(await pillarCourse(), 1, t);
    assert.ok(r.ok, r.text);
    assert.ok(r.healthLost <= 0, r.text);
  });

  test("C: under a roof 20 down, the gold on the floor at its far corner: without doors the goTo refuses, no harm", async (t) => {
    const r = await course(await roofCourse(), 0, t);
    assert.ok(!r.ok && /a door gives a breath/.test(r.text), r.text);
    assert.ok(r.healthLost <= 0, r.text);
  });

  test("C: under the roof with a door: there and back, the air from the door on the way", async (t) => {
    const r = await course(await roofCourse(), 1, t);
    assert.ok(r.ok, r.text);
    assert.ok(r.healthLost <= 0, r.text);
  });
});

/** A sea over a sea bed beside a shore: the stone from y 60 to 100 (the sea bed), the shore's stone to 130 at x 3 to 18. */
const T = { x: 8400, y: 100, z: 8200 };
const tat = (dx: number, dy: number, dz: number): Vec3Like => ({ x: T.x + dx, y: T.y + dy, z: T.z + dz });
async function seaBed(): Promise<Vec3Like> {
  await h.run(`forceload add ${T.x - 20} ${T.z - 9} ${T.x + 20} ${T.z + 9}`);
  await h.fill(tat(-20, -40, -9), tat(20, 33, 9), "barrier outline");
  await h.fill(tat(-19, -39, -8), tat(19, 0, 8), "stone");
  await h.fill(tat(-19, 1, -8), tat(2, 30, 8), "water");
  await h.fill(tat(3, 1, -8), tat(19, 30, 8), "stone");
  await h.fill(tat(-19, 31, -8), tat(19, 32, 8), "air");
  await h.run(`setblock ${T.x - 10} ${T.y - 3} ${T.z} minecraft:gold_block`);
  return tat(-10, -3, 0);
}

describe("C: a tunnel under the sea bed", () => {
  test("C: a gold block 3 under a sea bed 30 under water, from the shore: reached by a dry tunnel, mined, no harm", async (t) => {
    const bot = arena.bot;
    const gold = await seaBed();
    await h.give("iron_pickaxe", 1);
    await h.give("cobblestone", 32);
    await h.run(`tp {bot} ${T.x + 10.5} ${T.y + 31} ${T.z + 0.5}`);
    await eventually(() => Math.abs(bot.entity.position.x - (T.x + 10.5)) < 0.5 && bot.entity.onGround, "on the shore", 15000);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    let wet = 0;
    const w = await watched(async () => {
      const watchWet = setInterval(() => {
        if (holdsWater(bot.blockAt(bot.entity.position.offset(0, 1.62, 0).floored()))) wet++;
      }, 200);
      try {
        return await arena.body.runProgram(`const gold = ${JSON.stringify(gold)};
const there = await mc.goTo({ x: gold.x + 0.5, y: gold.y + 1, z: gold.z + 0.5 }, { range: 2, underWater: "tunnel" });
log("there", there);
const mined = await mc.mine(gold);
return { gold: mc.inventory().gold_block ?? 0, there };`, { timeoutMs: 400000 });
      } finally {
        clearInterval(watchWet);
      }
    });
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    const r = w.value as unknown as { status: string; value?: unknown; error?: string; logs?: unknown[] };
    const got = bot.inventory.items().some((i) => i.name === "gold_block");
    t.diagnostic(`${got ? "gold taken" : "no gold"}; status ${r.status}; ${Math.round(w.ms / 1000)} s; health lost ${w.healthLost}; least air ${w.leastAir}; samples with the eyes in water ${wet}; result ${JSON.stringify(r.value ?? r.error).slice(0, 400)}; reflexes ${reflexLines(cursor).map((e) => `${e.name}: ${e.detail}`).join(" | ").slice(0, 400)}`);
    assert.ok(got, JSON.stringify(r.value ?? r.error));
    assert.ok(w.healthLost <= 0 && wet === 0, `dry and unhurt: health lost ${w.healthLost}, wet samples ${wet}`);
  });
});

/** A lake 40 long, 3 deep, with a shore of stone at both ends (x ±21 to ±23, its top at 103). */
async function lake(): Promise<void> {
  await h.run(`forceload add ${T.x - 24} ${T.z - 5} ${T.x + 24} ${T.z + 5}`);
  await h.fill(tat(-24, -1, -5), tat(24, 8, 5), "barrier outline");
  await h.fill(tat(-23, 0, -4), tat(23, 0, 4), "stone");
  await h.fill(tat(-20, 1, -4), tat(20, 3, 4), "water");
  await h.fill(tat(-23, 1, -4), tat(-21, 3, 4), "stone");
  await h.fill(tat(21, 1, -4), tat(23, 3, 4), "stone");
  await h.fill(tat(-23, 4, -4), tat(23, 7, 4), "air");
}

describe("C: swimming at a player's speed", () => {
  test("C: to a block 20 under open water, 9 across: the goTo's time against a player's", async (t) => {
    const bot = arena.bot;
    const gold = await pillarCourse();
    await tpTo(at(-6, DEPTH, 6));
    await sleep(1000);
    const w = await watched(() => goTo(arena.body.context(), { x: gold.x + 0.5, y: gold.y + 1, z: gold.z + 0.5 }, { range: 2 }).catch((e: unknown) => e));
    const p = bot.entity.position;
    // A player: from the surface, sprint-swimming down at 45° (3.8 across, 4.5 down a second).
    t.diagnostic(`goTo down: ${w.value instanceof Error ? w.value.message : JSON.stringify(w.value)} in ${(w.ms / 1000).toFixed(1)} s (a player about ${Math.max(Math.hypot(9, 3) / 3.8, 19 / 4.5).toFixed(1)} s); least air ${w.leastAir}; the bot at y ${r2(p.y)}`);
    assert.ok(Math.abs(p.y - (gold.y + 1)) < 1.5, "down at the gold");
  });

  test("C: across a lake 40 long, from shore to shore: the time against a player's", async (t) => {
    const bot = arena.bot;
    await lake();
    await h.run(`tp {bot} ${T.x - 21.5} ${T.y + 4} ${T.z + 0.5}`);
    await eventually(() => Math.abs(bot.entity.position.x - (T.x - 21.5)) < 0.5 && bot.entity.onGround, "on the west shore", 15000);
    const w = await watched(() => goTo(arena.body.context(), { x: T.x + 21.5, y: T.y + 4, z: T.z + 0.5 }, { range: 1 }).catch((e: unknown) => e));
    const p = bot.entity.position;
    // A player: sprint-swimming the 40 of water at 3.9 b/s, the two blocks of shore walking.
    t.diagnostic(`goTo across: ${w.value instanceof Error ? w.value.message : JSON.stringify(w.value)} in ${(w.ms / 1000).toFixed(1)} s (a player sprint-swimming about ${(40 / 3.9 + 3 / 4.3).toFixed(1)} s, swimming without sprint ${(40 / 1.9 + 3 / 4.3).toFixed(1)} s); least air ${w.leastAir}; the bot at x ${r2(p.x - T.x)}`);
    assert.ok(Math.abs(p.x - (T.x + 21.5)) < 2, "across");
  });

  test("C: across the lake to a column ({x, z}) with { underWater: \"swim\" } and 64 cobblestone carried: swum, not one block laid", async (t) => {
    const bot = arena.bot;
    await lake();
    await h.give("cobblestone", 64);
    await h.run(`tp {bot} ${T.x - 21.5} ${T.y + 4} ${T.z + 0.5}`);
    await eventually(() => Math.abs(bot.entity.position.x - (T.x - 21.5)) < 0.5 && bot.entity.onGround, "on the west shore", 15000);
    const cobble = (): number => bot.inventory.items().filter((i) => i.name === "cobblestone").reduce((n, i) => n + i.count, 0);
    const before = cobble();
    const w = await watched(() => goTo(arena.body.context(), { x: T.x + 21.5, z: T.z + 0.5 }, { range: 1, underWater: "swim" }).catch((e: unknown) => e));
    const p = bot.entity.position;
    t.diagnostic(`goTo across by the column: ${w.value instanceof Error ? w.value.message : JSON.stringify(w.value)} in ${(w.ms / 1000).toFixed(1)} s; cobblestone ${before} to ${cobble()}; least air ${w.leastAir}`);
    assert.ok(Math.abs(p.x - (T.x + 21.5)) < 2.5, "across");
    assert.equal((w.value as { way?: string }).way, "swim");
    assert.equal(cobble(), before, "no block laid");
  });

  test("C: a cod 12 down and 8 across in open water: attacked and killed, the time against a player's", async (t) => {
    const bot = arena.bot;
    await h.give("iron_sword", 1);
    await arena.cmd(`execute in minecraft:overworld run summon minecraft:cod ${B.x + 4.5} ${B.y + DEPTH - 12} ${B.z + 4.5} {NoAI:1b,Health:1f}`);
    await tpTo(at(-4, DEPTH, -4));
    await eventually(() => Object.values(bot.entities).some((e) => e.name === "cod"), "the cod in sight", 8000);
    const cod = Object.values(bot.entities).find((e) => e.name === "cod");
    assert.ok(cod, "the cod in sight");
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    const w = await watched(() => arena.body.runProgram(`return await mc.attack(${cod!.id}, { timeoutMs: 30000 });`, { timeoutMs: 40000 }));
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    const r = w.value as unknown as { status: string; value?: unknown; error?: string };
    const dead = !Object.values(bot.entities).some((e) => e.id === cod!.id);
    t.diagnostic(`attack: ${r.status} ${JSON.stringify(r.value ?? r.error).slice(0, 300)} in ${(w.ms / 1000).toFixed(1)} s (a player: 12 down and 11 across, swimming, about ${Math.max(11 / 3.8, 12 / 4.5).toFixed(1)} s); the cod gone: ${dead}; least air ${w.leastAir}; reflexes ${reflexLines(cursor).map((e) => e.name).join(", ")}`);
    assert.ok(dead, "the cod killed");
  });
});

describe("C: a goTo that cannot move", () => {
  test("C: in a hole 3 deep in sand, a goTo out either gets out or throws; never ok in place", async (t) => {
    const bot = arena.bot;
    // Sand 3 deep on the floor, the bot at the bottom of a hole 3 deep in it (the far ocean r3 run's place).
    await h.fill(arena.at(-4, 0, -4), arena.at(4, 2, 4), "sand");
    await h.fill(arena.at(0, 0, 0), arena.at(0, 2, 0), "air");
    await h.give("cobblestone", 16);
    await h.run(`tp {bot} ${arena.origin.x + 0.5} ${arena.origin.y} ${arena.origin.z + 0.5}`);
    await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.y - arena.origin.y) < 0.2, "at the hole's bottom", 8000);
    const before = bot.entity.position.clone();
    let outcome = "";
    try {
      const r = await goTo(arena.body.context(), { x: arena.origin.x + 8.5, y: arena.origin.y + 3, z: arena.origin.z + 0.5 }, { range: 1, timeoutMs: 30000 });
      outcome = `ok ${JSON.stringify(r)}`;
    } catch (error) {
      outcome = `threw: ${error instanceof Error ? error.message : String(error)}`;
    }
    const moved = bot.entity.position.distanceTo(before);
    t.diagnostic(`${outcome}; moved ${r2(moved)}`);
    assert.ok(!(outcome.startsWith("ok") && moved < 1), `an ok without moving: ${outcome}`);
  });
});
