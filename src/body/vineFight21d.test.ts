// Round 21d (docs/phases/21d.md): twisting vines in a fight, without a server. The pure reads (slideDown, vineHold, vineFooting,
// vineFreeStand, fightWantsNoHold) on made columns and on z21b's warped forest (the fixture 21d-z21b-vines: the column the run's
// walk went down, its foot, the floor of the landing); the fight's footing there line against fix (endermanFight.ts
// narrowFootingAt); and the climb hold (vines.ts climbControl) on a bot with mineflayer's physics in a column after a walk: the
// line holds sneak through a fight, the fix lets go in a Nether fight's reaction and in an enderman fight, and holds where the
// slide does not end safe.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { installBlockSpeed } from "./blockSpeed";
import { narrowFootingAt } from "./endermanFight";
import { setReacting } from "./reacting";
import { labBot, labWorld } from "./testing/jumpLab";
import { readSite, siteLookup } from "./testing/siteFixture";
import { FIGHT_REACTIONS, SAFE_FALL, fightWantsNoHold, markVineFight, slideDown, stepKeys, vineFightKnobs, vineFooting, vineFreeStand, vineHold } from "./vineFight";
import { CLIMB_PLANTS, climbControl, vineKnobs } from "./vines";

type Cell = { name: string; boundingBox: string };
const AIR: Cell = { name: "air", boundingBox: "empty" };
const STONE: Cell = { name: "stone", boundingBox: "block" };
const VINE: Cell = { name: "twisting_vines_plant", boundingBox: "empty" };
const isPlant = (n: string | undefined): boolean => n !== undefined && CLIMB_PLANTS.includes(n);

/** A made world: the cells given by "x,y,z", stone at y 0 and under, air elsewhere. */
function made(cells: Record<string, Cell>, floorY = 0): (p: Vec3) => Cell {
  return (p) => cells[`${p.x},${p.y},${p.z}`] ?? (p.y <= floorY ? STONE : AIR);
}
function column(x: number, z: number, from: number, to: number, cell: Cell = VINE): Record<string, Cell> {
  const out: Record<string, Cell> = {};
  for (let y = from; y <= to; y++) out[`${x},${y},${z}`] = cell;
  return out;
}

function withKnobs<T>(on: boolean, f: () => T): T {
  const was = { ...vineFightKnobs };
  for (const k of Object.keys(vineFightKnobs) as Array<keyof typeof vineFightKnobs>) vineFightKnobs[k] = on;
  try {
    return f();
  } finally {
    Object.assign(vineFightKnobs, was);
  }
}

test("21d slideDown: a column on the floor slides to its foot (no fall); one ending over a short drop falls it; over a long drop, lava or magma not safe; out of a column null", () => {
  // Twisting vines from the floor (y 1) to 12: from 9.7 down to the foot at 1.
  const ground = slideDown(made(column(0, 0, 1, 12)), { x: 0.5, y: 9.7, z: 0.5 }, isPlant);
  assert.ok(ground && ground.safe && ground.fall === 0 && ground.landing.y === 1, JSON.stringify(ground));
  assert.ok(Math.abs(ground.down - 8.7) < 1e-9);
  // Hanging from 4 to 12 over the floor at 0: a fall of 3 after the last plant (4 to 1).
  const short = slideDown(made(column(0, 0, 4, 12)), { x: 0.5, y: 9.7, z: 0.5 }, isPlant);
  assert.ok(short && short.safe && short.fall === SAFE_FALL, JSON.stringify(short));
  // Hanging from 8: a fall of 7, not safe.
  const long = slideDown(made(column(0, 0, 8, 12)), { x: 0.5, y: 9.7, z: 0.5 }, isPlant);
  assert.ok(long && !long.safe && long.fall === 7, JSON.stringify(long));
  // Lava at the foot, a magma floor.
  const lava = slideDown(made({ ...column(0, 0, 2, 12), "0,1,0": { name: "lava", boundingBox: "empty" } }), { x: 0.5, y: 9.7, z: 0.5 }, isPlant);
  assert.ok(lava && !lava.safe && /lava/.test(lava.why), JSON.stringify(lava));
  const magma = slideDown(made({ ...column(0, 0, 1, 12), "0,0,0": { name: "magma_block", boundingBox: "block" } }), { x: 0.5, y: 9.7, z: 0.5 }, isPlant);
  assert.ok(magma && !magma.safe, JSON.stringify(magma));
  // Water at the bottom breaks any fall.
  const water = slideDown(made({ ...column(0, 0, 8, 12), "0,2,0": { name: "water", boundingBox: "empty" } }), { x: 0.5, y: 9.7, z: 0.5 }, isPlant);
  assert.ok(water && water.safe && water.landing.y === 2, JSON.stringify(water));
  // Just over the column's top (the feet's cell air, the plant under it): in the column.
  assert.ok(slideDown(made(column(0, 0, 1, 12)), { x: 0.5, y: 13.0, z: 0.5 }, isPlant)?.safe);
  // No plant at the feet nor under: null.
  assert.equal(slideDown(made(column(3, 0, 1, 12)), { x: 0.5, y: 9.7, z: 0.5 }, isPlant), null);
});

test("21d vineHold and vineFooting: hanging in the plants read where the slide lets the body down (a safe slide only); standing in them on the ground", () => {
  const look = made(column(0, 0, 1, 12));
  assert.equal(vineHold(look, { x: 0.5, y: 9.7, z: 0.5 }, false, isPlant), "hanging");
  assert.equal(vineHold(look, { x: 0.5, y: 1, z: 0.5 }, true, isPlant), "standing");
  assert.equal(vineHold(look, { x: 1.5, y: 1, z: 0.5 }, true, isPlant), null);
  assert.equal(vineHold(made(column(0, 0, 2, 12)), { x: 0.5, y: 1, z: 0.5 }, true, isPlant), "standing", "the head's cell a plant");
  assert.deepEqual(vineFooting(look, { x: 0.5, y: 9.7, z: 0.5 }, false, isPlant), new Vec3(0.5, 1, 0.5));
  assert.equal(vineFooting(look, { x: 0.5, y: 1, z: 0.5 }, true, isPlant), null, "standing: its own place");
  assert.equal(vineFooting(made(column(0, 0, 8, 12)), { x: 0.5, y: 9.7, z: 0.5 }, false, isPlant), null, "over a drop: its own place");
});

test("21d vineFreeStand: the nearest stand round the feet with no plant at the feet or the head, a floor under it, no lava beside", () => {
  // Plants at (0,1,0) and (1,1,0); a wall west; open north (z -1) and south.
  const cells: Record<string, Cell> = { ...column(0, 0, 1, 3), ...column(1, 0, 1, 3), "-1,1,0": STONE, "-1,2,0": STONE, "-1,1,-1": STONE, "-1,2,-1": STONE, "-1,1,1": STONE, "-1,2,1": STONE };
  const stand = vineFreeStand(made(cells), { x: 0.5, y: 1, z: 0.3 }, isPlant);
  assert.deepEqual(stand, new Vec3(0, 1, -1));
  // Lava beside the north cell: the south one.
  const hot = vineFreeStand(made({ ...cells, "0,1,-2": { name: "lava", boundingBox: "empty" } }), { x: 0.5, y: 1, z: 0.3 }, isPlant);
  assert.ok(hot && hot.z === 1, JSON.stringify(hot));
  // Walled in by plants and stone: none.
  const shut: Record<string, Cell> = { ...column(0, 0, 1, 3) };
  for (const [dx, dz] of [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]]) for (let y = 0; y <= 3; y++) shut[`${dx},${y},${dz}`] = STONE;
  assert.equal(vineFreeStand(made(shut), { x: 0.5, y: 1, z: 0.5 }, isPlant), null);
});

test("21d fightWantsNoHold: a melee fight's reaction in the Nether, an enderman fight anywhere; not a fight in the overworld (the line's hold), not with the knobs off", () => {
  assert.equal(fightWantsNoHold("defend", "the_nether", false, { hold: true, leave: true }), true);
  assert.equal(fightWantsNoHold("fight_close", "the_nether", false, { hold: true, leave: true }), true);
  assert.equal(fightWantsNoHold("defend", "overworld", false, { hold: true, leave: true }), false);
  assert.equal(fightWantsNoHold("flee", "the_nether", false, { hold: true, leave: true }), false);
  assert.equal(fightWantsNoHold(null, "the_nether", false, { hold: true, leave: true }), false);
  assert.equal(fightWantsNoHold(null, "overworld", true, { hold: true, leave: true }), true);
  assert.equal(fightWantsNoHold("defend", "the_nether", true, { hold: false, leave: false }), false);
  assert.ok(["defend", "fight_close", "endermen"].every((r) => FIGHT_REACTIONS.has(r)));
});

test("21d z21b's forest (21d-z21b-vines): in the column at 47.7 the line's fight reads a narrow place (it stood crouched in the plants); the fix reads the column's foot, wide; the step out of the plants there goes north", () => {
  const site = readSite("21d-z21b-vines");
  const look = siteLookup(site);
  const run = { x: -105.4, y: 47.7, z: -25.3 };
  assert.equal(vineHold(look, run, false, isPlant), "hanging");
  const slide = slideDown(look, run, isPlant);
  assert.ok(slide && slide.safe && slide.fall === 0 && slide.landing.equals(new Vec3(-106, 43, -26)), JSON.stringify(slide));
  // The line: "at an edge: no floor under the middle" (the plants no floor).
  assert.match(narrowFootingAt((p) => look(p) as never, run, 20) ?? "", /no floor under the middle/);
  // The fix: the footing at the column's foot.
  const foot = vineFooting(look, run, false, isPlant);
  assert.ok(foot && foot.y === 43, JSON.stringify(foot));
  assert.equal(narrowFootingAt((p) => look(p) as never, foot, 20), null);
  // At the foot the feet still in the plant (the column grows from the floor): a step north out of it.
  assert.equal(vineHold(look, { x: -105.4, y: 43, z: -25.3 }, true, isPlant), "standing");
  assert.deepEqual(vineFreeStand(look, { x: -105.4, y: 43, z: -25.3 }, isPlant), new Vec3(-106, 43, -27));
});

test("21d stepKeys: the step out facing the enderman: away from it is back, to its side left or right, a diagonal two keys", () => {
  // Facing south (yaw pi: forward +z), the stand north: back.
  assert.deepEqual(stepKeys(Math.PI, 0, -1), { forward: false, back: true, left: false, right: false });
  // Facing east (yaw -pi/2: forward +x), the stand north: left; south: right.
  assert.deepEqual(stepKeys(-Math.PI / 2, 0, -1), { forward: false, back: false, left: true, right: false });
  assert.deepEqual(stepKeys(-Math.PI / 2, 0, 1), { forward: false, back: false, left: false, right: true });
  // Facing north (yaw 0), the stand north-west: forward and left.
  assert.deepEqual(stepKeys(0, -Math.SQRT1_2, -Math.SQRT1_2), { forward: true, back: false, left: true, right: false });
});

// ---- the climb hold on a bot with mineflayer's physics -------------------------------------------------------------------------

/** A floor at y 0, a twisting vine column at (0, 1..top, 0) from it (or hanging from `from`), the bot in it at `at` after a walk. */
function vineLab(top: number, at: number, from = 1): ReturnType<typeof labBot> {
  const world = labWorld();
  world.fill(new Vec3(-10, 0, -10), new Vec3(10, 0, 10), "netherrack");
  world.fill(new Vec3(0, from, 0), new Vec3(0, top, 0), "twisting_vines_plant");
  const bot = labBot(world.world, new Vec3(0.5, at, 0.5), 0);
  // The body's physics climbs the Nether's plants as the game (16w: blockSpeed.ts CLIMBABLE_ADDED).
  installBlockSpeed(bot as never);
  bot.entity.onGround = false;
  return bot;
}

/** The hold after a walk (its last tick steering), 40 ticks with `reacting` steering in `dimension`: where the body ends, sneak. */
function holdRun(fix: boolean, dimension: string, reacting: string | null, opts: { top?: number; at?: number; from?: number; enderFight?: boolean } = {}): { y: number; sneak: boolean } {
  const bot = vineLab(opts.top ?? 12, opts.at ?? 9.7, opts.from ?? 1);
  (bot as unknown as { game: { dimension: string } }).game.dimension = `minecraft:${dimension}`;
  let steering = true;
  (bot as unknown as { pathfinder: { isMoving: () => boolean } }).pathfinder = { isMoving: () => steering };
  const vines = { ...vineKnobs };
  for (const k of Object.keys(vineKnobs) as Array<keyof typeof vineKnobs>) vineKnobs[k] = true;
  try {
    return withKnobs(fix, () => {
      const tick = climbControl(bot, () => null);
      const unmark = opts.enderFight ? markVineFight(bot) : null;
      try {
        for (let i = 0; i < 40; i++) {
          bot.tick();
          tick();
          if (i === 1) {
            steering = false;
            setReacting(bot, reacting);
          }
        }
      } finally {
        unmark?.();
        setReacting(bot, null);
      }
      return { y: bot.entity.position.y, sneak: bot.controlState.sneak };
    });
  } finally {
    Object.assign(vineKnobs, vines);
  }
}

test("21d climbControl: the walk stopped in the column by a defend in the Nether: the line holds sneak there; the fix lets go and the body slides down the plants", () => {
  const line = holdRun(false, "the_nether", "defend");
  assert.ok(line.sneak && line.y > 9.2, JSON.stringify(line));
  const fix = holdRun(true, "the_nether", "defend");
  assert.ok(!fix.sneak && fix.y < 5, JSON.stringify(fix));
});

test("21d climbControl: in the overworld a fight's reaction keeps the hold (the owner's 78), an enderman fight lets go; no fight keeps it; over a long drop it holds in any fight", () => {
  const over = holdRun(true, "overworld", "defend");
  assert.ok(over.sneak && over.y > 9.2, `overworld defend: held (${JSON.stringify(over)})`);
  const ender = holdRun(true, "overworld", "defend", { enderFight: true });
  assert.ok(!ender.sneak && ender.y < 5, `enderman fight: slid (${JSON.stringify(ender)})`);
  const calm = holdRun(true, "the_nether", null);
  assert.ok(calm.sneak && calm.y > 9.2, `no fight: held (${JSON.stringify(calm)})`);
  // Weeping vines' way: hanging from 6 over the floor at 0, a fall of 5 after them: held.
  const hanging = holdRun(true, "the_nether", "defend", { from: 6 });
  assert.ok(hanging.sneak && hanging.y > 9.2, `over a drop of 5: held (${JSON.stringify(hanging)})`);
});
