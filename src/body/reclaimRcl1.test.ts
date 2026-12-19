// Round rcl1 (docs/phases/rcl1.md): mc.gatherFood walks back only to a furnace load the body fetches back. The owner's order
// of 2026-12-08 ("Yes, then fix it") on 24d2's open point 13: letLoadsGo (7x, the model's leaveLoad: true) marked the load
// let go, and gatherFood's reclaimLoad still took it back and backToLoad walked 74 to 231 blocks to it. The pure decision
// (reclaimChoice) on both arms (fetchableOnly off: the line; on: the fix), and reclaimLoad on a bot's book of loads: a load
// let go, one left at a death and an empty one are not reclaimed, under way or left; one left by a flight or a cut is, within
// the walk's reach (gatherFood's LOAD_BACK_WITHIN, 160) and not beyond.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { cookLoad, cookingLine, forgetCooking, letLoadsGo, loadNotes, noteSmeltLeft, reclaimChoice, reclaimKnobs, reclaimLoad, type CookLoad } from "./cook";
import { LOAD_BACK_WITHIN } from "./gatherFood";

/** A body's own load of beef, as cookNow starts it (6 in the furnace, none taken out). */
function load(over: Partial<CookLoad> = {}): CookLoad {
  return { at: { x: 0, y: 64, z: 0 }, dimension: "overworld", kind: "furnace", ours: true, input: "beef", count: 6, taken: 0, since: 1_000_000, inAtSince: 6, fuelItems: 8, ...over };
}

/** Distances by load: each load's own `at.x` read as its distance from the bot (the pure decision is given them). */
const byX = (l: CookLoad): number => l.at.x;
const at = (x: number, over: Partial<CookLoad> = {}): CookLoad => load({ at: { x, y: 64, z: 0 }, ...over });

test("rcl1: the walk's reach is 160 (gatherFood's LOAD_BACK_WITHIN) and the knob is on by default", () => {
  assert.equal(LOAD_BACK_WITHIN, 160);
  assert.equal(reclaimKnobs.fetchableOnly, (process.env.RECLAIM_RCL1 ?? "on").trim().toLowerCase() !== "off");
});

test("rcl1: a load left behind that was let go (leaveLoad) is not reclaimed; on the line it is", () => {
  const left = [at(74, { letGo: true, cut: true, backCut: true })];
  const fix = reclaimChoice(null, left, byX, LOAD_BACK_WITHIN, true);
  assert.deepEqual(fix, { load: null, fromLeft: -1, setAside: false });
  const line = reclaimChoice(null, left, byX, LOAD_BACK_WITHIN, false);
  assert.equal(line.load, left[0], "the line: 74 blocks back to it");
  assert.equal(line.fromLeft, 0);
});

test("rcl1: a load left at a death is not reclaimed; on the line it is", () => {
  const left = [at(120, { death: true })];
  assert.equal(reclaimChoice(null, left, byX, LOAD_BACK_WITHIN, true).load, null);
  assert.equal(reclaimChoice(null, left, byX, LOAD_BACK_WITHIN, false).load, left[0]);
});

test("rcl1: an empty load (all taken) is not reclaimed; on the line it is", () => {
  const left = [at(40, { taken: 6 })];
  assert.equal(reclaimChoice(null, left, byX, LOAD_BACK_WITHIN, true).load, null);
  assert.equal(reclaimChoice(null, left, byX, LOAD_BACK_WITHIN, false).load, left[0]);
});

test("rcl1: a load left by a flight (or a cut) is reclaimed within 160 and not beyond, on both arms (6n stays)", () => {
  for (const fetchableOnly of [true, false]) {
    assert.equal(reclaimChoice(null, [at(LOAD_BACK_WITHIN)], byX, LOAD_BACK_WITHIN, fetchableOnly).load?.at.x, LOAD_BACK_WITHIN, `at 160 (${fetchableOnly})`);
    assert.equal(reclaimChoice(null, [at(55)], byX, LOAD_BACK_WITHIN, fetchableOnly).load?.at.x, 55, `at 55: gatherFood.itest's batch left in its station (${fetchableOnly})`);
    assert.equal(reclaimChoice(null, [at(LOAD_BACK_WITHIN + 1)], byX, LOAD_BACK_WITHIN, fetchableOnly).load, null, `at 161 (${fetchableOnly})`);
    assert.equal(reclaimChoice(null, [at(30, { dimension: "the_nether" })], () => Infinity, LOAD_BACK_WITHIN, fetchableOnly).load, null, `in another world (${fetchableOnly})`);
  }
  // The nearest of the fetchable ones; a nearer one let go is passed over (the line takes the nearer).
  const left = [at(150), at(20, { letGo: true }), at(90), at(60, { death: true })];
  const fix = reclaimChoice(null, left, byX, LOAD_BACK_WITHIN, true);
  assert.equal(fix.load, left[2]);
  assert.equal(fix.fromLeft, 2);
  assert.equal(reclaimChoice(null, left, byX, LOAD_BACK_WITHIN, false).load, left[1]);
});

test("rcl1: the same for the load under way: one let go, left at a death or empty is set aside, not walked to; one not let go is (at any distance, as 6n built it)", () => {
  for (const not of [{ letGo: true }, { death: true }, { taken: 6 }]) {
    const under = at(30, not);
    const fix = reclaimChoice(under, [], byX, LOAD_BACK_WITHIN, true);
    assert.deepEqual(fix, { load: null, fromLeft: -1, setAside: true }, JSON.stringify(not));
    // A load left by a flight within the reach is taken up in its place.
    const flight = at(100);
    const instead = reclaimChoice(under, [at(140, { letGo: true }), flight], byX, LOAD_BACK_WITHIN, true);
    assert.equal(instead.load, flight, JSON.stringify(not));
    assert.equal(instead.fromLeft, 1);
    assert.equal(instead.setAside, true);
    // The line: the load under way, whatever it is.
    assert.deepEqual(reclaimChoice(under, [flight], byX, LOAD_BACK_WITHIN, false), { load: under, fromLeft: -1, setAside: false }, JSON.stringify(not));
  }
  for (const fetchableOnly of [true, false]) {
    const under = at(300);
    assert.deepEqual(reclaimChoice(under, [at(10)], byX, LOAD_BACK_WITHIN, fetchableOnly), { load: under, fromLeft: -1, setAside: false }, `not let go (${fetchableOnly})`);
  }
});

/** A bot with a book: where it stands and the death event (smeltBack7x.test's). */
function fakeBot(pos: { x: number; y: number; z: number }): { bot: never; emit(event: string): void; move(to: { x: number; y: number; z: number }): void } {
  const listeners = new Map<string, Array<(...args: unknown[]) => void>>();
  const b = {
    entity: { position: new Vec3(pos.x, pos.y, pos.z) },
    game: { dimension: "minecraft:overworld" },
    health: 20,
    food: 20,
    inventory: { slots: [] as unknown[] },
    on: (event: string, fn: (...args: unknown[]) => void) => listeners.set(event, [...(listeners.get(event) ?? []), fn]),
    emit: (event: string, ...args: unknown[]) => {
      for (const fn of listeners.get(event) ?? []) fn(...args);
      return true;
    }
  };
  return { bot: b as never, emit: (event) => b.emit(event), move: (to) => (b.entity.position = new Vec3(to.x, to.y, to.z)) };
}

const A = { x: 1000, y: 64, z: 1000 };
const B = { x: 1000, y: 64, z: 1150 };
const smelt = (where: { x: number; y: number; z: number }): Parameters<typeof noteSmeltLeft>[1] => ({ at: where, ours: true, input: "beef", inputLeft: 5, out: 1, output: "cooked_beef", fuel: { name: "coal", count: 1 } });

/** Each case on both arms: the knob set for it and put back. */
function withKnob(on: boolean, fn: () => void): void {
  const was = reclaimKnobs.fetchableOnly;
  reclaimKnobs.fetchableOnly = on;
  try {
    fn();
  } finally {
    reclaimKnobs.fetchableOnly = was;
  }
}

test("rcl1, the book: a load under way let go (leaveLoad) 90 blocks off is not reclaimed, set aside and still named; on the line it is walked to", () => {
  withKnob(true, () => {
    const f = fakeBot({ x: A.x + 90.5, y: 64, z: A.z + 0.5 });
    forgetCooking(f.bot);
    const l = noteSmeltLeft(f.bot, smelt(A));
    assert.equal(cookLoad(f.bot), l, "under way");
    assert.match(letLoadsGo(f.bot), /^6 beef in the furnace at \(1000, 64, 1000\)$/);
    assert.equal(reclaimLoad(f.bot, LOAD_BACK_WITHIN), null);
    assert.equal(cookLoad(f.bot), null, "no longer under way: the batch's station is free");
    assert.equal(loadNotes(f.bot).length, 1, "Known places still hold it");
    assert.match(cookingLine(f.bot), /left behind: 6 beef .* in the furnace at \(1000, 64, 1000\), 90 blocks away, with its fuel \(coal\); left on purpose \(leaveLoad\)/);
    assert.equal(reclaimLoad(f.bot, LOAD_BACK_WITHIN), null, "and not at the next step either");
  });
  withKnob(false, () => {
    const f = fakeBot({ x: A.x + 90.5, y: 64, z: A.z + 0.5 });
    forgetCooking(f.bot);
    const l = noteSmeltLeft(f.bot, smelt(A));
    letLoadsGo(f.bot);
    assert.equal(reclaimLoad(f.bot, LOAD_BACK_WITHIN), l, "the line: walked back to");
  });
});

test("rcl1, the book: a load left at a death is not reclaimed; a load left by a flight within 160 is taken up in place of one let go", () => {
  withKnob(true, () => {
    const f = fakeBot({ x: A.x + 0.5, y: 64, z: A.z + 40.5 });
    forgetCooking(f.bot);
    noteSmeltLeft(f.bot, smelt(A));
    f.emit("death");
    assert.equal(reclaimLoad(f.bot, LOAD_BACK_WITHIN), null);
    assert.equal(cookLoad(f.bot), null);
    assert.equal(loadNotes(f.bot)[0]?.death, true, "named as the death's");
    // A let go under way, a load left by a flight (cut short at B) 110 blocks from the bot: that one is the load walked to.
    const g = fakeBot({ x: A.x + 0.5, y: 64, z: A.z + 40.5 });
    forgetCooking(g.bot);
    const a = noteSmeltLeft(g.bot, smelt(A));
    letLoadsGo(g.bot);
    const b = noteSmeltLeft(g.bot, smelt(B));
    assert.equal(cookLoad(g.bot), a, "the let-go one still under way");
    assert.equal(reclaimLoad(g.bot, LOAD_BACK_WITHIN), b);
    assert.equal(cookLoad(g.bot), b);
    assert.equal(loadNotes(g.bot).length, 2, "the let-go one kept with the loads left behind");
    // Beyond 160 (the bot 175 from B): not that one either.
    const h = fakeBot({ x: A.x + 0.5, y: 64, z: A.z - 25.5 });
    forgetCooking(h.bot);
    noteSmeltLeft(h.bot, smelt(A));
    letLoadsGo(h.bot);
    noteSmeltLeft(h.bot, smelt(B));
    assert.equal(reclaimLoad(h.bot, LOAD_BACK_WITHIN), null);
  });
  withKnob(false, () => {
    const f = fakeBot({ x: A.x + 0.5, y: 64, z: A.z + 40.5 });
    forgetCooking(f.bot);
    const l = noteSmeltLeft(f.bot, smelt(A));
    f.emit("death");
    assert.equal(reclaimLoad(f.bot, LOAD_BACK_WITHIN), l, "the line: back to the death's load");
  });
});

test("rcl1, the book: a load not let go (a cut, a flight) is reclaimed on both arms, under way or left behind within the reach", () => {
  for (const on of [true, false]) {
    withKnob(on, () => {
      // gatherFood.itest's batch left in its station: the call cut, the bot 55 off.
      const f = fakeBot({ x: A.x + 55.5, y: 64, z: A.z + 0.5 });
      forgetCooking(f.bot);
      const l = noteSmeltLeft(f.bot, smelt(A));
      assert.equal(reclaimLoad(f.bot, LOAD_BACK_WITHIN), l, `under way (${on})`);
      assert.equal(cookLoad(f.bot), l);
      // Left behind: one at B left while the load at A was under way; A let go (the model's leaveLoad), B not; the bot 110 from B.
      const g = fakeBot({ x: A.x + 0.5, y: 64, z: A.z + 40.5 });
      forgetCooking(g.bot);
      noteSmeltLeft(g.bot, smelt(A));
      const b = noteSmeltLeft(g.bot, smelt(B));
      letLoadsGo(g.bot);
      b.letGo = false;
      assert.equal(reclaimLoad(g.bot, LOAD_BACK_WITHIN)?.at.z, on ? B.z : A.z, `the line takes the one under way, let go; the fix the one at B (${on})`);
    });
  }
});
