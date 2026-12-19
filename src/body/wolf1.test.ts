// Round wolf1 (docs/phases/wolf1.md): local-tobycm10 run 02 (the line 8c79cd7b, 8.1 min, "slain by Wolf"). The numbers are the
// run's recording (replay_hits.cjs: the client's last positions before the blow at 295.12 s, the anger end times after it).
// 1. the sweep: a stone sword's blow at a pig hurt a wolf beside it (neutralSwing.ts sweepKnobs.wolf);
// 2. the anger: the third wolf hunted the bot for three minutes, 160 s past the bot's last blow; the body forgot it after
//    30 s (wolfAnger.ts, threats.ts isProvoked);
// 3. the stand: at health 8 with a stone sword, the flight from the one wolf left (loneFast.ts loneFastKnobs.wolfAnySword).
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { STAND_SWORDS, loneFastKnobs, loneFastStriker, standsWith } from "./loneFast";
import { lagRead, sweepKnobs, sweepWouldHit } from "./neutralSwing";
import type { EntityInfo } from "./observe";
import { isProvoked, provoke } from "./threats";
import { holdOnPerch } from "./perchHold";
import { pillarKnobs, pillarProof } from "./pillarUp";
import { angerMarked, bookAfter, freshBook, wolfAngerKnobs, wolfMarked, wolfStillAngry } from "./wolfAnger";
import { wolfAnswer, wolfPackKnobs } from "./wolfPack";

const knobsWere = { sweep: { ...sweepKnobs }, anger: { ...wolfAngerKnobs }, lone: { ...loneFastKnobs }, pack: { ...wolfPackKnobs }, pillar: { ...pillarKnobs } };
afterEach(() => {
  Object.assign(sweepKnobs, knobsWere.sweep);
  Object.assign(wolfAngerKnobs, knobsWere.anger);
  Object.assign(loneFastKnobs, knobsWere.lone);
  Object.assign(wolfPackKnobs, knobsWere.pack);
  Object.assign(pillarKnobs, knobsWere.pillar);
});

// --- 1. The sweep --------------------------------------------------------------------------------------------------------

const pig = { id: 41, name: "pig", width: 0.9, height: 0.9, position: new Vec3(-657.6, 75, -530.6) } as unknown as Entity;
const wolfAt = (x: number, y: number, z: number, id = 25): Entity => ({ id, name: "wolf", width: 0.6, height: 0.85, position: new Vec3(x, y, z) }) as unknown as Entity;
const sweepBot = (others: Entity[]): Bot =>
  ({ entity: { position: new Vec3(-658.5, 74, -527.2), onGround: true }, entities: Object.fromEntries([[41, pig], ...others.map((e) => [e.id, e])]) }) as unknown as Bot;

test("wolf1 sweep: run 02's wolf beside the struck pig, 0.35 outside its widened box on the client's read: hit on the line, spared with the fix", () => {
  const wolf = wolfAt(-657.8, 74, -528.5);
  sweepKnobs.wolf = false;
  assert.equal(lagRead("wolf"), false);
  assert.equal(sweepWouldHit(sweepBot([wolf]), pig), null, "the line: 2.1 across from the pig, the box's edge 1.75: out, the blow struck");
  sweepKnobs.wolf = true;
  assert.equal(lagRead("wolf"), true);
  assert.equal(sweepWouldHit(sweepBot([wolf]), pig)?.name, "wolf", "the fix: within 18l's margin, spared");
  // The next update (pig at -530.3, wolf at -528.6): in the box on either read, the server's view at the blow.
  sweepKnobs.wolf = false;
  const pigOn = { ...pig, position: new Vec3(-657.6, 75, -530.3) } as unknown as Entity;
  const botOn = { entity: { position: new Vec3(-658.5, 74, -527.2), onGround: true }, entities: { 41: pigOn, 25: wolfAt(-657.5, 74, -528.6) } } as unknown as Bot;
  assert.equal(sweepWouldHit(botOn, pigOn)?.name, "wolf", "an update on: in the box");
});

test("wolf1 sweep: the margin for wolves only; a wolf beyond it struck past; the other animals as before", () => {
  assert.equal(sweepWouldHit(sweepBot([wolfAt(-657.8, 74, -527.9)]), pig), null, "2.7 across: beyond the margin too");
  assert.equal(lagRead("enderman"), false, "an enderman by the exact read, as before");
  assert.equal(lagRead("zombified_piglin"), true, "18l's piglins unchanged");
  assert.equal(lagRead("polar_bear"), false);
  sweepKnobs.margin = 0;
  assert.equal(sweepWouldHit(sweepBot([wolfAt(-657.8, 74, -528.5)]), pig), null, "18l's margin 0: no margin for the wolf either");
});

// --- 2. The anger -------------------------------------------------------------------------------------------------------

test("wolf1 anger: the mark read as the game sets it (a long against the game time; -1 calm)", () => {
  assert.equal(angerMarked(6594, 5904), true, "run 02 at 295.17 s: the end 6594, the game time about 5904");
  assert.equal(angerMarked(5900, 5904), false, "an end that is over");
  assert.equal(angerMarked(-1, 5904), false, "calm");
  assert.equal(angerMarked(undefined, 5904), false, "never sent");
  assert.equal(angerMarked(6594n, 5904), true, "a bigint");
  assert.equal(angerMarked(Object.assign([0, 6594], {}), 5904), true, "protodef's signed long: [high, low]");
  assert.equal(angerMarked([-1, -1], 5904), false, "protodef's -1");
  assert.equal(angerMarked(6594, null), true, "no game time yet: the end over 0");
});

test("wolf1 anger: the book of the mark since the cause; a gap after it was seen breaks it for good", () => {
  let book = freshBook(false);
  book = bookAfter(book, false);
  assert.deepEqual(book, { seen: false, broken: false }, "before the mark comes (it comes a tick after the blow)");
  book = bookAfter(book, true);
  assert.deepEqual(book, { seen: true, broken: false });
  book = bookAfter(bookAfter(book, true), true);
  assert.deepEqual(book, { seen: true, broken: false }, "it stands");
  book = bookAfter(book, false);
  assert.deepEqual(book, { seen: true, broken: true }, "gone");
  assert.deepEqual(bookAfter(book, true), { seen: true, broken: true }, "a mark again (another target, a new anger) is no anger at the bot");
});

test("wolf1 anger: within the 30 s hostile; after them while the mark has stood; gone, not hostile at once", () => {
  const seen = { seen: true, broken: false };
  assert.equal(wolfStillAngry({ until: 2000, now: 1000, marked: false, book: freshBook(false) }), true, "within the 30 s, no mark yet: hostile");
  assert.equal(wolfStillAngry({ until: 2000, now: 1000, marked: true, book: seen }), true);
  assert.equal(wolfStillAngry({ until: 2000, now: 1000, marked: false, book: { seen: true, broken: true } }), false, "the mark gone within the 30 s: not hostile");
  assert.equal(wolfStillAngry({ until: 1000, now: 200000, marked: true, book: seen }), true, "run 02's wolf 160 s past its cause, the mark standing: hostile");
  assert.equal(wolfStillAngry({ until: 1000, now: 2000, marked: false, book: freshBook(false) }), false, "never marked (the game's group did not take it): after 30 s an animal");
  assert.equal(wolfStillAngry({ until: 1000, now: 2000, marked: true, book: freshBook(false) }), false, "marked, never seen since the cause: no extension");
});

/** A bot of the anger's tests: its game time, its entities and listeners (threats.ts trackAttackers is not needed for provoke). */
const angerBot = (age: number, wolves: Entity[]): Bot =>
  ({
    time: { age },
    registry: { entitiesByName: { wolf: { metadataKeys: ["", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "baby", "flags", "owneruuid", "interested", "collar_color", "anger_end_time"] } } },
    entities: Object.fromEntries(wolves.map((w) => [w.id, w])),
    entity: { position: new Vec3(0, 64, 0) }
  }) as unknown as Bot;
const wolfWith = (id: number, end: unknown, x = 2): Entity => ({ id, name: "wolf", type: "animal", width: 0.6, height: 0.85, position: new Vec3(x, 64, 0), metadata: { 21: end } }) as unknown as Entity;

test("wolf1 anger: the mark read off the wolf's metadata at the registry's index", () => {
  const w = wolfWith(7, [0, 6594]);
  assert.equal(wolfMarked(angerBot(5904, [w]), w), true);
  assert.equal(wolfMarked(angerBot(6600, [w]), w), false, "over");
  const calm = wolfWith(8, [-1, -1]);
  assert.equal(wolfMarked(angerBot(5904, [calm]), calm), false);
});

test("wolf1 anger: provoked, past the 30 s with the mark standing: hostile on the fix, not on the line; the mark gone: not", () => {
  const realNow = Date.now;
  let now = 1_000_000;
  Date.now = () => now;
  try {
    const w = wolfWith(9, [0, 6594]);
    const bot = angerBot(5904, [w]);
    provoke(bot, w);
    assert.equal(isProvoked(bot, w), true, "at the cause");
    now += 31_000;
    wolfAngerKnobs.keep = false;
    assert.equal(isProvoked(bot, w), false, "the line: 30 s on, forgotten");
    wolfAngerKnobs.keep = true;
    assert.equal(isProvoked(bot, w), true, "the fix: the mark stands, hostile");
    now += 160_000;
    (bot as unknown as { time: { age: number } }).time.age = 6000;
    assert.equal(isProvoked(bot, w), true, "run 02's 160 s past its cause: still hostile");
    (w as unknown as { metadata: Record<number, unknown> }).metadata[21] = [-1, -1];
    assert.equal(isProvoked(bot, w), false, "calm: not hostile at once");
    (w as unknown as { metadata: Record<number, unknown> }).metadata[21] = [0, 7000];
    assert.equal(isProvoked(bot, w), false, "angry again with no cause of the bot's: an animal");
  } finally {
    Date.now = realNow;
  }
});

test("wolf1 anger: a wolf with the mark and no cause of the bot's (hunting a skeleton or a sheep) stays an animal", () => {
  const w = wolfWith(10, [0, 6594]);
  const bot = angerBot(5904, [w]);
  assert.equal(isProvoked(bot, w), false);
});

test("wolf1 anger: other mobs keep their 30 s, whatever their metadata", () => {
  const realNow = Date.now;
  let now = 2_000_000;
  Date.now = () => now;
  try {
    const bear = { id: 11, name: "polar_bear", type: "animal", position: new Vec3(3, 64, 0), metadata: { 21: [0, 99999] } } as unknown as Entity;
    const bot = angerBot(5904, [bear]);
    provoke(bot, bear);
    now += 31_000;
    assert.equal(isProvoked(bot, bear), false);
  } finally {
    Date.now = realNow;
  }
});

// --- 3. The stand -------------------------------------------------------------------------------------------------------

let nextId = 100;
const info = (name: string, distance: number): EntityInfo => ({ id: nextId++, name, kind: "hostile", position: { x: distance, y: 64, z: 0 }, distance });
const fast = (e: EntityInfo): boolean => e.name === "wolf" || e.name === "spider";
const all = (): boolean => true;
const none = (): boolean => false;

test("wolf1 stand: run 02 at 301.2 s, health 8, one wolf 3.3 off, a stone sword: the flight on the line, the stand with the fix", () => {
  loneFastKnobs.wolfAnySword = false;
  assert.equal(loneFastStriker([info("wolf", 3.3)], "stone_sword", fast, all, none), null, "the line: iron or better only");
  loneFastKnobs.wolfAnySword = true;
  assert.equal(loneFastStriker([info("wolf", 3.3)], "stone_sword", fast, all, none)?.name, "wolf", "the fix: any sword");
  assert.equal(loneFastStriker([info("wolf", 3.3)], "wooden_sword", fast, all, none)?.name, "wolf", "a wooden one too");
  assert.equal(loneFastStriker([info("wolf", 3.3)], "golden_sword", fast, all, none)?.name, "wolf");
});

test("wolf1 stand: no sword (an axe, nothing), a pack, another kind: as before", () => {
  assert.equal(loneFastStriker([info("wolf", 3)], "stone_axe", fast, all, none), null, "an axe is no sword");
  assert.equal(loneFastStriker([info("wolf", 3)], null, fast, all, none), null);
  assert.equal(loneFastStriker([info("wolf", 2.9), info("wolf", 4)], "stone_sword", fast, all, none), null, "two wolves: the flight (flee-first)");
  assert.equal(loneFastStriker([info("spider", 3)], "stone_sword", fast, all, none), null, "a spider: iron or better, as before");
  assert.equal(loneFastStriker([info("wolf", 3)], "iron_sword", fast, all, none)?.name, "wolf", "iron: as before");
  assert.equal(standsWith("stone_sword", "cave_spider"), false);
  assert.equal(standsWith("diamond_sword", "spider"), true);
  assert.equal(STAND_SWORDS.has("stone_sword"), false, "the other users of the list (7r's gear, the spider pair) unchanged");
});

// --- wolf1b: one wolf fought, more of them from a pillar --------------------------------------------------------------------

const read = (wolves: number, o: Partial<{ others: number; sword: boolean; pillarOk: boolean }> = {}) => ({ wolves, others: 0, sword: true, pillarOk: true, ...o });

test("wolf1b: one wolf fought with a sword at low health; more of them up a pillar; mixed company the line's", () => {
  assert.equal(wolfAnswer(read(1)), "fight", "run 02 at 301 s: the one wolf left, a stone sword, 42 blocks carried");
  assert.equal(wolfAnswer(read(2)), "pillar");
  assert.equal(wolfAnswer(read(3)), "pillar", "run 02's pack at its first blow");
  assert.equal(wolfAnswer(read(2, { pillarOk: false })), "fight", "no pillar here: the sword all the same");
  assert.equal(wolfAnswer(read(1, { sword: false })), "pillar", "no sword: the pillar alone");
  assert.equal(wolfAnswer(read(1, { sword: false, pillarOk: false })), null, "neither: the line's");
  assert.equal(wolfAnswer(read(1, { others: 1 })), null, "a zombie beside it: the line's");
  assert.equal(wolfAnswer(read(0)), null);
});

test("wolf1b: the knobs: off the line; fight up to 2; fight them all", () => {
  wolfPackKnobs.on = false;
  assert.equal(wolfAnswer(read(1)), null, "off: the line");
  wolfPackKnobs.on = true;
  wolfPackKnobs.fightUpTo = 2;
  assert.equal(wolfAnswer(read(2)), "fight");
  assert.equal(wolfAnswer(read(3)), "pillar");
  wolfPackKnobs.more = "fight";
  assert.equal(wolfAnswer(read(3)), "fight");
  wolfPackKnobs.fightUpTo = 0;
  wolfPackKnobs.more = "pillar";
  assert.equal(wolfAnswer(read(1)), "pillar", "the pillar for one too");
  pillarKnobs.wolf = false;
  assert.equal(wolfAnswer(read(2, { sword: false })), null, "no wolf on a pillar's list: no pillar from them");
});

test("wolf1b: a wolf is of the kinds a pillar keeps off (pillarKnobs.wolf), and the perch holds against them", () => {
  assert.equal(pillarProof("wolf"), true);
  assert.equal(pillarProof("zombie"), true, "the list as before");
  assert.equal(pillarProof("spider"), false);
  assert.equal(holdOnPerch({ ok: true, blocks: 0 }, [{ name: "wolf" }, { name: "wolf" }]), true);
  pillarKnobs.wolf = false;
  assert.equal(pillarProof("wolf"), false, "off: the line");
  assert.equal(holdOnPerch({ ok: true, blocks: 0 }, [{ name: "wolf" }]), false);
});
