// Round 29a (docs/phases/29a.md; blazeRim.ts farRimKnobs): z29a's death (snap-6eb85cfd, 112.1 min, "tried to swim in lava").
// mc.pearlHunt's walk had towered the bot 6 up from a spine of single soul soil blocks over the Nether's lava sea; it stood on the tower's top
// (-44.5, 54, -40.5), one wide, the lava 22 under, and blaze #18503 by the fortress (-80, 59, -64.2), 43 off with an open line,
// shot at it for 45 s: the rim watch read blazes within 32 only. Offline on the fixture 29a-z29a-pillar (the run's Nether region
// file after the death, the two blocks the fall put there taken out): the rim watch's reading of a far blaze that shot at the
// bot, and the guard's burst read within the watch's range.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { RIM_FAR_KEPT_MS, RIM_FAR_RANGE, blazeAtRim, blazeClearStand, blazeHitCarriesOver, farRimKnobs } from "./blazeRim";
import { RIM_BLAZE_RANGE, burstDue, trackProjectiles, watchRim } from "./shield";
import { trackAttackers } from "./threats";
import { readSite } from "./testing/siteFixture";
import { siteBot, siteWorld } from "./testing/siteWorld";

const FIXTURE = readSite("29a-z29a-pillar");
/** The two blocks the fall put there (the hotbar's 30 cobblestone on the top, 28 after it): air at the stand. */
const AIR = new Set(["-45,53,-40", "-45,50,-39"]);
const TOP = { x: -44.5, y: 54, z: -40.5 };
const BLAZE = { x: -80, y: 59, z: -64.2 };

function entity(id: number, name: string, p: { x: number; y: number; z: number }, extra: Record<string, unknown> = {}): Entity {
  return { id, name, position: new Vec3(p.x, p.y, p.z), velocity: new Vec3(0, 0, 0), height: 1.8, metadata: [], ...extra } as unknown as Entity;
}

type Listeners = Record<string, Array<(...a: unknown[]) => void>>;

/** The death's place as a world, a bot on the tower's top on the ground, the given entities about; its listeners kept. */
function botAt(at: { x: number; y: number; z: number }, entities: Entity[]): { bot: Bot; emit(event: string, ...a: unknown[]): void } {
  const world = siteWorld(FIXTURE, (_x, y) => (y < 24 ? "minecraft:netherrack" : "minecraft:air"));
  const bot = siteBot(world, new Vec3(at.x, at.y, at.z)) as unknown as Record<string, unknown>;
  const blockAt = bot.blockAt as (p: Vec3) => unknown;
  bot.blockAt = (p: Vec3) => (AIR.has(`${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)}`) ? blockAt(new Vec3(-40, 60, -60)) : blockAt(p));
  (bot.entity as Record<string, unknown>).onGround = true;
  (bot.entity as Record<string, unknown>).id = 1;
  bot.health = 18.4;
  bot.entities = Object.fromEntries(entities.map((e) => [e.id, e]));
  bot.game = { dimension: "minecraft:the_nether", minY: 0, height: 256 };
  const listeners: Listeners = {};
  bot.on = (e: string, f: (...a: unknown[]) => void) => {
    (listeners[e] ??= []).push(f);
  };
  return { bot: bot as unknown as Bot, emit: (event, ...a) => (listeners[event] ?? []).forEach((f) => f(...a)) };
}

/** Runs `f` with farRimKnobs as given, putting them back after. */
function withKnobs<T>(far: boolean, f: () => T): T {
  const was = farRimKnobs.far;
  farRimKnobs.far = far;
  try {
    return f();
  } finally {
    farRimKnobs.far = was;
  }
}

test("29a: at z29a's tower top the open hit of a fireball from the blaze 43 off carries the bot over a deadly edge, and no stand within 2 is clear of it (one wide: the shield alone)", () => {
  const { bot } = botAt(TOP, []);
  const lookup = (p: Vec3) => bot.blockAt(p) as never;
  assert.equal(blazeHitCarriesOver(lookup, TOP, BLAZE, 18.4), true);
  assert.equal(blazeClearStand(lookup, TOP, BLAZE, 18.4), null);
  assert.ok(new Vec3(TOP.x, TOP.y, TOP.z).distanceTo(new Vec3(BLAZE.x, BLAZE.y, BLAZE.z)) > RIM_BLAZE_RANGE);
});

test("29a: the rim watch reads the blaze 43 off once it hit the bot (far, deadly); not before its hit, not on the line, not 61 s after the hit, not 50 off", () => {
  const blaze = entity(18503, "blaze", BLAZE);
  const { bot, emit } = botAt(TOP, [blaze]);
  trackAttackers(bot);
  assert.equal(withKnobs(true, () => blazeAtRim(bot)), null, "no shot at the bot yet: not read");
  emit("entityHurt", bot.entity, blaze);
  const rim = withKnobs(true, () => blazeAtRim(bot));
  assert.ok(rim, "read once it hit the bot");
  assert.equal(rim?.blaze.id, 18503);
  assert.equal(rim?.far, true);
  assert.equal(rim?.deadly, true);
  assert.ok((rim?.distance ?? 0) > 42 && (rim?.distance ?? 0) < 44, `43 off: ${rim?.distance}`);
  assert.match(rim?.why ?? "", /^a blaze 43 blocks away in sight, the bot where its fireball's open hit carries it over a deadly edge within 2$/);
  assert.equal(withKnobs(false, () => blazeAtRim(bot)), null, "the line: within 32 only");
  assert.equal(withKnobs(true, () => blazeAtRim(bot, Date.now() + RIM_FAR_KEPT_MS + 1000)), null, "the hit too long ago");
  // The same blaze 50 off (beyond its follow range): not read.
  const farther = entity(18504, "blaze", { x: -85.2, y: 59, z: -68.5 });
  const two = botAt(TOP, [farther]);
  trackAttackers(two.bot);
  two.emit("entityHurt", two.bot.entity, farther);
  assert.ok(new Vec3(TOP.x, TOP.y, TOP.z).distanceTo(farther.position) > RIM_FAR_RANGE);
  assert.equal(withKnobs(true, () => blazeAtRim(two.bot)), null, "beyond 48");
});

test("29a: a blaze within 32 is read as before, whether it shot or not (far false)", () => {
  const near = entity(7, "blaze", { x: -66, y: 58, z: -56 });
  const { bot } = botAt(TOP, [near]);
  assert.ok(new Vec3(TOP.x, TOP.y, TOP.z).distanceTo(near.position) < RIM_BLAZE_RANGE);
  for (const far of [false, true]) {
    const rim = withKnobs(far, () => blazeAtRim(bot));
    assert.equal(rim?.blaze.id, 7, `knob ${far}`);
    assert.equal(rim?.far, false);
  }
});

test("29a: the far blaze's burst 43 off is guarded against while the rim watch holds with its range (48); with 11y's 32 not", () => {
  const blaze = entity(31, "blaze", BLAZE, { metadata: Object.assign([], { 16: 1 }) });
  const { bot, emit } = botAt(TOP, [blaze]);
  trackProjectiles(bot);
  // The charge seen beginning 3 s ago.
  const real = Date.now;
  Date.now = () => real() - 3000;
  try {
    emit("entityUpdate", blaze);
  } finally {
    Date.now = real;
  }
  watchRim(bot, Date.now() + 1000);
  assert.equal(burstDue(bot), null, "11y's range: 32");
  watchRim(bot, Date.now() + 1000, RIM_FAR_RANGE);
  assert.equal(burstDue(bot)?.id, 31, "the far watch: due from 43");
  watchRim(bot, Date.now() - 1, RIM_FAR_RANGE);
  assert.equal(burstDue(bot), null, "the watch over: 10");
});
