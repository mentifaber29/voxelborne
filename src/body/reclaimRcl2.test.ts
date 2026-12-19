// Round rcl2 (docs/phases/rcl2.md), rcl1's open point 1: mc.gatherFood's walk back to a load left behind beyond LEFT_AT (48)
// took nothing, because the cook watcher set the load it had just been made the one under way aside again on the walk, and
// cookAll at the station found none under way (rcl1's drill: 0 meals from the furnace in 16 of 16 reps at 100 blocks). The fix
// (walkBackKnobs.atStation): the load backToLoad walked to is taken up again as the load under way once its station is at
// hand, when none is under way and it is still one the body fetches back (rcl1's fetchable). The pure decision
// (takesUpAtStation) on both arms, the knob's default, and takeUpAtStation on a bot's book of loads.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { cookLoad, forgetCooking, loadNotes, noteSmeltLeft, releaseBodyLoad, takeUpAtStation, takesUpAtStation, walkBackKnobs, type CookLoad } from "./cook";

/** A body's own load of beef, as cookNow starts it (6 in the furnace, none taken out). */
function load(over: Partial<CookLoad> = {}): CookLoad {
  return { at: { x: 0, y: 64, z: 0 }, dimension: "overworld", kind: "furnace", ours: true, input: "beef", count: 6, taken: 0, since: 1_000_000, inAtSince: 6, fuelItems: 8, ...over };
}

test("rcl2: the knob is on unless WALK_BACK_RCL2 says off", () => {
  assert.equal(walkBackKnobs.atStation, (process.env.WALK_BACK_RCL2 ?? "on").trim().toLowerCase() !== "off");
});

test("rcl2: at its station the load walked to is taken up again when none is under way and it is fetchable; not on the line", () => {
  const l = load();
  assert.equal(takesUpAtStation(null, l, true), true, "set aside on the walk: taken up again");
  assert.equal(takesUpAtStation(l, l, true), false, "still under way (within LEFT_AT all the way): nothing to do");
  assert.equal(takesUpAtStation(load({ at: { x: 9, y: 64, z: 0 } }), l, true), false, "another under way: left as it is");
  assert.equal(takesUpAtStation(null, l, false), false, "the line");
  // rcl1's fetchable holds: one let go, the death's or an empty one is never taken up (it is never walked to either).
  for (const not of [{ letGo: true }, { death: true }, { taken: 6 }]) assert.equal(takesUpAtStation(null, load(not), true), false, JSON.stringify(not));
});

/** A bot with a book, where it stands (reclaimRcl1.test's). */
function fakeBot(pos: { x: number; y: number; z: number }): { bot: never } {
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
  return { bot: b as never };
}

const A = { x: 1000, y: 64, z: 1000 };
const B = { x: 1000, y: 64, z: 1150 };
const smelt = (where: { x: number; y: number; z: number }): Parameters<typeof noteSmeltLeft>[1] => ({ at: where, ours: true, input: "beef", inputLeft: 5, out: 1, output: "cooked_beef", fuel: { name: "coal", count: 1 } });

function withKnob(on: boolean, fn: () => void): void {
  const was = walkBackKnobs.atStation;
  walkBackKnobs.atStation = on;
  try {
    fn();
  } finally {
    walkBackKnobs.atStation = was;
  }
}

/** The book as the walk leaves it: the load at A set aside with the loads left behind (as the watcher's LEFT_AT move does), none under way. */
function setAside(f: { bot: never }): CookLoad {
  forgetCooking(f.bot);
  noteSmeltLeft(f.bot, smelt(B));
  const a = noteSmeltLeft(f.bot, smelt(A));
  releaseBodyLoad(f.bot);
  assert.equal(cookLoad(f.bot), null);
  return a;
}

test("rcl2, the book: at the station the load set aside on the walk is the load under way again, once, and out of the loads left behind", () => {
  withKnob(true, () => {
    const f = fakeBot({ x: A.x + 2.5, y: 64, z: A.z + 0.5 });
    const a = setAside(f);
    assert.equal(takeUpAtStation(f.bot, a), true);
    assert.equal(cookLoad(f.bot), a);
    assert.equal(loadNotes(f.bot).filter((n) => n.position.x === A.x && n.position.z === A.z).length, 1, "named once (under way, not left as well)");
    assert.equal(takeUpAtStation(f.bot, a), true, "again: already under way");
    assert.equal(cookLoad(f.bot), a);
  });
});

test("rcl2, the book: on the line it is not taken up at the station (cookAll finds none under way); a load let go never is", () => {
  withKnob(false, () => {
    const f = fakeBot({ x: A.x + 2.5, y: 64, z: A.z + 0.5 });
    const a = setAside(f);
    assert.equal(takeUpAtStation(f.bot, a), false);
    assert.equal(cookLoad(f.bot), null);
  });
  withKnob(true, () => {
    const f = fakeBot({ x: A.x + 2.5, y: 64, z: A.z + 0.5 });
    const a = setAside(f);
    a.letGo = true;
    assert.equal(takeUpAtStation(f.bot, a), false);
    assert.equal(cookLoad(f.bot), null);
  });
});
