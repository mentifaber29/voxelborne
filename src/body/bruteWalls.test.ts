// Round old3b (docs/phases/old3b.md, bruteWalls.ts): the brute's flight holds its no-way end's walls past its limit and is not
// begun from inside walls round the bot; its walls turned toward it first, their roof put again in the hold; the walk out of a
// bastion's zone not begun near it and given way to it; the walls kept while it is within 16. The server measure is
// bruteFlight14g.itest.ts on 14g's recorded bastion floor.
import assert from "node:assert/strict";
import { test } from "node:test";
import { HELD_WALL_KINDS, KEEP_BRUTE_WITHIN, LEAVE_BRUTE_WITHIN, ROOF_AGAIN_MS, ROOF_AGAIN_TRIES, STAIR_AGAIN_MS, STAIR_AGAIN_TRIES, STAIR_CLEAR, WALLS_GOING_UP_MS, heldWallsFlight, keepWalls, knobsOf, leaveCut, limitHoldMs, roofAgain, sideMobs, stairAgain, stayInWalls } from "./bruteWalls";

test("old3b: the knob: on (unset) all six parts, off none, a list those named", () => {
  const all = { hold: true, stay: true, first: true, roof: true, leave: true, keep: true };
  const none = { hold: false, stay: false, first: false, roof: false, leave: false, keep: false };
  assert.deepEqual(knobsOf(undefined), all);
  assert.deepEqual(knobsOf("on"), all);
  assert.deepEqual(knobsOf("off"), none);
  assert.deepEqual(knobsOf("hold,stay"), { ...none, hold: true, stay: true });
  assert.deepEqual(knobsOf(" Roof "), { ...none, roof: true });
  assert.deepEqual(knobsOf("hold,stay,first,roof,leave"), { ...all, keep: false });
});

test("old3b: only the brute's flight holds its walls and stays in them; the knob off, none", () => {
  assert.deepEqual([...HELD_WALL_KINDS], ["piglin_brute"]);
  assert.equal(heldWallsFlight("piglin_brute", true), true);
  for (const kind of ["creeper", "vindicator", "iron_golem", "warden", "zombie"]) assert.equal(heldWallsFlight(kind, true), false, kind);
  assert.equal(heldWallsFlight("piglin_brute", false), false);
  assert.equal(stayInWalls("piglin_brute", true, true), true);
  assert.equal(stayInWalls("piglin_brute", false, true), false, "no walls round the bot: the flight as ever");
  assert.equal(stayInWalls("creeper", true, true), false);
  assert.equal(stayInWalls("piglin_brute", true, false), false);
});

test("old3b: at the flight's limit: the hold's time left and its end while it lasts, a look again while the walls go up, else none", () => {
  const endMs = 4000;
  // 14g's rep: the walls stood at 2 s, the hold's 60 s from there; the limit at 10 s.
  assert.equal(limitHoldMs({ held: true, wallsUp: true, holdLeftMs: 52000, endMs }), 56000);
  assert.equal(limitHoldMs({ held: true, wallsUp: true, holdLeftMs: 0, endMs }), WALLS_GOING_UP_MS);
  assert.equal(limitHoldMs({ held: true, wallsUp: false, holdLeftMs: 0, endMs }), 0, "no walls: the limit as ever");
  assert.equal(limitHoldMs({ held: false, wallsUp: true, holdLeftMs: 52000, endMs }), 0, "another flight's walls: as ever");
});

test("old3b: the walls' sides toward the brutes first, not toward other mobs; the knob off, none", () => {
  const mobs = [{ name: "piglin_brute", distance: 4.5 }, { name: "zombified_piglin", distance: 3 }, { name: "piglin", distance: 6 }];
  assert.deepEqual(sideMobs(mobs, true), [{ name: "piglin_brute", distance: 4.5 }]);
  assert.deepEqual(sideMobs(mobs, false), []);
});

test("old3b: the roof again in the hold: a brute about, the cell to fill, the bot on its feet under it, at its pace and tries", () => {
  // G2 rep 6: the bot on its feet at y 74 in its walls, the roof's cell at 76 open.
  const at = { brute: true, fill: true, onGround: true, headTop: 75.8, roofY: 76, tries: 0, sinceLastMs: 5000 };
  assert.equal(roofAgain(at, true), true);
  assert.equal(roofAgain(at, false), false, "the knob off");
  assert.equal(roofAgain({ ...at, brute: false }, true), false, "no brute: as ever");
  assert.equal(roofAgain({ ...at, fill: false }, true), false, "a roof there, or a mob in its cell");
  assert.equal(roofAgain({ ...at, onGround: false, headTop: 76.35 }, true), false, "in the air of a blow's knockback");
  assert.equal(roofAgain({ ...at, headTop: 76.2 }, true), false, "the body reaches into the cell");
  assert.equal(roofAgain({ ...at, tries: ROOF_AGAIN_TRIES }, true), false);
  assert.equal(roofAgain({ ...at, sinceLastMs: ROOF_AGAIN_MS - 1 }, true), false);
});

test("old3b: the walk out of a bastion's zone is not begun and gives way with a brute within 6, not for other mobs or a brute further off", () => {
  assert.equal(LEAVE_BRUTE_WITHIN, 6);
  // F2's fix rep 2: the brute came from 11.5 to 0.8 while the walk went on.
  assert.equal(leaveCut([{ name: "piglin_brute", distance: 5.8 }], true), "a piglin_brute 5.8 blocks away: its flight first");
  assert.equal(leaveCut([{ name: "piglin_brute", distance: 8.3 }], true), null);
  assert.equal(leaveCut([{ name: "piglin", distance: 2 }, { name: "hoglin", distance: 3 }], true), null);
  assert.equal(leaveCut([{ name: "piglin_brute", distance: 2 }], false), null, "the knob off: as zone1 had it");
});

test("old3b: a stair in the walls replaced in the hold: a brute among the mobs, none near the stair, the bot on its feet, at its pace and tries", () => {
  const at = { brute: true, clearOf: STAIR_CLEAR + 0.5, onGround: true, tries: 0, sinceLastMs: Infinity };
  assert.equal(stairAgain(at, true), true);
  assert.equal(stairAgain(at, false), false, "the knob off: the stair stays a wall, as before");
  assert.equal(stairAgain({ ...at, brute: false }, true), false, "only in the brute's hold");
  assert.equal(stairAgain({ ...at, clearOf: STAIR_CLEAR }, true), false, "a brute at the stair would come in through the open cell");
  assert.equal(stairAgain({ ...at, onGround: false }, true), false);
  assert.equal(stairAgain({ ...at, tries: STAIR_AGAIN_TRIES }, true), false);
  assert.equal(stairAgain({ ...at, sinceLastMs: STAIR_AGAIN_MS - 1 }, true), false);
});

test("old3b: the walls round the bot kept with a brute within 16: no clean_up, no walk out of them; not outside walls, nor the knob off", () => {
  assert.equal(KEEP_BRUTE_WITHIN, 16);
  // L3's deaths: clean_up began with the brute 10.1 to 11.1 off and dug the walls open.
  assert.equal(keepWalls({ inWalls: true, brute: { name: "piglin_brute", distance: 10.1 } }, true), "the walls kept: a piglin_brute 10.1 blocks away");
  assert.equal(keepWalls({ inWalls: true, brute: { name: "piglin_brute", distance: 16 } }, true), "the walls kept: a piglin_brute 16 blocks away");
  // The walks begun with the brute 14.7 or more off met it no more (17 of 17); 24 held the bot in its walls (L4b).
  assert.equal(keepWalls({ inWalls: true, brute: { name: "piglin_brute", distance: 16.5 } }, true), null);
  assert.equal(keepWalls({ inWalls: true, brute: null }, true), null);
  assert.equal(keepWalls({ inWalls: false, brute: { name: "piglin_brute", distance: 8 } }, true), null, "no walls round the bot: as before");
  assert.equal(keepWalls({ inWalls: true, brute: { name: "piglin_brute", distance: 8 } }, false), null, "the knob off: as before");
});
