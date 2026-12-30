// Round nest1 (docs/phases/nest1.md), the pure halves: what counts as a nest of cave spider spawners (nest.ts nestsOf: seen ones only),
// what goes into one (intoNest), the stair's stop before one (stripPlan.ts restartWhy), its words (spawners.ts spawnerText), a
// failed dig's words that begin the next try from beside the spawner (NOT_FROM_THERE), and the sight itself on the run's place (lookForSpawners).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { CUT_FROM, cutBeforeFight } from "./cobweb";
import { NEST_CLEAR, NEST_SPAN, intoNest, knownNests, nestNews, nestsOf, offNest, refuseIntoNest } from "./nest";
import { OPEN, setPerception } from "./perception";
import { NOT_FROM_THERE, SPAWNER_REACH, forgetSpawners, keepSpawner, knownSpawners, lookForSpawners, spawnerText, type Spawner } from "./spawners";
import { lostWords } from "./digWatch";
import { restartWhy } from "./stripPlan";
import { readSite } from "./testing/siteFixture";
import { siteBot, siteWorld } from "./testing/siteWorld";

const at = (x: number, y: number, z: number, kind: string | null = "cave_spider", more: Partial<Spawner> = {}): Spawner => ({ x, y, z, kind, since: 0, sighted: true, ...more });
const RUN = [at(-335, -4, -317), at(-325, -3, -318), at(-312, -3, -309)];

test("the run's three spawners are one nest, joined through the middle one; the walk out ends clear of all three", () => {
  const [nest, ...rest] = nestsOf(RUN);
  assert.equal(rest.length, 0);
  assert.equal(nest.spawners.length, 3);
  assert.ok(offNest(nest, { x: -332.5, y: 8, z: -305.5 }) > SPAWNER_REACH - 1);
  assert.ok(NEST_CLEAR > SPAWNER_REACH);
  assert.equal(NEST_SPAN, 2 * SPAWNER_REACH);
});

test("one that was never seen makes no nest, and is in none", () => {
  assert.deepEqual(nestsOf([RUN[0], { ...RUN[1], sighted: false }]), []);
  assert.deepEqual(nestsOf([RUN[0], { ...RUN[1], sighted: undefined }]), []);
  assert.equal(nestsOf([RUN[0], RUN[1], { ...RUN[2], sighted: false }])[0].spawners.length, 2);
});

test("one spawner alone is none; two are one to the reaches' overlap; cave spiders only; a lit one counts no more", () => {
  assert.deepEqual(nestsOf([at(0, 0, 0)]), []);
  assert.equal(nestsOf([at(0, 0, 0), at(NEST_SPAN, 0, 0)]).length, 1);
  assert.equal(nestsOf([at(0, 0, 0), at(NEST_SPAN + 1, 0, 0)]).length, 0);
  for (const kind of ["zombie", "skeleton", "spider", "silverfish", "blaze", null]) assert.deepEqual(nestsOf([at(0, 0, 0, kind), at(10, 0, 0, kind)]), []);
  assert.deepEqual(nestsOf([at(0, 0, 0), at(10, 0, 0, "zombie")]), []);
  assert.deepEqual(nestsOf([at(0, 0, 0), at(10, 0, 0, "cave_spider", { lit: true })]), []);
});

test("into a nest: from outside any place in its reach, from inside only deeper in (the way out stays free)", () => {
  const nest = { spawners: [at(0, 0, 0), at(10, 0, 0)] };
  const outside = { x: 40, y: 0, z: 0 };
  assert.equal(intoNest(nest, outside, { x: 20, y: 0, z: 0 }), true);
  assert.equal(intoNest(nest, outside, { x: 30, y: 0, z: 0 }), false);
  const inside = { x: 20, y: 0, z: 0 };
  assert.equal(intoNest(nest, inside, { x: 14, y: 0, z: 0 }), true);
  assert.equal(intoNest(nest, inside, { x: 19, y: 0, z: 0 }), false);
  assert.equal(intoNest(nest, inside, { x: 24, y: 0, z: 0 }), false);
});

test("the strip mine's stair stopped by a nest every way starts again as at water", () => {
  const tried = [{ problem: "a nest's reach: 3 cave spider spawners near each other at (1, 2, 3)" }, { problem: "(0, 1, 0) is the floor of the step one up" }];
  assert.equal(restartWhy({ stoppedBecause: "every direction is blocked here: ...", tried }), "nest");
});

test("the words: a cave spider spawner's say what a second one changes, one in a nest that it is not broken, a dungeon's are as before", () => {
  assert.match(spawnerText(RUN[0], 9, false), /The body puts it out of action.*with a second cave spider spawner in sight near it the body breaks neither/);
  assert.match(spawnerText(RUN[0], 9, false, true), /one of several in sight near each other: the body does not break it and leaves their reach$/);
  assert.doesNotMatch(spawnerText(RUN[0], 9, false, true), /puts it out of action/);
  assert.doesNotMatch(spawnerText(at(0, 0, 0, "zombie"), 9, false), /second cave spider/);
});

test("a crowd at hand: the web is cut before the fight, however long that takes; the line's knob never", () => {
  const s = { atHand: CUT_FROM, webs: 4, onGround: false, health: 11.3, from: CUT_FROM, short: true };
  assert.equal(cutBeforeFight(s), true);
  assert.equal(cutBeforeFight({ ...s, from: Infinity }), false);
});

test("one or two at hand: the web is cut first when the cut is short, the fight first at 8y's place (four webs in the air) and at little health", () => {
  const s = { atHand: 2, webs: 2, onGround: false, health: 16, from: CUT_FROM, short: true };
  assert.equal(cutBeforeFight(s), true);
  assert.equal(cutBeforeFight({ ...s, atHand: 1, webs: 1 }), true);
  assert.equal(cutBeforeFight({ ...s, webs: 4, health: 11.3 }), false);
  assert.equal(cutBeforeFight({ ...s, webs: 4, health: 20 }), false);
  assert.equal(cutBeforeFight({ ...s, webs: 4, onGround: true }), true);
  assert.equal(cutBeforeFight({ ...s, health: 6 }), false);
  assert.equal(cutBeforeFight({ ...s, short: false }), false);
  assert.equal(cutBeforeFight({ ...s, from: Infinity }), false);
});

test("a dig that failed for the place the bot stood at is told from the others", () => {
  assert.match(lostWords("spawner", "(-335, -4, -317)", 1200, "it is 4.5 from the eyes, beyond the 4.5 a player reaches"), NOT_FROM_THERE);
  assert.match("cannot dig spawner at (-335, -4, -317): it is 4.7 from the eyes, beyond the 4.5 a player reaches", NOT_FROM_THERE);
  assert.match("cannot dig cobweb at (-334, -3, -316): deepslate at (-334, -2, -315) is in the way", NOT_FROM_THERE);
  assert.doesNotMatch("no path to spawner at (-335, -4, -317)", NOT_FROM_THERE);
  assert.doesNotMatch("spawner needs a pickaxe", NOT_FROM_THERE);
});

// The run's place: the spawners' own block entities are not in the fixture, so the kind is set by hand.
function atPlace(p: Vec3) {
  const bot = siteBot(siteWorld(readSite("nest1-three-spawners"), () => "stone"), p);
  Object.assign(bot, { entities: {}, game: { ...(bot.game ?? {}), dimension: "overworld" } });
  bot.findBlocks = () => RUN.map((s) => new Vec3(s.x, s.y, s.z));
  setPerception(bot, OPEN);
  forgetSpawners(bot);
  return bot;
}
function look(bot: ReturnType<typeof atPlace>): boolean[] {
  lookForSpawners(bot);
  for (const s of knownSpawners(bot)) s.kind = "cave_spider";
  return RUN.map((r) => knownSpawners(bot).find((s) => s.x === r.x)?.sighted === true);
}

test("the run's place in the open profile: all three known through the walls, a nest by what the eyes have had", () => {
  const bot = atPlace(new Vec3(-332.5, 8, -305.5));
  const first = look(bot);
  assert.equal(knownSpawners(bot).length, 3);
  // The first break_spawner's moment: the farther two in plain view, the nearest hidden.
  assert.deepEqual(first, [false, true, true]);
  assert.equal(knownNests(bot)[0].spawners.length, 2);
  assert.match(nestNews(bot) ?? "", /^a nest: 2 cave spider spawners/);
  assert.equal(nestNews(bot), null);
  // In the web of the death: all three, told again as grown.
  bot.entity.position = new Vec3(-332.38, -2.1, -316.38);
  assert.deepEqual(look(bot), [true, true, true]);
  assert.match(nestNews(bot) ?? "", /^a nest: 3 cave spider spawners/);
  // Seen once is enough: it stays one where nothing of it is in sight.
  bot.entity.position = new Vec3(-332.5, 20, -290.5);
  assert.deepEqual(look(bot), [true, true, true]);
});

test("a walk of the model's into the nest is refused with the reason, one round it is not, and one it keeps is no nest", () => {
  const bot = atPlace(new Vec3(-332.5, 8, -305.5));
  look(bot);
  bot.entity.position = new Vec3(-332.5, 20, -290.5);
  assert.throws(() => refuseIntoNest(bot, { x: -325, y: -2, z: -316 }, "goTo"), /into a nest of 2 cave spider spawners .*20 or more blocks/);
  assert.doesNotThrow(() => refuseIntoNest(bot, { x: -332, y: 20, z: -285 }, "goTo"));
  keepSpawner(bot, RUN[1]);
  assert.deepEqual(knownNests(bot), []);
  assert.doesNotThrow(() => refuseIntoNest(bot, { x: -325, y: -2, z: -316 }, "goTo"));
});
