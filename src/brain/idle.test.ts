import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { sealedIn } from "../body/reflexes";
import { alongside, BED_FIRST_MS, digInCode, digOutCode, idleRoutine, isNight, waitInTheHoleFor, wanderRoutine } from "./idle";
import { fakeBody, fakeObservation } from "./testing/fakeBody";

test("night, for the routine, is from dusk until a while after sunrise", () => {
  assert.equal(isNight(12000), false);
  assert.equal(isNight(12500), true);
  assert.equal(isNight(18000), true);
  assert.equal(isNight(23999), true);
  assert.equal(isNight(500), true, "the burning ones are still about");
  assert.equal(isNight(1000), false);
  assert.equal(isNight(24000 * 3 + 13000), true, "any day");
});

test("the idle routine digs in at dusk, stays while it is night, comes out in the morning, and stops when told", async () => {
  let ticks = 13000;
  // The hole the dig-in reports is where the fake bot stands (10.5, 64, -3.5).
  const body = fakeBody((code) => (/pillar\(-3\)/.test(code) ? { value: { dug: { x: 10, y: 64, z: -4 }, roof: "dirt", hole: { x: 10, y: 64, z: -4 } } } : {}));
  body.observe = () => fakeObservation({ time: { ticks, phase: "night" } });
  const shelters: Array<{ x: number; y: number; z: number } | null> = [];
  body.shelter = (hole) => void shelters.push(hole);
  const traces: Array<Record<string, unknown>> = [];
  const stop = new AbortController();
  const running = idleRoutine(body, (_type, data) => traces.push(data), 10)(stop.signal);
  const until = async (check: () => boolean): Promise<void> => {
    const deadline = Date.now() + 2000;
    while (!check()) {
      if (Date.now() > deadline) throw new Error("timed out");
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  };
  await until(() => body.programs.length === 1);
  assert.equal(body.programs[0].code, digInCode([], 12));
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.equal(body.programs.length, 1, "dug in once, not again every few seconds");
  // hole1: the body is told the hole it sits in (its climb out from below ground leaves the shelter alone).
  assert.deepEqual(shelters, [{ x: 10, y: 64, z: -4 }]);
  ticks = 2000;
  await until(() => body.programs.length === 2);
  await until(() => shelters.length === 2);
  assert.deepEqual(shelters[1], null, "out in the morning: no shelter any more");
  assert.equal(body.programs[1].code, digOutCode({ x: 10, y: 64, z: -4 }));
  assert.match(body.programs[1].code, /const TOP = 67;/, "out to the ground three above the hole's floor");
  assert.deepEqual(traces.map((t) => [t.action, t.status]), [
    ["dig_in", "ok"],
    ["dig_out", "ok"]
  ]);
  stop.abort();
  await running;
  assert.equal(shelters.at(-1), null, "and none when the routine ends (a task came)");
  // No model is involved at all: the routine has no LLM to call.
});

test("a dig-in refused for the ground is not tried the same way again: that place is left out and the search goes further", async () => {
  const body = fakeBody((code) => (body.programs.length === 1 ? { value: { refused: "could not dig down: the dirt under the feet has no floor under it", at: { x: 3, y: 70, z: 4 }, tried: [{ x: 5, y: 70, z: 4 }] } } : {}));
  body.observe = () => fakeObservation({ time: { ticks: 14000, phase: "night" } });
  const traces: Array<Record<string, unknown>> = [];
  const stop = new AbortController();
  const running = idleRoutine(body, (_type, data) => traces.push(data), 10, 20)(stop.signal);
  const deadline = Date.now() + 2000;
  while (body.programs.length < 2 && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 5));
  stop.abort();
  await running;
  assert.equal(body.programs.length, 2);
  assert.equal(body.programs[1].code, digInCode([{ x: 3, y: 70, z: 4 }, { x: 5, y: 70, z: 4 }], 16));
  assert.match(String(traces[0].detail), /not dug: could not dig down/);
});

test("sheltered without a hole of its own (a block over the head already), the morning digs nothing", async () => {
  let ticks = 13000;
  const body = fakeBody(() => ({ value: { already: "a block over the head: stone", at: { x: 10, y: 64, z: -4 } } }));
  body.observe = () => fakeObservation({ time: { ticks, phase: ticks > 12000 ? "night" : "day" } });
  const traces: Array<Record<string, unknown>> = [];
  const stop = new AbortController();
  const running = idleRoutine(body, (_type, data) => traces.push(data), 10)(stop.signal);
  const deadline = Date.now() + 2000;
  while (body.programs.length < 1 && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 5));
  ticks = 2000;
  while (traces.length < 2 && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 5));
  stop.abort();
  await running;
  assert.equal(body.programs.length, 1, "no program for the morning: the cave's ceiling is not dug");
  assert.match(String(traces[1].detail), /nothing to come out of/);
});

test("the programs: the dig-in looks for ground that will do and puts no sand over the head; the dig-out has steps for want of blocks", () => {
  const dig = digInCode([{ x: 1, y: 2, z: 3 }], 20);
  assert.match(dig, /const AVOID = \[\{"x":1,"y":2,"z":3\}\];/);
  assert.match(dig, /const RADIUS = 20;/);
  assert.doesNotMatch(dig.slice(dig.indexOf("const ROOF_FIRST"), dig.indexOf("const AVOID")), /sand"|gravel/, "nothing that falls goes over the head");
  const out = digOutCode({ x: 0, y: 10, z: 0 });
  assert.match(out, /const TOP = 13;/);
  assert.match(out, /mc\.pillar\(Math\.min\(need, blocks\(\)\)\)/);
  assert.match(out, /mc\.goTo\(step, \{ range: 0/);
  // Both are plain programs: no template text left over.
  for (const code of [dig, out]) assert.doesNotMatch(code, /\$\{/);
});

test("a dig-in that fails is not tried again for a minute", async () => {
  const body = fakeBody(() => ({ status: "error", error: { code: "failed", message: "could not dig down one block after 0: water" } }));
  body.observe = () => fakeObservation({ time: { ticks: 14000, phase: "night" } });
  const stop = new AbortController();
  const running = idleRoutine(body, () => undefined, 10)(stop.signal);
  await new Promise((resolve) => setTimeout(resolve, 150));
  assert.equal(body.programs.length, 1);
  stop.abort();
  await running;
});

test("in its roofed hole the bot is sealed in, so the reflexes leave mobs outside alone; with a side or the roof open it is not", () => {
  // The hole of DIG_IN: feet at y 61, head at 62, the roof at 63, ground all round.
  const open = new Set<string>(["0,61,0", "0,62,0"]);
  const at = (extra: string[] = [], barrier: string[] = []) => ({
    entity: { position: new Vec3(0.5, 61, 0.5) },
    blockAt: (p: Vec3) => {
      const key = `${p.x},${p.y},${p.z}`;
      if (open.has(key) || extra.includes(key)) return { name: "air", boundingBox: "empty" };
      return { name: barrier.includes(key) ? "barrier" : "dirt", boundingBox: "block" };
    }
  }) as unknown as Parameters<typeof sealedIn>[0];
  assert.equal(sealedIn(at()), true);
  assert.equal(sealedIn(at(["0,63,0"])), false, "no roof: a shaft, open above");
  assert.equal(sealedIn(at(["1,62,0"])), false, "a side open at the head");
  assert.equal(sealedIn(at(["0,61,-1"])), false, "a side open at the feet (a tunnel)");
  assert.equal(sealedIn(at([], ["-1,61,0"])), false, "a barrier is a test arena's wall, not a shelter");
});

test("a hostile within the flee range while dug in is traced, once in 30 s", async () => {
  const body = fakeBody();
  const zombie = { id: 7, name: "zombie", kind: "hostile", distance: 4.2, position: { x: 14, y: 64, z: -3 } };
  body.observe = () => fakeObservation({ time: { ticks: 14000, phase: "night" }, entities: [zombie] as unknown as ReturnType<typeof fakeObservation>["entities"] });
  const traces: Array<Record<string, unknown>> = [];
  const stop = new AbortController();
  const running = idleRoutine(body, (_type, data) => traces.push(data), 10)(stop.signal);
  await new Promise((resolve) => setTimeout(resolve, 120));
  stop.abort();
  await running;
  assert.deepEqual(traces.map((t) => t.action), ["dig_in", "hostile_near"]);
  assert.match(String(traces[1].detail), /zombie 4.2 blocks away while dug in/);
});

test("in the morning it waits in the hole for what the sun does not burn, close by; not for what burns, nor for what is further off", () => {
  const near = (name: string, distance: number, kind = "hostile") => [{ name, kind, distance }];
  for (const name of ["witch", "creeper", "spider", "drowned", "husk", "cave_spider"]) assert.equal(waitInTheHoleFor(near(name, 5))?.name, name, name);
  for (const name of ["zombie", "skeleton", "stray", "phantom"]) assert.equal(waitInTheHoleFor(near(name, 3)), undefined, `${name} burns in the sun`);
  assert.equal(waitInTheHoleFor(near("creeper", 9)), undefined, "further off than 8 blocks");
  assert.equal(waitInTheHoleFor(near("cow", 2, "animal")), undefined, "not a hostile");
  assert.equal(waitInTheHoleFor([...near("zombie", 2), ...near("witch", 4.6)])?.name, "witch", "the burning one does not hide the other");
});

test("a witch beside the hole at sunrise keeps the bot in, looked at again every few seconds; once it is gone the bot comes out", async () => {
  let ticks = 13000;
  let entities: Array<{ id: number; name: string; kind: string; distance: number; position: { x: number; y: number; z: number } }> = [];
  const body = fakeBody((code) => (/pillar\(-3\)/.test(code) ? { value: { dug: { x: 10, y: 64, z: -4 }, roof: "dirt", hole: { x: 10, y: 64, z: -4 } } } : {}));
  body.observe = () => fakeObservation({ time: { ticks, phase: ticks > 12000 ? "night" : "day" }, entities: entities as unknown as ReturnType<typeof fakeObservation>["entities"] });
  const traces: Array<Record<string, unknown>> = [];
  const stop = new AbortController();
  const running = idleRoutine(body, (_type, data) => traces.push(data), 10)(stop.signal);
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const deadline = Date.now() + 2000;
  while (body.programs.length < 1 && Date.now() < deadline) await wait(5);
  entities = [{ id: 3, name: "witch", kind: "hostile", distance: 4.6, position: { x: 14, y: 67, z: -3 } }];
  ticks = 1500;
  await wait(150);
  assert.equal(body.programs.length, 1, "not out while the witch is there");
  assert.ok(traces.some((t) => t.action === "wait_in_hole" && /witch 4.6 blocks away: staying in the hole/.test(String(t.detail))), JSON.stringify(traces));
  entities = [];
  while (body.programs.length < 2 && Date.now() < deadline + 1000) await wait(5);
  stop.abort();
  await running;
  assert.equal(body.programs.length, 2, "out once it is gone");
  assert.equal(body.programs[1].code, digOutCode({ x: 10, y: 64, z: -4 }));
});

test("6g: the wander beside the shelter, both ended by the one signal; none, one or two routines", async () => {
  assert.equal(alongside(null, undefined), undefined);
  const one = async (): Promise<void> => undefined;
  assert.equal(alongside(null, one), one);
  const ran: string[] = [];
  const routine = (name: string) => (signal: AbortSignal) =>
    new Promise<void>((resolve) => {
      ran.push(name);
      signal.addEventListener("abort", () => {
        ran.push(`${name} ended`);
        resolve();
      });
    });
  const both = alongside(routine("shelter"), routine("wander"));
  assert.ok(both);
  const controller = new AbortController();
  const running = both(controller.signal);
  assert.deepEqual(ran, ["shelter", "wander"]);
  controller.abort("a task came");
  await running;
  assert.deepEqual(ran.slice(2).sort(), ["shelter ended", "wander ended"]);
  // The wander routine hands the signal to the body's wander, and does nothing on a body without one.
  let given: AbortSignal | null = null;
  const body = { ...fakeBody(), wander: async (signal: AbortSignal) => void (given = signal) };
  await wanderRoutine(body)(controller.signal);
  assert.equal(given, controller.signal);
  await wanderRoutine(fakeBody())(controller.signal);
});

test("6p: with a bed or its makings the night is the bed's: no dig-in while the body may sleep, and none after it slept", async () => {
  let ticks = 13000;
  const body = fakeBody((code) => (/pillar\(-3\)/.test(code) ? { value: { dug: { x: 10, y: 64, z: -4 }, roof: "dirt", hole: { x: 10, y: 64, z: -4 } } } : {}));
  body.observe = () => fakeObservation({ time: { ticks, phase: ticks >= 12000 || ticks < 1000 ? "night" : "day" } });
  body.canSleepTonight = () => true;
  const traces: Array<Record<string, unknown>> = [];
  const stop = new AbortController();
  const running = idleRoutine(body, (_type, data) => traces.push(data), 10)(stop.signal);
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.equal(body.programs.length, 0, "no dig-in while the bed may come");
  assert.deepEqual(traces.map((t) => t.action), ["bed_first"], "said once");
  // The body slept: the time jumps to the morning's burning hour, which is no reason to dig in now.
  ticks = 100;
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.equal(body.programs.length, 0, "the morning after a sleep: nothing to dig");
  stop.abort();
  await running;
  assert.ok(BED_FIRST_MS >= 60000, "the bed has its minute and more");
});

test("6p: without a bed (or once the bed's time is over) the night's dig-in is as before", async () => {
  const body = fakeBody((code) => (/pillar\(-3\)/.test(code) ? { value: { dug: { x: 10, y: 64, z: -4 }, roof: "dirt", hole: { x: 10, y: 64, z: -4 } } } : {}));
  body.observe = () => fakeObservation({ time: { ticks: 14000, phase: "night" } });
  body.canSleepTonight = () => false;
  const stop = new AbortController();
  const running = idleRoutine(body, () => undefined, 10)(stop.signal);
  const deadline = Date.now() + 2000;
  while (body.programs.length < 1 && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 5));
  stop.abort();
  await running;
  assert.equal(body.programs[0].code, digInCode([], 12));
});
