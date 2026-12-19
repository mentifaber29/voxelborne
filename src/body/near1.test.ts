// Round near1 (nearEnderman.ts, docs/phases/near1.md): the owner's word of 2026-12-16 after tobycm9's run 13, where the pearl hunt
// took one calm enderman in 17 of those in view. One in a group is taken as one alone; one within NEAR_WITHIN seen without its
// eyes is walked to (its own place clear); at full health a hurt of the last 10 s holds no hunt; the bot's own place (lava,
// an edge) holds back only a look at a far one, and the hunt steps off first. Each knob off is the line.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { endermenInSight, judgeEndermen, judgeEndermenWhy, ENDERMAN_RANGE, GROUP_RANGE, LAVA_CLEAR, type EndermanInSight, type EndermanWatchState } from "./endermen";
import { FULL_HEALTH, NEAR_WITHIN, STEP_OFF_MAX, hurtCounts, nearKnobs, nearKnobsOf, stepOffStand, strikePlaceAt, walkedTo, type NearKnobs } from "./nearEnderman";
import { VANILLA, setPerception } from "./perception";
import { siteBot, siteWorld } from "./testing/siteWorld";

const ON: NearKnobs = nearKnobsOf("on");
const LINE: NearKnobs = nearKnobsOf("off");

/** The pearl hunt's own judge in a forest reached: armed, nothing else about, a calm enderman 12 off in sight. */
function hunt(over: Partial<EndermanWatchState> = {}): EndermanWatchState {
  return {
    mode: "on",
    dimension: "the_nether",
    busy: false,
    calls: [],
    ownHunt: false,
    free: true,
    fighting: false,
    caged: false,
    wet: false,
    riding: false,
    raining: false,
    unarmed: null,
    now: 100_000,
    quietUntil: 0,
    cutQuietUntil: 0,
    endermen: [{ id: 7, distance: 12, dy: 0, calm: true, crowd: 0 }],
    unsafe: () => null,
    lavaNear: () => false,
    narrow: () => null,
    range: 64,
    ...over
  };
}
const e = (id: number, distance: number, over: Partial<EndermanInSight> = {}): EndermanInSight => ({ id, distance, dy: 0, calm: true, crowd: 0, ...over });

test("near1: NEAR1 reads on (every part), off or line (none), or a list of the parts on", () => {
  assert.deepEqual(nearKnobsOf(undefined), { group: true, near: true, hurtFull: true, stepOff: true });
  assert.deepEqual(nearKnobsOf("off"), { group: false, near: false, hurtFull: false, stepOff: false });
  assert.deepEqual(nearKnobsOf("line"), LINE);
  assert.deepEqual(nearKnobsOf("group,near"), { group: true, near: true, hurtFull: false, stepOff: false });
  assert.deepEqual(nearKnobs, ON, "on by default");
  assert.equal(NEAR_WITHIN, 24, "near1c, the owner's word: 24 (16 before, 13i's walk to an angry one)");
});

test("near1 group: one in a group is taken as one alone (the line: none, or the one alone further off)", () => {
  const pair = hunt({ endermen: [e(7, 12, { crowd: 1 }), e(8, 13, { crowd: 1 })] });
  assert.deepEqual(judgeEndermen(pair, ON), { why: `an enderman in sight 12 blocks away, 1 other within ${GROUP_RANGE} of it (1 other further off)`, cut: false, target: 7, distance: 12 });
  assert.equal(judgeEndermenWhy(pair, LINE), "a group: another enderman by each");
  const withLone = hunt({ endermen: [e(7, 12, { crowd: 1 }), e(8, 13, { crowd: 1 }), e(9, 40)] });
  assert.equal(judgeEndermen(withLone, ON)?.target, 7, "the nearest, group or not");
  assert.equal(judgeEndermen(withLone, LINE)?.target, 9, "the line: the one alone");
  assert.equal(judgeEndermen(hunt(), ON)?.why, "an enderman in sight 12 blocks away, alone", "one alone said as before");
});

test("near1 near: one within NEAR_WITHIN seen without its eyes is taken; one further off needs its eyes (the look)", () => {
  assert.equal(judgeEndermen(hunt({ endermen: [e(7, 9, { eyes: false })] }), ON)?.target, 7);
  assert.equal(judgeEndermenWhy(hunt({ endermen: [e(7, 9, { eyes: false })] }), LINE), "none within range", "the line: not one to look at");
  assert.equal(judgeEndermenWhy(hunt({ endermen: [e(7, NEAR_WITHIN + 2, { eyes: false })] }), ON), "none within range", "too far to walk to, its eyes not seen");
  assert.equal(judgeEndermen(hunt({ endermen: [e(7, NEAR_WITHIN + 2, { eyes: false }), e(8, 30)] }), ON)?.target, 8);
  assert.equal(walkedTo(NEAR_WITHIN, true, ON), true);
  assert.equal(walkedTo(NEAR_WITHIN + 0.1, true, ON), false);
  assert.equal(walkedTo(5, false, ON), false, "an angry one comes by itself");
  assert.equal(walkedTo(5, true, LINE), false);
});

test("near1 near: the bot's own lava or edge holds back only a look at a far one; a near one's own place is asked instead", () => {
  let lava = 0;
  let narrow = 0;
  const sides = { lavaNear: () => (lava++, true), narrow: () => (narrow++, "a drop of 20 or more (or onto lava) beside the feet at (0, 64, 1)") };
  assert.equal(judgeEndermen(hunt({ ...sides }), ON)?.target, 7, "a near one walked to from by the lava");
  assert.equal(lava + narrow, 0, "the bot's own place not asked for a near one");
  assert.equal(judgeEndermenWhy(hunt({ ...sides }), LINE), "lava near", "the line: held");
  assert.equal(judgeEndermenWhy(hunt({ ...sides, endermen: [e(7, 30)] }), ON), "lava near", "a far one: no look from by the lava");
  assert.match(String(judgeEndermenWhy(hunt({ narrow: sides.narrow, endermen: [e(7, 30)] }), ON)), /^a narrow place: a drop/);
  // Its own place: lava or an edge at its feet, then the next one is weighed.
  const placeOf = (id: number): string | null => (id === 7 ? "lava near" : null);
  assert.equal(judgeEndermenWhy(hunt({ placeOf }), ON), "the enderman 12 blocks away stands where no fight is to be had: lava near");
  assert.equal(judgeEndermen(hunt({ placeOf, endermen: [e(7, 12), e(8, 14)] }), ON)?.target, 8);
  assert.equal(judgeEndermen(hunt({ placeOf, endermen: [e(7, 12), e(8, 30)] }), ON)?.target, 8, "a far one looked at instead");
  assert.equal(judgeEndermen(hunt({ placeOf }), LINE)?.target, 7, "the line asks no place");
});

test("near1 hurtFull: at full health a hurt of the last 10 s holds no hunt; under it, as before", () => {
  assert.equal(FULL_HEALTH, 20);
  assert.equal(hurtCounts(20, ON), false);
  assert.equal(hurtCounts(19.5, ON), true);
  assert.equal(hurtCounts(20, LINE), true);
});

// ---- the places: a floor, a bridge one wide over a drop, lava ----------------------------------------------------------

type Cell = { name: string; boundingBox: string };
function place(blocks: Map<string, string>): (p: Vec3) => Cell | null {
  return (p) => {
    const name = blocks.get(`${p.x},${p.y},${p.z}`) ?? "air";
    return { name, boundingBox: name === "air" || name === "lava" || name === "water" ? "empty" : "block" };
  };
}
/** A floor of stone at y 63 over x 0 to 12, z -6 to 6; a bridge one wide at z 0 from x 13 to 30 over nothing (a drop to the void). */
function bridgeAndFloor(): Map<string, string> {
  const m = new Map<string, string>();
  for (let x = 0; x <= 12; x++) for (let z = -6; z <= 6; z++) m.set(`${x},63,${z}`, "stone");
  for (let x = 13; x <= 30; x++) m.set(`${x},63,0`, "stone");
  return m;
}

test("near1 stepOff: on a bridge one wide the nearest stand off it is on the floor; a floor's middle is no narrow place", () => {
  const look = place(bridgeAndFloor());
  assert.match(strikePlaceAt(look, { x: 16.5, y: 64, z: 0.5 }, 20, LAVA_CLEAR) ?? "", /^a narrow place/);
  assert.equal(strikePlaceAt(look, { x: 5.5, y: 64, z: 0.5 }, 20, LAVA_CLEAR), null);
  const stand = stepOffStand(look, { x: 14.5, y: 64, z: 0.5 }, 20, LAVA_CLEAR);
  assert.ok(stand && stand.x <= 12, `on the floor: ${JSON.stringify(stand)}`);
  assert.equal(strikePlaceAt(look, { x: stand!.x + 0.5, y: stand!.y, z: stand!.z + 0.5 }, 20, LAVA_CLEAR), null);
  assert.equal(stepOffStand(look, { x: 26.5, y: 64, z: 0.5 }, 20, LAVA_CLEAR), null, `no floor within ${STEP_OFF_MAX}`);
});

test("near1 stepOff: lava by the feet: the nearest stand LAVA_CLEAR clear of it", () => {
  const m = bridgeAndFloor();
  m.set("3,63,0", "lava");
  const look = place(m);
  assert.equal(strikePlaceAt(look, { x: 4.5, y: 64, z: 0.5 }, 20, LAVA_CLEAR), "lava near");
  const stand = stepOffStand(look, { x: 4.5, y: 64, z: 0.5 }, 20, LAVA_CLEAR);
  assert.ok(stand, "a stand found");
  assert.ok(Math.max(Math.abs(stand!.x - 3), Math.abs(stand!.z)) > LAVA_CLEAR, `clear of the lava: ${JSON.stringify(stand)}`);
});

// ---- its eyes behind a beam, its body in sight --------------------------------------------------------------------

/**
 * A stone floor at y 63 (x -10 to 30, z -6 to 6) and two beams one block high at y 66 (z -2 to 2): at x 7, before an
 * enderman at (8.5, 64, 0.5), and at x 19, before one at (20.5, 64, 0.5). From the bot's eyes at (3.5, 65.62, 0.5) each
 * beam hides the enderman's eyes (2.55 over its feet) and leaves its middle and its feet in sight.
 */
function beams(): { bot: ReturnType<typeof siteBot>; add: (id: number, x: number) => Entity } {
  const rows: Array<[number, number, Array<[number, number, number]>]> = [];
  for (let z = -6; z <= 6; z++) rows.push([63, z, [[0, 41, 1]]]);
  for (let z = -2; z <= 2; z++) rows.push([66, z, [[0, 17, 0], [17, 1, 1], [18, 11, 0], [29, 1, 1], [30, 11, 0]]]);
  const fixture = { name: "beams", dim: "overworld", kept: { x0: -10, x1: 30, y0: 63, y1: 68, z0: -6, z1: 6 }, from: "test", palette: ["minecraft:air", "minecraft:stone"], rows };
  const world = siteWorld(fixture as never, (_x, y) => (y < 63 ? "minecraft:stone" : "minecraft:air"), 1);
  const bot = siteBot(world, new Vec3(3.5, 64, 0.5));
  (bot.entity as unknown as { yaw: number }).yaw = -Math.PI / 2;
  const entities: Record<number, Entity> = {};
  (bot as unknown as { entities: Record<number, Entity> }).entities = entities;
  const add = (id: number, x: number): Entity => {
    const en = { id, name: "enderman", type: "hostile", position: new Vec3(x, 64, 0.5), height: 2.9, width: 0.6, metadata: [] } as unknown as Entity;
    entities[id] = en;
    return en;
  };
  return { bot, add };
}

test("near1 near: an enderman 5 off with its eyes behind a beam and its body in sight is seen (eyes: false); one 17 off so too (near1c: within 24); the line sees neither", () => {
  const { bot, add } = beams();
  add(1, 8.5);
  add(2, 20.5);
  setPerception(bot, VANILLA);
  const was = nearKnobs.near;
  try {
    nearKnobs.near = true;
    assert.deepEqual(endermenInSight(bot, ENDERMAN_RANGE).map((x) => [x.id, x.eyes]), [[1, false], [2, false]]);
    nearKnobs.near = false;
    assert.deepEqual(endermenInSight(bot, ENDERMAN_RANGE), [], "the line: neither");
  } finally {
    nearKnobs.near = was;
  }
});
