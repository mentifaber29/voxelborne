// Round 14a (docs/phases/14a.md): z13k-s2's death (df303ec1, 175.8 min, "slain by Enderman" at (1308, 43, 1764)). The hunt's
// fight stood in its own tunnel on a warped pit's west rim (the fixture 14a-z13k-ledge, the run's world copy at its death),
// an angry enderman down in the pit; its approach on foot walked by the look the fight turned to the enderman between the
// ticks, not by the plugin's, south-east over the rim, 17.3 down (20 to 6). Here: the fight's look rule (facesItNow), why the
// approach began there (no narrow place at 20 health), the lava guard's line for that fall (it does not kill), and the walk
// itself in the offline lab (mineflayer's physics, the plugin's walk emulated, the step guard and the drift hold on): the
// plugin's step south along the tunnel, with the look turned to the enderman after each tick (the line) and without (the fix);
// and the guard's half rule (the owner's word: a jump or fall that costs more than half the full health is held back too,
// lavaGuard.ts fallOver): its numbers, and on the line's walk with the guard under it: off it lets the fall be, on it holds the
// body on the rim.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { facesItNow, fightKnobs, narrowFootingAt } from "./endermanFight";
import { unsafeDrop } from "./fightEdge";
import { FULL_HEALTH, fallHarm, fallKills, fallOver, harmingFall, installLavaGuard } from "./lavaGuard";
import { deepestDropBeside } from "./nav";
import { emulateWalk, labBot, labWorld } from "./testing/jumpLab";
import { readSite, siteCells, siteLookup } from "./testing/siteFixture";

const site = readSite("14a-z13k-ledge");
/** The run's stand (68 ticks still there), the plugin's next node then (the fall record's path), 30017 at its first blow after the landing. */
const STAND = { x: 1307.9, y: 58, z: 1762.3 };
const NODE = { x: 1307.5, y: 58, z: 1763.5 };
const ENDERMAN = { x: 1309.4, y: 43, z: 1763.5 };

test("facesItNow: the look is the walk's while the approach walks out of reach; faced in reach, standing, and with the knob off", () => {
  assert.equal(facesItNow(true, false, true), false, "the approach walking, out of reach: the walk's look");
  assert.equal(facesItNow(true, true, true), true, "in reach (the strike stops the walk): faced");
  assert.equal(facesItNow(false, false, true), true, "standing out of reach: faced (the shield's side)");
  assert.equal(facesItNow(false, true, true), true);
  assert.equal(facesItNow(true, false, false), true, "the knob off: faced all the time, as before 14a");
  assert.equal(fightKnobs.walkOwnLook, true, "on by default");
});

test("z13k-s2's stand: the pit's air beside the feet 16 deep is no narrow place at 20 health (unsafeDrop 18), so the approach began", () => {
  const lookup = siteLookup(site);
  assert.equal(lookup(new Vec3(1307, 57, 1762))?.name, "netherrack", "the tunnel's floor under the stand");
  assert.equal(lookup(new Vec3(1308, 57, 1762))?.name, "cave_air", "the pit's air east of the floor (natural, not a block gone)");
  assert.equal(deepestDropBeside(lookup, new Vec3(1307, 58, 1762)), 16);
  assert.equal(unsafeDrop(20), 18);
  assert.equal(narrowFootingAt(lookup, STAND, 20), null);
  assert.match(String(narrowFootingAt(lookup, STAND, 14)), /a drop of 16 beside the feet/, "at 14 the same rim is narrow (unsafeDrop 12)");
});

test("the lava guard's line: the fall of 17.3 from the jump's top onto the pit's wart block does not kill at 20 (the guard of df303ec1 held back only that, but in a flight); 14a's half rule holds it", () => {
  const rule = { health: 20, reduction: 0, minY: 0, fallen: 0 };
  assert.equal(fallHarm(rule, 17.3, "warped_wart_block"), 15);
  assert.equal(fallKills(rule, 17.3, "warped_wart_block"), false);
  assert.equal(fallOver(rule, 17.3, "warped_wart_block"), null, "without the half rule: let be");
  assert.equal(fallKills({ ...rule, health: 14 }, 17.3, "warped_wart_block"), true);
  const half = { ...rule, halfOf: FULL_HEALTH };
  assert.equal(fallOver(half, 17.3, "warped_wart_block"), "half", "15 of 20: more than half the full health");
  assert.equal(fallOver(half, 13, "stone"), null, "13: 10, half, not more");
  assert.equal(fallOver(half, 13.2, "stone"), "half", "past 13: 11");
  assert.equal(fallOver(half, 17.3, "hay_block"), null, "the landing's block counted: hay takes 80% (3)");
  assert.equal(fallOver({ ...half, reduction: 0.48 }, 17.3, "stone"), null, "the armour's part counted: Feather Falling IV (12 points, 48%): 7.8");
  assert.equal(fallOver({ ...half, health: 8 }, 13, "stone"), "kills", "at 8 health the fall that kills comes first");
  assert.equal(harmingFall(half), 13, "the gate's depth: past 13 at no reduction");
  assert.equal(harmingFall(rule), 23, "without it: the fall that kills at 20");
});

/** The fixture in the lab's world, moved by (-1300, 0, -1760) into its chunks round (0, 0). */
const OFF = { x: -1300, z: -1760 };
const lab = (p: { x: number; y: number; z: number }): Vec3 => new Vec3(p.x + OFF.x, p.y, p.z + OFF.z);

function walkFromTheStand(turnToEnderman: boolean, guardHalf?: boolean): ReturnType<typeof emulateWalk> & { said: string[] } {
  const { world, set } = labWorld();
  for (const { p, state } of siteCells(site)) if (!/:(air|cave_air)$/.test(state)) set(lab(p), state);
  const at = lab(STAND);
  const bot = labBot(world, at, Math.atan2(-(NODE.x - STAND.x), -(NODE.z - STAND.z)));
  const feet = lab(ENDERMAN);
  // With `guardHalf` given, the lava guard under it all (the lab's: its decision after every other steering of the tick, as
  // the emit's wrapper has it), its half rule on or off.
  const was = process.env.LAVA_GUARD_HALF_FALLS;
  const guard = guardHalf !== undefined ? installLavaGuard(bot, { hookEmit: false }) : null;
  const said: string[] = [];
  bot.on("lava_guard" as never, ((w: string) => said.push(w)) as never);
  if (guardHalf !== undefined) process.env.LAVA_GUARD_HALF_FALLS = guardHalf ? "on" : "off";
  try {
    const walked = emulateWalk(bot, [lab(NODE)], 40, {
      guard: true,
      // The fight's loop between two ticks (after the plugin's keys and the body's step guard): its look at the enderman's feet.
      settle: () => {
        if (turnToEnderman) {
          const p = bot.entity.position;
          bot.entity.yaw = Math.atan2(-(feet.x - p.x), -(feet.z - p.z));
        }
        guard?.settle();
      }
    });
    return { ...walked, said };
  } finally {
    if (was === undefined) delete process.env.LAVA_GUARD_HALF_FALLS;
    else process.env.LAVA_GUARD_HALF_FALLS = was;
  }
}

test("the plugin's step south along the tunnel: with the look turned to the enderman after each tick it walks off the rim (the line); with the plugin's own look it reaches its node", () => {
  // The line as the run's fall record has it: four ticks south-east (1307.9, 1762.3 to 1308.4, 1762.9 there; here to
  // 1308.34, 1762.65), then the plugin's sprint-jump at the rim (its check reaches the node from there), a jump's arc (58.42,
  // 58.75, 59.0 ...) over the pit, and down 16 into it. The step guard holds nothing: it judged the plugin's look.
  const line = walkFromTheStand(true);
  assert.ok(line.lowest <= 43, `the line: off the rim and down into the pit (lowest ${line.lowest.toFixed(2)}; ${line.track.slice(0, 8).join(" | ")})`);
  assert.ok(line.end.x > 1308 + OFF.x, `east of the tunnel's floor (x ${(line.end.x - OFF.x).toFixed(2)})`);
  assert.match(line.track[3], / g fjs$/, "the plugin's sprint-jump at the rim");
  assert.deepEqual(line.held, [], "the step guard held nothing");
  const fix = walkFromTheStand(false);
  assert.equal(fix.lowest, 58, `the fix: on the tunnel's floor all the way (${fix.track.slice(0, 8).join(" | ")})`);
  assert.equal(fix.left, 0, "the node reached");
});

test("the line's walk with the lava guard under it: the guard of df303ec1 lets the fall of 16 be at 20 health (it does not kill); with the half rule it holds the body on the rim", () => {
  const off = walkFromTheStand(true, false);
  assert.ok(off.lowest <= 43, `the half rule off: down into the pit (lowest ${off.lowest.toFixed(2)}; ${off.track.slice(0, 8).join(" | ")})`);
  const on = walkFromTheStand(true, true);
  assert.ok(on.lowest >= 57.99, `the half rule on: on the rim (lowest ${on.lowest.toFixed(2)}; ${on.track.slice(0, 10).join(" | ")}; ${on.said.join(" ; ")})`);
  assert.ok(on.said.some((w) => /would fall 1\d\.\d, more than half the full health/.test(w)), on.said.join(" ; "));
  const fix = walkFromTheStand(false, true);
  assert.equal(fix.lowest, 58, "the fight's fix with the half rule: on the floor, its node reached");
  assert.equal(fix.left, 0);
  assert.deepEqual(fix.said, [], "the guard said nothing on the plugin's own walk");
});
