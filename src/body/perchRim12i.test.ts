// Round 12i (docs/phases/12i.md): z11g-s8's death (117.7 min, the Nether): on the tip of a rock spit over the lava sea, a
// ledge one block deep under a step one high, 18 over the lava, an angry enderman came onto the step's top and its first blow
// (no shield: the last broke 3.8 min before) lifted the bot over the ledge's rim. On the run's own place (the fixture
// 12i-z11g-perch, read on server 8 after the death): the place and the blow's reading (fightEdge.ts); the push brake in the
// body's own physics (lavaGuard.ts pushBrake, the lab of 11j's tests); the boat descent's words over the lava sea
// (boatDrop.ts judgeRide); the status's line for a shield gone beyond the overworld (earlyGear.ts noShieldWords).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { yawToward } from "./boatPhysics";
import { judgeRide, planFromEdge, type DropView, type EdgeCandidate } from "./boatDrop";
import { kitWords, noShieldWords, type GearView } from "./earlyGear";
import { narrowFootingAt } from "./endermanFight";
import { blowsCarryOver, pushCarriesOver } from "./fightEdge";
import { installLavaGuard } from "./lavaGuard";
import { labBot } from "./testing/jumpLab";
import { readSite, siteLookup } from "./testing/siteFixture";
import { siteWorld } from "./testing/siteWorld";

// 18j: 12i's words as they were, of one kind (shieldWood.ts shieldWoodKnobs.mixed off; the mixed words are shieldWood18j.test.ts's).
import { shieldWoodKnobs } from "./shieldWood";
shieldWoodKnobs.mixed = false;

const perch = siteLookup(readSite("12i-z11g-perch"));
/** Where the bot stood when the blow came (the hurt's "at"), and where the enderman struck from (the step's top, one up). */
const STAND = { x: 855.4, y: 50, z: 781.5 };
const ENDER = { x: 855.5, y: 51, z: 782.7, id: 18182, name: "enderman" };

test("12i: the run's place: the ledge one deep under the step, the lava sea 18 under its rim, a narrow footing", () => {
  const at = (x: number, y: number, z: number): string => perch({ x, y, z } as never)?.name ?? "none";
  // The ledge (855..857, 49, 781), the step one up at z 782 (its top 51), the open north of the rim, the lava sea's top at 31.
  for (const x of [855, 856, 857]) assert.notEqual(at(x, 49, 781), "air", `the ledge at ${x}`);
  assert.equal(at(855, 50, 782), "netherrack", "the step one up, south");
  assert.equal(at(855, 49, 780), "air", "the rim north of the ledge");
  assert.equal(at(855, 31, 780), "lava", "the lava sea under it");
  for (let y = 32; y <= 48; y++) assert.equal(at(855, y, 780), "air", `open down to the lava at y ${y}`);
  assert.match(narrowFootingAt(perch, STAND, 17.8) ?? "", /a drop of 20 or more \(or onto lava\)/);
  // 10v's reading of a push there: north, east and west over the rim, south into the step; the enderman's blow from the step's
  // top (10z's blowsCarryOver) over it. The rules that move the bot off such a push (10z's step, 11d's off_the_rim) leave
  // endermen out (10l: the stand, the shield toward it), and there was no shield.
  const way = (x: number, z: number): boolean => pushCarriesOver(perch, STAND, { x, z }, 17.8);
  assert.deepEqual([way(0, -1), way(1, 0), way(-1, 0), way(0, 1)], [true, true, true, false]);
  assert.equal(blowsCarryOver(perch, STAND, [ENDER], 17.8).length, 1);
});

// ---- the push brake (lavaGuard.ts pushBrake) on the run's ledge, the body's own physics ----

const world = siteWorld(readSite("12i-z11g-perch"), (_x, y) => (y < 26 ? "minecraft:netherrack" : "minecraft:air"));

/**
 * The bot at the blow's stand facing west (the run's yaw 90), one tick at rest, then the server's push (a velocity packet for
 * the bot) and `ticks` ticks of the physics, the guard deciding after each (as at the end of a physics tick); the fight's
 * sneak from the 4th tick as the run's defend pressed it; `steer` a key the steering holds from the push on. Without the
 * guard the keys are the steering's, as the line's guard leaves them under a push ("pushed").
 */
function blowOnLedge(v: { x: number; y: number; z: number }, guard: boolean, options: { at?: Vec3; steer?: "forward"; ticks?: number } = {}): { lowest: number; end: Vec3; said: string[]; except: string | null; track: string[] } {
  const client = new EventEmitter();
  const bot = labBot(world as never, options.at ?? new Vec3(STAND.x, STAND.y, STAND.z), Math.PI / 2, { _client: client, game: { dimension: "minecraft:the_nether" } });
  const g = guard ? installLavaGuard(bot, { hookEmit: false }) : null;
  const said: string[] = [];
  bot.on("lava_guard" as never, ((w: string) => said.push(w)) as never);
  bot.tick();
  g?.settle();
  bot.entity.velocity = new Vec3(v.x, v.y, v.z);
  client.emit("entity_velocity", { entityId: 1 });
  const except = g?.except() ?? null;
  if (options.steer) bot.setControlState(options.steer, true);
  let lowest = bot.entity.position.y;
  const track: string[] = [];
  for (let i = 0; i < (options.ticks ?? 60); i++) {
    if (i === 3) bot.setControlState("sneak", true);
    bot.tick();
    g?.settle();
    const p = bot.entity.position;
    lowest = Math.min(lowest, p.y);
    if (i < 10) track.push(`${p.y.toFixed(2)}/${p.z.toFixed(2)}${bot.entity.onGround ? "g" : ""}`);
  }
  return { lowest, end: bot.entity.position.clone(), said, except, track };
}

/** The server's push that gives the run's track in this physics: up 0.3, 0.2 north, a little west (the run's ticks: 50.3/781.3, 50.5/781.2, ... 50.0/780.7 on the ground, then off). */
const RUN_PUSH = { x: -0.05, y: 0.3, z: -0.2 };

test("12i: the run's blow on the ledge: the line's way (the push let be, the fight's sneak) lands on the rim's last hair and slides 20 down into the lava; the push brake holds it on the ledge", () => {
  const line = blowOnLedge(RUN_PUSH, false);
  assert.deepEqual(line.track.slice(0, 8), ["50.30/781.30", "50.52/781.19", "50.65/781.09", "50.70/781.00", "50.67/780.92", "50.57/780.84", "50.39/780.78", "50.13/780.71"], "the run's track (rounded to 0.1 in the trace: 50.3/781.3 ... 50.2/780.7)");
  assert.ok(line.lowest < 32, `into the lava sea: lowest ${line.lowest}`);
  const fix = blowOnLedge(RUN_PUSH, true);
  assert.equal(fix.except, "pushed", "a push to the guard");
  assert.ok(fix.lowest >= 49.99 && fix.end.z > 780.6, `held on the ledge: lowest ${fix.lowest}, z ${fix.end.z}`);
  assert.equal(fix.said.length, 1);
  assert.match(fix.said[0], /pushed, it would touch the lava at \d+,3[01],\d+ in \d+ ticks; the keys against the push \(back\+left\)$/);
  // Straight north at 0.3 too (no side), its keys the side key against it (facing west, north is the right).
  const north = blowOnLedge({ x: 0, y: 0.36, z: -0.3 }, true);
  assert.ok(north.lowest >= 49.99, `0.3 north held: ${north.lowest}`);
  assert.match(north.said[0] ?? "", /the keys against the push \(left\)$/);
});

test("12i: the push brake only where it keeps the body off: a blow's full 0.4 the keys cannot hold (the keys as before, into the lava as on the line); a push on wide ground or one the steering steers in: nothing", () => {
  const strong = blowOnLedge({ x: -0.08, y: 0.36, z: -0.4 }, true);
  assert.ok(strong.lowest < 32, `0.4 north: off the ledge all the same (${strong.lowest})`);
  assert.equal(strong.said.filter((s) => /keys against the push/.test(s)).length, 0, "no brake where it does not keep it off");
  // On the spit's top (855.5, 54, 788.5: wide floor round it) the same push lands on the floor: nothing to keep off.
  const wide = blowOnLedge(RUN_PUSH, true, { at: new Vec3(855.5, 54, 788.5) });
  assert.equal(wide.said.length, 0, wide.said.join(" | "));
  assert.ok(wide.lowest >= 53.9, `on the floor: ${wide.lowest}`);
  // The steering holds a key in the push (a reaction's walk, an escape): its keys, as the line's guard has them.
  const steered = blowOnLedge(RUN_PUSH, true, { steer: "forward", ticks: 12 });
  assert.equal(steered.said.filter((s) => /keys against the push/.test(s)).length, 0);
});

// ---- the boat descent's words over the lava sea ----

const FULL = [[0, 0, 0, 1, 1, 1]];
/**
 * A ledge of netherrack (its top at y 21) for x <= 0 over a lava sea 3 deep (y 0 to 2) on netherrack at y -1, x from -6 to
 * 12, z from -6 to 6; `unseenBelow`: the cells under the sea's top layer out of sight (no eye sees into a fluid, sight.ts).
 */
function lavaSea(unseenBelow: number | null): DropView {
  return {
    block(x, y, z) {
      if (x < -6 || x > 12 || z < -6 || z > 6) return { name: "air", shapes: [] };
      const name = y === -1 || (x <= 0 && y >= 0 && y < 21) ? "netherrack" : x > 0 && y >= 0 && y <= 2 ? "lava" : "air";
      return { name, shapes: name === "netherrack" ? FULL : [] };
    },
    seen(x, y, z) {
      void x;
      void z;
      return unseenBelow === null || y >= unseenBelow;
    }
  };
}
const EDGE: EdgeCandidate = { floor: { x: 0, y: 20, z: 0 }, dir: { x: 1, z: 0 }, stand: { x: -1, y: 21, z: 0 }, aim: { x: 0.85, y: 21, z: 0.5 }, yaw: yawToward(1, 0), driveYaw: yawToward(1, 0), walk: 0, openBelow: 20 };

test("12i: boatDown over the lava sea: the lava seen on the way down is said, not 'out of sight' (the ride sinks through what is unseen under it)", () => {
  // As the run's eyes saw it: the sea's top layer (y 2) in sight, the lava under it and the floor not.
  const run = lavaSea(2);
  const plan = planFromEdge(EDGE, run);
  assert.equal(plan.outcome, "too_long", "the ride falls through the unseen lava and floor and never rests");
  const v = judgeRide(plan, run);
  // The kind as before ("unseen": the edge looked at closer, boatDown's time unchanged), the words the lava's.
  assert.ok(!v.ok && v.kind === "unseen" && /^lava at \(\d+, 2, -?\d+\) on the way down, no ground seen above it$/.test(v.why), JSON.stringify(v));
  // Everything in sight: it lands in the lava and is refused for it, as before the round.
  const all = lavaSea(null);
  const w = judgeRide(planFromEdge(EDGE, all), all);
  assert.ok(!w.ok && w.kind === "unsafe" && /lava at .* on the way down/.test(w.why), JSON.stringify(w));
  // Nothing under the edge in sight at all: still "out of sight".
  const blind = lavaSea(19);
  const b = judgeRide(planFromEdge(EDGE, blind), blind);
  assert.ok(!b.ok && b.kind === "unseen" && /the bottom is out of sight/.test(b.why), JSON.stringify(b));
});

// ---- the status's line for a shield gone beyond the overworld ----

const WORN = { head: "golden_helmet", torso: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" };
const gear = (carried: Record<string, number>, more: Partial<GearView> = {}): GearView => ({ worn: { ...WORN }, offHand: null, carried, tableNear: false, free: 6, dimension: "the_nether", ...more });
/** z11g-s8's slots at the death (its state line), the shield gone. */
const RUN = { oak_planks: 2, netherrack: 29, cooked_mutton: 19, blaze_rod: 7, ender_pearl: 4, iron_pickaxe: 1, wooden_pickaxe: 2, stone_sword: 1, crafting_table: 1, oak_boat: 2, warped_nylium: 4, iron_helmet: 1 };
const allOf = (v: GearView): Record<string, number> => {
  const all = { ...v.carried };
  for (const w of Object.values(v.worn)) if (w) all[w] = (all[w] ?? 0) + 1;
  if (v.offHand) all[v.offHand] = (all[v.offHand] ?? 0) + 1;
  return all;
};

test("12i: no shield in the Nether and none the body can make: the status says so and why; with one, in the overworld, or one to make: nothing", () => {
  const run = gear(RUN);
  assert.equal(noShieldWords(run), "No shield: nothing blocks a blow, an arrow or a blaze's fire (the Nether kit carries 3). One takes 1 iron ingot and 6 planks of one kind at a crafting table; none can be made now: no iron ingot (no iron ore outside the overworld).");
  assert.match(kitWords(run, allOf(run)) ?? "", /No shield: nothing blocks a blow/);
  assert.equal(noShieldWords(gear(RUN, { offHand: "shield" })), null, "one in the off hand");
  assert.equal(noShieldWords(gear({ ...RUN, shield: 1 })), null, "one carried");
  assert.equal(noShieldWords(gear(RUN, { dimension: "overworld" })), null, "the overworld: the early gear's and the kit's own");
  assert.equal(noShieldWords(gear(RUN, { dimension: undefined })), null, "no world known");
  // An ingot and 6 warped planks with a table carried: the body makes it itself (earlyGear.ts shieldPlan), nothing said.
  assert.equal(noShieldWords(gear({ ...RUN, iron_ingot: 1, warped_planks: 6 })), null);
  // An ingot but no 6 planks of one kind: said, with that reason, no word of the iron ore.
  const planks = noShieldWords(gear({ ...RUN, iron_ingot: 1 }));
  assert.match(planks ?? "", /none can be made now: no 6 planks of one kind \(nor its logs\)\.$/);
  assert.equal(noShieldWords(gear(RUN, { dimension: "the_end" })) !== null, true, "the End too");
});
