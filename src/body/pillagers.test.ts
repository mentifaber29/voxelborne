// 17a (docs/phases/17a.md): the pure decisions of pillagers.ts, the owner's word of 2026-12-02 on pillagers.
import assert from "node:assert/strict";
import { test } from "node:test";
import { closeInWanted, cycleKinds, noRestInPillagerSight, pairFlight, pillagerKnobs, pillagersInCycle, PAIR_FROM } from "./pillagers";
import { SKELETON_KINDS, shooterAnswer, shooterKnobs } from "./shooterFight";

const LINE = { cycle: false, close: false, pair: false, rest: false };

test("17a: with armour and a shield, pillagers in 8v's cycle as the skeleton kinds; the parched stays as it is", () => {
  assert.equal(pillagersInCycle({ armour: "full", shield: true }), true);
  assert.equal(pillagersInCycle({ armour: "part", shield: true }), true);
  assert.equal(pillagersInCycle({ armour: "none", shield: true }), false, "no armour: the other rules");
  assert.equal(pillagersInCycle({ armour: "full", shield: false }), false, "no shield: the other rules");
  assert.equal(pillagersInCycle({ armour: "full", shield: true }, LINE), false, "the line");
  const kinds = cycleKinds({ armour: "full", shield: true });
  for (const k of SKELETON_KINDS) assert.ok(kinds.has(k), k);
  assert.ok(kinds.has("pillager"));
  assert.ok(kinds.has("parched"), "the parched as before (17c's own round)");
  assert.equal(cycleKinds({ armour: "none", shield: true }), SKELETON_KINDS);
  assert.equal(SKELETON_KINDS.has("pillager"), false, "the skeleton kinds' list itself unchanged");
});

test("17a: the cycle's answer names the pillagers; their fight and flight as the skeletons'", () => {
  const base = { others: 0, health: 20, armour: "full" as const, armed: true, shield: true, walls: false, engaged: true };
  assert.match(shooterAnswer({ ...base, shooters: 1, pillagers: 1 })?.why ?? "", /^1 pillager in sight: the shield up until an arrow strikes it/);
  assert.equal(shooterAnswer({ ...base, shooters: 1, pillagers: 1 })?.answer, "fight");
  assert.match(shooterAnswer({ ...base, shooters: 3, pillagers: 1 })?.why ?? "", /^2 skeletons and 1 pillager in sight/);
  assert.match(shooterAnswer({ ...base, shooters: 2 })?.why ?? "", /^2 skeletons in sight/, "the skeletons' words as before");
  // Low health: the flight, as from skeletons.
  assert.equal(shooterAnswer({ ...base, shooters: 2, pillagers: 2, health: shooterKnobs.wallsAt + 3 })?.answer, "flee");
});

test("17a: no armour and no shield, two pillagers that see the bot: the flight out of their sight; one, or in an outpost, not", () => {
  const s = { pillagers: 2, nearest: 7.6, armour: "none" as const, shield: false, inOutpost: false };
  assert.match(pairFlight(s) ?? "", /^2 pillagers see the bot \(the nearest 7\.6 off\), no armour and no shield: away out of their sight, no fight$/);
  assert.equal(PAIR_FROM, 2);
  assert.equal(pairFlight({ ...s, pillagers: 1 }), null, "one: the defend's close-in");
  assert.equal(pairFlight({ ...s, shield: true }), null, "a shield: the other rules");
  assert.equal(pairFlight({ ...s, armour: "part" }), null, "armour: the other rules");
  assert.equal(pairFlight({ ...s, inOutpost: true }), null, "in an outpost: leave_outpost as before");
  assert.equal(pairFlight(s, LINE), null, "the line");
});

test("17a: a pillager with no shield: the close-in chase; the rest after cover not in its sight", () => {
  assert.equal(closeInWanted({ name: "pillager", shield: false }), true);
  assert.equal(closeInWanted({ name: "pillager", shield: true }), false, "with a shield the shield fight");
  assert.equal(closeInWanted({ name: "skeleton", shield: false }), false, "only the pillager");
  assert.equal(closeInWanted({ name: "pillager", shield: false }, LINE), false);
  assert.equal(noRestInPillagerSight({ shooter: "pillager", shield: false }), true);
  assert.equal(noRestInPillagerSight({ shooter: "pillager", shield: true }), false);
  assert.equal(noRestInPillagerSight({ shooter: "skeleton", shield: false }), false, "a skeleton's as before (13w: bare only)");
  assert.equal(noRestInPillagerSight({ shooter: "pillager", shield: false }, LINE), false);
  assert.deepEqual(Object.keys(pillagerKnobs).sort(), ["close", "cycle", "pair", "rest"]);
});
