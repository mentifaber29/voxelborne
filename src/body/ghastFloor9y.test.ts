// Round 9y (docs/phases/9y.md): z9u-s5 stood 64 s at the end of its own bridge one block wide over a drop of 19 (the
// fixture 9y-z9u-floor, the bridge the burst took laid again), a ghast came in sight and charged, firm_ground's walk to the
// one stand that held (the shaft the bot had come down, 5 off) placed a block on the way and was held on the bridge until
// the burst took it. Here: the place as the reaction reads it (the one stand, out of the ghast's sight), the ghast in sight
// with the bot standing on that floor (ghastSightThreat: firm ground before it fires), and the walk's rules (no block
// placed: onFootMovements).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { STILL_MS, blastThreat, floorGivesWay, ghastSightThreat, noteAnswered, onFootMovements, standsNear } from "./blastFloor";
import { seesFrom } from "./ghastAway";
import { readSite, siteLookup } from "./testing/siteFixture";

const site = siteLookup(readSite("9y-z9u-floor"));
/** The bridge the bot placed (x 2380 to 2382 at y 52, z 600; the perch's own block at 2379 is in the fixture), the death's fires out. */
const BRIDGE = new Set(["2380,52,600", "2381,52,600", "2382,52,600"]);
const NETHERRACK = { name: "netherrack", boundingBox: "block", shapes: [[0, 0, 0, 1, 1, 1]] };
const AIR = { name: "air", boundingBox: "empty", shapes: [] };
type Cell = { name: string; boundingBox: string; shapes?: number[][] };
function place(extra: Record<string, Cell> = {}): (p: Vec3) => Cell | null {
  return (p) => {
    const c = p.floored();
    const key = `${c.x},${c.y},${c.z}`;
    if (extra[key]) return extra[key];
    if (BRIDGE.has(key)) return NETHERRACK;
    const b = site(c) as Cell | null;
    if (b && (b.name === "fire" || b.name === "soul_fire")) return AIR;
    // Outside the box: open (the run's lava sea's air), as the ghast's place west of x 2350 is.
    return b ?? AIR;
  };
}
const RESIST: Record<string, number> = { netherrack: 0.4, soul_sand: 0.5, basalt: 4.2, blackstone: 6, magma_block: 0.5 };
/** The perch: the bridge's end where the bot stood from 118.75 to 119.82. */
const PERCH = new Vec3(2379.7, 53, 600.6);
/** The ghast where the run's client saw it last before the charge. */
const GHAST = new Vec3(2352.1, 53.8, 599);

function fakeBot(options: { at?: Vec3; ghast?: Vec3 | null; world?: (p: Vec3) => Cell | null; moving?: boolean; keys?: Record<string, boolean> } = {}): Bot {
  const world = options.world ?? place();
  const ghast = options.ghast === undefined ? GHAST : options.ghast;
  const entities: Record<number, object> = ghast ? { 146408: { id: 146408, name: "ghast", height: 4, position: ghast, metadata: {} } } : {};
  return {
    entity: { id: 1, position: options.at ?? PERCH, onGround: true, velocity: new Vec3(0, 0, 0) },
    entities,
    health: 20,
    controlState: { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false, ...options.keys },
    pathfinder: { isMoving: () => options.moving ?? false },
    blockAt: (p: Vec3) => world(p),
    // The game's sight past the blocks' shapes (ghastAway.ts seesFrom): null when nothing is in the way.
    world: { raycast: (from: Vec3, dir: Vec3, range: number) => (seesFrom(world as never, from, from.plus(dir.scaled(range))) ? null : {}) },
    registry: { blocksByName: Object.fromEntries(Object.entries(RESIST).map(([name, r]) => [name, { resistance: r }])) }
  } as unknown as Bot;
}

const resistance = (name: string): number => RESIST[name] ?? 0;

test("the place: the perch one layer over a drop of 18; within 7 one stand that holds, the shaft the bot came down, out of the ghast's sight", () => {
  const world = place();
  const floor = floorGivesWay(world, resistance, PERCH, 20);
  assert.ok(floor);
  // Its box over the cells 2379 and 2380: down to the netherrack at (2380, 34, 600) under the second (the run's 19: the
  // soul sand at 33 under the first, its box over that one only).
  assert.equal(floor.fall, 18);
  const eyes = GHAST.offset(0, 2, 0);
  const seen = (cell: Vec3): boolean => seesFrom(world as never, eyes, cell.offset(0.5, 1.62, 0.5));
  const line = { from: eyes, dir: PERCH.offset(0, 0.9, 0).minus(eyes).normalize() };
  const stands = standsNear(world, resistance, PERCH, 20, line, seen);
  assert.deepEqual(stands.map((s) => `${s.cell.x},${s.cell.y},${s.cell.z}`), ["2384,54,601"], "the run's firm_ground: 1 stand");
  assert.equal(stands[0].seen, false, "out of the ghast's sight");
  assert.equal(stands[0].onLine, true, "on the shot's line (the bridge runs along it)");
});

/** The threat after the bot has stood still STILL_MS and a little more (the first call notes where it stands). */
function afterStanding(bot: Bot, t0 = Date.now()): ReturnType<typeof ghastSightThreat> {
  ghastSightThreat(bot, t0);
  return ghastSightThreat(bot, t0 + STILL_MS + 100);
}

test("9y: a ghast in sight with the bot standing still on that floor: firm ground before it fires", () => {
  const bot = fakeBot();
  assert.equal(blastThreat(bot), null, "no shot on its way yet: 7n's trigger waits for the charge");
  const t0 = Date.now();
  assert.equal(ghastSightThreat(bot, t0), null, "just come there");
  assert.equal(ghastSightThreat(bot, t0 + STILL_MS - 300), null, "not yet 2 s still");
  const threat = ghastSightThreat(bot, t0 + STILL_MS + 100);
  assert.ok(threat);
  assert.equal(threat.shot.key, "w146408");
  assert.match(threat.why, /^a ghast 28 blocks away in sight \(it fires at what it sees\), the bot standing on one layer of netherrack over a drop of 18$/);
  assert.ok(threat.shot.eta > 2 && threat.shot.eta < 3.5, `its charge and flight: ${threat.shot.eta}`);
});

test("9y: not while walking, not on ground that holds, not with no ghast in sight or within 64, not with no stand in reach", () => {
  assert.equal(afterStanding(fakeBot({ moving: true })), null, "a walk under way goes on (8w)");
  assert.equal(afterStanding(fakeBot({ keys: { forward: true } })), null, "a key held");
  // A bridge being built: a step on every second or so.
  const building = fakeBot();
  const t0 = Date.now();
  for (let k = 0; k <= 4; k++) {
    (building.entity as unknown as { position: Vec3 }).position = PERCH.offset(-0.5 * k, 0, 0);
    assert.equal(ghastSightThreat(building, t0 + k * 900), null, `a step at ${k * 0.9} s`);
  }
  assert.equal(afterStanding(fakeBot({ at: new Vec3(2384.5, 54, 601.5) })), null, "in the shaft: two layers");
  assert.equal(afterStanding(fakeBot({ ghast: null })), null, "no ghast");
  assert.equal(afterStanding(fakeBot({ ghast: new Vec3(2310, 53.8, 599) })), null, "70 off");
  // Behind the column (east of it): no line of sight to the perch.
  assert.equal(afterStanding(fakeBot({ ghast: new Vec3(2400, 55, 601) })), null, "behind the column");
  // The shaft's floor gone (a burst before): no stand that holds within 7; the bot stands as before, no reaction.
  const noShaft = place({ "2384,53,601": AIR, "2384,52,601": AIR, "2384,52,600": AIR });
  assert.equal(afterStanding(fakeBot({ world: noShaft })), null);
});

test("9y: each ghast once within 10 s", () => {
  const bot = fakeBot();
  const t0 = Date.now();
  const threat = afterStanding(bot, t0);
  assert.ok(threat);
  noteAnswered(bot, threat.shot.key, t0 + STILL_MS + 100);
  assert.equal(ghastSightThreat(bot, t0 + STILL_MS + 200), null, "answered");
  assert.equal(ghastSightThreat(bot, t0 + STILL_MS + 6000), null, "still within 10 s");
  assert.ok(ghastSightThreat(bot, t0 + STILL_MS + 10500), "again after");
});

test("9y: the walk's rules: no block placed, no tower; all else the usual's, the usual untouched", () => {
  class FakeMovements {
    scafoldingBlocks = [1, 2];
    allow1by1towers = true;
    canDig = true;
    allowParkour = true;
    exclusionAreasStep = [(): number => 0];
    getMoveForward(): string {
      return "plugin";
    }
  }
  const usual = new FakeMovements();
  const foot = onFootMovements(usual);
  assert.deepEqual(foot.scafoldingBlocks, []);
  assert.equal(foot.allow1by1towers, false);
  assert.equal(foot.canDig, true, "a fire in the way still put out with a punch, a soft block dug");
  assert.equal(foot.allowParkour, true);
  assert.equal(foot.exclusionAreasStep, usual.exclusionAreasStep, "the same step rules");
  assert.equal(foot.getMoveForward(), "plugin");
  assert.ok(foot instanceof FakeMovements);
  assert.deepEqual(usual.scafoldingBlocks, [1, 2], "the usual unchanged");
  assert.equal(usual.allow1by1towers, true);
});
