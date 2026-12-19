// Round 16k: the flight from an attacking warden never past it and out of its sonic boom's reach, and the chores held near a
// warden (wardenFlight.ts), with z15i-s11's place read offline (the fixture 15k-z15i-s11-deepdark: docs/phases/16k.md).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { pickRefuge, reachableCells } from "./reflexes";
import { readSite, siteLookup } from "./testing/siteFixture";
import {
  BOOM_UP,
  WARDEN_CHORES,
  WARDEN_CHORE_CLEAR,
  WARDEN_KEPT_MS,
  WARDEN_PASS,
  boomFreeReader,
  byWarden,
  choreHoldOf,
  choreHoldText,
  type KeptWarden,
  inBoomReach,
  pickWardenRefuge,
  shriekerSilenced,
  walkDistanceReader,
  wardenWayReader,
  wardenCells,
  wardenDistanceReader,
  wardenWalkOf
} from "./wardenFlight";

type P3 = { x: number; y: number; z: number };
type Block = { name: string; boundingBox: string };
const AIR: Block = { name: "air", boundingBox: "empty" };
const STONE: Block = { name: "stone", boundingBox: "block" };

test("16k the boom's reach: closer than 15 across and 20 up or down (the game's rule)", () => {
  const w = { x: 0, y: 0, z: 0 };
  assert.equal(inBoomReach(w, { x: 14.9, y: 0, z: 0 }), true);
  assert.equal(inBoomReach(w, { x: 15, y: 0, z: 0 }), false);
  assert.equal(inBoomReach(w, { x: 10, y: 0, z: 10.6 }), true, "10 and 10.6 across: 14.57, in");
  assert.equal(inBoomReach(w, { x: 11, y: 0, z: 10.3 }), false, "11 and 10.3 across: 15.07, out");
  assert.equal(inBoomReach(w, { x: 3, y: BOOM_UP - 0.1, z: 0 }), true);
  assert.equal(inBoomReach(w, { x: 3, y: BOOM_UP, z: 0 }), false, "20 up: out");
});

// A floor at y 0 (stone at y -1), x 0..40, z 0..8; a pocket 2 high at x 30..40 (a roof at y 2): the warden walks the open part only.
function pocketLookup(): (x: number, y: number, z: number) => Block | null {
  return (x, y, z) => {
    if (x < 0 || x > 40 || z < 0 || z > 8 || y < -1 || y > 6) return null;
    if (y === -1) return STONE;
    if (x >= 30 && y === 2) return STONE;
    if (x >= 30 && y > 2) return STONE;
    return AIR;
  };
}

test("16k the warden's walk: three blocks free over a floor; a 2-high pocket is not its; drops it takes", () => {
  const look = pocketLookup();
  const walk = wardenCells(look, { x: 5.5, y: 0, z: 4.5 }, 6000, 64);
  assert.equal(walk.truncated, false);
  assert.ok(walk.some((c) => c.x === 29 && c.y === 0), "the open part to the pocket's mouth");
  assert.ok(!walk.some((c) => c.x >= 30), "none in the 2-high pocket");
  // A drop of 6: a ledge at y 6 over the floor (the warden comes down it).
  const ledge = (x: number, y: number, z: number): Block | null => (x < 0 || x > 20 || z < 0 || z > 4 || y < -1 || y > 12 ? null : y === -1 || (x <= 5 && y === 5) ? STONE : AIR);
  const down = wardenCells(ledge, { x: 2.5, y: 6, z: 2.5 }, 6000, 64);
  assert.ok(down.some((c) => c.x === 10 && c.y === 0), "off the ledge, 6 down");
  // In a jump: its floor read below its feet.
  assert.ok(wardenCells(look, { x: 5.5, y: 1.2, z: 4.5 }, 6000, 64).length > 0);
});

test("16k the refuge: out of the boom's reach of everywhere it walks, never past it, the way out of its reach from its walk", () => {
  const look = pocketLookup();
  const warden = { x: 20.5, y: 0, z: 4.5 };
  const walk = wardenWalkOf(look, [warden], { x: 25, y: 0, z: 4 });
  const free = boomFreeReader(walk.cells, [warden]);
  // In the pocket 16 or more across from its mouth's cells (x 29): x 45 or so; the pocket ends at 40: none free.
  assert.equal(free({ x: 40, y: 0, z: 4 }), false, "11 off the mouth: in its boom's reach where it stands at the mouth");
  // A longer pocket: a roof from x 20, the floor to x 60; the bot at x 22, the warden at x 10 (its walk ends at x 19).
  const longPocket = (x: number, y: number, z: number): Block | null => (x < 0 || x > 60 || z < 0 || z > 8 || y < -1 || y > 6 ? null : y === -1 || (x >= 20 && y >= 2) ? STONE : AIR);
  const w2 = { x: 10.5, y: 0, z: 4.5 };
  const walk2 = wardenWalkOf(longPocket, [w2], { x: 22, y: 0, z: 4 });
  assert.ok(walk2.cells.every((c) => c.x <= 19));
  const free2 = boomFreeReader(walk2.cells, [w2]);
  assert.equal(free2({ x: 34, y: 0, z: 4 }), false, "15 off its last cell (x 19): in");
  assert.equal(free2({ x: 35, y: 0, z: 4 }), true, "16 off: out");
  const start = { x: 22.5, y: 0, z: 4.5 };
  const walkAt = walkDistanceReader(walk2.cells);
  const cells = reachableCells(longPocket as never, { x: 22, y: 0, z: 4 }, 2500, 48, { dry: true, sight: wardenWayReader(walkAt, [w2], { x: 22, y: 0, z: 4 }, start) });
  const refuge = pickWardenRefuge(cells, start, [w2], free2);
  assert.ok(refuge, "a refuge deeper in");
  assert.equal(refuge!.x, 35, "the nearest by the way 16 off its walk");
  // Never past it: a warden at x 30 (deeper in than the bot): every cell beyond x 30 lies past it, none is picked.
  const past = pickWardenRefuge(cells, start, [{ x: 30.5, y: 0, z: 4.5 }], (c) => c.x >= 31 || c.x <= 21);
  assert.ok(past && past.x <= 21, `not past it: ${JSON.stringify(past)}`);
  // byWarden (15i's pick): past it, or a way nearer it than now less 1.
  assert.equal(byWarden({ x: 0, y: 0, z: 0 }, { x: 10, z: 0 }, [{ x: 5, y: 0, z: 0 }]), true, "past");
  assert.equal(byWarden({ x: 0, y: 0, z: 0 }, { x: -10, z: 0, approach: 6 }, [{ x: 5, y: 0, z: 0 }]), false, "away");
  assert.equal(byWarden({ x: 0, y: 0, z: 0 }, { x: 0, z: 10, approach: 3 }, [{ x: 5, y: 0, z: 0 }]), true, "its way 3 off, the bot 5");
  assert.equal(WARDEN_PASS, 4);
});

// z15i-s11's place (16f's attack drill), read offline: the warden on the lower floor south of the death's place; the 2-high
// pocket to the north it cannot enter; the bot's cells in the pocket's far end 16.6 and 17.0 off every place it walks.
const site = siteLookup(readSite("15k-z15i-s11-deepdark"));
const look = (x: number, y: number, z: number): Block | null => site(new Vec3(x, y, z));
const WARDEN_SUMMON = { x: -13943.5, y: -42, z: -2537.5 };
const WARDEN_STAND = { x: -13944.4, y: -42, z: -2539.4 };

function picks(bot: P3, warden: P3): { line: (P3 & { steps: number }) | null; fix: (P3 & { steps: number; approach?: number }) | null; notBy: P3 | null; walk: number } {
  const feet = { x: Math.floor(bot.x), y: Math.floor(bot.y), z: Math.floor(bot.z) };
  const cells = reachableCells(look as never, feet, 2500, 48, { dry: true, sight: wardenDistanceReader([warden]) });
  const walk = wardenWalkOf(look as never, [warden], feet);
  const way = wardenWayReader(walkDistanceReader(walk.cells), [warden], feet, bot);
  const byWalk = reachableCells(look as never, feet, 2500, 48, { dry: true, sight: way });
  const fix = pickWardenRefuge(byWalk, bot, [warden], boomFreeReader(walk.cells, [warden]));
  const notBy = pickRefuge(cells.filter((c) => !byWarden(bot, c, [warden])), bot, [{ position: warden }]);
  return { line: pickRefuge(cells, bot, [{ position: warden }]), fix, notBy, walk: walk.cells.length };
}

test("16k z15i-s11's place: from the death's place and the pocket, the refuge is its far end, out of the boom's reach; 15i's in it or past it", () => {
  // The death's place, the warden summoned 3 off (16f's drill).
  const death = picks({ x: -13943.5, y: -41, z: -2540.5 }, WARDEN_SUMMON);
  assert.ok(death.walk > 500, "its lower floor and the cave");
  assert.ok(death.fix && death.fix.z <= -2554 && death.fix.x <= -13952, `the far end: ${JSON.stringify(death.fix)}`);
  assert.ok(Math.hypot(death.fix!.x + 0.5 - WARDEN_STAND.x, death.fix!.z + 0.5 - WARDEN_STAND.z) >= 16, "16 or more across from its stand at the pocket's mouth");
  // The pocket 12 off its stand (16f's second flights): 15i's pick goes back past it; 16k's to the far end.
  const pocket = picks({ x: -13945.5, y: -41, z: -2551.5 }, WARDEN_STAND);
  assert.ok(pocket.line && Math.hypot(pocket.line.x + 0.5 - WARDEN_STAND.x, pocket.line.z + 0.5 - WARDEN_STAND.z) > 15 && pocket.line.z > -2545, `15i's: back past it to the open cave: ${JSON.stringify(pocket.line)}`);
  assert.ok(pocket.fix && pocket.fix.z <= -2554, `16k's: the far end ${JSON.stringify(pocket.fix)}`);
  assert.ok((pocket.fix!.approach ?? 0) >= 1, "its way 4 or more off where the warden walks and where it stands");
  // East of it on its own floor (16f's first leg east): the pocket lies past it; no refuge it cannot follow to; 15i's pick
  // not past it (the open cave).
  const east = picks({ x: -13940.5, y: -42, z: -2537.5 }, WARDEN_SUMMON);
  assert.equal(east.fix, null);
  assert.ok(east.notBy && east.notBy.x > -13935, `the open cave east: ${JSON.stringify(east.notBy)}`);
});

test("16k the shriekers' reach that bars the warden's flight: all but a shrieker with a warden within 24 every way of it", () => {
  const zone = { warned: { level: 4, minutes: 40 }, x: -13950.5, ball: -40.5, z: -2538.5 };
  assert.equal(shriekerSilenced(zone, [WARDEN_SUMMON]), true, "the attack drill's warden 7 off the first shrieker: it cannot warn");
  assert.equal(shriekerSilenced(zone, [{ x: -13918, y: -41, z: -2530.5 }]), false, "the quiet rep 3's warden 33 off it: it warns and summons");
  assert.equal(shriekerSilenced({ ...zone, warned: undefined }, [WARDEN_SUMMON]), false, "a city's zone: not a warned reach");
});

test("16k the chores held near a warden: the owner's four and the gathering; the words", () => {
  for (const name of ["cook", "gather", "pick_up", "clean_up", "arm_up", "early_gear", "better_sword", "break_spawner", "leg_logs", "dig_out"]) assert.ok(WARDEN_CHORES.has(name), name);
  for (const name of ["flee", "quiet_away", "defend", "dig_in", "sleep", "leave_shriekers", "surface"]) assert.ok(!WARDEN_CHORES.has(name), name);
  assert.equal(WARDEN_CHORE_CLEAR, 30);
  assert.equal(choreHoldText("early_gear", { distance: 22.4, kept: false }), "a warden 22.4 blocks away: no early gear within 30 of it (its hearing and smell); away from it first, the chore later");
  assert.match(choreHoldText("cook", { distance: 12, kept: true }), /where it was last seen/);
});

test("16k the hold: a warden known within 30, or known a moment ago there while the client has it", () => {
  const kept = new Map<number, KeptWarden>();
  const here = { x: 0, y: 0, z: 0 };
  const alive = new Set([7]);
  // Known 22 off: held.
  assert.deepEqual(choreHoldOf(kept, [{ id: 7, position: { x: 22, y: 0, z: 0 } }], here, (id) => alive.has(id), 1000), { distance: 22, kept: false });
  // Out of sight 10 s later (turned to the furnace): still held at its last known place.
  assert.deepEqual(choreHoldOf(kept, [], here, (id) => alive.has(id), 11_000), { distance: 22, kept: true });
  // The bot walked away 10 more: not.
  assert.equal(choreHoldOf(kept, [], { x: -10, y: 0, z: 0 }, (id) => alive.has(id), 12_000), null);
  // A minute without knowing it: forgotten.
  assert.equal(choreHoldOf(kept, [], here, (id) => alive.has(id), 1000 + WARDEN_KEPT_MS + 1), null);
  assert.equal(kept.size, 0);
  // Gone (into the ground): forgotten at once.
  choreHoldOf(kept, [{ id: 7, position: { x: 5, y: 0, z: 0 } }], here, () => true, 1000);
  alive.clear();
  assert.equal(choreHoldOf(kept, [], here, (id) => alive.has(id), 2000), null);
  // Known 31 off: not held.
  assert.equal(choreHoldOf(new Map(), [{ id: 8, position: { x: 31, y: 0, z: 0 } }], here, () => true, 1000), null);
});
