// Round 12l (docs/phases/12l.md): z11i-s5's death among two angry endermen in full gear. The group's answer by the owner's word
// (2026-11-27): in full gear up to ENDERMAN_FIGHT_MOST angry endermen fought one at a time; the nook without gear
// or above the count, only with the time to dig it before the nearest is at the bot, not again in the same encounter once one
// failed; the digs stopped at an enderman's blow.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { ENDERMAN_AT_BOT, ENDERMAN_FIGHT_MOST, ENDERMAN_RUN_BPS, NOOK_DIG_EXTRA_S, NOOK_STEP_S, enderBlowSince, endermanEtaSeconds, endermanGroupAnswer, endermanGroupKnobs, nookFailed, nookMayAnswer, nookPlan, nookSeconds, type EndermanGroupRead, type NookLookup } from "./endermanGroup";
import { fullKit } from "./plainCrowd";
import { trackAttackers } from "./threats";
import { readSite, siteLookup } from "./testing/siteFixture";

const knobsWere = { ...endermanGroupKnobs };
afterEach(() => {
  Object.assign(endermanGroupKnobs, knobsWere);
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const registry = require("prismarine-registry")("1.21.11");
const STONE_PICK = registry.itemsByName.stone_pickaxe.id as number;

/** z11i-s5's place (the fixture), with each cell's dig time with the run's stone pickaxe. */
function site(): { lookup: NookLookup; digMs: (c: { x: number; y: number; z: number }) => number } {
  const at = siteLookup(readSite("12l-z11i-s5-forest"));
  const lookup: NookLookup = (x, y, z) => {
    const b = at(new Vec3(x, y, z));
    return b ? { name: b.name, boundingBox: b.boundingBox, hardness: (b as unknown as { hardness?: number }).hardness ?? null } : null;
  };
  const digMs = (c: { x: number; y: number; z: number }): number => {
    const b = at(new Vec3(c.x, c.y, c.z)) as unknown as { boundingBox: string; digTime(tool: number | null, creative: boolean, water: boolean, air: boolean, ench: unknown[], effects: unknown): number } | null;
    return b && b.boundingBox === "block" ? b.digTime(STONE_PICK, false, false, false, [], {}) : 0;
  };
  return { lookup, digMs };
}

const read = (over: Partial<EndermanGroupRead> = {}): EndermanGroupRead => ({ angry: 2, nearest: 3.9, fullGear: true, armed: true, nook: { why: "a shaft 4 down and a cell beside its bottom (6 dug)", seconds: 3.8 }, failed: false, ...over });

test("the time: an angry enderman's walk to the bot, the nook's digs and step", () => {
  assert.equal(endermanEtaSeconds(ENDERMAN_AT_BOT), 0);
  assert.equal(endermanEtaSeconds(1.1), 0, "at the bot already");
  assert.ok(Math.abs(endermanEtaSeconds(15) - (15 - ENDERMAN_AT_BOT) / ENDERMAN_RUN_BPS) < 1e-9);
  // z11i-s5's 16091: 15 off, at the bot about 1.4 s later (the drill: 16.8 to 2.1 in 1.6 s once it walked).
  assert.ok(endermanEtaSeconds(15) > 1.2 && endermanEtaSeconds(15) < 1.7, String(endermanEtaSeconds(15)));
  const none = nookSeconds({ digs: [], dx: 0, dz: 0 }, () => 1000);
  assert.equal(none, 0, "under a roof where it stands: no time");
  assert.equal(nookSeconds({ digs: [], dx: 1, dz: 0 }, () => 1000), NOOK_STEP_S, "an open cell beside under a roof: the step");
  const two = nookSeconds({ digs: [{ x: 1, y: 1, z: 0 }, { x: 1, y: 0, z: 0 }], dx: 1, dz: 0 }, () => 150);
  assert.equal(two, Math.round((2 * (0.15 + NOOK_DIG_EXTRA_S) + NOOK_STEP_S) * 100) / 100);
});

test("z11i-s5's place (the fixture): the run's plan, a shaft 4 down (6 dug), and no time for it with the nearest 3.9 off", () => {
  // 15c: the answers of 12l's line where the fight's is not (the knob's "flee"); the default's are endermanRule15c.test.ts's.
  endermanGroupKnobs.otherwise = "flee";
  const { lookup, digMs } = site();
  // The three cells the run's nooks dug under the feet are put back (the fixture's note).
  for (const [x, z] of [[-2228, 628], [-2226, 630], [-2225, 632]]) assert.equal(lookup(x, 61, z)?.name, "warped_nylium", `${x}, 61, ${z}`);
  const plan = nookPlan(lookup, { x: -2228, y: 62, z: 628 });
  assert.ok(plan, "a nook");
  assert.equal(plan.down, 4);
  assert.equal(plan.digs.length, 6);
  assert.match(plan.why, /a shaft 4 down and a cell beside its bottom \(6 dug\)/);
  const seconds = nookSeconds(plan, digMs);
  assert.ok(seconds > 2.5 && seconds < 4.5, `the digs ${seconds} s (10u: 6 in 3.2 s)`);
  // The run's three starts: the nearest 3.9, 1.5 and 1.1 off. No time for the nook at any of them, whatever the gear.
  for (const nearest of [3.9, 1.5, 1.1]) {
    assert.ok(endermanEtaSeconds(nearest) < seconds, `${nearest} off`);
    const noGear = endermanGroupAnswer(read({ nearest, fullGear: false, nook: { why: plan.why, seconds } }));
    assert.equal(noGear?.answer, "flee", `${nearest}: not in full gear, no time: the line's group rules`);
    assert.match(noGear!.why, /no time for the nook/);
  }
  // Not even with the nearest at the group's edge (16 off: 1.6 s).
  assert.ok(endermanEtaSeconds(16) < seconds);
});

test("the answer: full gear with two angry endermen fights (z11i-s5); the nook only without gear or above the count, with time", () => {
  assert.equal(endermanGroupKnobs.answer, "auto", "the default");
  // 15c: 12l's line above the count (the knob's "flee"); the default's (the nook whatever the time): endermanRule15c.test.ts.
  endermanGroupKnobs.otherwise = "flee";
  assert.equal(endermanGroupKnobs.fightMost, ENDERMAN_FIGHT_MOST);
  assert.equal(endermanGroupAnswer(read({ angry: 1 })), null, "one is no group: the shield rule as before (10l)");
  assert.equal(endermanGroupAnswer(read({ angry: 0 })), null);
  // z11i-s5: two, full gear, the nearest 3.9, 1.5, 1.1: fought, the nook never.
  for (const nearest of [3.9, 1.5, 1.1, 15]) {
    const a = endermanGroupAnswer(read({ nearest }));
    assert.equal(a?.answer, "fight", `${nearest}`);
    assert.match(a!.why, /full gear: fought one at a time by the shield rule/);
  }
  // Even with a nook where it stands: full gear up to the count fights.
  assert.equal(endermanGroupAnswer(read({ nook: { why: "under a roof where it stands", seconds: 0 } }))?.answer, "fight");
  // Up to the count: fought; above it: the nook with time, else fought on.
  assert.equal(endermanGroupAnswer(read({ angry: ENDERMAN_FIGHT_MOST }))?.answer, "fight");
  const above = ENDERMAN_FIGHT_MOST + 1;
  assert.equal(endermanGroupAnswer(read({ angry: above, nearest: 14, nook: { why: "under a roof where it stands", seconds: 0 } }))?.answer, "nook", "above the count, a roof where it stands: at once");
  assert.equal(endermanGroupAnswer(read({ angry: above, nearest: 1, nook: { why: "under a roof where it stands", seconds: 0 } }))?.answer, "nook", "nothing to dig: no time wanted");
  const wall = { why: "a cell beside dug into the rock (1 dug)", seconds: 1.0 };
  assert.equal(endermanGroupAnswer(read({ angry: above, nearest: 12, nook: wall }))?.answer, "nook", "a wall cell, the nearest 12 off (1.1 s)");
  assert.equal(endermanGroupAnswer(read({ angry: above, nearest: 9, nook: wall }))?.answer, "fight", "the same, 9 off (0.8 s): no time, fought");
  assert.equal(endermanGroupAnswer(read({ angry: above, nearest: 16, nook: { why: "a shaft", seconds: 3.8 } }))?.answer, "fight", "the open ground's shaft: never in time within 16");
  assert.equal(endermanGroupAnswer(read({ angry: above, nearest: 14 }))?.answer, "fight", "no nook to be had");
  assert.equal(endermanGroupAnswer(read({ angry: above, nearest: 14, nook: null }))?.answer, "fight");
});

test("the answer without full gear: the nook with time, else the line's group rules; 10u's z10m-s7 kit is not full gear", () => {
  // 15c: 12l's line where the fight's answer is not (the knob's "flee"); the default's: endermanRule15c.test.ts.
  endermanGroupKnobs.otherwise = "flee";
  const bare = read({ fullGear: false, armed: false });
  assert.equal(endermanGroupAnswer({ ...bare, nook: { why: "under a roof where it stands", seconds: 0 } })?.answer, "nook", "from two");
  assert.equal(endermanGroupAnswer({ ...bare, nearest: 12, nook: { why: "a cell beside", seconds: 1.0 } })?.answer, "nook");
  assert.equal(endermanGroupAnswer({ ...bare, nearest: 3.9 })?.answer, "flee", "near: no nook");
  assert.equal(endermanGroupAnswer({ ...bare, nook: null })?.answer, "flee", "none to be had");
  // z10m-s7 (10u): a stone sword, iron with a golden helmet of one use left (worn out: 13 points counted), a shield: armed by
  // 10u's rule, not full gear. Its three at 2, 6 and 11 off: the 4-dig shaft of its slope is no nook in time; the line's rules.
  assert.equal(fullKit({ weapon: "stone_sword", armour: 13, shield: true }), false);
  assert.equal(fullKit({ weapon: "iron_sword", armour: 15, shield: true }), true, "z11i-s5's kit (golden helmet and iron: 15)");
  assert.equal(fullKit({ weapon: "iron_sword", armour: 15, shield: false }), false, "no shield");
  const z10m = read({ angry: 3, nearest: 2, fullGear: false, armed: true, nook: { why: "a shaft 2 down and a cell beside its bottom (4 dug)", seconds: 2.3 } });
  assert.equal(endermanGroupAnswer(z10m)?.answer, "flee");
  assert.equal(endermanGroupAnswer({ ...z10m, nearest: 14 })?.answer, "flee", "14 off (1.3 s) is still no time for 2.3 s of digs");
  assert.equal(endermanGroupAnswer({ ...z10m, nook: { why: "under a roof where it stands", seconds: 0 } })?.answer, "nook", "a roof where it stands: at once");
});

test("whether a nook could be the answer at all (no plan read else): full gear above the count could, up to it not", () => {
  const base = { angry: 2, nearest: 3, fullGear: true, armed: true, failed: false };
  assert.equal(nookMayAnswer(base), false, "full gear, two: the fight whatever the nook");
  // The drill's roofed case with three (the first fix read no plan here: full gear above the count with no nook is the fight).
  assert.equal(nookMayAnswer({ ...base, angry: ENDERMAN_FIGHT_MOST + 1 }), true, "full gear above the count");
  assert.equal(nookMayAnswer({ ...base, fullGear: false }), true, "not in full gear");
  assert.equal(nookMayAnswer({ ...base, fullGear: false, failed: true }), false, "failed in this encounter");
  assert.equal(nookMayAnswer({ ...base, angry: 1 }), false, "no group");
  assert.equal(nookMayAnswer(base, { answer: "flee", fightMost: 2 }), false);
  assert.equal(nookMayAnswer(base, { answer: "nook", fightMost: 2 }), true, "10u's knob");
  assert.equal(nookMayAnswer(base, { answer: "fight", fightMost: 2 }), false);
});

test("a nook failed in this encounter is not started again: the fight in full gear, the group's rules without", () => {
  // 15c: 12l's line where the fight's answer is not (the knob's "flee"); the default's (the fight): endermanRule15c.test.ts.
  endermanGroupKnobs.otherwise = "flee";
  const roof = { why: "under a roof where it stands", seconds: 0 };
  assert.equal(endermanGroupAnswer(read({ angry: ENDERMAN_FIGHT_MOST + 1, nook: roof, failed: true }))?.answer, "fight");
  const a = endermanGroupAnswer(read({ fullGear: false, armed: false, nook: roof, failed: true }));
  assert.equal(a?.answer, "flee");
  assert.match(a!.why, /a nook failed already in this encounter/);
  assert.equal(nookFailed("the nook not made (could not dig down one block after 0: dug under the feet, but did not drop)"), true, "z11i-s5's outcome");
  assert.equal(nookFailed("the nook not made (an enderman's blow 0.4 s into the digs: they are at the bot)"), true);
  assert.equal(nookFailed("the nook dug at (1, 2, 3), but the step into it failed (at 1, 2, 3); held 4 s in it, 0 blows, 0 killed"), true);
  assert.equal(nookFailed("in a nook at (1, 2, 3): a shaft 2 down and a cell beside its bottom (4 dug); held 12 s in it, 9 blows, 2 killed"), false);
});

test("the digs stop at an enderman's blow (z11i-s5: the first dig pushed off its hole)", () => {
  const bot = new EventEmitter() as unknown as Bot;
  (bot as unknown as { entity: unknown; entities: unknown }).entity = { id: 1, name: "player" };
  (bot as unknown as { entities: unknown }).entities = {};
  trackAttackers(bot);
  const t0 = Date.now();
  assert.equal(enderBlowSince(bot, t0), null);
  (bot as unknown as EventEmitter).emit("entityHurt", bot.entity, { id: 15640, name: "zombified_piglin" });
  assert.equal(enderBlowSince(bot, t0), null, "not an enderman's");
  (bot as unknown as EventEmitter).emit("entityHurt", bot.entity, { id: 15640, name: "enderman" });
  assert.match(enderBlowSince(bot, t0) ?? "", /an enderman's blow .* into the digs: they are at the bot/);
  assert.equal(enderBlowSince(bot, Date.now() + 10), null, "one before the digs began does not count");
});
