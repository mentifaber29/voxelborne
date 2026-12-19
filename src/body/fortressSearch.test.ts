import assert from "node:assert/strict";
import { test } from "node:test";
import { COMPASS, HOP_MAX, backPlace, compassIndex, headingVector, hopToward, legLength, legTurn, listAreaOptions, mostOpenHeading, openMemory, pickVantages, poorView, scoreVantage, type FloorCell, type ScoreContext } from "./fortressSearch";
import { SeenSpace } from "./openSpace";
import { defaultArea } from "./searchChoice";
import { BEFORE_MS, SearchedGround } from "./searchedGround";

const ctx = (over: Partial<ScoreContext> = {}): ScoreContext => ({ here: { x: 0.5, y: 64, z: 0.5 }, heading: headingVector(2), visited: [], failed: [], avoid: [], ...over });
const floor = (x: number, y: number, z: number, name = "netherrack"): FloorCell => ({ x, y, z, floor: name });

test("compass headings: north is -z, clockwise, names both ways", () => {
  assert.deepEqual(headingVector(0), { x: 0, z: -1 });
  assert.deepEqual(headingVector(2), { x: 1, z: 0 });
  assert.deepEqual(headingVector(4), { x: 0, z: 1 });
  assert.deepEqual(headingVector(6), { x: -1, z: 0 });
  assert.equal(compassIndex("North-East"), 1);
  assert.equal(compassIndex("south west"), 5);
  assert.equal(compassIndex("up"), null);
  assert.equal(COMPASS[compassIndex("west")!], "west");
});

test("the legs grow as an expanding square: 1, 1, 2, 2, 3, 3 times the base", () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((leg) => legLength(leg, 160)), [160, 160, 320, 320, 480, 480]);
});

test("a vantage along the leg at a fortress's height beats one off to the side, one low down and one behind", () => {
  const s = ctx();
  const ahead = scoreVantage(floor(50, 70, 0), s)!;
  const aside = scoreVantage(floor(30, 70, 30), s)!;
  const low = scoreVantage(floor(50, 42, 0), s)!;
  assert.equal(scoreVantage(floor(50, 38, 0), s), null, "ahead none below 40");
  assert.notEqual(scoreVantage(floor(50, 38, 0), { ...s, cone: 180 }), null, "any way at all down to 36");
  assert.ok(ahead > aside, `${ahead} > ${aside}`);
  assert.ok(ahead > low + 15, `low down is a poor vantage: ${ahead} against ${low}`);
  assert.equal(scoreVantage(floor(50, 34, 0), s), null, "the lava sea's shore is none");
  assert.equal(scoreVantage(floor(-40, 70, 0), s), null, "behind");
  assert.equal(scoreVantage(floor(5, 70, 0), s), null, "too near to be a step");
  assert.equal(scoreVantage(floor(90, 70, 0), s), null, "beyond what the eyes see in the fog");
  assert.equal(scoreVantage(floor(20, 70, 40), s), null, "outside the cone");
});

test("visited, failed and a bastion's surroundings count against a vantage; basalt too", () => {
  const plain = scoreVantage(floor(50, 70, 0), ctx())!;
  assert.equal(scoreVantage(floor(50, 70, 0), ctx({ visited: [{ x: 45, y: 70, z: 3 }] })), null, "the same spot again");
  const near = scoreVantage(floor(50, 70, 0), ctx({ visited: [{ x: 35, y: 70, z: 5 }] }));
  assert.ok(near !== null && near < plain - 20, `near one visited: ${near} against ${plain}`);
  assert.equal(scoreVantage(floor(50, 70, 0), ctx({ failed: [{ x: 48, y: 70, z: 2 }] })), null);
  assert.equal(scoreVantage(floor(50, 70, 0), ctx({ avoid: [{ x: 60, y: 70, z: 10 }] })), null, "a bastion's ground");
  assert.ok(scoreVantage(floor(50, 70, 0, "basalt"), ctx())! < plain);
  // The lava sea's shore never, whatever the cone.
  assert.equal(scoreVantage(floor(50, 34, 0), ctx()), null);
  assert.equal(scoreVantage(floor(50, 34, 0), ctx({ cone: 180 })), null);
  // Any way at all: behind too, but the way along the leg first.
  const back = scoreVantage(floor(-40, 70, 0), ctx({ cone: 180 }));
  const side = scoreVantage(floor(0, 70, 40), ctx({ cone: 180 }));
  assert.ok(back !== null && side !== null && side > back, `side ${side} before back ${back}`);
  // A lead toward a sound: only near ones.
  assert.equal(scoreVantage(floor(50, 70, 0), ctx({ far: 32 })), null);
  assert.notEqual(scoreVantage(floor(30, 70, 0), ctx({ far: 32 })), null);
});

test("a vantage far below the feet costs the way back up", () => {
  const level = scoreVantage(floor(40, 66, 0), ctx({ here: { x: 0.5, y: 90, z: 0.5 } }))!;
  const deep = scoreVantage(floor(40, 52, 0), ctx({ here: { x: 0.5, y: 90, z: 0.5 } }))!;
  assert.ok(level > deep, `${level} > ${deep}`);
});

test("pickVantages: the best first, not two of the same spot", () => {
  const cells = [floor(50, 70, 0), floor(51, 70, 0), floor(52, 70, 1), floor(40, 70, 0), floor(60, 70, 5), floor(-30, 70, 0)];
  const picks = pickVantages(cells, ctx(), 4);
  assert.ok(picks.length >= 2);
  assert.ok(picks[0].score >= picks[1].score);
  for (let i = 0; i < picks.length; i++) for (let j = 0; j < i; j++) assert.ok(Math.hypot(picks[i].x - picks[j].x, picks[i].z - picks[j].z) >= 8);
  assert.ok(picks.every((p) => p.x > 0), "none behind");
});

test("mostOpenHeading: the way with the most good floor far off", () => {
  const cells: FloorCell[] = [];
  for (let i = 0; i < 30; i++) cells.push(floor(-2 + (i % 5), 70, -40 - i)); // north
  for (let i = 0; i < 10; i++) cells.push(floor(40 + i, 70, 0)); // east
  for (let i = 0; i < 40; i++) cells.push(floor(0, 30, 40 + i)); // south, down by the lava sea
  assert.equal(mostOpenHeading(cells, { x: 0.5, y: 64, z: 0.5 }), 0);
});

test("poorView: low feet, or few good floors far off in sight, is worth a look from a pillar", () => {
  const wide: FloorCell[] = [];
  for (let i = 0; i < 60; i++) wide.push(floor(30 + i, 60, (i % 7) - 3));
  assert.equal(poorView(wide, { x: 0.5, y: 64, z: 0.5 }), false);
  assert.equal(poorView(wide, { x: 0.5, y: 40, z: 0.5 }), true, "down by the lava sea");
  assert.equal(poorView(wide.slice(0, 20), { x: 0.5, y: 64, z: 0.5 }), true, "a small cave");
  const near = wide.map((f) => ({ ...f, x: f.x - 25 }));
  assert.equal(poorView(near.filter((f) => Math.abs(f.x) < 20), { x: 0.5, y: 64, z: 0.5 }), true, "only near floors");
});

test("hopToward (5q): a vantage further than 24 across is walked to by a floor in sight on the way", () => {
  const here = { x: 0.5, y: 64, z: 0.5 };
  const vantage = { x: 60, y: 66, z: 0 };
  const been = { visited: [], failed: [] };
  const floors = [floor(20, 64, 0), floor(14, 64, 10), floor(18, 64, -2), floor(30, 64, 0), floor(-20, 64, 0), floor(20, 50, 0), floor(5, 64, 0)];
  const hop = hopToward(floors, here, vantage, been)!;
  assert.deepEqual({ x: hop.x, z: hop.z }, { x: 20, z: 0 }, "the nearest the vantage within 24, on the straight way");
  // Within 24 the walk goes to the vantage itself.
  assert.equal(hopToward(floors, here, { x: 20, y: 64, z: 5 }, been), null);
  assert.ok(HOP_MAX <= 24, "within nav's whole-plan threshold");
  // Not far below the lower of the two, not behind, not one reached or failed.
  assert.equal(hopToward([floor(20, 50, 0), floor(-20, 64, 0)], here, vantage, been), null);
  assert.equal(hopToward([floor(20, 64, 0)], here, vantage, { visited: [{ x: 21, y: 64, z: 1 }], failed: [] }), null);
  assert.equal(hopToward([floor(20, 64, 0)], here, vantage, { visited: [], failed: [{ x: 20, y: 64, z: 0 }] }), null);
  // Nothing that brings it 8 nearer: none (a floor beside the way).
  assert.equal(hopToward([floor(0, 64, 20)], here, vantage, been), null);
});

// 9a: the memory of searched ground for the whole stay.
test("9a: the memory is kept across calls, `fresh` and a call far off: the legs start again, where it has been stays", () => {
  const here = { x: 100.5, y: 64, z: 100.5 };
  const first = openMemory(undefined, "the_nether", here, false);
  // The ground on a clock: searched before is 20 s ago or longer.
  let clock = 1_000_000;
  first.memory.ground = new SearchedGround(() => clock);
  assert.equal(first.how, "new");
  const m = first.memory;
  m.visited.push({ x: 140, y: 64, z: 100 });
  m.failed.push({ x: 90, y: 60, z: 140 });
  m.ground.addWalked(130, 100);
  clock += BEFORE_MS;
  m.way = [{ x: 100, y: 64, z: 100 }, { x: 140, y: 64, z: 100 }];
  m.space = new SeenSpace();
  m.leg = 7;
  m.heading = 3;
  m.stalled = 2;
  m.turnSpot = { x: 140, z: 100 };
  m.target = { x: 180, y: 64, z: 100, how: "walk", label: "A", fails: 0, rounds: 1 };
  m.last = { x: 140, y: 64, z: 100 };
  // The next call where the last ended: the same memory, legs and all.
  const kept = openMemory(m, "the_nether", { x: 141, y: 64, z: 101 }, false);
  assert.equal(kept.how, "kept");
  assert.equal(kept.memory, m);
  assert.equal(m.leg, 7);
  // `fresh`: the legs from here again, nothing of where it has been forgotten (5v to 8z forgot it all).
  const space = m.space;
  const again = openMemory(m, "the_nether", { x: 141, y: 64, z: 101 }, true);
  assert.equal(again.how, "legs again");
  assert.equal(again.memory, m);
  assert.deepEqual([m.leg, m.heading, m.stalled, m.target, m.turnSpot], [0, -1, 0, undefined, undefined]);
  assert.deepEqual(m.legFrom, { x: 141, z: 101 });
  assert.equal(m.visited.length, 1);
  assert.equal(m.failed.length, 1);
  assert.equal(m.way.length, 2);
  assert.equal(m.space, space, "the sketch's memory of what the eyes saw");
  assert.equal(m.ground.shareAt(130, 100), 1, "the ground walked");
  // 160 and more from where the last call ended: the same.
  m.leg = 4;
  const far = openMemory(m, "the_nether", { x: 400, y: 64, z: 101 }, false);
  assert.equal(far.how, "legs again");
  assert.equal(m.leg, 0);
  assert.equal(m.visited.length, 1);
  // Another dimension's memory is none of the Nether's.
  assert.equal(openMemory({ ...m, dimension: "overworld" }, "the_nether", here, false).how, "new");
});

test("9a: the stalled leg turns once toward ground not searched, not again at the same spot", () => {
  const none = (): number[] => [0, 0, 0, 0, 0, 0, 0, 0];
  const O = { x: 1, z: 1 };
  const eastSearched = (): number[] => [0, 0, 1, 0.8, 0, 0, 0, 0];
  // Nothing to turn for.
  assert.deepEqual(legTurn({ heading: 0 }, O, false, false, none), { spun: false });
  // Stalled heading north: the right turn, east, when nothing is searched; west when east was searched.
  assert.equal(legTurn({ heading: 0 }, O, false, true, none).way, 2);
  assert.equal(legTurn({ heading: 0 }, O, false, true, eastSearched).way, 6);
  // Stalled again at the spot where the last leg turned (not left since): no turn there; 8 or more from it, a turn.
  assert.deepEqual(legTurn({ heading: 6, turnSpot: { x: 0, z: 0 } }, O, false, true, none), { spun: true });
  assert.equal(legTurn({ heading: 6, turnSpot: { x: 0, z: 0 } }, { x: 9, z: 0 }, false, true, none).way, 0);
  // But a leg that ran its length, or one told to turn (a tunnel's end, back to an open place), turns.
  assert.equal(legTurn({ heading: 6, turnSpot: { x: 0, z: 0 } }, O, true, false, none).way, 0);
  assert.equal(legTurn({ heading: 6, turn: true, turnSpot: { x: 0, z: 0 } }, O, false, false, none).way, 0);
  // 9a: only among the ways open in sight; in a body of rock (none open) the right turn, whatever is unseen.
  assert.equal(legTurn({ heading: 0 }, O, false, true, eastSearched, new Set()).way, 2);
  assert.equal(legTurn({ heading: 0 }, O, false, true, eastSearched, new Set([2, 4])).way, 4, "east searched, south open: south");
  // The shares are asked only for a turn.
  let asked = 0;
  legTurn({ heading: 0, turnSpot: { x: 0, z: 0 } }, O, false, true, () => (asked++, none()));
  assert.equal(asked, 0);
});

test("9a: the open areas: one given up from about here is not offered again; the ground beyond counts against one", () => {
  const space = new SeenSpace();
  const here = { x: 0.5, y: 64, z: 0.5 };
  // Two open floors of 12 by 12, one 50 east, one 50 west.
  const patch = (cx: number): FloorCell[] => {
    const out: FloorCell[] = [];
    for (let x = cx - 6; x < cx + 6; x++) for (let z = -6; z < 6; z++) out.push(floor(x, 64, z));
    return out;
  };
  const floors = [...patch(50), ...patch(-50)];
  const been = { visited: [], failed: [], avoid: [] };
  const both = listAreaOptions(floors, here, space, been);
  assert.equal(both.length, 2);
  // Given up from here: not again (z5d's lava area, three times from one spot); given up from elsewhere: offered.
  const east = both.find((o) => o.bearing > 45 && o.bearing < 135)!;
  const failedAreas = [{ at: { x: east.target!.x + 9, y: 64, z: east.target!.z + 5 }, from: { x: 3, y: 64, z: 2 } }];
  assert.equal(listAreaOptions(floors, here, space, { ...been, failedAreas }).length, 1);
  assert.equal(listAreaOptions(floors, here, space, { ...been, failedAreas: [{ ...failedAreas[0], from: { x: 80, y: 64, z: 40 } }] }).length, 2);
  // The ground beyond the east one searched before: the west one first, and the text says so.
  let clock = 1_000_000;
  const ground = new SearchedGround(() => clock);
  for (let x = 60; x < 200; x++) for (let z = -80; z < 80; z++) ground.addSeen(x, z);
  // Seen just now (the look of this moment): it counts for nothing yet, the east one first by its own numbers.
  assert.equal(listAreaOptions(floors, here, space, { ...been, ground }).every((o) => o.searched === 0), true);
  clock += BEFORE_MS;
  const weighed = listAreaOptions(floors, here, space, { ...been, ground });
  assert.ok(weighed[0].bearing > 225 && weighed[0].bearing < 315, `west first: ${weighed.map((o) => o.text).join(" | ")}`);
  assert.match(weighed.find((o) => o.bearing < 180)!.text, /the ground beyond it \d+ % searched before/);
  assert.ok((weighed.find((o) => o.bearing < 180)!.searched ?? 0) > 0.6);
  assert.equal(weighed[0].searched, 0);
  // The default rule weighs it as well: of two areas alike the one with new ground beyond.
  const alike = (searched: number, label: string, bearing: number) => ({ label, kind: "area" as const, text: label, heading: 2, bearing, target: { x: 1, y: 64, z: 1 }, distance: 50, lava: 0, openness: 0.5, cells: 400, searched });
  assert.equal(defaultArea([alike(0.9, "A", 90), alike(0, "B", 100)], 90, 60)?.label, "B");
  assert.equal(defaultArea([alike(0, "A", 90), alike(0, "B", 100)], 90, 60)?.label, "A", "without it the nearer way");
  // Only a tie-break: a clearly better area (here 16 points more open, the bisect south start's case of a far bigger one) wins with all beyond it searched.
  assert.equal(defaultArea([{ ...alike(1, "A", 90), openness: 0.9 }, { ...alike(0, "B", 90), openness: 0.5 }], 90, 60)?.label, "A");
});

test("9a: R, back to the last open place: not one given up from about here (nor one failed, nor one within 16)", () => {
  const here = { x: 0.5, y: 50, z: 0.5 };
  const places = [{ x: -60, y: 61, z: 0 }, { x: -40, y: 65, z: 5 }, { x: -10, y: 60, z: 0 }];
  assert.deepEqual(backPlace(places, here, [], []), { x: -40, y: 65, z: 5 }, "the latest 16 or more off");
  // R given up from here at an open place 13 off the latest: the one before it.
  const givenUp = [{ at: { x: -32, y: 61, z: 4 }, from: { x: 3, y: 48, z: 1 } }];
  assert.deepEqual(backPlace(places, here, [], givenUp), { x: -60, y: 61, z: 0 });
  // Given up from elsewhere: offered as before.
  assert.deepEqual(backPlace(places, here, [], [{ ...givenUp[0], from: { x: 60, y: 48, z: 0 } }]), { x: -40, y: 65, z: 5 });
  assert.deepEqual(backPlace(places, here, [{ x: -40, y: 65, z: 6 }], []), { x: -60, y: 61, z: 0 }, "failed within 4");
  assert.equal(backPlace(places, here, [], [...givenUp, { at: { x: -60, y: 61, z: 0 }, from: here }]), undefined);
});
