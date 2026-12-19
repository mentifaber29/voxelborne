// 13f, the owner's word (2026-11-29, "the crossing comes first"): on a crossing walk the flight from drowned starts only for
// one near (CROSSING_DROWNED_NEAR), one coming at the bot (its own way toward it) or one that hit it (waterThreats.ts
// drownedRule with `crossing`, drownedClosing, trackDrowned, crossingWalk).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { trackCalls } from "./calls";
import { setReacting } from "./reacting";
import { swimOverBridges } from "./waterBridge";
import { CLOSING_BY, CLOSING_MS, CLOSING_WITHIN, CROSSING_DROWNED_NEAR, crossingWalk, drownedClosing, drownedRule, trackDrowned, type DrownedView } from "./waterThreats";

const view = (o: Partial<DrownedView> & { id: number; distance: number }): DrownedView => ({ trident: false, inWater: true, seesBot: true, ...o });

test("13f: drownedClosing: its own way toward the bot counts, the bot's toward it does not; too far is none", () => {
  const bot = { x: 0, y: 62, z: 0 };
  assert.equal(drownedClosing({ x: 12, y: 61, z: 0 }, { x: 12 - CLOSING_BY - 0.1, y: 61, z: 0 }, bot), true, "swam 2.1 at the bot");
  assert.equal(drownedClosing({ x: 12, y: 61, z: 0 }, { x: 11, y: 61, z: 0 }, bot), false, "1 a 2 s: a wanderer");
  assert.equal(drownedClosing({ x: 12, y: 61, z: 0 }, { x: 12, y: 61, z: 3 }, bot), false, "across the line, not at it");
  assert.equal(drownedClosing({ x: 12, y: 61, z: 0 }, { x: 12, y: 61, z: 0 }, { x: 3, y: 62, z: 0 }), false, "kept its place while the bot came 9 nearer");
  assert.equal(drownedClosing({ x: CLOSING_WITHIN + 6, y: 61, z: 0 }, { x: CLOSING_WITHIN + 2, y: 61, z: 0 }, bot), false, "beyond CLOSING_WITHIN");
});

test("13f: drownedRule on a crossing: one in sight 12 off swum round (no flight), one within 8, one coming, one that hit: the flight; off a crossing and on land as before", () => {
  const now = 100_000;
  const rule = (botInWater: boolean, drowned: DrownedView[], crossing: boolean, hitBy: { id: number; name: string; t: number } | null = null) =>
    drownedRule({ botInWater, night: false, drowned, hitBy, now, crossing });
  const inSight12 = [view({ id: 1, distance: 12, seesBot: true })];
  assert.ok(rule(true, inSight12, false), "off a crossing: in sight 12 off, the flight (6i)");
  assert.equal(rule(true, inSight12, true), null, "on a crossing: swum round");
  assert.equal(rule(true, [view({ id: 1, distance: 13, trident: true })], true), null, "a thrower 13 off not coming: swum round");
  assert.match(rule(true, [view({ id: 1, distance: CROSSING_DROWNED_NEAR })], true)?.why ?? "", /drowned 8 blocks away, in the water \(on a crossing\)/);
  assert.match(rule(true, [view({ id: 1, distance: 12, closing: true })], true)?.why ?? "", /12 blocks away, coming at the bot, in the water/);
  assert.match(rule(true, [view({ id: 1, distance: 14 })], true, { id: 1, name: "drowned", t: now - 500 })?.why ?? "", /hit by one/);
  assert.equal(rule(false, [view({ id: 1, distance: 6, trident: true, seesBot: true })], true), null, "on land by day: as before (no flight from a thrower)");
  assert.equal(rule(false, [view({ id: 1, distance: 6, trident: true, seesBot: true })], false), null);
});

/** A bot at the origin's water with the drowned `entities` at their places. */
function fakeBot(entities: Record<number, { name: string; position: Vec3 }> = {}, dimension = "minecraft:overworld"): Bot {
  return {
    entity: { id: 1, position: new Vec3(0.5, 62, 0.5) },
    entities,
    game: { dimension },
    pathfinder: { goal: null },
    blockAt: () => null,
    on: () => undefined,
    emit: () => true
  } as unknown as Bot;
}

test("13f: trackDrowned: coming once its own way toward the bot over CLOSING_MS is CLOSING_BY or more", () => {
  const drowned = { name: "drowned", position: new Vec3(12.5, 61, 0.5) };
  const bot = fakeBot({ 7: drowned });
  const t0 = 1_000_000;
  const views = (): DrownedView[] => [view({ id: 7, distance: drowned.position.distanceTo(bot.entity.position) })];
  let v = views();
  trackDrowned(bot, v, t0);
  assert.equal(v[0].closing, false, "one look: not yet");
  for (let k = 1; k <= 8; k++) {
    drowned.position = new Vec3(12.5 - k * 0.3, 61, 0.5);
    v = views();
    trackDrowned(bot, v, t0 + k * 250);
  }
  assert.equal(v[0].closing, true, "2.4 in 2 s at the bot");
  // Then it keeps its place: no longer coming once its 2 s window holds no way toward the bot.
  for (let k = 9; k <= 18; k++) {
    v = views();
    trackDrowned(bot, v, t0 + k * 250);
  }
  assert.equal(v[0].closing, false, "still for 2.5 s");
  assert.ok(CLOSING_MS >= 1000);
});

test("13f: crossingWalk: a program's walk in the overworld with the water rule on; not a reaction's, not in the Nether, not between calls, not a craft, not at a mob", async () => {
  const bot = fakeBot();
  const movements = { getNeighbors: () => [], exclusionAreasStep: [] as unknown[] };
  swimOverBridges(bot, movements as never, () => null);
  let release: () => void = () => undefined;
  const api = trackCalls(bot, { goTo: () => new Promise<void>((r) => (release = r)), craft: () => new Promise<void>((r) => (release = r)), collect: () => new Promise<void>((r) => (release = r)), attack: () => new Promise<void>((r) => (release = r)) });
  assert.equal(crossingWalk(bot), false, "no call in flight");
  let call = api.goTo();
  assert.equal(crossingWalk(bot), true, "a goTo in flight (its own swim and boat set no goal)");
  setReacting(bot, "flee_drowned");
  assert.equal(crossingWalk(bot), false, "a reaction runs (the flight's own walks)");
  setReacting(bot, null);
  release();
  await call;
  call = api.craft();
  assert.equal(crossingWalk(bot), false, "a craft, no walk");
  release();
  await call;
  call = api.collect();
  assert.equal(crossingWalk(bot), false, "collect between its walks");
  (bot.pathfinder as unknown as { goal: unknown }).goal = { isEnd: () => false };
  assert.equal(crossingWalk(bot), true, "collect's walk under way");
  (bot.game as { dimension: string }).dimension = "minecraft:the_nether";
  assert.equal(crossingWalk(bot), false, "not in the Nether");
  (bot.game as { dimension: string }).dimension = "minecraft:overworld";
  release();
  await call;
  // mc.attack's walk to a drowned in the water (shoreDrowned13a): no crossing, the flight as before.
  call = api.attack();
  assert.equal(crossingWalk(bot), false, "an attack's walk (its goal set)");
  release();
  await call;
});
