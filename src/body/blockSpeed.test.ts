import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { CLIMBABLE_ADDED, SPEED_FACTORS, floorSpeedFactor, blockSpeedKnobs, climbableTrapdoor, installBlockSpeed, movementEfficiency, speedFactorOf, supportingBlock } from "./blockSpeed";
import { emulateWalk, labBot, labWorld, type PhysicsBot } from "./testing/jumpLab";

// 16s (docs/phases/16s.md): soul sand's and honey's speed factor and the climbable trapdoor as 1.21.11 has them.

const near = (a: number, b: number, eps = 0.01): boolean => Math.abs(a - b) <= eps;

/** A floor of `block` at y 63 (x -3..3, z -45..44: the lab's chunks), stone under it. */
function floorWorld(block: string): ReturnType<typeof labWorld> {
  const w = labWorld();
  w.fill(new Vec3(-3, 62, -45), new Vec3(3, 62, 44), "stone");
  w.fill(new Vec3(-3, 63, -45), new Vec3(3, 63, 44), block);
  return w;
}

/** The feet on the floor's top (soul sand 0.875, honey 0.9375, a full block 1). */
const TOP: Record<string, number> = { soul_sand: 63.875, honey_block: 63.9375 };

test("16s: the factors of 1.21.11: soul sand and honey 0.4, soul soil and the rest 1", () => {
  assert.deepEqual(SPEED_FACTORS, { soul_sand: 0.4, honey_block: 0.4 });
  assert.equal(speedFactorOf({ name: "soul_soil" }), 1);
  assert.equal(speedFactorOf({ name: "stone" }), 1);
  assert.equal(speedFactorOf(null), 1);
});

test("16s: the block at the feet, else the one under them in the supporting block's column", () => {
  const f04 = Math.fround(0.4);
  for (const block of ["soul_sand", "honey_block"]) {
    const { world } = floorWorld(block);
    assert.equal(floorSpeedFactor(world, { pos: { x: 0.5, y: TOP[block], z: 0.5 }, onGround: true }), f04, `on ${block}: the block at the feet`);
  }
  for (const block of ["soul_soil", "stone", "netherrack"]) {
    const { world } = floorWorld(block);
    assert.equal(floorSpeedFactor(world, { pos: { x: 0.5, y: 64, z: 0.5 }, onGround: true }), 1, block);
  }
  // A carpet or a slab on soul sand: the block at the feet is 1, the one half a block under is the soul sand.
  const { world, set } = floorWorld("soul_sand");
  set(new Vec3(0, 64, 0), "white_carpet");
  assert.equal(floorSpeedFactor(world, { pos: { x: 0.5, y: 64.0625, z: 0.5 }, onGround: true }), f04, "carpet on soul sand");
  set(new Vec3(1, 63, 0), "stone_slab[type=bottom,waterlogged=false]");
  set(new Vec3(1, 62, 0), "soul_sand");
  assert.equal(floorSpeedFactor(world, { pos: { x: 1.5, y: 63.5, z: 0.5 }, onGround: true }), f04, "a slab on soul sand");
});

test("16s: at a soul sand rim the supporting block decides: on the stone beside it 1, over the edge held by soul sand 0.4", () => {
  const { world, fill } = floorWorld("soul_sand");
  fill(new Vec3(-3, 63, 1), new Vec3(3, 63, 44), "stone");
  // On the stone (feet 64), the body's middle over the soul sand's column (z 0.9): the stone supports it (the soul sand's
  // top is 0.125 lower), the block under the feet in the stone's column is stone.
  assert.equal(floorSpeedFactor(world, { pos: { x: 0.5, y: 64, z: 0.9 }, onGround: true }), 1);
  assert.deepEqual(supportingBlock(world, { x: 0.5, y: 64, z: 0.9 }), new Vec3(0, 63, 1));
  // The same middle over the soul sand in the air (not on the ground): its own column, the soul sand.
  assert.equal(floorSpeedFactor(world, { pos: { x: 0.5, y: 64, z: 0.9 }, onGround: false }), Math.fround(0.4));
  // On soul sand at a drop: the middle over the air (z -45.1 beyond the floor's end), held by the soul sand.
  assert.equal(floorSpeedFactor(world, { pos: { x: 0.5, y: 63.875, z: -45.1 }, onGround: true }), Math.fround(0.4));
});

test("16s: water at the feet gives its own 1; in the air within half a block over soul sand 0.4, higher 1", () => {
  const { world, set } = floorWorld("soul_sand");
  set(new Vec3(0, 64, 0), "water[level=0]");
  assert.equal(floorSpeedFactor(world, { pos: { x: 0.5, y: 64.2, z: 0.5 }, onGround: false }), 1, "in water over soul sand");
  assert.equal(floorSpeedFactor(world, { pos: { x: 1.5, y: 63.875 + 0.3, z: 0.5 }, onGround: false }), Math.fround(0.4), "a jump's first ticks");
  assert.equal(floorSpeedFactor(world, { pos: { x: 1.5, y: 63.875 + 0.7, z: 0.5 }, onGround: false }), 1, "higher in the jump");
});

test("16s: movement_efficiency (Soul Speed) lifts it to 1; gliding 1", () => {
  const { world } = floorWorld("soul_sand");
  const pos = { x: 0.5, y: 63.875, z: 0.5 };
  assert.equal(floorSpeedFactor(world, { pos, onGround: true, efficiency: 1 }), 1);
  assert.equal(floorSpeedFactor(world, { pos, onGround: true, efficiency: 0.5 }), Math.fround(0.7));
  assert.equal(floorSpeedFactor(world, { pos, onGround: true, gliding: true }), 1);
  // As the server sends it: the base 0, Soul Speed's modifier +1 (add_value).
  assert.equal(movementEfficiency({ movement_efficiency: { value: 0, modifiers: [{ amount: 1, operation: 0 }] } }), 1);
  assert.equal(movementEfficiency({ movement_efficiency: { value: 0, modifiers: [] } }), 0);
  assert.equal(movementEfficiency({ "generic.movement_speed": { value: 0.1 } }), 0);
  assert.equal(movementEfficiency(undefined), 0);
});

// ---- On prismarine's own physics (the lab's bot: mineflayer's tick) ------------------------------------------------------

function botOn(block: string): PhysicsBot {
  const { world } = floorWorld(block);
  const bot = labBot(world, new Vec3(0.5, TOP[block] ?? 64, -40.5), Math.PI);
  installBlockSpeed(bot);
  return bot;
}

/** The speed along +z in blocks a second over `ticks` ticks after `settle`, the keys held. */
function speedOf(bot: PhysicsBot, keys: Array<"sprint" | "jump">, ticks = 100, settle = 60): number {
  bot.setControlState("forward", true);
  for (const k of keys) bot.setControlState(k, true);
  for (let i = 0; i < settle; i++) bot.tick();
  const z0 = bot.entity.position.z;
  for (let i = 0; i < ticks; i++) bot.tick();
  bot.clearControlStates();
  return ((bot.entity.position.z - z0) / ticks) * 20;
}

test("16s: the speeds with the knob on: soul sand and honey 2.508 walking, 3.260 sprinting (the factor after each move); soul soil and stone 4.317 and 5.612", () => {
  const was = blockSpeedKnobs.on;
  try {
    blockSpeedKnobs.on = true;
    // Walking: 0.098 a tick added, the speed kept times 0.546 (the ground's friction) and the factor: 0.098 / (1 - 0.546 f).
    const walk = (f: number): number => (20 * 0.098) / (1 - 0.546 * f);
    const sprint = (f: number): number => (20 * 0.1274) / (1 - 0.546 * f);
    for (const block of ["soul_sand", "honey_block"]) {
      const w = speedOf(botOn(block), []);
      const s = speedOf(botOn(block), ["sprint"]);
      assert.ok(near(w, walk(0.4)) && near(w, 2.508), `${block} walking ${w}`);
      assert.ok(near(s, sprint(0.4)) && near(s, 3.26), `${block} sprinting ${s}`);
      assert.ok(speedOf(botOn(block), ["sprint", "jump"]) < 3.3, `${block} sprint-jumping`);
    }
    for (const block of ["soul_soil", "stone"]) {
      assert.ok(near(speedOf(botOn(block), []), 4.317), `${block} walking`);
      assert.ok(near(speedOf(botOn(block), ["sprint"]), 5.612), `${block} sprinting`);
    }
    // The knob off: the line, full pace on soul sand.
    blockSpeedKnobs.on = false;
    assert.ok(near(speedOf(botOn("soul_sand"), []), 4.317));
    assert.ok(near(speedOf(botOn("soul_sand"), ["sprint"]), 5.612));
  } finally {
    blockSpeedKnobs.on = was;
  }
});

test("16s: a preview on bot.physics (as the lava guard's and nav's) moves as the tick does on soul sand; riding: nothing", () => {
  const was = blockSpeedKnobs.on;
  try {
    blockSpeedKnobs.on = true;
    const bot = botOn("soul_sand");
    speedOf(bot, ["sprint"], 1, 40);
    bot.setControlState("forward", true);
    bot.setControlState("sprint", true);
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { PlayerState } = require(require.resolve("prismarine-physics", { paths: [require.resolve("mineflayer")] }));
    const sim = bot.physics as unknown as { simulatePlayer: (s: { pos: Vec3 }, w: unknown) => void };
    const preview = new PlayerState(bot, { ...bot.controlState });
    sim.simulatePlayer(preview, { getBlock: (p: Vec3) => bot.world.getBlock(p) });
    bot.tick();
    assert.ok(preview.pos.distanceTo(bot.entity.position) < 1e-12, `the preview ${preview.pos} and the tick ${bot.entity.position}`);
    // A passenger: the vehicle moves (nothing applied).
    const riding = botOn("soul_sand");
    (riding as unknown as { vehicle: unknown }).vehicle = { id: 9 };
    assert.ok(near(speedOf(riding, []), 4.317));
  } finally {
    blockSpeedKnobs.on = was;
  }
});

test("16s: the plugin's planned simple jumps off soul sand still land with the factor (across one, and one up)", () => {
  const was = blockSpeedKnobs.on;
  try {
    for (const on of [false, true]) {
      blockSpeedKnobs.on = on;
      for (const up of [0, 1]) {
        const { world, fill } = labWorld();
        fill(new Vec3(-2, 60, -10), new Vec3(2, 63, 10), "soul_sand");
        fill(new Vec3(-2, 55, 1), new Vec3(2, 63, 1), "air");
        if (up) fill(new Vec3(-2, 64, 2), new Vec3(2, 64, 10), "stone");
        const bot = labBot(world, new Vec3(0.5, 63.875, -5.5), Math.PI);
        installBlockSpeed(bot);
        const y = 64 + up;
        const nodes = [-4.5, -3.5, -2.5, -1.5, -0.5, 0.5].map((z) => new Vec3(0.5, 64, z));
        nodes.push(Object.assign(new Vec3(0.5, y, 2.5), { parkour: true }), new Vec3(0.5, y, 3.5), new Vec3(0.5, y, 4.5));
        const t = emulateWalk(bot, nodes, 120);
        assert.equal(t.left, 0, `knob ${on}, up ${up}: walked (${t.track.slice(-3).join(" | ")})`);
        assert.ok(t.lowest > 63, `knob ${on}, up ${up}: no fall into the gap (lowest ${t.lowest})`);
      }
    }
  } finally {
    blockSpeedKnobs.on = was;
  }
});

test("16s: an open trapdoor over a ladder facing its way is climbed (1.21.11); closed, or facing elsewhere, not; the knob off: the line", () => {
  const was = blockSpeedKnobs.trapdoor;
  try {
    const highest = (trapdoor: string, on: boolean): number => {
      blockSpeedKnobs.trapdoor = on;
      const { world, set, fill } = labWorld();
      fill(new Vec3(-2, 63, -3), new Vec3(2, 63, 3), "stone");
      fill(new Vec3(-2, 64, 1), new Vec3(2, 72, 1), "stone");
      set(new Vec3(0, 64, 0), "ladder[facing=north,waterlogged=false]");
      set(new Vec3(0, 65, 0), trapdoor);
      const bot = labBot(world, new Vec3(0.5, 64, 0.5), Math.PI);
      installBlockSpeed(bot);
      bot.setControlState("forward", true);
      let top = 0;
      for (let i = 0; i < 60; i++) {
        bot.tick();
        top = Math.max(top, bot.entity.position.y);
      }
      return top;
    };
    const open = "oak_trapdoor[facing=north,half=bottom,open=true,powered=false,waterlogged=false]";
    assert.ok(highest(open, true) > 66, "climbed through the trapdoor's cell");
    assert.ok(highest(open, false) < 65.3, "the line: the climb ends at the trapdoor");
    assert.ok(highest("iron_trapdoor[facing=north,half=bottom,open=true,powered=false,waterlogged=false]", true) > 66, "an iron one too");
    assert.ok(highest("oak_trapdoor[facing=south,half=bottom,open=true,powered=false,waterlogged=false]", true) < 65.3, "facing the other way");
    const ladder = { name: "ladder", getProperties: () => ({ facing: "north" }) };
    assert.equal(climbableTrapdoor({ name: "oak_trapdoor", getProperties: () => ({ open: false, facing: "north" }) }, ladder), false, "closed");
    assert.equal(climbableTrapdoor({ name: "oak_trapdoor", getProperties: () => ({ open: true, facing: "north" }) }, ladder), true);
    assert.equal(climbableTrapdoor({ name: "oak_trapdoor", getProperties: () => ({ open: true, facing: "north" }) }, { name: "vine" }), false, "over a vine");
  } finally {
    blockSpeedKnobs.trapdoor = was;
  }
});

// ---- 16w (docs/phases/16w.md): the rest of 1.21.11's #climbable ---------------------------------------------------------

test("16w: the climbables added are 1.21.11's #climbable beyond prismarine's ladder, vine and scaffolding, all in the registry", () => {
  assert.deepEqual([...CLIMBABLE_ADDED].sort(), ["cave_vines", "cave_vines_plant", "twisting_vines", "twisting_vines_plant", "weeping_vines", "weeping_vines_plant"]);
  const bot = labBot(labWorld().world, new Vec3(0.5, 64, 0.5), 0);
  for (const name of CLIMBABLE_ADDED) assert.ok(bot.registry.blocksByName[name], name);
});

/** A vine column at x 0, z 0 from y 64 to `top` (a stone wall at z 1 when `wall`), stone floor at 63, a ceiling over it. */
function vineBot(name: string, opts: { wall?: boolean; top?: number; at?: Vec3 } = {}): PhysicsBot {
  const top = opts.top ?? 72;
  const { world, set, fill } = labWorld();
  fill(new Vec3(-2, 63, -3), new Vec3(2, 63, 3), "stone");
  fill(new Vec3(-2, top + 1, -3), new Vec3(2, top + 1, 3), "stone");
  if (opts.wall) fill(new Vec3(-2, 64, 1), new Vec3(2, top, 1), "stone");
  for (let y = 64; y <= top; y++) set(new Vec3(0, y, 0), name);
  const bot = labBot(world, opts.at ?? new Vec3(0.5, 64, 0.5), Math.PI);
  installBlockSpeed(bot);
  return bot;
}

test("16w: each added vine is climbed against a wall as a ladder, held sneaking, slid down at 0.15 a tick; the knob off: the line", () => {
  const was = blockSpeedKnobs.vines;
  try {
    for (const name of CLIMBABLE_ADDED) {
      for (const on of [true, false]) {
        blockSpeedKnobs.vines = on;
        // The climb: forward into the wall from the floor.
        const bot = vineBot(name, { wall: true });
        bot.setControlState("forward", true);
        let top = 0;
        for (let i = 0; i < 40; i++) {
          bot.tick();
          top = Math.max(top, bot.entity.position.y);
        }
        bot.clearControlStates();
        if (on) assert.ok(top > 67, `${name}: climbed (${top})`);
        else assert.ok(top < 64.01, `${name}, the line: no climb (${top})`);
        // In the column mid-air: sneaking holds, else a slide at 0.15 a tick; the line falls.
        const hold = vineBot(name, { at: new Vec3(0.5, 68, 0.5) });
        hold.entity.onGround = false;
        hold.entity.velocity = new Vec3(0, 0, 0);
        hold.setControlState("sneak", true);
        for (let i = 0; i < 20; i++) hold.tick();
        if (on) assert.ok(hold.entity.position.y > 67.9, `${name}: held sneaking (${hold.entity.position.y})`);
        else assert.ok(hold.entity.position.y < 64.01, `${name}, the line: fell (${hold.entity.position.y})`);
        hold.clearControlStates();
        const slide = vineBot(name, { at: new Vec3(0.5, 70, 0.5) });
        slide.entity.onGround = false;
        let fastest = 0;
        for (let i = 0; i < 12; i++) {
          const y0 = slide.entity.position.y;
          slide.tick();
          fastest = Math.max(fastest, y0 - slide.entity.position.y);
        }
        if (on) assert.ok(fastest <= 0.1500001, `${name}: slid at most 0.15 a tick (${fastest})`);
        else assert.ok(fastest > 0.5, `${name}, the line: fell freely (${fastest})`);
      }
    }
  } finally {
    blockSpeedKnobs.vines = was;
  }
});

test("16w: a fall into hanging weeping vines is held to 0.15 a tick from the first cell; through twisting vines across at 3 b/s", () => {
  const was = blockSpeedKnobs.vines;
  try {
    for (const on of [true, false]) {
      blockSpeedKnobs.vines = on;
      // Weeping vines from the ceiling at 80 down to 70, open to the floor at 63: a fall from 79.5 (in the column's top).
      const { world, set, fill } = labWorld();
      fill(new Vec3(-2, 63, -3), new Vec3(2, 63, 3), "stone");
      fill(new Vec3(-2, 81, -3), new Vec3(2, 81, 3), "stone");
      for (let y = 70; y <= 80; y++) set(new Vec3(0, y, 0), y === 70 ? "weeping_vines" : "weeping_vines_plant");
      const bot = labBot(world, new Vec3(0.5, 79.5, 0.5), Math.PI);
      installBlockSpeed(bot);
      bot.entity.onGround = false;
      bot.entity.velocity = new Vec3(0, -1, 0);
      let inVines = 0;
      for (let i = 0; i < 80 && !bot.entity.onGround; i++) {
        const y0 = bot.entity.position.y;
        bot.tick();
        if (bot.entity.position.y >= 70) inVines = Math.max(inVines, y0 - bot.entity.position.y);
      }
      if (on) assert.ok(inVines <= 0.1500001, `held in the vines (${inVines} a tick)`);
      else assert.ok(inVines > 0.9, `the line: through the vines at the fall's speed (${inVines} a tick)`);
    }
    // Across a field of twisting vines (one high) at walking and sprinting pace: 3 b/s in them (0.15 a tick), the line's 4.3 and 5.6.
    for (const on of [true, false]) {
      blockSpeedKnobs.vines = on;
      for (const sprint of [false, true]) {
        const { world, fill } = labWorld();
        fill(new Vec3(-3, 63, -45), new Vec3(3, 63, 44), "warped_nylium");
        fill(new Vec3(-3, 64, -45), new Vec3(3, 64, 44), "twisting_vines");
        const bot = labBot(world, new Vec3(0.5, 64, -40.5), Math.PI);
        installBlockSpeed(bot);
        bot.setControlState("forward", true);
        if (sprint) bot.setControlState("sprint", true);
        for (let i = 0; i < 40; i++) bot.tick();
        const z0 = bot.entity.position.z;
        for (let i = 0; i < 40; i++) bot.tick();
        const v = ((bot.entity.position.z - z0) / 40) * 20;
        const want = on ? 3 : sprint ? 5.612 : 4.317;
        assert.ok(near(v, want, 0.02), `${on ? "fix" : "line"} ${sprint ? "sprinting" : "walking"} through twisting vines: ${v} (want ${want})`);
      }
    }
  } finally {
    blockSpeedKnobs.vines = was;
  }
});

test("16w: a preview on bot.physics moves as the tick does in a vine column (the lava guard's ways)", () => {
  const bot = vineBot("weeping_vines_plant", { wall: true });
  bot.setControlState("forward", true);
  for (let i = 0; i < 8; i++) bot.tick();
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { PlayerState } = require(require.resolve("prismarine-physics", { paths: [require.resolve("mineflayer")] }));
  const sim = bot.physics as unknown as { simulatePlayer: (s: { pos: Vec3 }, w: unknown) => void };
  const preview = new PlayerState(bot, { ...bot.controlState });
  sim.simulatePlayer(preview, { getBlock: (p: Vec3) => bot.world.getBlock(p) });
  bot.tick();
  assert.ok(bot.entity.position.y > 64.5, "climbing");
  assert.ok(preview.pos.distanceTo(bot.entity.position) < 1e-12, `the preview ${preview.pos} and the tick ${bot.entity.position}`);
});
