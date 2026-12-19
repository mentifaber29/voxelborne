// peace1 (src/body/peace.ts, docs/phases/peace1.md): on peaceful no NO FOOD, FOOD LOW or FOOD AHEAD line and no idle hole for
// the night; on every other difficulty (the observation without `peaceful`) all of it as before, word for word.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { withoutRawFood } from "../body/cook";
import { peaceKnobs, peacefulNow } from "../body/peace";
import { watchDifficulty } from "../body/difficulty";
import type { Observation } from "../body/observe";
import { digInCode, idleRoutine } from "./idle";
import { foodAheadLine, lowFoodLine, noFoodLine } from "./render";
import { fakeBody, fakeObservation } from "./testing/fakeBody";

/** A bot with a client that is told a difficulty, as the server tells it at the join (difficulty.ts). */
function toldBot(difficulty: string | null): object {
  const bot = { _client: new EventEmitter() };
  watchDifficulty(bot);
  if (difficulty) bot._client.emit("difficulty", { difficulty });
  return bot;
}

test("peace1 the server's peaceful, and only it, is peaceful now; the knob off: never", () => {
  assert.equal(peacefulNow(toldBot("peaceful")), true);
  for (const other of ["easy", "normal", "hard"]) assert.equal(peacefulNow(toldBot(other)), false, other);
  assert.equal(peacefulNow(toldBot(null)), false, "none told yet (a test's fake bot)");
  assert.equal(peacefulNow({}), false, "no client at all");
  const changed = toldBot("peaceful") as { _client: EventEmitter };
  changed._client.emit("difficulty", { difficulty: "easy" });
  assert.equal(peacefulNow(changed), false, "set to easy afterwards (the packet again)");
  peaceKnobs.quiet = false;
  try {
    assert.equal(peacefulNow(toldBot("peaceful")), false);
  } finally {
    peaceKnobs.quiet = true;
  }
});

test("peace1 the cook watcher's look on peaceful leaves the raw food out and the ores in", () => {
  assert.deepEqual(withoutRawFood({ beef: 4, porkchop: 2, potato: 3, raw_iron: 5, raw_gold: 1, coal: 8, cooked_beef: 2 }), { raw_iron: 5, raw_gold: 1, coal: 8, cooked_beef: 2 });
});

const obs = (inventory: Record<string, number>, extra: Partial<Observation> = {}): Observation =>
  ({ dimension: "overworld", position: { x: 0, y: 64, z: 0 }, health: 20, food: 20, armor: { head: null, chest: null, legs: null, feet: null, offhand: null }, inventory, blocks: [], ...extra }) as unknown as Observation;

test("peace1 the food lines: none on peaceful, as before on any other difficulty", () => {
  // Toby's settlement run: a stone pickaxe, no food, health and bar full: FOOD LOW (8z's reserve) in every observation.
  const toby = obs({ stone_pickaxe: 2, dirt: 64 });
  assert.match(lowFoodLine(toby), /^FOOD LOW: /);
  assert.equal(lowFoodLine({ ...toby, peaceful: true }), "");
  const starving = obs({ stone_pickaxe: 1 }, { health: 6, food: 10 });
  assert.match(noFoodLine(starving), /^NO FOOD, health 6\/20/);
  assert.equal(noFoodLine({ ...starving, peaceful: true }), "");
  const ahead = obs({ wooden_pickaxe: 1 }, { netherFoodGate: 40 });
  assert.match(foodAheadLine(ahead), /^FOOD AHEAD: 0 meals carried/);
  assert.equal(foodAheadLine({ ...ahead, peaceful: true }), "");
});

const until = async (check: () => boolean): Promise<void> => {
  const deadline = Date.now() + 2000;
  while (!check()) {
    if (Date.now() > deadline) throw new Error("timed out");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
};

test("peace1 the idle routine digs no hole on a peaceful night, says so once, and digs one when the server turns easy", async () => {
  let peaceful = true;
  const body = fakeBody((code) => (/pillar\(-3\)/.test(code) ? { value: { dug: { x: 10, y: 64, z: -4 }, roof: "dirt", hole: { x: 10, y: 64, z: -4 } } } : {}));
  body.observe = () => fakeObservation({ time: { ticks: 14000, phase: "night" }, ...(peaceful ? { peaceful: true as const } : {}) });
  const traces: Array<Record<string, unknown>> = [];
  const stop = new AbortController();
  const running = idleRoutine(body, (_type, data) => traces.push(data), 5)(stop.signal);
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.equal(body.programs.length, 0, "no dig-in on peaceful");
  assert.deepEqual(traces.map((t) => t.action), ["peaceful"], "said once");
  peaceful = false;
  await until(() => body.programs.length === 1);
  assert.equal(body.programs[0].code, digInCode([], 12), "easy: the night's hole as before");
  // Turned peaceful again while in the hole: out of it, as in the morning.
  peaceful = true;
  await until(() => body.programs.length === 2);
  assert.match(body.programs[1].code, /const TOP = 67;/);
  stop.abort();
  await running;
  assert.deepEqual(traces.map((t) => t.action), ["peaceful", "dig_in", "peaceful", "dig_out"]);
});
