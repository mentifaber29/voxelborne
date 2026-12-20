// 25e (docs/phases/25e.md): the known way in the Nether, without a server. The pure half (trail.ts): the recording's back steps,
// the simplification (exact to the block: every point a cell walked, every turn and change of height kept, every dropped cell
// within the tolerance of its stretch), its size over a thousand blocks, the file's text, the pruning, the route through the
// pieces (both ways, joins, a fall's link down and up), when a walk follows it, the next leg (on the way, a link, a rejoin, lost,
// the end). The acting half (trailWalk.ts) with a bot in memory: the recorder's cells, its breaks (a fall with where it fell
// from, a teleport, lava, the way out of the Nether, the knob off), the store handed over; the follow with walks in memory (legs
// in order to the end, a failed leg's detour, the way lost, the knob off, a goal too near).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { ActionContext } from "./context";
import { ActionError } from "./errors";
import {
  DETOUR_AHEAD,
  END_FLAT,
  FOLLOW_FROM,
  LEG_AHEAD,
  ON_POINT,
  REJOIN_FLAT,
  STEP_BACK_WINDOW,
  TRAIL_POINTS_MAX,
  TRAIL_SEGMENT_MAX,
  TRAIL_TOLERANCE,
  addTrailCell,
  decodePoints,
  detourAim,
  encodePoints,
  followWhyNot,
  nextLeg,
  prunePieces,
  simplifyTrail,
  trailKnobs,
  trailLength,
  trailRoute,
  trailWords,
  type Cell,
  type TrailPiece,
  type TrailStore
} from "./trail";
import { endTrailPiece, followTrail, forgetTrails, keepTrailStore, noteTrailTick, setTrailPieces, trailPieces, trailTick, watchTrails, type TrailWalks } from "./trailWalk";

const c = (x: number, y: number, z: number): Cell => ({ x, y, z });

/** Cells from `a` along unit steps to `b` (x first, then z), at a's height. */
function line(a: Cell, b: Cell): Cell[] {
  const out: Cell[] = [c(a.x, a.y, a.z)];
  let { x, z } = a;
  while (x !== b.x) {
    x += Math.sign(b.x - x);
    out.push(c(x, a.y, z));
  }
  while (z !== b.z) {
    z += Math.sign(b.z - z);
    out.push(c(x, a.y, z));
  }
  return out;
}

/** A diagonal walk as the feet read it: each diagonal step through a corner cell. */
function diagonal(a: Cell, n: number, dx: number, dz: number): Cell[] {
  const out: Cell[] = [c(a.x, a.y, a.z)];
  let { x, z } = a;
  for (let i = 0; i < n; i++) {
    x += dx;
    out.push(c(x, a.y, z));
    z += dz;
    out.push(c(x, a.y, z));
  }
  return out;
}

const key = (p: Cell): string => `${p.x},${p.y},${p.z}`;

/** Every raw cell lies on a stretch between two points at its height, within the tolerance; the points are raw cells in order. */
function assertExact(raw: Cell[], points: Cell[]): void {
  let r = 0;
  for (const p of points) {
    while (r < raw.length && key(raw[r]) !== key(p)) r++;
    assert.ok(r < raw.length, `point ${key(p)} is a cell walked, in order`);
  }
  assert.equal(key(points[0]), key(raw[0]));
  assert.equal(key(points[points.length - 1]), key(raw[raw.length - 1]));
  // Each raw cell between two consecutive points: their height, within the tolerance of the line between them.
  let k = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i];
    const b = points[i + 1];
    while (key(raw[k]) !== key(a)) k++;
    let j = k + 1;
    while (key(raw[j]) !== key(b)) {
      const q = raw[j];
      assert.equal(q.y, a.y, `the cell ${key(q)} between ${key(a)} and ${key(b)} at their height`);
      assert.equal(b.y, a.y);
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len2 = dx * dx + dz * dz;
      const t = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.z - a.z) * dz) / len2));
      assert.ok(Math.hypot(a.x + t * dx - q.x, a.z + t * dz - q.z) <= TRAIL_TOLERANCE + 1e-9, `${key(q)} within the tolerance`);
      j++;
    }
    assert.ok(Math.hypot(b.x - a.x, b.z - a.z) <= TRAIL_SEGMENT_MAX || b.y !== a.y || Math.abs(b.x - a.x) > 1 || Math.abs(b.z - a.z) > 1);
    k = j;
  }
}

test("25e: a back step onto one of the last cells cuts the cells since; the same cell is nothing", () => {
  const raw: Cell[] = [];
  assert.equal(addTrailCell(raw, c(0, 64, 0)), "added");
  assert.equal(addTrailCell(raw, c(0, 64, 0)), "same");
  for (let x = 1; x <= 5; x++) addTrailCell(raw, c(x, 64, 0));
  assert.equal(addTrailCell(raw, c(2, 64, 0)), "back");
  assert.deepEqual(raw.map(key), ["0,64,0", "1,64,0", "2,64,0"]);
  // Beyond the window the cell is added again (a way out and back stays whole).
  const long: Cell[] = [];
  for (let x = 0; x <= STEP_BACK_WINDOW + 3; x++) addTrailCell(long, c(x, 64, 0));
  assert.equal(addTrailCell(long, c(0, 64, 0)), "added");
});

test("25e: a straight stretch is its ends, at most TRAIL_SEGMENT_MAX apart", () => {
  const raw = line(c(0, 64, 0), c(30, 64, 0));
  const points = simplifyTrail(raw);
  assert.deepEqual(points.map(key), ["0,64,0", "12,64,0", "24,64,0", "30,64,0"]);
  assertExact(raw, points);
});

test("25e: every turn, every change of height, a jump's take-off and landing and a way back stay", () => {
  // East 6, north 6: the corner kept.
  const turn = [...line(c(0, 64, 0), c(6, 64, 0)), ...line(c(6, 64, 0), c(6, 64, -6)).slice(1)];
  assert.deepEqual(simplifyTrail(turn).map(key), ["0,64,0", "6,64,0", "6,64,-6"]);
  // A step up and a drop of 3: the last cell at the old height and the first at the new.
  const steps = [c(0, 64, 0), c(1, 64, 0), c(2, 64, 0), c(3, 65, 0), c(4, 65, 0), c(5, 65, 0), c(6, 62, 0), c(7, 62, 0)];
  assert.deepEqual(simplifyTrail(steps).map(key), ["0,64,0", "2,64,0", "3,65,0", "5,65,0", "6,62,0", "7,62,0"]);
  // A jump over a gap of two.
  const jump = [c(0, 64, 0), c(1, 64, 0), c(2, 64, 0), c(5, 64, 0), c(6, 64, 0), c(7, 64, 0)];
  assert.deepEqual(simplifyTrail(jump).map(key), ["0,64,0", "2,64,0", "5,64,0", "7,64,0"]);
  // Out 5 and back 3 along the same line: the turning cell kept.
  const back = [...line(c(0, 64, 0), c(5, 64, 0)), c(4, 64, 0), c(3, 64, 0), c(2, 64, 0)];
  assert.deepEqual(simplifyTrail(back).map(key), ["0,64,0", "5,64,0", "2,64,0"]);
  // A ladder: each rung its own point.
  const ladder = [c(0, 64, 0), c(0, 65, 0), c(0, 66, 0), c(0, 67, 0), c(1, 67, 0)];
  assert.equal(simplifyTrail(ladder).length, 5);
});

test("25e: a diagonal with its corner cells is a few points; every dropped cell within the tolerance (exact to the block)", () => {
  const raw = diagonal(c(0, 70, 0), 20, 1, -1);
  const points = simplifyTrail(raw);
  assert.ok(points.length <= 6, `${points.length} points for ${raw.length} cells`);
  assertExact(raw, points);
});

test("25e: a thousand blocks of a winding Nether way are some hundreds of points, a few KB, every cell on a stretch", () => {
  // Deterministic: runs of 3 to 20 cells in one of eight directions, a change of height every 4 to 15 cells (up 1, down 1 to 3),
  // the diagonal steps through their corner cells.
  let seed = 25;
  const rand = (): number => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const dirs = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  const raw: Cell[] = [c(100, 76, -108)];
  let dir = 0;
  let heightIn = 8;
  let blocks = 0;
  while (blocks < 1000) {
    dir = (dir + [0, 1, 7, 2, 6][Math.floor(rand() * 5)]) % 8;
    const run = 3 + Math.floor(rand() * 18);
    for (let i = 0; i < run; i++) {
      const last = raw[raw.length - 1];
      const [dx, dz] = dirs[dir];
      let y = last.y;
      if (--heightIn <= 0) {
        y += rand() < 0.5 ? 1 : -(1 + Math.floor(rand() * 3));
        heightIn = 4 + Math.floor(rand() * 12);
      }
      if (dx !== 0 && dz !== 0) raw.push(c(last.x + dx, last.y, last.z));
      raw.push(c(last.x + dx, y, last.z + dz));
      blocks += Math.hypot(dx, dz);
    }
  }
  const points = simplifyTrail(raw);
  assertExact(raw, points);
  const text = encodePoints(points);
  assert.ok(points.length >= 100 && points.length <= 600, `${points.length} points for ${raw.length} cells over ${Math.round(blocks)} blocks`);
  assert.ok(text.length < 12_000, `${text.length} characters`);
  assert.deepEqual(decodePoints(text), points);
});

test("25e: the points read back; what does not read is left out", () => {
  assert.deepEqual(decodePoints("1,64,-2 3,65,-4"), [c(1, 64, -2), c(3, 65, -4)]);
  assert.deepEqual(decodePoints(" 1,64,-2  x,1,2 3,65 4,5,6.5 7,8,9 "), [c(1, 64, -2), c(7, 8, 9)]);
});

const piece = (id: string, points: Cell[], at: number, extra: Partial<TrailPiece> = {}): TrailPiece => ({ id, by: "Bot", began: at, ended: at + 1, from: "start", to: "split", points, ...extra });

test("25e: the newest pieces are kept within the points' limit", () => {
  const a = piece("a", [c(0, 64, 0), c(5, 64, 0)], 1);
  const b = piece("b", [c(0, 64, 0), c(5, 64, 0), c(9, 64, 0)], 2);
  const live: TrailPiece = { ...piece("c", [c(0, 64, 0), c(1, 64, 0)], 3), ended: null };
  assert.deepEqual(prunePieces([a, b, live], 5).map((p) => p.id), ["b", "c"]);
  assert.deepEqual(prunePieces([a, b, live]).map((p) => p.id), ["a", "b", "c"]);
  assert.ok(TRAIL_POINTS_MAX >= 10_000);
});

/** A way round a lake: from the portal at (0, 70, 0) east 40, north 100, west 40 (the fortress at (0, 60, -100)), down 10 on the way. */
function roundTheLake(): Cell[] {
  return [...line(c(0, 70, 0), c(40, 70, 0)), ...line(c(40, 70, 0), c(40, 70, -50)).slice(1), ...line(c(40, 60, -51), c(40, 60, -100)), ...line(c(40, 60, -100), c(0, 60, -100)).slice(1)];
}

test("25e: the route follows the known way round, both ways; the straight line is not taken", () => {
  const way = simplifyTrail(roundTheLake());
  const pieces = [piece("w", way, 1)];
  const out = trailRoute(pieces, { x: 0.5, y: 70, z: 0.5 }, { x: 0, y: 60, z: -100 });
  assert.ok(out);
  assert.equal(key(out.points[0]), "0,70,0");
  assert.equal(key(out.points[out.points.length - 1]), "0,60,-100");
  assert.ok(Math.abs(out.length - trailLength(way)) < 1e-6);
  assert.ok(out.points.every((p) => p.via === "start" || p.via === "walk"));
  // Back: the same points the other way; the step up of 10 a climb (as walked: a drop).
  const back = trailRoute(pieces, { x: 0.5, y: 60, z: -99.5 }, { x: 0, y: 70, z: 0 });
  assert.ok(back);
  assert.deepEqual(back.points.map(key), [...out.points].reverse().map(key));
  assert.ok(back.points.some((p) => p.via === "climb"));
  assert.equal(followWhyNot(out, { x: 0.5, y: 70, z: 0.5 }, { x: 0, y: 60, z: -100 }), null);
  // A goal without a height: the column.
  assert.ok(trailRoute(pieces, { x: 0.5, y: 70, z: 0.5 }, { x: 3, y: null, z: -97 }));
  // Nothing near the bot, nothing near the goal.
  assert.equal(trailRoute(pieces, { x: -30, y: 70, z: -50 }, { x: 0, y: 60, z: -100 }), null);
  assert.equal(trailRoute(pieces, { x: 0.5, y: 70, z: 0.5 }, { x: 20, y: 70, z: -50 }), null);
  assert.ok(END_FLAT < 20);
});

test("25e: a way out and a way back that cross are one network: the shorter known way through the crossing", () => {
  // Out: east 80 then north 80. Back from (80, -80): west 80 along z -80, then south 80 along x 0. They cross nowhere but at
  // the ends; a third piece crosses both in the middle: (40, 0) to (40, -80).
  const out = simplifyTrail([...line(c(0, 64, 0), c(80, 64, 0)), ...line(c(80, 64, 0), c(80, 64, -80)).slice(1)]);
  const cross = simplifyTrail(line(c(40, 64, 0), c(40, 64, -80)));
  const route = trailRoute([piece("out", out, 1), piece("cross", cross, 2)], { x: 0.5, y: 64, z: 0.5 }, { x: 40, y: 64, z: -80 });
  assert.ok(route);
  // East 40 on the way out, joined to the crossing piece there, north 80: about 120, not round by (80, -80) (200).
  assert.ok(route.length < 130, `${Math.round(route.length)}`);
  // The crossing lies between two points of the way out's stretch ((36, 0) and (48, 0)): joined to the stretch.
  assert.ok(route.points.some((p) => p.via === "join"));
  assert.ok(route.points.some((p) => p.x === 40 && p.z === 0));
});

test("25e: a fall's link: down as it fell, up as a climb that costs more; none for a fall too deep", () => {
  const top = simplifyTrail(line(c(0, 80, 0), c(60, 80, 0)));
  const foot = simplifyTrail(line(c(61, 71, 0), c(140, 71, 0)));
  const pieces = [piece("top", top, 1, { to: "fall" }), piece("foot", foot, 2, { from: "fall", fellFrom: c(60, 80, 0) })];
  const down = trailRoute(pieces, { x: 0.5, y: 80, z: 0.5 }, { x: 140, y: 71, z: 0 });
  assert.ok(down);
  assert.ok(down.points.some((p) => p.via === "fall"));
  const up = trailRoute(pieces, { x: 140.5, y: 71, z: 0.5 }, { x: 0, y: 80, z: 0 });
  assert.ok(up);
  assert.ok(up.points.some((p) => p.via === "rise"));
  assert.ok(up.cost > down.cost);
  const deep = [piece("top", top, 1, { to: "fall" }), piece("foot", simplifyTrail(line(c(61, 40, 0), c(140, 40, 0))), 2, { from: "fall", fellFrom: c(60, 80, 0) })];
  assert.equal(trailRoute(deep, { x: 0.5, y: 80, z: 0.5 }, { x: 140, y: 40, z: 0 }), null);
});

test("25e: a walk follows only a far goal, and not a known way many times the straight line", () => {
  const way = simplifyTrail(roundTheLake());
  const route = trailRoute([piece("w", way, 1)], { x: 0.5, y: 70, z: 0.5 }, { x: 0, y: 60, z: -100 });
  assert.match(String(followWhyNot(route, { x: 0.5, y: 70, z: 0.5 }, { x: 0, y: 60, z: -40 })), /under 64/);
  assert.match(String(followWhyNot(null, { x: 0.5, y: 70, z: 0.5 }, { x: 0, y: 60, z: -100 })), /no known way/);
  // A way of about 190 for a straight line of 100 is followed (2.5 times and 32 more at most); one of 1000 is not.
  assert.equal(followWhyNot(route, { x: 0.5, y: 70, z: 0.5 }, { x: 0, y: 60, z: -100 }), null);
  assert.match(String(followWhyNot(route && { ...route, cost: 1000, length: 1000 }, { x: 0.5, y: 70, z: 0.5 }, { x: 0, y: 60, z: -100 })), /known way 1000 long/);
  assert.equal(FOLLOW_FROM, 64);
});

test("25e: the next leg: LEG_AHEAD along from the point stood on, a link its own leg, a rejoin from off the way, lost, the end", () => {
  const way = simplifyTrail(roundTheLake());
  const route = trailRoute([piece("w", way, 1)], { x: 0.5, y: 70, z: 0.5 }, { x: 0, y: 60, z: -100 });
  assert.ok(route);
  const first = nextLeg(route, 0, { x: 0.5, y: 70, z: 0.5 });
  assert.ok(first && first !== "end");
  assert.equal(first.at, 0);
  assert.equal(first.rejoin, false);
  assert.ok(route.along[first.aim] <= LEG_AHEAD && route.along[first.aim] > 0);
  // Off the way 10 blocks south: the nearest point is rejoined.
  const off = nextLeg(route, 0, { x: 20.5, y: 70, z: 10.5 });
  assert.ok(off && off !== "end");
  assert.equal(off.rejoin, true);
  // Too far off: lost.
  assert.equal(nextLeg(route, 0, { x: 20.5, y: 70, z: REJOIN_FLAT + 10 }), null);
  // At the end.
  const last = route.points[route.points.length - 1];
  assert.equal(nextLeg(route, route.points.length - 2, { x: last.x + 0.5, y: last.y, z: last.z + 0.5 }), "end");
  // A link (a fall's climb) is a leg of its own.
  const top = simplifyTrail(line(c(0, 80, 0), c(60, 80, 0)));
  const foot = simplifyTrail(line(c(61, 71, 0), c(140, 71, 0)));
  const up = trailRoute([piece("top", top, 1), piece("foot", foot, 2, { from: "fall", fellFrom: c(60, 80, 0) })], { x: 140.5, y: 71, z: 0.5 }, { x: 0, y: 80, z: 0 });
  assert.ok(up);
  const rise = up.points.findIndex((p) => p.via === "rise");
  const before = up.points[rise - 1];
  const leg = nextLeg(up, rise - 1, { x: before.x + 0.5, y: before.y, z: before.z + 0.5 });
  assert.ok(leg && leg !== "end");
  assert.equal(leg.aim, rise);
  // And a leg never runs past one: from further back it stops before it.
  const earlier = up.points[Math.max(0, rise - 2)];
  const leg2 = nextLeg(up, Math.max(0, rise - 2), { x: earlier.x + 0.5, y: earlier.y, z: earlier.z + 0.5 });
  assert.ok(leg2 && leg2 !== "end");
  assert.ok(leg2.aim < rise || leg2.at === rise - 1);
  assert.ok(ON_POINT >= 1);
  // The detour's aim: DETOUR_AHEAD along.
  const d = detourAim(route, 0);
  assert.ok(route.along[d] >= DETOUR_AHEAD || d === route.points.length - 1);
});

test("25e: the result's words", () => {
  assert.equal(trailWords(1290.4, 1330.2, null), "followed the known way: 1290 of 1330 blocks");
  assert.equal(trailWords(640, 1330, "nothing of it within reach of (1, 2, 3)"), "followed the known way: 640 of 1330 blocks; then lost it (nothing of it within reach of (1, 2, 3)), on from there as before");
});

// ---- the acting half, with a bot in memory ------------------------------------------------------------------------------

interface FakeBot extends EventEmitter {
  username: string;
  game: { dimension: string };
  entity: { position: Vec3; onGround: boolean; isInLava?: boolean; velocity: Vec3 };
  vehicle?: unknown;
  blockAt(p: Vec3): { name: string; boundingBox: string; position: Vec3 } | null;
}

/** A bot over a floor of netherrack at every height under `floors` (x,z -> the floor's y), air elsewhere. */
function fakeBot(floor: (x: number, z: number) => number | null = () => 63): FakeBot {
  const bot = new EventEmitter() as FakeBot;
  bot.username = "Trailer";
  bot.game = { dimension: "the_nether" };
  bot.entity = { position: new Vec3(0.5, 64, 0.5), onGround: true, velocity: new Vec3(0, 0, 0) };
  bot.blockAt = (p: Vec3) => {
    const f = floor(Math.floor(p.x), Math.floor(p.z));
    const solid = f !== null && Math.floor(p.y) === f;
    return { name: solid ? "netherrack" : "air", boundingBox: solid ? "block" : "empty", position: p.floored() };
  };
  return bot;
}

function stand(bot: FakeBot, x: number, y: number, z: number): void {
  bot.entity.position = new Vec3(x + 0.5, y, z + 0.5);
  bot.entity.onGround = true;
  noteTrailTick(bot as unknown as Bot);
}

test("25e: the recorder: the cells stood on in the Nether, simplified; a fall ends a piece and the next keeps where it fell from", () => {
  const heights = new Map<number, number>();
  const bot = fakeBot((x) => heights.get(x) ?? 63);
  const b = bot as unknown as Bot;
  forgetTrails(b);
  for (let x = 0; x <= 20; x++) stand(bot, x, 64, 0);
  // Off an edge: 8 down (the floor there at 55), in the air first.
  for (let x = 21; x <= 40; x++) heights.set(x, 55);
  bot.entity.onGround = false;
  bot.entity.position = new Vec3(21.5, 60, 0.5);
  noteTrailTick(b);
  for (let x = 21; x <= 30; x++) stand(bot, x, 56, 0);
  const pieces = trailPieces(b);
  assert.equal(pieces.length, 2);
  assert.deepEqual(pieces[0].points.map(key), ["0,64,0", "12,64,0", "20,64,0"]);
  assert.equal(pieces[0].to, "fall");
  assert.equal(pieces[1].from, "fall");
  assert.deepEqual(pieces[1].fellFrom, c(20, 64, 0));
  assert.equal(pieces[1].ended, null);
  // The route from the foot back up the fall: a rise.
  const route = trailRoute(pieces, { x: 30.5, y: 56, z: 0.5 }, { x: 0, y: 64, z: 0 });
  assert.ok(route);
  assert.ok(route.points.some((p) => p.via === "rise"));
});

test("25e: a teleport, lava, a ride and the way out of the Nether end the piece; out of the Nether nothing is recorded; the knob off is the line", (t) => {
  // pub12c: the test's own clock, 50 ms on at each tick, as a game's ticks are. The pieces are kept in the order they
  // began, and of two that began in one millisecond the one that ended later comes first (prunePieces). By the real
  // clock the first two pieces here began in one millisecond, and when the next one came before the lava's tick they
  // were read the wrong way round: 'teleport' where 'lava' is, 35 times in 40,000 on an idle machine.
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const bot = fakeBot();
  const b = bot as unknown as Bot;
  forgetTrails(b);
  const step = (x: number): void => {
    t.mock.timers.tick(50);
    stand(bot, x, 64, 0);
  };
  for (let x = 0; x <= 5; x++) step(x);
  step(40);
  step(41);
  let pieces = trailPieces(b);
  assert.equal(pieces[0].to, "teleport");
  assert.equal(pieces[1].from, "teleport");
  bot.entity.isInLava = true;
  bot.entity.onGround = false;
  t.mock.timers.tick(50);
  noteTrailTick(b);
  bot.entity.isInLava = false;
  step(42);
  step(43);
  pieces = trailPieces(b);
  assert.equal(pieces[1].to, "lava");
  assert.equal(pieces[2].from, "lava");
  bot.game.dimension = "overworld";
  step(44);
  step(45);
  pieces = trailPieces(b);
  assert.equal(pieces.length, 3);
  assert.equal(pieces[2].to, "left");
  bot.game.dimension = "the_nether";
  step(46);
  step(47);
  assert.equal(trailPieces(b)[3].from, "arrival");
  const was = trailKnobs.record;
  try {
    trailKnobs.record = false;
    step(48);
    step(49);
    assert.equal(trailPieces(b).length, 4);
    assert.equal(trailPieces(b)[3].to, "off");
  } finally {
    trailKnobs.record = was;
  }
});

test("25e: the store: the pieces before it kept and written, the world's pieces read; another world's store forgets the old", async () => {
  const bot = fakeBot();
  const b = bot as unknown as Bot;
  forgetTrails(b);
  for (let x = 0; x <= 5; x++) stand(bot, x, 64, 0);
  endTrailPiece(b);
  const written: TrailPiece[][] = [];
  const other = piece("other", [c(100, 64, 0), c(120, 64, 0)], 5, { by: "Sam" });
  const store: TrailStore = { id: "w1", load: () => [other], save: (own) => (written.push([...own]), [...own, other]) };
  keepTrailStore(b, store);
  assert.deepEqual(trailPieces(b).map((p) => p.by).sort(), ["Sam", "Trailer"]);
  await new Promise((r) => setTimeout(r, 700));
  assert.ok(written.length >= 1);
  assert.ok(written[written.length - 1].every((p) => p.by === "Trailer"));
  keepTrailStore(b, { id: "w2", load: () => [], save: () => [] });
  assert.equal(trailPieces(b).length, 0);
  keepTrailStore(b, null);
});

/** The walks of a follow in memory: each leg (and detour) puts the bot at its goal's cell, unless `fail` says otherwise. */
function memoryWalks(bot: FakeBot, fail: (n: number, kind: "leg" | "detour") => boolean = () => false): TrailWalks & { log: string[] } {
  const log: string[] = [];
  let n = 0;
  return {
    log,
    leg: async (goal) => {
      const g = goal as unknown as { x: number; y: number; z: number };
      n++;
      log.push(`leg ${g.x},${g.y},${g.z}`);
      if (fail(n, "leg")) throw new ActionError("unreachable", `no path to ${g.x},${g.y},${g.z}`);
      bot.entity.position = new Vec3(g.x + 0.5, g.y, g.z + 0.5);
    },
    detour: async (to) => {
      n++;
      log.push(`detour ${to.x},${to.y},${to.z}`);
      if (fail(n, "detour")) throw new ActionError("unreachable", `no way to ${to.x},${to.y},${to.z}`);
      bot.entity.position = new Vec3(to.x + 0.5, to.y, to.z + 0.5);
    }
  };
}

function ctxOf(bot: FakeBot): ActionContext {
  return { bot: bot as unknown as Bot, signal: new AbortController().signal, hand: undefined as never, activity: { fighting: false } };
}

test("25e: the follow walks the known way in legs to its end; it follows none for a near goal or with the knob off", async () => {
  const bot = fakeBot();
  const b = bot as unknown as Bot;
  forgetTrails(b);
  setTrailPieces(b, [piece("w", simplifyTrail(roundTheLake()), 1)]);
  bot.entity.position = new Vec3(0.5, 70, 0.5);
  const walks = memoryWalks(bot);
  const done = await followTrail(ctxOf(bot), { x: 0, y: 60, z: -100 }, walks, "goTo (0, 60, -100)", 300_000);
  assert.ok(done);
  assert.equal(done.lost, null);
  assert.ok(Math.abs(done.walked - done.total) < 1e-6);
  assert.ok(walks.log.length >= 12, walks.log.join("; "));
  assert.equal(walks.log[walks.log.length - 1], "leg 0,60,-100");
  // Every leg's aim at most LEG_AHEAD on (through the points), never a detour.
  assert.ok(walks.log.every((l) => l.startsWith("leg")));
  // A near goal, and the knob off: none.
  bot.entity.position = new Vec3(0.5, 70, 0.5);
  assert.equal(await followTrail(ctxOf(bot), { x: 30, y: 70, z: 0 }, memoryWalks(bot), "goTo", 300_000), null);
  const was = trailKnobs.follow;
  try {
    trailKnobs.follow = false;
    assert.equal(await followTrail(ctxOf(bot), { x: 0, y: 60, z: -100 }, memoryWalks(bot), "goTo", 300_000), null);
  } finally {
    trailKnobs.follow = was;
  }
});

test("25e: a leg that fails gets today's walk further on; one that fails too loses the way, said with where", async () => {
  const bot = fakeBot();
  const b = bot as unknown as Bot;
  forgetTrails(b);
  setTrailPieces(b, [piece("w", simplifyTrail(roundTheLake()), 1)]);
  bot.entity.position = new Vec3(0.5, 70, 0.5);
  const walks = memoryWalks(bot, (n, kind) => kind === "leg" && n === 3);
  const done = await followTrail(ctxOf(bot), { x: 0, y: 60, z: -100 }, walks, "goTo (0, 60, -100)", 300_000);
  assert.ok(done);
  assert.equal(done.lost, null);
  assert.equal(done.detours, 1);
  assert.ok(walks.log.some((l) => l.startsWith("detour")));
  bot.entity.position = new Vec3(0.5, 70, 0.5);
  const lost = await followTrail(ctxOf(bot), { x: 0, y: 60, z: -100 }, memoryWalks(bot, (n) => n >= 3), "goTo (0, 60, -100)", 300_000);
  assert.ok(lost);
  assert.match(String(lost.lost), /no path to .*today's walk to .*no way to/);
  assert.ok(lost.walked < lost.total);
  assert.match(trailWords(lost.walked, lost.total, lost.lost), /^followed the known way: \d+ of \d+ blocks; then lost it/);
});

test("25e: a leg never cuts the way's corner (round a lava pool): it aims at the corner first", () => {
  // East 6, north 6: 12 along, under LEG_AHEAD, but the corner is off the straight line to the end.
  const l = simplifyTrail([...line(c(0, 64, 0), c(6, 64, 0)), ...line(c(6, 64, 0), c(6, 64, -6)).slice(1)]);
  const route = trailRoute([piece("l", [...l, c(6, 64, -40)].map((p, i, all) => (i < all.length - 1 ? p : p)), 1)], { x: 0.5, y: 64, z: 0.5 }, { x: 6, y: 64, z: -40 });
  assert.ok(route);
  const leg = nextLeg(route, 0, { x: 0.5, y: 64, z: 0.5 });
  assert.ok(leg && leg !== "end");
  assert.deepEqual(route.points[leg.aim], { x: 6, y: 64, z: 0, via: "walk" });
  // Points in a line (a step up on the way) are one leg.
  const steps = [c(0, 64, 0), c(4, 64, 0), c(5, 65, 0), c(12, 65, 0), c(40, 65, 0)];
  const straight = trailRoute([piece("s", steps, 1)], { x: 0.5, y: 64, z: 0.5 }, { x: 40, y: 65, z: 0 });
  assert.ok(straight);
  const one = nextLeg(straight, 0, { x: 0.5, y: 64, z: 0.5 });
  assert.ok(one && one !== "end");
  assert.equal(straight.points[one.aim].x, 12);
});

test("25e: a leg that reached its point (in a cell beside it) stands on it: no rejoin to the same point again", () => {
  const route = trailRoute([piece("w", simplifyTrail(roundTheLake()), 1)], { x: 0.5, y: 70, z: 0.5 }, { x: 0, y: 60, z: -100 });
  assert.ok(route);
  const p = route.points[1];
  // The goal met one cell short and at the cell's far side: 2.3 off the point's middle.
  const here = { x: p.x - 1 + 0.05, y: p.y, z: p.z + 0.95 };
  const without = nextLeg(route, 0, here);
  const withReached = nextLeg(route, 0, here, 1);
  assert.ok(withReached && withReached !== "end");
  assert.equal(withReached.at, 1);
  assert.equal(withReached.rejoin, false);
  assert.ok(without === null || without === "end" || without.at <= 1);
});

test("25e: the route over a full book of the world's points takes well under a second", () => {
  let seed = 7;
  const rand = (): number => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const pieces: TrailPiece[] = [];
  let total = 0;
  let k = 0;
  while (total < TRAIL_POINTS_MAX - 200) {
    const pts: Cell[] = [c(Math.floor(rand() * 2000) - 1000, 64 + Math.floor(rand() * 4), Math.floor(rand() * 2000) - 1000)];
    for (let i = 0; i < 150; i++) {
      const last = pts[pts.length - 1];
      pts.push(c(last.x + Math.floor(rand() * 25) - 12, last.y + (rand() < 0.2 ? Math.floor(rand() * 3) - 1 : 0), last.z + Math.floor(rand() * 25) - 12));
    }
    pieces.push(piece(`p${k++}`, pts, k));
    total += pts.length;
  }
  const from = pieces[0].points[0];
  const to = pieces[pieces.length - 1].points[100];
  const t0 = performance.now();
  trailRoute(pieces, { x: from.x + 0.5, y: from.y, z: from.z + 0.5 }, { x: to.x, y: to.y, z: to.z });
  const ms = performance.now() - t0;
  assert.ok(ms < 1500, `${Math.round(ms)} ms for ${total} points`);
});

test("25e: out of goTo's time on the known way: a timeout that says how far along it came", async () => {
  const bot = fakeBot();
  const b = bot as unknown as Bot;
  forgetTrails(b);
  setTrailPieces(b, [piece("w", simplifyTrail(roundTheLake()), 1)]);
  bot.entity.position = new Vec3(0.5, 70, 0.5);
  let n = 0;
  const slow: TrailWalks = {
    leg: async (goal) => {
      const g = goal as unknown as { x: number; y: number; z: number };
      if (++n === 3) {
        await new Promise((r) => setTimeout(r, 60));
        throw new ActionError("timeout", "a leg did not finish");
      }
      bot.entity.position = new Vec3(g.x + 0.5, g.y, g.z + 0.5);
    },
    detour: async () => {
      throw new ActionError("unreachable", "no");
    }
  };
  await assert.rejects(followTrail(ctxOf(bot), { x: 0, y: 60, z: -100 }, slow, "goTo (0, 60, -100)", 50), (e: unknown) => e instanceof ActionError && e.code === "timeout" && /followed the known way: \d+ of \d+ blocks/.test(e.message));
});

test("25e: nav's tick records only a body's bot (watchTrails); a death read in the tick ends the piece, the next begins at the respawn", () => {
  const bot = fakeBot();
  const b = bot as unknown as Bot;
  forgetTrails(b);
  bot.entity.position = new Vec3(0.5, 64, 0.5);
  trailTick(b);
  bot.entity.position = new Vec3(1.5, 64, 0.5);
  trailTick(b);
  assert.equal(trailPieces(b).length, 0);
  watchTrails(b);
  assert.equal(bot.listenerCount("physicsTick"), 0);
  assert.equal(bot.listenerCount("death"), 0);
  for (let x = 0; x <= 5; x++) {
    bot.entity.position = new Vec3(x + 0.5, 64, 0.5);
    trailTick(b);
  }
  (bot as unknown as { health: number }).health = 0;
  trailTick(b);
  (bot as unknown as { health: number }).health = 20;
  bot.entity.position = new Vec3(100.5, 64, 0.5);
  trailTick(b);
  bot.entity.position = new Vec3(101.5, 64, 0.5);
  trailTick(b);
  const pieces = trailPieces(b);
  assert.deepEqual(pieces.map((p) => [p.from, p.to]), [["start", "death"], ["respawn", null]]);
});
