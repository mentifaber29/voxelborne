// Round 7x (docs/phases/7x.md): a furnace load left behind is fetched back once it is safe. The owner (2026-11-22): a
// smelt cut short by a flight is not left behind unless going back is critical for the bot's life. z1y-s7 (35.65 min):
// the model's mc.smelt of 19 raw iron in the carried furnace, cut by the flight from a creeper; never fetched.
// Pure parts: the rule for going back (backDanger), the watcher's call (judgeCook with a load left behind), the walk
// going away (recedes), the words (loadState, the COOKING line, a reaction's outcome, Known places, the death line).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { DeathWatch } from "../brain/deathWatch";
import { nearbyPlacesLine } from "../brain/memory/digest";
import { MemoryStore } from "../brain/memory/store";
import { fakeObservation } from "../brain/testing/fakeBody";
import type { BodyEvent, NewBodyEvent } from "./events";
import {
  BACK_FOOD,
  BACK_HEALTH,
  BACK_REACTION_MS,
  FETCH_FAR,
  FETCH_RANGE,
  LEAVE_AT,
  backDanger,
  cookingLine,
  forgetCooking,
  judgeCook,
  letLoadsGo,
  loadNotes,
  loadOutputFor,
  loadState,
  noteSmeltLeft,
  recedes,
  smeltOutput,
  withLoadsLeft,
  type BackLoad,
  type BackSafety,
  type CookLoad,
  type CookWatchState
} from "./cook";

function load(over: Partial<CookLoad> = {}): CookLoad {
  return { at: { x: 0, y: 64, z: 0 }, dimension: "overworld", kind: "furnace", ours: true, input: "raw_iron", count: 19, taken: 0, since: 1_000_000 - 20_000, inAtSince: 19, fuelItems: 19, by: "smelt", output: "iron_ingot", ...over };
}

function back(over: Partial<BackLoad> = {}, l: Partial<CookLoad> = {}): BackLoad {
  return { load: load(l), distance: 35, receding: false, atHand: false, ...over };
}

function state(over: Partial<CookWatchState> = {}): CookWatchState {
  return {
    mode: "on",
    dimension: "overworld",
    busy: false,
    calls: [],
    free: true,
    fighting: false,
    caged: false,
    wet: false,
    riding: false,
    now: 1_000_000,
    quietUntil: 0,
    cutQuietUntil: 0,
    load: null,
    loadDistance: Infinity,
    raw: 0,
    stationNear: false,
    canStart: false,
    stayed: true,
    towardLeft: false,
    unsafe: () => null,
    ...over
  };
}

function safety(over: Partial<BackSafety> = {}): BackSafety {
  return { cookUnsafe: null, health: 20, food: 20, hostiles: [], nightPoorGear: false, ...over };
}

test("the rule for going back: health 12 and food 6 or more, no group or shooter about the bot or the station, no creeper there, not the night at the surface in poor gear", () => {
  assert.equal(backDanger(safety()), null);
  assert.equal(backDanger(safety({ health: BACK_HEALTH })), null);
  assert.match(backDanger(safety({ health: BACK_HEALTH - 1 })) ?? "", /^health 11\/20/);
  assert.equal(backDanger(safety({ food: BACK_FOOD })), null);
  assert.match(backDanger(safety({ food: BACK_FOOD - 1 })) ?? "", /^food 5\/20/);
  assert.equal(backDanger(safety({ cookUnsafe: "zombie 6 blocks away" })), "zombie 6 blocks away", "the cooking's own rule first");
  assert.match(backDanger(safety({ nightPoorGear: true })) ?? "", /night at the surface/);
  // The danger that stays: three skeletons by the furnace, 35 blocks from the bot.
  const skeletons = [1, 2, 3].map((i) => ({ name: "skeleton", fromBot: 34 + i, fromStation: i }));
  assert.match(backDanger(safety({ hostiles: skeletons })) ?? "", /^3 skeleton about \(the nearest 1 blocks from the station\)/);
  assert.match(backDanger(safety({ hostiles: [skeletons[2]] })) ?? "", /^skeleton 3 blocks from the station/, "one shooter is enough");
  assert.match(backDanger(safety({ hostiles: [{ name: "creeper", fromBot: 30, fromStation: 14 }] })) ?? "", /^creeper 14 blocks from the station/);
  assert.match(backDanger(safety({ hostiles: [{ name: "zombie", fromBot: 30, fromStation: 5 }] })) ?? "", /^zombie 5 blocks from the station/);
  // One plain mob off the way (14 from the bot, 40 from the station): the reflexes' business, not a reason to stay.
  assert.equal(backDanger(safety({ hostiles: [{ name: "zombie", fromBot: 14, fromStation: 40 }] })), null);
  // Two of them: a group.
  assert.match(backDanger(safety({ hostiles: [{ name: "zombie", fromBot: 14, fromStation: 40 }, { name: "spider", fromBot: 12, fromStation: 44 }] })) ?? "", /1 zombie, 1 spider about/);
  // Far from both: nothing.
  assert.equal(backDanger(safety({ hostiles: skeletons.map((s) => ({ ...s, fromBot: 40, fromStation: 30 })) })), null);
});

test("between programs: a load left behind beyond FETCH_RANGE, or the model's cut smelt anywhere not at hand, is fetched back once it is safe", () => {
  const far = judgeCook(state({ back: back({ distance: 35 }) }));
  assert.equal(far?.what, "back");
  assert.equal(far?.cut, false);
  assert.deepEqual(far?.at, { x: 0, y: 64, z: 0 });
  assert.equal(far?.limitMs, BACK_REACTION_MS);
  assert.match(far?.why ?? "", /^19 raw_iron left smelting in the furnace at \(0, 64, 0\), 35 blocks away, nothing about now: fetched back$/);
  assert.equal(judgeCook(state({ back: back({ distance: 35 }), backUnsafe: () => "3 skeleton about" })), null, "not while it is unsafe");
  assert.equal(judgeCook(state({ back: back({ distance: FETCH_FAR + 1 }) })), null, "beyond FETCH_FAR: named only");
  assert.equal(judgeCook(state({ back: back({ distance: 8 }) }))?.what, "back", "the model's smelt 8 blocks off");
  assert.equal(judgeCook(state({ back: back({ distance: 3, atHand: true }) })), null, "at hand: the 6j rules (the done ones out, the rest smelting)");
  // The body's own load within FETCH_RANGE: the 6j rules as before (fetched when done, packed when the bot walks off).
  assert.equal(judgeCook(state({ back: back({ distance: 12 }, { by: undefined, input: "beef", output: undefined }) })), null);
  assert.equal(judgeCook(state({ back: back({ distance: 30 }, { by: undefined, input: "beef", output: undefined }) }))?.what, "back", "the body's own, beyond FETCH_RANGE");
  for (const not of [{ death: true }, { letGo: true }, { taken: 19 }]) assert.equal(judgeCook(state({ back: back({ distance: 35 }, not) })), null, JSON.stringify(not));
  for (const not of [{ fighting: true }, { wet: true }, { riding: true }, { caged: true }, { quietUntil: 2_000_000 }, { mode: "off" as const }, { dimension: "the_nether" }]) {
    assert.equal(judgeCook(state({ back: back({ distance: 35 }), ...not })), null, JSON.stringify(not));
  }
});

test("beside a program: a walk going away from a load left behind beyond FETCH_RANGE is cut once to fetch it back first; not a walk toward it, nor another call", () => {
  const walking = state({ busy: true, calls: ["goTo"], back: back({ distance: 30, receding: true }) });
  const cut = judgeCook(walking);
  assert.equal(cut?.what, "back");
  assert.equal(cut?.cut, true);
  assert.match(cut?.why ?? "", /^the walk goes away from 19 raw_iron left smelting in the furnace at \(0, 64, 0\), 30 blocks away: fetched back first \(a walk with leaveLoad: true leaves them\)$/);
  assert.equal(judgeCook({ ...walking, back: back({ distance: 30, receding: false }) }), null, "not going away");
  assert.equal(judgeCook({ ...walking, back: back({ distance: 30, receding: true }, { backCut: true }) }), null, "once a load");
  assert.equal(judgeCook({ ...walking, back: back({ distance: 30, receding: true }, { letGo: true }) }), null, "leaveLoad");
  assert.equal(judgeCook({ ...walking, calls: ["craft"] }), null);
  assert.equal(judgeCook({ ...walking, calls: ["goTo", "mine"] }), null);
  assert.equal(judgeCook({ ...walking, free: false }), null);
  assert.equal(judgeCook({ ...walking, mode: "between" }), null);
  assert.equal(judgeCook({ ...walking, cutQuietUntil: 2_000_000 }), null);
  assert.equal(judgeCook({ ...walking, backUnsafe: () => "skeleton 3 blocks from the station" }), null, "not into the danger");
  // Within FETCH_RANGE the 6j cut (LEAVE_AT) packs the load under way, as before.
  const near = load({ by: "smelt" });
  assert.equal(judgeCook(state({ busy: true, calls: ["goTo"], load: near, loadDistance: LEAVE_AT + 1, back: back({ distance: LEAVE_AT + 1, receding: true }) }))?.what, "pack");
  assert.equal(judgeCook(state({ busy: true, calls: ["goTo"], back: back({ distance: FETCH_RANGE - 1, receding: true }) })), null, "no load under way to pack");
});

test("going away: the bot RECEDE_BY farther from the station than 2 to 4 s before", () => {
  const now = 100_000;
  const at = { x: 0, y: 64, z: 0 };
  const trace = [{ t: now - 3000, x: 30, y: 64, z: 0 }, { t: now - 1000, x: 33, y: 64, z: 0 }];
  assert.equal(recedes(trace, at, { x: 34, y: 64, z: 0 }, now), true);
  assert.equal(recedes(trace, at, { x: 31, y: 64, z: 0 }, now), false, "a block in 3 s");
  assert.equal(recedes(trace, at, { x: 25, y: 64, z: 0 }, now), false, "toward it");
  assert.equal(recedes([{ t: now - 1000, x: 30, y: 64, z: 0 }], at, { x: 40, y: 64, z: 0 }, now), false, "no sample old enough");
});

test("the words for a load: what is done by the clock, what it makes", () => {
  const now = 1_000_000;
  assert.equal(loadState(load({ since: now - 25_000 }), now), "smelting, about 2 done");
  assert.equal(loadState(load({ since: now - 200_000 }), now), "all smelted by now");
  assert.equal(loadState(load({ input: "beef", count: 6, inAtSince: 6, since: now - 30_000 }), now), "cooking, about 3 done");
  assert.equal(loadState(load({ fuelItems: 4, since: now - 100_000 }), now), "smelting, about 4 done, the fuel short for the rest");
  assert.equal(smeltOutput("raw_iron"), "iron_ingot");
  assert.equal(smeltOutput("raw_gold"), "gold_ingot");
  assert.equal(smeltOutput("sand"), "glass");
  assert.equal(smeltOutput("oak_log"), "charcoal");
  assert.equal(smeltOutput("beef"), "cooked_beef");
  assert.equal(smeltOutput("dirt"), null);
});

/** A bot with a book: where it stands, its health, and the death event. */
function fakeBot(at: { x: number; y: number; z: number }, health = 20): { bot: never; emit(event: string): void; move(to: { x: number; y: number; z: number }): void } {
  const listeners = new Map<string, Array<(...args: unknown[]) => void>>();
  const b = {
    entity: { position: new Vec3(at.x, at.y, at.z) },
    game: { dimension: "minecraft:overworld" },
    health,
    food: 20,
    inventory: { slots: [] as unknown[] },
    on: (event: string, fn: (...args: unknown[]) => void) => listeners.set(event, [...(listeners.get(event) ?? []), fn]),
    emit: (event: string, ...args: unknown[]) => {
      for (const fn of listeners.get(event) ?? []) fn(...args);
      return true;
    }
  };
  return { bot: b as never, emit: (event) => b.emit(event), move: (to) => (b.entity.position = new Vec3(to.x, to.y, to.z)) };
}

const FURNACE = { x: -14992, y: -26, z: 7287 };
const Z1Y = { at: FURNACE, ours: true, input: "raw_iron", inputLeft: 17, out: 2, output: "iron_ingot", fuel: { name: "birch_planks", count: 13 } };

test("the model's smelt cut short becomes a load left behind: the reaction's outcome, the observation's notes, the COOKING line, the model's leaveLoad", () => {
  const f = fakeBot({ x: FURNACE.x + 0.5, y: -25, z: FURNACE.z + 5.5 });
  forgetCooking(f.bot);
  const since = Date.now() - 300;
  const l = noteSmeltLeft(f.bot, Z1Y);
  assert.equal(l.count, 19);
  assert.equal(l.inAtSince, 17);
  assert.equal(l.by, "smelt");
  assert.equal(l.death, undefined);
  assert.equal(loadOutputFor(f.bot, "raw_iron"), "iron_ingot");
  // The flight that cut it names it in its outcome.
  f.move({ x: FURNACE.x + 0.5, y: -27, z: FURNACE.z + 12.5 });
  assert.equal(withLoadsLeft(f.bot, "went 5 blocks back the way it came", since), "went 5 blocks back the way it came; 19 raw_iron left smelting in the furnace at (-14992, -26, 7287); the body fetches them once it is safe");
  assert.equal(withLoadsLeft(f.bot, "the next flight", Date.now() + 1), "the next flight", "only the reaction that cut it");
  const notes = loadNotes(f.bot);
  assert.equal(notes.length, 1);
  assert.deepEqual(notes[0].position, FURNACE);
  assert.match(notes[0].text, /^19 raw_iron \(smelting, about 2 done\)$/);
  // Far off (beyond FETCH_FAR): the COOKING line says where and how much, and that the body fetches it once near.
  f.move({ x: FURNACE.x + 0.5, y: 70, z: FURNACE.z + 0.5 });
  const line = cookingLine(f.bot);
  assert.match(line, /left behind: 19 raw_iron \(smelting, about 2 done\) in the furnace at \(-14992, -26, 7287\), 96 blocks away, with its fuel \(birch_planks\); come within 64 blocks and the body fetches it once it is safe/);
  // The model's word: leaveLoad.
  assert.equal(letLoadsGo(f.bot), "19 raw_iron in the furnace at (-14992, -26, 7287)");
  assert.match(cookingLine(f.bot), /left behind: 19 raw_iron .* left on purpose \(leaveLoad\)/);
  assert.equal(withLoadsLeft(f.bot, "x", since), "x", "let go: not named as fetched");
});

test("a smelt cut by the death, or a load the bot dies away from: left at the death, named so, not fetched from afar", () => {
  const dead = fakeBot({ x: FURNACE.x + 0.5, y: -25, z: FURNACE.z + 2.5 }, 0);
  forgetCooking(dead.bot);
  assert.equal(noteSmeltLeft(dead.bot, Z1Y).death, true, "cut by the death itself");
  const alive = fakeBot({ x: FURNACE.x + 0.5, y: -25, z: FURNACE.z + 2.5 });
  forgetCooking(alive.bot);
  const l = noteSmeltLeft(alive.bot, Z1Y);
  assert.equal(l.death, undefined);
  alive.emit("death");
  assert.equal(l.death, true, "the bot died later: the respawn is far off");
  assert.equal(loadNotes(alive.bot)[0].death, true);
  alive.move({ x: 0, y: 70, z: 0 });
  assert.match(cookingLine(alive.bot), /left at your death: the body does not fetch it; a furnace keeps it/);
});

test("Known places: a furnace holding a load is no \"far\" station, what it holds is said", () => {
  const memory = MemoryStore.inMemory(() => new Date("2026-11-22T20:00:00Z"));
  memory.savePlace({ name: "furnace at -14992,-26,7287", kind: "furnace", position: FURNACE, dimension: "overworld", auto: true });
  const here = { position: { x: -15019.5, y: -21, z: 7263.5 }, dimension: "overworld" };
  assert.match(nearbyPlacesLine(memory, here), /furnace at -14992,-26,7287 \[furnace\] [^;]*, far\.$/, "on the line: far");
  const loads = [{ position: FURNACE, dimension: "overworld", text: "19 raw_iron (smelting, about 12 done)" }];
  assert.match(nearbyPlacesLine(memory, { ...here, loads }), /furnace at -14992,-26,7287 \[furnace\] [^;]*, holds 19 raw_iron \(smelting, about 12 done\)\.$/);
});

test("the death line names what was left in a furnace at the death", () => {
  const events: BodyEvent[] = [];
  const body = { eventCursor: () => events.length, eventsSince: (c: number) => events.slice(c), username: () => "EvalBot" };
  const now = 2_000_000;
  const watch = new DeathWatch(body, () => now);
  const add = (e: NewBodyEvent): void => {
    events.push({ t: now - 30_000, ...e } as BodyEvent);
  };
  add({ type: "death", position: { x: FURNACE.x, y: -25, z: FURNACE.z + 3 }, dimension: "overworld", carried: { iron_pickaxe: 1 } });
  add({ type: "respawn", position: { x: -15344, y: 69, z: 7693 }, dimension: "overworld" });
  const stationLoads = [{ position: FURNACE, dimension: "overworld", kind: "furnace" as const, input: "raw_iron", count: 19, output: "iron_ingot", death: true, text: "19 raw_iron (smelting, about 5 done)" }];
  const line = watch.line(fakeObservation({ position: { x: -15344, y: 69, z: 7693 }, stationLoads }));
  assert.match(line, /Left in a station when you died: 19 raw_iron \(smelting, about 5 done\) in the furnace at \(-14992, -26, 7287\), [^.]* from here\. A furnace keeps them \(they do not vanish as dropped things do\); the body does not fetch them after a death/);
  assert.doesNotMatch(watch.line(fakeObservation({ stationLoads: stationLoads.map((s) => ({ ...s, death: false })) })), /Left in a station/, "a load not of the death: the COOKING line's");
});
