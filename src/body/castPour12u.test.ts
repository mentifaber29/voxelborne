// Round 12u (docs/phases/12u.md): z11p-s3's death in mc.castPortal on its place (fixture 12u-z11p-s3-cast, testing/cast12u.ts):
// the lava for the row's far end (1,3,1) of a 3-long edge, poured from the stand (0,3,2), went into the bot's own cell. The
// place as the death left it and as before the call; the click aimed from the upright eyes and made from the crouched ones
// (pourAim.ts); the fix's check of every eye the server may click from.
import assert from "node:assert/strict";
import test from "node:test";
import { Vec3 } from "vec3";
import { frameFits, findFrames, schemeOf } from "./castPortal";
import { lookDirection, lookToward } from "./aim";
import { bucketLanding, EYE_CROUCHED, EYE_UPRIGHT, eyesAgree, pourAstray, serverEyeHeights } from "./pourAim";
import { lavaReachesBot } from "./lavaPour";
import { faceSight } from "./vanilla";
import { AT_POUR, atThePour, beforeTheCast, beforeThePour6, FRAME, STAND, W, Z11V } from "./testing/cast12u";
import { mapSite } from "./testing/fall12s";
import { planWays, walkOutOver } from "./lavaEscape";
import { lavaWillReach } from "./lavaFlow";
import { readSite, siteLookup } from "./testing/siteFixture";
import { siteWorld } from "./testing/siteWorld";

const site = readSite("12u-z11p-s3-cast");
const before = beforeTheCast(site);
const atThePourSite = atThePour(site);
const name = (s: ReturnType<ReturnType<typeof siteLookup>>): string => s?.name ?? "unloaded";
const level = (s: ReturnType<ReturnType<typeof siteLookup>>): number => Number((s?.getProperties?.() as { level?: number } | undefined)?.level ?? 0);

/** The world at the pour (cast12u.ts atThePour): the client's world as the bot stood at its stand. */
function pourWorld(): ReturnType<typeof siteWorld> {
  return siteWorld(atThePourSite, () => "minecraft:deepslate[axis=y]");
}

test("12u: the place as the death left it: the pour's lava in the bot's own cell (0,3,2), run only to the hole (1,3,1)", () => {
  const at = siteLookup(site);
  assert.equal(name(at(STAND)), "lava");
  assert.equal(level(at(STAND)), 0, "a source: the bucket's");
  assert.deepEqual(schemeOf(FRAME, STAND), [0, 3, 2]);
  // The source ran east only, towards the hole under (1,3,2) (lava finds the nearest drop): the cells beside it at its
  // level the other ways are dry.
  assert.equal(name(at(W(1, 3, 2))), "lava");
  assert.equal(name(at(W(1, 2, 2))), "lava");
  for (const c of [W(0, 4, 2), W(0, 2, 2)]) assert.match(name(at(c)), /air$/);
  // The edge: the helper (1,2,1), the escape's pillar block in the row's far end (1,3,1), the obsidian the water turned.
  assert.equal(name(at(W(1, 2, 1))), "cobblestone");
  assert.equal(name(at(W(1, 3, 1))), "cobblestone");
  for (const c of [W(1, 0, 1), W(2, 1, 1), W(1, 1, 0)]) assert.equal(name(at(c)), "obsidian");
  assert.match(name(at(W(1, 1, 1))), /air$/, "the water taken back by the call's clean-up");
});

test("12u: before the call the frame is a 3-long edge at the lake, found by findFrames", () => {
  const at = siteLookup(before);
  assert.equal(frameFits(at as never, FRAME, false).startsWith("the edge at (1,3,1)"), true);
  assert.equal(frameFits(at as never, FRAME, true), "");
  const lava = [W(1, 0, 1), W(1, 1, 1), W(1, 2, 1), W(2, 1, 1), W(2, 2, 1)];
  const found = findFrames(at as never, lava, new Vec3(-3376.5, -51, -19933.5));
  assert.ok(found.some((f) => f.three && f.frame.origin.equals(FRAME.origin) && f.frame.lake.equals(FRAME.lake) && f.frame.along.equals(FRAME.along)), "the run's frame among those found");
});

test("12u: the death's click: aimed from the upright eyes at the floor's top under (1,3,1), made from the crouched ones it empties into the bot's own cell", () => {
  const world = pourWorld();
  const feet = new Vec3(AT_POUR.x, AT_POUR.y, AT_POUR.z);
  assert.ok(feet.floored().equals(STAND));
  const cell = W(1, 3, 1);
  const floor = W(1, 3, 0);
  // emptyInto's first support in sight: the floor's top (FACES' order: up first).
  const upright = feet.offset(0, EYE_UPRIGHT, 0);
  const seen = faceSight(world, upright, floor, new Vec3(0, 1, 0));
  assert.ok("sight" in seen, "the floor's top in sight from the upright eyes");
  const dir = lookDirection(lookToward(upright, seen.sight.point));
  assert.ok(bucketLanding(world, upright, dir)!.cell.equals(cell), "from the eyes it aimed from: into (1,3,1)");
  const crouched = bucketLanding(world, feet.offset(0, EYE_CROUCHED, 0), dir)!;
  assert.ok(crouched.support.equals(W(0, 3, 1)) && crouched.face === 1, "from the crouched eyes the ray meets the top of the shore block under the feet");
  assert.ok(crouched.cell.equals(STAND), "and the lava goes into the bot's own cell");
  assert.equal(lavaReachesBot(crouched.cell, STAND, () => true), true);
  // The fix: the sneak key down, the upright pose still heard: both eyes are read, and the click is not made.
  const heights = serverEyeHeights(true, EYE_UPRIGHT);
  assert.deepEqual(heights, [EYE_CROUCHED, EYE_UPRIGHT]);
  const why = pourAstray(world, feet, heights, dir, cell);
  assert.ok(why && /\(-3376, -54, -19933\)/.test(why), `astray: ${why}`);
});

test("12u: aimed once the crouch is heard, the click empties into (1,3,1) from the eyes the server has", () => {
  const world = pourWorld();
  const feet = new Vec3(AT_POUR.x, AT_POUR.y, AT_POUR.z);
  const cell = W(1, 3, 1);
  const crouched = feet.offset(0, EYE_CROUCHED, 0);
  const seen = faceSight(world, crouched, W(1, 3, 0), new Vec3(0, 1, 0));
  assert.ok("sight" in seen, "the floor's top in sight from the crouched eyes");
  const dir = lookDirection(lookToward(crouched, seen.sight.point));
  assert.equal(pourAstray(world, feet, serverEyeHeights(true, EYE_CROUCHED), dir, cell), null);
  assert.ok(bucketLanding(world, crouched, dir)!.cell.equals(cell));
});

test("12u: the eye heights the server may click from, by the sneak key and the pose heard", () => {
  assert.deepEqual(serverEyeHeights(false, EYE_UPRIGHT), [EYE_UPRIGHT]);
  assert.deepEqual(serverEyeHeights(true, EYE_CROUCHED), [EYE_CROUCHED]);
  assert.deepEqual(serverEyeHeights(false, EYE_CROUCHED), [EYE_UPRIGHT, EYE_CROUCHED]);
  assert.equal(eyesAgree(true, EYE_UPRIGHT), false);
  assert.equal(eyesAgree(true, EYE_CROUCHED), true);
  assert.equal(eyesAgree(false, EYE_UPRIGHT), true);
});

test("12u: escape_lava's plan at the pour's lava: the hole (1,3,1) beside the bot's lava cell is no step (the lava runs into it), the pillar first", () => {
  const start = mapSite(atThePourSite, "12u-escape-start", (p, s) => (p.equals(STAND) ? "minecraft:lava[level=0]" : s));
  const at = siteLookup(start);
  // The lava in the bot's cell runs east into (1,3,2), over the hole, and falls in (the death's place: (1,3,2) lava, (1,2,2) too).
  assert.equal(lavaWillReach(at as never, W(1, 3, 1), "overworld"), true);
  assert.equal(lavaWillReach(at as never, W(0, 4, 2), "overworld"), true);
  const ways = planWays(at as never, STAND, { blocks: true, maxPillar: 3, digMs: () => 750, dimension: "overworld", pearls: 0, here: AT_POUR });
  const said = ways.map((w) => `${w.kind}${"target" in w ? ` ${w.target}` : ""}`);
  // The run's (the line's): "step to (-3375, -55, -19933) (of step, pillar, walk, dig, shore, away)".
  assert.equal(ways[0].kind, "pillar", said.join(" | "));
  assert.ok(!ways.some((w) => (w.kind === "step" || w.kind === "walk") && w.target.equals(W(1, 3, 1))), said.join(" | "));
  // A floor cell with lava beside its head on a floor runs in; lava beside it that falls (no floor under it) does not.
  const room = new Map<string, string>();
  const cellAt = (p: Vec3): { name: string; boundingBox: string; getProperties: () => Record<string, unknown> } => {
    const s = room.get(p.toString()) ?? (p.y <= 0 ? "stone" : "air");
    const lava = s.startsWith("lava");
    return { name: lava ? "lava" : s, boundingBox: s === "stone" ? "block" : "empty", getProperties: () => ({ level: lava ? Number(s.slice(4) || 0) : 0 }) };
  };
  room.set(new Vec3(1, 2, 0).toString(), "lava");
  room.set(new Vec3(1, 1, 0).toString(), "stone");
  assert.equal(lavaWillReach(cellAt as never, new Vec3(0, 1, 0), "overworld"), true, "lava on a floor beside the head's cell");
  room.set(new Vec3(1, 1, 0).toString(), "air");
  room.set(new Vec3(1, 0, 0).toString(), "air");
  assert.equal(lavaWillReach(cellAt as never, new Vec3(0, 1, 0), "overworld"), false, "lava falling beside the head's cell goes down");
});

test("12u: z11v-s6's tunnel end: the run of the model's pour at the feet, the rock at the head; the feet's inflow walled first, no walk into the rock first", () => {
  const site6 = readSite("12u-z11v-s6-cast");
  const at = siteLookup(site6);
  const feet = Z11V.FEET;
  // As the death left it: the pour's source 3 east, its run west along the floor, the bot's cell its end (level 6).
  assert.equal(name(at(Z11V.POUR)), "lava");
  assert.equal(level(at(Z11V.POUR)), 0);
  assert.equal(name(at(feet)), "lava");
  assert.equal(level(at(feet)), 6);
  assert.equal(level(at(feet.offset(1, 0, 0))), 4);
  for (const c of [feet.offset(0, 0, -1), feet.offset(-1, 0, 0), feet.offset(0, 0, 1), feet.offset(0, 2, 0)]) assert.equal(at(c)?.boundingBox, "block", `rock at ${c}`);
  assert.match(name(at(feet.offset(0, 1, 0))), /air$/);
  // Before the pour: the tunnel's floor dry.
  const dry = siteLookup(beforeThePour6(site6));
  for (const c of [feet, Z11V.POUR, feet.offset(1, 0, 0)]) assert.match(name(dry(c)), /air$/);
  const ways = planWays(at as never, feet, { blocks: true, maxPillar: 3, digMs: () => 560, dimension: "overworld", pearls: 0, here: Z11V.AT });
  const said = ways.map((w) => `${w.kind}${"target" in w ? ` ${w.target}` : ""}${w.kind === "wall" ? ` ${w.cells.join(" ")}` : ""}`).join(" | ");
  // The run's: "walk to (963, -54, -13261) (of walk, shore, away)", its line into the rock north of the bot.
  assert.equal(ways[0].kind, "wall", said);
  assert.ok(ways[0].kind === "wall" && ways[0].cells.some((c) => c.equals(feet.offset(1, 0, 0))), said);
  assert.equal(walkOutOver(at as never, Z11V.AT, new Vec3(963, -54, -13261)), "no");
  // A source under the feet is walled beside the feet only where a pillar is: it does not run dry (z11p-s3's place: the pillar).
  const source = mapSite(site6, "z11v-source", (p, s) => (p.equals(feet) ? "minecraft:lava[level=0]" : s));
  const ways2 = planWays(siteLookup(source) as never, feet, { blocks: true, maxPillar: 3, digMs: () => 560, dimension: "overworld", pearls: 0, here: Z11V.AT });
  assert.ok(!ways2.some((w) => w.kind === "wall"), ways2.map((w) => w.kind).join(" | "));
});
