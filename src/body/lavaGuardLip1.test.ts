// Round lip1 (docs/phases/lip1.md): the lava guard in a run of water at a lava's lip, offline with the bot's own physics
// (testing/jumpLab.ts). Toby's place of 2026-12-11 in kind: a floor (its top at y 1) from x 0 east, a lava lake west of it (its
// top a ninth under the floor's), a water source on the floor at (6, 1, 0) and its sheet, thinnest (level 7) at the lip at x 0;
// a cave's roof two over the floor, or the open sky. The physics reads the thin water as water to swim in: the plugin's walk
// (the jump held while "in water") and the guard's own retreat lifted the body off the floor, and it floated out over the lava.
// The line (lipKnobs all off) against the fix (all on), the same site and keys.
import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { boxInLava, boxPush } from "./lavaFlow";
import { installLavaGuard, kindsOf, lipKnobs, stateLookup, wadesAt } from "./lavaGuard";
import { stepUpAim } from "./runLip";
import { labBot, labWorld, type LabWorld, type PhysicsBot } from "./testing/jumpLab";

const V = (x: number, y: number, z: number): Vec3 => new Vec3(x, y, z);

/** The site; `roof`: the y of a roof of stone over it, or null. */
function lipSite(roof: number | null): LabWorld {
  const { world, fill, set } = labWorld();
  fill(V(-8, -2, -8), V(14, -2, 8), "stone");
  fill(V(-8, -1, -8), V(-1, 0, 8), "lava");
  fill(V(0, -1, -8), V(14, 0, 8), "obsidian");
  if (roof !== null) fill(V(-8, roof, -8), V(14, roof, 8), "stone");
  for (let x = 0; x <= 13; x++) {
    for (let z = -7; z <= 7; z++) {
      const d = Math.abs(x - 6) + Math.abs(z);
      if (d <= 7) set(V(x, 1, z), d === 0 ? "water" : `water[level=${d}]`);
    }
  }
  return world;
}

function arm(t: TestContext, on: boolean): void {
  const before = { ...lipKnobs };
  lipKnobs.wade = on;
  lipKnobs.sneak = on;
  lipKnobs.held = on;
  t.after(() => Object.assign(lipKnobs, before));
}

type Drive = (bot: PhysicsBot) => void;
const still: Drive = () => undefined;
const yawTo = (from: Vec3, to: Vec3): number => Math.atan2(-(to.x - from.x), -(to.z - from.z));
/** The plugin's walk on a straight line to `to`: the look there, forward, and the jump while the physics has the body in water. */
const plugin =
  (to: Vec3): Drive =>
  (bot) => {
    const p = bot.entity.position;
    if (Math.abs(to.x - p.x) <= 0.35 && Math.abs(to.z - p.z) <= 0.35) return bot.clearControlStates();
    bot.entity.yaw = yawTo(p, to);
    bot.setControlState("forward", true);
    bot.setControlState("jump", (bot.entity as unknown as { isInWater: boolean }).isInWater);
  };

interface Outcome {
  /** The tick the box first touched lava, or -1. */
  lava: number;
  end: Vec3;
  /** The ticks of the last 100 off the ground, and with the body's middle past the floor's edge (over the lake). */
  offGround: number;
  overLake: number;
  said: string[];
}

function run(roof: number | null, start: Vec3, ticks: number, drive: Drive, guarded = true): Outcome {
  const world = lipSite(roof);
  const bot = labBot(world, start, 0);
  const guard = guarded ? installLavaGuard(bot, { hookEmit: false }) : null;
  const said: string[] = [];
  bot.on("lava_guard" as never, ((s: string) => said.push(s)) as never);
  const lookup = (p: Vec3) => world.getBlock(p);
  let lava = -1;
  let offGround = 0;
  let overLake = 0;
  for (let i = 0; i < ticks && lava < 0; i++) {
    bot.tick();
    const p = bot.entity.position;
    if (boxInLava(lookup as never, p)) lava = i;
    if (i >= ticks - 100) {
      if (!bot.entity.onGround) offGround++;
      if (p.x < 0) overLake++;
    }
    drive(bot);
    guard?.settle();
  }
  return { lava, end: bot.entity.position.clone(), offGround, overLake, said };
}

const show = (o: Outcome): string => `end (${o.end.x.toFixed(2)}, ${o.end.y.toFixed(2)}, ${o.end.z.toFixed(2)}), lava ${o.lava}, off the ground ${o.offGround} of the last 100 ticks, over the lake ${o.overLake}; ${o.said.slice(0, 3).join(" / ")}`;

test("lip1 wadesAt: water one deep on a floor, by the cells the physics reads its water from", () => {
  const world = lipSite(null);
  const bot = labBot(world, V(2.5, 1, 0.5), 0);
  const at = stateLookup(bot);
  const k = kindsOf(bot.registry);
  // In the sheet: at its thin end, in the source's cell, and at the lip with the box half out over the lake.
  assert.equal(wadesAt(at, k, { x: 0.5, y: 1, z: 0.5 }), true);
  assert.equal(wadesAt(at, k, { x: 6.5, y: 1, z: 0.5 }), true);
  assert.equal(wadesAt(at, k, { x: -0.29, y: 1, z: 0.5 }), true);
  // Afloat in it under a roof (the line's hover, 0.2 over the floor), still over the floor's water.
  assert.equal(wadesAt(at, k, { x: 2.5, y: 1.2, z: 0.5 }), true);
  // Not: out of the water (the box wholly over the lake; dry floor), nor over the water's cells (a jump's height).
  assert.equal(wadesAt(at, k, { x: -0.31, y: 1, z: 0.5 }), false);
  assert.equal(wadesAt(at, k, { x: 2.5, y: 1, z: 7.5 }), false);
  assert.equal(wadesAt(at, k, { x: 2.5, y: 1.7, z: 0.5 }), false);
  // Not water two deep (a body swims there), nor water with no floor under it.
  const deep = labWorld();
  deep.fill(V(0, 0, 0), V(4, 0, 4), "stone");
  deep.fill(V(0, 1, 0), V(4, 2, 4), "water");
  deep.set(V(6, 1, 2), "water[level=7]");
  const b2 = labBot(deep.world, V(2.5, 1, 2.5), 0);
  assert.equal(wadesAt(stateLookup(b2), kindsOf(b2.registry), { x: 2.5, y: 1, z: 2.5 }), false);
  assert.equal(wadesAt(stateLookup(b2), kindsOf(b2.registry), { x: 6.5, y: 1, z: 2.5 }), false);
});

for (const roof of [3, null]) {
  const where = roof === null ? "under the open sky" : "under a roof two over the floor";

  test(`lip1 carried by the run, no key (${where}): the line floats it out over the lake, the fix holds it on the floor at the lip with a sneak`, (t) => {
    const from = V(2.5, 1, 0.5);
    const bare = run(roof, from, 300, still, false);
    assert.ok(bare.lava >= 0, `with no guard the run carries it in: ${show(bare)}`);
    arm(t, false);
    const line = run(roof, from, 300, still);
    assert.equal(line.lava, -1, show(line));
    // The line: afloat past the floor's edge, its middle over the lake, held by the guard's "swim" back alone.
    assert.ok(line.offGround >= 80 && line.overLake >= 80, `the line: ${show(line)}`);
    arm(t, true);
    const fix = run(roof, from, 300, still);
    assert.equal(fix.lava, -1, show(fix));
    assert.equal(fix.offGround, 0, `the fix: ${show(fix)}`);
    assert.ok(Math.abs(fix.end.y - 1) < 1e-6, show(fix));
    assert.ok(fix.said.some((s) => /every key let go, sneak held/.test(s)), show(fix));
    assert.ok(!fix.said.some((s) => /nothing keeps it off/.test(s)), show(fix));
  });

  test(`lip1 the plugin's walk on across the lake (${where}): the line floats at the lip, the fix stands on the floor`, (t) => {
    const from = V(2.5, 1, 0.5);
    const to = V(-4.5, 1, 0.5);
    arm(t, false);
    const line = run(roof, from, 400, plugin(to));
    assert.equal(line.lava, -1, show(line));
    assert.ok(line.offGround >= 80, `the line: ${show(line)}`);
    arm(t, true);
    const fix = run(roof, from, 400, plugin(to));
    assert.equal(fix.lava, -1, show(fix));
    assert.equal(fix.offGround, 0, `the fix: ${show(fix)}`);
    assert.ok(fix.said.some((s) => /wading .*the jump not pressed/.test(s)), show(fix));
    assert.ok(!fix.said.some((s) => /nothing keeps it off/.test(s)), show(fix));
  });

  test(`lip1 the ways out of the run still go (${where}): up the run against it, and sideways out of the sheet`, (t) => {
    arm(t, true);
    const lip = V(0.6, 1, 0.5);
    // Against the run: four cells up it in 20 s.
    const up = run(roof, lip, 400, plugin(V(5.5, 1, 0.5)));
    assert.equal(up.lava, -1, show(up));
    assert.ok(up.end.x >= 4.5, `up the run: ${show(up)}`);
    // Sideways along the lip's side and out onto dry floor.
    const side = run(roof, lip, 600, plugin(V(2.5, 1, 7.5)));
    assert.equal(side.lava, -1, show(side));
    assert.ok(Math.abs(side.end.x - 2.5) <= 0.4 && Math.abs(side.end.z - 7.5) <= 0.4, `sideways: ${show(side)}`);
    // And along the lip to a cell of it.
    const along = run(roof, V(2.5, 1, 0.5), 400, plugin(V(0.5, 1, 3.5)));
    assert.equal(along.lava, -1, show(along));
    assert.ok(Math.abs(along.end.x - 0.5) <= 0.4 && Math.abs(along.end.z - 3.5) <= 0.4, `along the lip: ${show(along)}`);
  });
}

test("lip1 away from lava the guard changes nothing: a jump in water one deep with no lava in reach is pressed as before", (t) => {
  arm(t, true);
  const { world, fill, set } = labWorld();
  fill(V(-8, 0, -8), V(8, 0, 8), "stone");
  for (let x = -6; x <= 6; x++) set(V(x, 1, 0), "water[level=3]");
  const bot = labBot(world, V(0.5, 1, 0.5), 0);
  const guard = installLavaGuard(bot, { hookEmit: false });
  const said: string[] = [];
  bot.on("lava_guard" as never, ((s: string) => said.push(s)) as never);
  let top = 1;
  for (let i = 0; i < 40; i++) {
    bot.tick();
    bot.setControlState("jump", true);
    guard.settle();
    top = Math.max(top, bot.entity.position.y);
  }
  assert.ok(top > 1.1, `rose to ${top.toFixed(2)}`);
  assert.deepEqual(said, []);
});

/**
 * A lane: the run from a source at (7, 1, 0) between walls two high to the lip at x 0, the lake two wide west of it, and in
 * the north wall a bank one high and one cell wide at x `bankX` (its top (bankX, 2, -1)): the only dry stand.
 */
function laneSite(bankX: number): LabWorld {
  const { world, fill, set } = labWorld();
  fill(V(-8, -2, -8), V(14, -2, 8), "stone");
  fill(V(-8, -1, -8), V(-3, 0, 8), "stone");
  fill(V(-2, -1, -8), V(-1, 0, 8), "lava");
  fill(V(0, -1, -8), V(14, 0, 8), "obsidian");
  fill(V(0, 1, -1), V(8, 2, -1), "stone");
  fill(V(0, 1, 1), V(8, 2, 1), "stone");
  fill(V(8, 1, 0), V(8, 2, 0), "stone");
  set(V(bankX, 2, -1), "air");
  fill(V(-8, 4, -8), V(14, 4, 8), "stone");
  for (let x = 0; x <= 7; x++) set(V(x, 1, 0), x === 7 ? "water" : `water[level=${7 - x}]`);
  return world;
}

/** Forward held toward the bank's cell from the run's cell under it; `steered`: by stepUpAim, else the look straight at the cell and the jump held. The tick it stood on the bank (-1: never) and whether it touched lava. */
function climb(bankX: number, startX: number, steered: boolean, ticks = 240): { up: number; lava: boolean; end: Vec3 } {
  const world = laneSite(bankX);
  const lookup = (p: Vec3) => world.getBlock(p);
  const bot = labBot(world, V(startX, 1, 0.5), 0);
  const guard = installLavaGuard(bot, { hookEmit: false });
  const from = V(bankX, 1, 0);
  const cell = V(bankX, 2, -1);
  let lava = false;
  for (let i = 0; i < ticks; i++) {
    bot.tick();
    const p = bot.entity.position;
    if (boxInLava(lookup as never, p)) lava = true;
    if (Math.floor(p.x) === cell.x && Math.floor(p.z) === cell.z && Math.abs(p.y - cell.y) < 0.01 && bot.entity.onGround) return { up: i, lava, end: p.clone() };
    const aim = steered ? stepUpAim(p, from, cell, boxPush(lookup as never, p)) : { look: { x: cell.x + 0.5, z: cell.z + 0.5 }, jump: p.y < cell.y - 0.01 };
    bot.entity.yaw = Math.atan2(-(aim.look.x - p.x), -(aim.look.z - p.z));
    bot.setControlState("forward", true);
    bot.setControlState("jump", aim.jump);
    guard.settle();
  }
  return { up: -1, lava, end: bot.entity.position.clone() };
}

test("lip1 a step up out of the run onto a bank one cell wide: steered against the run it lands, a straight walk at it is carried past", (t) => {
  arm(t, true);
  const said = (o: { up: number; lava: boolean; end: Vec3 }): string => `up at tick ${o.up}, lava ${o.lava}, end (${o.end.x.toFixed(2)}, ${o.end.y.toFixed(2)}, ${o.end.z.toFixed(2)})`;
  // Three cells up the run, two cells from the lava, and at the lip itself; from the cell's middle and from its downstream edge.
  for (const bankX of [3, 1, 0]) {
    for (const startX of [bankX + 0.5, bankX + 0.05]) {
      const o = climb(bankX, startX, true);
      assert.ok(o.up >= 0 && o.up <= 120 && !o.lava, `bank at x ${bankX} from x ${startX}: ${said(o)}`);
    }
  }
  // The look straight at the cell with the jump held (a walk's way): the run carries the body along the wall past the gap, and
  // every hop comes down in the water again; never in the lava all the same.
  const straight = climb(3, 3.5, false);
  assert.ok(straight.up < 0 && !straight.lava, `straight: ${said(straight)}`);
});

test("lip1 stepUpAim: the look leans against the offset along the bank, the jump only with the box in line", () => {
  const from = V(3, 1, 0);
  const cell = V(3, 2, -1);
  const west = { x: -1, y: 0, z: 0 };
  // In line (the middle, a little up the run of it): the jump, the look north and a little up the run.
  const mid = stepUpAim({ x: 3.5, y: 1, z: 0.3 }, from, cell, west);
  assert.equal(mid.jump, true);
  assert.ok(mid.look.z < 0.3 && mid.look.x > 3.5);
  // Carried 0.35 down the run: no jump yet, the look far up the run.
  const off = stepUpAim({ x: 3.15, y: 1, z: 0.3 }, from, cell, west);
  assert.equal(off.jump, false);
  assert.ok(off.look.x - 3.15 > 2 * (0.3 - off.look.z), JSON.stringify(off));
  // Over the bank's level: the look at the cell's middle, no jump.
  assert.deepEqual(stepUpAim({ x: 3.4, y: 2.1, z: 0.2 }, from, cell, west), { look: { x: 3.5, z: -0.5 }, jump: false });
  // A step to the east (the bank along z): the offset is read along z.
  const east = stepUpAim({ x: 0.7, y: 1, z: 0.1 }, V(0, 1, 0), V(1, 2, 0), { x: 0, y: 0, z: -1 });
  assert.equal(east.jump, false);
  assert.ok(east.look.z > 0.1 && east.look.x > 0.7);
});
