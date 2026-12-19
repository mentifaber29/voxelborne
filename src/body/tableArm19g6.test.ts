// Round 19g6 (docs/phases/19g6.md, tableKit.ts arm): the owner's word on 19g5's open point 3 (2026-12-05, his question
// 116): the arm-up (armUp.ts) sets a table of its own down for the sword when none stands within 16, and left it standing since
// 5i, noted nowhere. It takes that table back after the sword when no mob is near; with a mob near it leaves it (safety first) and
// notes it as left (19g2's book) for a later fetch. His questions 114 and 115 keep (the danger rule whole; the sword's craft never
// fetches: life first).
// The pure parts: when a mob is near (armTableHeld), the table left and noted (crafting.ts leaveOwnTable), the knob, and the
// sword's craft as 19g5 left it. The server test is tableArm19g6.itest.ts.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { ARM_FIGHT_ON, armTableHeld } from "./armUp";
import type { ActionContext } from "./context";
import type { NewBodyEvent } from "./events";
import { leaveOwnTable, leftTablesOf, leftTableNear } from "./crafting";
import { tableKitKnobs } from "./tableKit";
import type { Safety } from "./tidy";

const quiet = (more: Partial<Safety> = {}): Safety => ({ health: 20, burning: false, msSinceHurt: Infinity, hostiles: [], projectile: null, ...more });
const mob = (name: string, distance: number, seesBot = false): Safety["hostiles"][number] => ({ name, distance, seesBot });

test("19g6 arm: the knob is on by default (TABLE_KIT=line or TABLE_KIT_ARM=off turn it off)", () => {
  assert.equal(tableKitKnobs.arm, true);
  const kit = fs.readFileSync(path.join(__dirname, "tableKit.ts"), "utf8");
  assert.match(kit, /arm: !line\(\) && on\("TABLE_KIT_ARM"\)/);
});

test("19g6 arm: no mob near, the table is taken back (at night too, at low health too: the owner's word names the mobs)", () => {
  assert.equal(armTableHeld(quiet(), false), null, "nothing about");
  assert.equal(armTableHeld(quiet({ health: 6 }), false), null, "low health: no floor");
  assert.equal(armTableHeld(quiet({ hostiles: [mob("zombie", 12)] }), false), null, "a zombie 12 off, bare");
  assert.equal(armTableHeld(quiet({ hostiles: [mob("skeleton", 30)] }), false), null, "a skeleton 30 off, not seeing the bot");
  assert.equal(armTableHeld(quiet({ hostiles: [mob("zombie", 8)] }), true), null, "armoured: a zombie 8 off");
  assert.equal(armTableHeld(quiet({ msSinceHurt: 12_000 }), false), null, "hurt 12 s ago");
});

test("19g6 arm: a mob near, the table left standing (safety first), by the quiet sword's rule and the gear worn", () => {
  assert.equal(armTableHeld(quiet({ hostiles: [mob("zombie", 5.4)] }), false), "zombie 5 blocks away", "the arm-up's own mob at hand");
  assert.equal(armTableHeld(quiet({ hostiles: [mob("zombie", 9.6)] }), false), "zombie 10 blocks away", "bare: any hostile within 10");
  assert.equal(armTableHeld(quiet({ hostiles: [mob("skeleton", 20)] }), false), "skeleton 20 blocks away", "bare: a shooter within 24");
  assert.equal(armTableHeld(quiet({ hostiles: [mob("blaze", 30, true)] }), false), "blaze in sight 30 blocks away", "bare: a shooter in sight within its reach and 8");
  assert.equal(armTableHeld(quiet({ hostiles: [mob("creeper", 9)] }), true), "creeper 9 blocks away", "armoured: a creeper within 10");
  assert.equal(armTableHeld(quiet({ hostiles: [mob("zombie", 5)] }), true), "zombie 5 blocks away", "armoured: any within 6");
  assert.equal(armTableHeld(quiet({ msSinceHurt: 3000 }), false), "hurt 3 s ago", "bare: a hurt in the last 10 s");
  assert.equal(armTableHeld(quiet({ msSinceHurt: 800 }), true), "hurt 0.8 s ago", "armoured: a hurt just now (choreCut)");
  assert.equal(armTableHeld(quiet({ projectile: "arrow" }), false), "a arrow coming");
  assert.equal(armTableHeld(quiet({ burning: true }), true), "burning");
  // In a fight (rearm.ts: 16i's sword remade, the fight on after it): always, the fought mob near whether seen this moment or not.
  assert.equal(armTableHeld(quiet(), false, true), ARM_FIGHT_ON, "a fight on, nothing known about");
  assert.equal(armTableHeld(quiet(), true, true), ARM_FIGHT_ON, "a fight on, armoured");
});

/** A bot and context: the table standing where it was set down, the inventory's slots (none carried), the events reported. */
function fakeBot() {
  const slots: Array<{ name: string; count: number } | null> = new Array(46).fill(null);
  const events: NewBodyEvent[] = [];
  const bot = {
    game: { dimension: "minecraft:overworld" },
    entity: { position: new Vec3(8195.5, 200, 8208.5) },
    blockAt: () => ({ name: "crafting_table" }),
    inventory: { slots, items: () => slots.filter((s) => s !== null) }
  };
  const ctx = { bot, signal: new AbortController().signal, hand: undefined, activity: { fighting: false }, report: (e: NewBodyEvent) => events.push(e) } as unknown as ActionContext;
  return { bot, ctx, events };
}

test("19g6 arm: a table left on purpose is said to memory and noted for 19g2's fetch, as one a cut left", () => {
  const { bot, ctx, events } = fakeBot();
  leaveOwnTable(ctx, new Vec3(8197, 200, 8209));
  assert.deepEqual(events, [{ type: "placed", block: "crafting_table", position: { x: 8197, y: 200, z: 8209 }, dimension: "overworld" }]);
  assert.deepEqual(leftTablesOf(bot as never), [{ at: { x: 8197, y: 200, z: 8209 }, dimension: "overworld" }]);
  // The quiet moment's fetch (19g3, 19g4's hold) would take it now: no table carried, 2 blocks off, nothing about.
  const near = leftTableNear(bot as never, true, () => null);
  assert.deepEqual(near?.at, { x: 8197, y: 200, z: 8209 });
  // Left again at the same place: one note.
  leaveOwnTable(ctx, new Vec3(8197, 200, 8209));
  assert.equal(leftTablesOf(bot as never).length, 1);
});

test("19g6 arm: the sword's own craft is as 19g5 left it (craftForLife: never a fetch); the table handled after it, unsaid at its setting down", () => {
  const src = fs.readFileSync(path.join(__dirname, "armUp.ts"), "utf8");
  assert.equal(src.split("\n").filter((l) => l.trim() === "await craftForLife(ctx, plan.sword, 1);").length, 1);
  assert.match(src, /placeNearby\(arm \? tableUnsaid\(ctx\) : ctx, "crafting_table"\)/, "the line's placeNearby with the knob off");
  assert.match(src, /const table = own \? `; the crafting table: \$\{await ownTableAfter\(ctx, own, fightOn\)\}` : "";/);
  // 16i's rearm: the fight goes on after the sword, the table left and noted at once.
  const rearm = fs.readFileSync(path.join(__dirname, "rearm.ts"), "utf8");
  assert.match(rearm, /const made = await armUp\(ctx, plan, true\);/);
});
