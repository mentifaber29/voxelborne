// Round 13t (docs/phases/13t.md): z13c-s3's three angry endermen 12 off that did not come, the bot not in full gear (a stone
// sword); the hold left them after 15 s and the walk on went through them. At the hold's stall a group 12l's rule does not
// fight is answered by the nook where the bot stands, at each stall; the fight's group keeps 13i's left and walk on.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ENDERMAN_FIGHT_MOST, endermanGroupKnobs } from "./endermanGroup";
import { GATHER_COMING_BY, GATHER_WAIT_MS, stallNook } from "./pearlHunt";

const base = { angry: 3, fullGear: false, knob: "auto", fightMost: ENDERMAN_FIGHT_MOST };

test("13t: z13c-s3's stall (3 angry, a stone sword) takes the nook; 13i's pair in full gear keeps the left and walk on", () => {
  assert.equal(stallNook(base), "not in full gear");
  assert.equal(stallNook({ ...base, angry: 2 }), "not in full gear");
  assert.equal(stallNook({ ...base, fullGear: true }), `more than ${ENDERMAN_FIGHT_MOST} in full gear`);
  // z11z-s3 (13i): two in full gear are the fight's.
  assert.equal(stallNook({ ...base, angry: 2, fullGear: true }), null);
  assert.equal(stallNook({ ...base, angry: 1 }), null);
});

test("13t: the server tests' knobs", () => {
  assert.equal(stallNook({ ...base, knob: "flee" }), null);
  assert.equal(stallNook({ ...base, knob: "fight" }), null);
  assert.equal(stallNook({ ...base, angry: 2, fullGear: true, knob: "nook" }), "the knob's nook");
  assert.equal(endermanGroupKnobs.answer, "auto");
  assert.deepEqual([GATHER_WAIT_MS, GATHER_COMING_BY, ENDERMAN_FIGHT_MOST], [15_000, 2, 2]);
});
