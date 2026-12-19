// Round 19a (docs/phases/19a.md, waterThreats.ts tridentDodgeKnobs): the trident drowned, by the owner's word of 2026-12-03.
// The cause read offline on z19f-s7's own place (the fixture 19a-z19f-s7-river): a thrower 18 off under the bot that hit it
// is out of the reflexes' 16 and starts no flight on the line; the flight's inland cell on the line is a pocket of cave air
// inside the cliff with no way to it. And the pure rules: the dodge at once with no full kit (on a crossing too, on land
// after its throw or at night), the full kit's fight, the knobs.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { forgetMobs, knownHostiles } from "./mobKnown";
import { VANILLA, setPerception } from "./perception";
import { readSite } from "./testing/siteFixture";
import { siteBot, siteWorld } from "./testing/siteWorld";
import { trackAttackers } from "./threats";
import {
  AWAY_CONE,
  OUT_OF_THROW,
  TRIDENT_REACH,
  drownedReaction,
  drownedRule,
  inlandCell,
  landNear,
  landReach,
  setTridentDodgeArm,
  tridentDodgeKnobs,
  waterEdge,
  waterThreat,
  withTridentReach,
  type DrownedView
} from "./waterThreats";

const SITE = readSite("19a-z19f-s7-river");

/** The knobs set for `fn`, put back after. */
function withKnobs<T>(knobs: Partial<typeof tridentDodgeKnobs>, fn: () => T): T {
  const was = { ...tridentDodgeKnobs };
  Object.assign(tridentDodgeKnobs, knobs);
  try {
    return fn();
  } finally {
    Object.assign(tridentDodgeKnobs, was);
  }
}

const KIT: Array<[number, string]> = [[5, "iron_helmet"], [6, "iron_chestplate"], [7, "iron_leggings"], [8, "iron_boots"], [36, "iron_sword"], [45, "shield"]];
const RUN_KIT: Array<[number, string]> = [[36, "stone_sword"], [37, "stone_pickaxe"], [38, "oak_planks"]];

/** z19f-s7's place by day, vanilla perception, the bot at `at` with `kit` (slot, item); a drowned with a trident at `thrower`. */
function scene(at: Vec3, thrower: Vec3, kit: Array<[number, string]>): { bot: Bot; drowned: Entity; hit: () => void } {
  const world = siteWorld(SITE, (_x, y) => (y < SITE.kept.y0 ? "minecraft:stone" : "minecraft:air"), 1);
  const { on: _on, ...base } = siteBot(world, at) as unknown as Record<string, unknown>;
  const slots: unknown[] = new Array(46).fill(null);
  for (const [slot, name] of kit) slots[slot] = { name, count: 1, maxDurability: 0 };
  const self = { id: 1, name: "player", type: "player", username: "Test19a", position: at.clone(), velocity: new Vec3(0, 0, 0), onGround: false, height: 1.8, width: 0.6, eyeHeight: 1.62, yaw: 0, pitch: 0, metadata: [], effects: {} };
  const entities: Record<number, Entity> = {};
  const emitter = new EventEmitter();
  const bot = Object.assign(emitter, base, {
    entity: self,
    entities,
    username: "Test19a",
    health: 20,
    food: 18,
    time: { isDay: true, timeOfDay: 3500, day: 1, age: 3500 },
    isRaining: false,
    inventory: { slots, items: () => slots.filter((s) => s !== null) },
    pathfinder: { goal: null },
    _client: new EventEmitter()
  }) as unknown as Bot;
  setPerception(bot, VANILLA);
  trackAttackers(bot);
  forgetMobs(bot);
  const drowned = { id: 3539, name: "drowned", type: "hostile", position: thrower.clone(), velocity: new Vec3(0, 0, 0), height: 1.95, width: 0.6, metadata: [], isValid: true, heldItem: { name: "trident" }, equipment: [{ name: "trident" }] } as unknown as Entity;
  entities[3539] = drowned;
  return { bot, drowned, hit: () => void emitter.emit("entityHurt", self, drowned) };
}

/** Where the first trident struck the bot, and where it came from (the trace's hurt at 12.882 min). */
const FIRST_HIT = new Vec3(12624.2, 62.3, 14113.8);
const THROWER_THEN = new Vec3(12636.7, 50.4, 14118.8);

test("19a the cause on z19f-s7's place: the thrower 18 off under the bot, its hit: out of the flight's 16, no flight on the line; read within 24, the flight at the first hit", () => {
  const { bot, hit } = scene(FIRST_HIT, THROWER_THEN, RUN_KIT);
  hit();
  const hitBy = { id: 3539, name: "drowned", t: Date.now() };
  const within16 = knownHostiles(bot, 16);
  assert.deepEqual(within16, [], "18 off (eyes to feet): out of the reflexes' 16");
  assert.deepEqual(knownHostiles(bot, TRIDENT_REACH).map((e) => [e.id, e.distance]), [[3539, 18]], "known by its hit within the trident's reach");
  withKnobs({ reach: false, early: false, wide: false }, () => {
    assert.equal(waterThreat(bot, { hostiles: withTridentReach(bot, within16), hitBy, armed: true, fleeAt: 8 }), null, "the line: no reaction at the first hit (nor at the second, 17.6 off)");
  });
  withKnobs({ reach: true, early: false, wide: false }, () => {
    const r = waterThreat(bot, { hostiles: withTridentReach(bot, within16), hitBy, armed: true, fleeAt: 8 });
    assert.equal(r?.name, "flee_drowned");
    assert.match(r!.why, /^drowned with a trident 18 blocks away, in sight, hit by one, in the water$/);
  });
});

test("19a early on z19f-s7's place: the thrower 18 off known before its first throw (seen), no full kit: the flight at once; the full kit: none before its hit (the line's)", () => {
  const { bot } = scene(FIRST_HIT, THROWER_THEN, RUN_KIT);
  // Known as seen: the bot turned to it (mineflayer's yaw toward +x and a little +z, the pitch down to it).
  const d = THROWER_THEN.minus(FIRST_HIT.offset(0, 1.62, 0));
  Object.assign(bot.entity, { yaw: Math.atan2(-d.x, -d.z), pitch: Math.atan2(d.y, Math.hypot(d.x, d.z)) });
  const hostiles = withKnobs({ reach: true }, () => withTridentReach(bot, knownHostiles(bot, 16)));
  assert.deepEqual(hostiles.map((e) => e.id), [3539], "seen within 24");
  withKnobs({ reach: true, early: false }, () => {
    // Not on a crossing (the fake has no walk under way): 6i's in sight within 24 is a reason already; the drowned's eyes see the bot.
    const r = drownedReaction(bot, hostiles, null);
    assert.equal(r?.name, "flee_drowned", "6i: in sight in the water");
  });
  withKnobs({ reach: true, early: true }, () => {
    const r = drownedReaction(bot, hostiles, null);
    assert.equal(r?.name, "flee_drowned");
  });
});

const view = (id: number, distance: number, o: Partial<DrownedView> = {}): DrownedView => ({ id, distance, trident: true, inWater: true, seesBot: false, ...o });

test("19a early (drownedRule): in the water on a crossing, a trident drowned 18 off, not coming, no hit: the line goes on; with no full kit away at once; a plain one or the full kit as the line", () => {
  const base = { botInWater: true, night: false, hitBy: null, now: 10_000, crossing: true };
  withKnobs({ early: true }, () => {
    assert.equal(drownedRule({ ...base, drowned: [view(7, 18)], noKit: false }), null, "the full kit: 13f's crossing as before");
    const r = drownedRule({ ...base, drowned: [view(7, 18)], noKit: true });
    assert.deepEqual(r?.from, [7]);
    assert.match(r!.why, /^drowned with a trident 18 blocks away, no full kit, in the water \(on a crossing\)$/);
    assert.equal(drownedRule({ ...base, drowned: [view(7, 18, { trident: false })], noKit: true }), null, "a plain drowned: 13f's as before");
    assert.equal(drownedRule({ ...base, drowned: [view(7, 25)], noKit: true }), null, "beyond TRIDENT_REACH");
    // Off the crossing the line's own reasons keep their words.
    const near = drownedRule({ ...base, crossing: false, drowned: [view(7, 9)], noKit: true });
    assert.match(near!.why, /^drowned with a trident 9 blocks away, in the water$/);
  });
  withKnobs({ early: false }, () => {
    assert.equal(drownedRule({ ...base, drowned: [view(7, 18)], noKit: true }), null, "the line");
  });
});

test("19a early (drownedRule): on land with no full kit, a thrower in the water that sees the bot within 24: at night, or by day after its throw hit within 10 s; else as the line", () => {
  const land = { botInWater: false, hitBy: null, now: 50_000 };
  withKnobs({ early: true }, () => {
    const seeing = view(7, 9, { seesBot: true });
    assert.equal(drownedRule({ ...land, night: false, drowned: [seeing], noKit: true, threwLately: [] }), null, "by day, no throw of its: it goes after a player in the water only");
    const r = drownedRule({ ...land, night: false, drowned: [seeing], noKit: true, threwLately: [7] });
    assert.match(r!.why, /^a drowned with a trident 9 blocks away in the water, the bot on land in its sight after its throw hit, no full kit$/);
    assert.equal(drownedRule({ ...land, night: false, drowned: [seeing], noKit: false, threwLately: [7] }), null, "the full kit: as the line");
    assert.equal(drownedRule({ ...land, night: false, drowned: [view(7, 9)], noKit: true, threwLately: [7] }), null, "out of its sight");
    assert.equal(drownedRule({ ...land, night: false, drowned: [view(7, 9, { seesBot: true, inWater: false })], noKit: true, threwLately: [7] }), null, "one come up onto the land: 6i's as before");
    const night = drownedRule({ ...land, night: true, drowned: [view(7, 20, { seesBot: true })], noKit: true });
    assert.match(night!.why, /at night, no full kit$/, "at night within 24 (the line's 11)");
    // A hit within 3 s from beyond arm's length: the line's own reason and words.
    const hit = drownedRule({ ...land, night: false, hitBy: { id: 7, name: "drowned", t: 49_000 }, drowned: [view(7, 9)], noKit: true });
    assert.match(hit!.why, /^hit by a drowned's trident from 9 blocks, on land$/);
  });
  withKnobs({ early: false }, () => {
    assert.equal(drownedRule({ ...land, night: true, drowned: [view(7, 20, { seesBot: true })], noKit: true }), null, "the line: at night within 11 only");
    assert.equal(drownedRule({ ...land, night: false, drowned: [view(7, 9, { seesBot: true })], noKit: true, threwLately: [7] }), null, "the line: by day after a hit 3 s on");
  });
});

/** A ray from `a` to `b` through no solid cell of the fixture (the blocks' boxes as full cells). */
function seesOn(at: (p: Vec3) => { boundingBox: string } | null): (a: Vec3Like, b: Vec3Like) => boolean {
  return (a, b) => {
    const A = new Vec3(a.x, a.y, a.z);
    const B = new Vec3(b.x, b.y, b.z);
    const n = Math.ceil(A.distanceTo(B) * 8);
    for (let k = 1; k < n; k++) if (at(A.plus(B.minus(A).scaled(k / n)).floored())?.boundingBox === "block") return false;
    return true;
  };
}

test("19a wide on z19f-s7's place: from the beach under the cliff the line's inland cell is a pocket of cave air no walk gets to; with the walk's cells and the throw's reach none: the walls", () => {
  const world = siteWorld(SITE, (_x, y) => (y < SITE.kept.y0 ? "minecraft:stone" : "minecraft:air"), 1);
  const at = (p: Vec3) => world.getBlock(p) as unknown as { name: string; boundingBox: string } | null;
  const sees = seesOn(at);
  // Where the run's flight left the water, and the thrower where its third trident came from.
  const beach = { x: 12614.5, y: 63, z: 14119.5 };
  const eye = { x: 12631.5, y: 51.7 + 1.66, z: 14116.8 };
  const edge = waterEdge(at as never, beach);
  const line = inlandCell(at as never, beach, [{ eye }], sees, 16, edge);
  assert.deepEqual(line, { x: 12610.5, y: 65, z: 14129.5 }, "the line's cell");
  const walkable = landReach(at as never, beach, 16);
  assert.equal(walkable.has("12610,65,14129"), false, "no walk gets there: cave air inside the cliff");
  assert.ok(walkable.has("12614,63,14119"), "the bot's own cell");
  assert.ok(walkable.size <= 8, `the beach's cells a walk gets to: ${walkable.size}`);
  assert.equal(inlandCell(at as never, beach, [{ eye }], sees, 16, edge, { reach: TRIDENT_REACH, walkable }), null, "none out of its sight and reach a walk gets to");
  // From the beach's bump where the run died: the same.
  const bump = { x: 12625.5, y: 63, z: 14124.5 };
  const reach2 = landReach(at as never, bump, 16);
  assert.ok(inlandCell(at as never, bump, [{ eye }], sees, 16, waterEdge(at as never, bump)) !== null, "the line finds one (in the cliff)");
  assert.equal(inlandCell(at as never, bump, [{ eye }], sees, 16, waterEdge(at as never, bump), { reach: TRIDENT_REACH, walkable: reach2 }), null);
});

test("19a wide on z19f-s7's place (landNear away): from the first hit's place the nearest land is the beach's bump beside the thrower, 10 south; away from it, the nook under the west cliff", () => {
  const world = siteWorld(SITE, (_x, y) => (y < SITE.kept.y0 ? "minecraft:stone" : "minecraft:air"), 1);
  const at = (p: Vec3) => world.getBlock(p) as unknown as { name: string; boundingBox: string } | null;
  const thrower = { x: 12636, y: 51, z: 14118.5 };
  const near = landNear(at as never, FIRST_HIT, 62, [thrower], 28, { step: true });
  assert.deepEqual(near?.at, { x: 12624.5, y: 64, z: 14124.5 });
  const away = landNear(at as never, FIRST_HIT, 62, [thrower], 28, { step: true, away: thrower });
  assert.deepEqual(away?.at, { x: 12613.5, y: 64, z: 14117.5 }, "the nook under the west cliff (where the run's flight got out)");
  const ax = FIRST_HIT.x - thrower.x;
  const az = FIRST_HIT.z - thrower.z;
  const cos = ((away!.at.x - FIRST_HIT.x) * ax + (away!.at.z - FIRST_HIT.z) * az) / (Math.hypot(away!.at.x - FIRST_HIT.x, away!.at.z - FIRST_HIT.z) * Math.hypot(ax, az));
  assert.ok(cos >= AWAY_CONE, `within the cone: ${cos.toFixed(2)}`);
  const off = (p: Vec3Like): number => Math.hypot(p.x - thrower.x, p.y - thrower.y, p.z - thrower.z);
  assert.ok(off(away!.at) > off(near!.at) + 7, `further from it: ${off(away!.at).toFixed(1)} against ${off(near!.at).toFixed(1)}`);
});

test("19a landReach: on open land the cells within reach a walk gets to; none across water nor down into it", () => {
  // Grass at y 63 (the feet at 64) for x < 0 and x > 4; water from y 60 to 63 for 0 <= x <= 4 (a channel), air over all.
  const lookup = (p: Vec3): { name: string; boundingBox: string } => {
    const water = p.x >= 0 && p.x <= 4;
    if (p.y < 60) return { name: "stone", boundingBox: "block" };
    if (p.y <= 63) return water ? { name: "water", boundingBox: "empty" } : { name: "grass_block", boundingBox: "block" };
    return { name: "air", boundingBox: "empty" };
  };
  const cells = landReach(lookup as never, { x: -5.5, y: 64, z: 0.5 }, 8);
  assert.ok(cells.has("-6,64,0") && cells.has("-1,64,3") && cells.has("-12,64,-4"), "the near bank");
  assert.ok(![...cells].some((c) => Number(c.split(",")[0]) >= 0), "nothing in or across the water");
});

test("19a the knobs: the server test's arm sets reach, early and wide; the fight is its own; OUT_OF_THROW kept for the line", () => {
  const was = { ...tridentDodgeKnobs };
  try {
    tridentDodgeKnobs.fight = true;
    setTridentDodgeArm(false);
    assert.deepEqual(tridentDodgeKnobs, { reach: false, early: false, wide: false, fight: true });
    setTridentDodgeArm(true);
    assert.deepEqual(tridentDodgeKnobs, { reach: true, early: true, wide: true, fight: true });
  } finally {
    Object.assign(tridentDodgeKnobs, was);
  }
  assert.deepEqual({ ...tridentDodgeKnobs }, { reach: true, early: true, wide: true, fight: false }, "the line's default: the fight off");
  assert.equal(OUT_OF_THROW, 13);
  assert.equal(TRIDENT_REACH, 24);
});

test("19a fight: the full kit in the water, one trident drowned in the water: swum at and struck with the knob on; with no full kit, or the knob off, the flight", () => {
  const { bot, hit } = scene(FIRST_HIT, THROWER_THEN, KIT);
  hit();
  const hitBy = { id: 3539, name: "drowned", t: Date.now() };
  const hostiles = withKnobs({ reach: true }, () => withTridentReach(bot, knownHostiles(bot, 16)));
  withKnobs({ fight: true }, () => {
    const r = drownedReaction(bot, hostiles, hitBy);
    assert.equal(r?.name, "fight_drowned");
    assert.match(r!.why, /drowned with a trident 18 blocks away in the water, the full kit: swum at and struck/);
  });
  withKnobs({ fight: false }, () => assert.equal(drownedReaction(bot, hostiles, hitBy)?.name, "flee_drowned"));
  const bare = scene(FIRST_HIT, THROWER_THEN, RUN_KIT);
  bare.hit();
  const bareHostiles = withKnobs({ reach: true }, () => withTridentReach(bare.bot, knownHostiles(bare.bot, 16)));
  withKnobs({ fight: true }, () => assert.equal(drownedReaction(bare.bot, bareHostiles, hitBy)?.name, "flee_drowned"));
});
