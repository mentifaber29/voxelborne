// Round 16h (docs/phases/16h.md): any server test file run as it is with the arm of the step into the cell's middle set first
// (useSlow.ts useSlowKnobs.centre, and 15l's slowdown itself), and each such step (rimFence.ts centre, its `rim_centre` event) printed
// with what came during it:
//   CENTRE16H=line CENTRE16H_FILE=rimBack12t.itest npx tsx tools/coordinator/lockrun.ts 7 "16h back" -- npx tsx --test
//   --test-concurrency=1 --test-force-exit src/body/centreArms16h.itest.ts
// CENTRE16H "noslow": 15l's slowdown off (the reference: full pace with the shield up, the line before 15l); "line": the
// slowdown on, the step as 13d made it (useSlowKnobs.centre off: the sneak within 0.3 at any pace, the shield lowered at the
// rim guard's step's end and by the fight after it); "fix": the round's (useSlowKnobs.centre on). CENTRE16H_FILE: the file in src/body, its own env as it reads it. CENTRE16H_LOG: a file the lines go to as well.
// One line a step: `CENTRE16H <arm> {...}`: when (s into the test), its way at the start and at the end, its time given and
// taken, at the pace or not, the ticks with the sneak held, the ticks whose move took the feet further from the place (on the
// ground, keys held, before any push), the nearest it came, and every push of the bot (its velocity packet, 0.05 across or more) during it and up to 3 s after it:
// when, from where (the feet's distance from the place), the step still running or not.
// One line a push of the bot (every one, in a step or not): `PUSH16H <arm> {...}`: when, the push, the shield (an item in use),
// where the feet were, then the 16 ticks after it (x z, on the ground or in the air, the keys held: f b l r, s sneak, j jump, u
// an item in use), and how far across the feet were carried by the landing (the first tick on the ground after the air).
// One line a test after it: `RIM16H <arm> {...}`: the steps, those that arrived (within 0.12), their time (mean), the pushes
// that came during a step and the feet's distance from the place then.
import { EventEmitter } from "node:events";
import fs from "node:fs";
import { afterEach, beforeEach, test } from "node:test";
import type { Vec3 } from "vec3";
import type { CentreStep } from "./rimFence";
import { useSlowKnobs, usingItem } from "./useSlow";

const arm = (process.env.CENTRE16H ?? "fix").trim();
if (arm !== "noslow" && arm !== "line" && arm !== "fix") throw new Error(`CENTRE16H=${arm}: noslow, line or fix`);
Object.assign(useSlowKnobs, { on: arm !== "noslow", steps: true, jumps: true, centre: arm === "fix" });
console.log(`CENTRE16H ${arm}: ${JSON.stringify({ useSlowKnobs })}`);
const LOG = (process.env.CENTRE16H_LOG ?? "").trim();

const r2 = (n: number): number => Math.round(n * 100) / 100;

type StepBot = {
  entity?: { id: number; position: Vec3; onGround: boolean };
  getControlState(k: string): boolean;
  _client?: EventEmitter;
};

interface Running {
  t0: number;
  target: { x: number; z: number };
  from: number;
  ms: number;
  paced: boolean;
  ticks: number;
  sneak: number;
  away: number;
  last: number | null;
  /** The nearest the feet came to the place. */
  best: number;
  /** A push came during it (the moves after it are the push's). */
  pushed: boolean;
  pushes: string[];
  end?: number;
  endOff?: number;
  printed: boolean;
}

let testT0 = Date.now();
let tracked: StepBot | null = null;
let step: Running | null = null;
const steps: Running[] = [];
const sum = { steps: 0, arrived: 0, ms: 0, pushesIn: 0, pushOffs: [] as number[], pushesAfter: 0, afterOffs: [] as number[] };

const off = (bot: StepBot, s: Running): number => (bot.entity ? Math.hypot(bot.entity.position.x - s.target.x, bot.entity.position.z - s.target.z) : -1);
const at = (t: number): string => `${((t - testT0) / 1000).toFixed(2)}s`;

function line(text: string): void {
  console.log(text);
  if (LOG) fs.appendFileSync(LOG, `${text}\n`);
}

function print(s: Running): void {
  if (s.printed) return;
  s.printed = true;
  const out = {
    t: at(s.t0),
    from: r2(s.from),
    to: s.endOff === undefined ? null : r2(s.endOff),
    took: s.end === undefined ? null : s.end - s.t0,
    given: s.ms,
    paced: s.paced,
    ticks: s.ticks,
    best: r2(s.best),
    sneak: s.sneak,
    away: s.away,
    pushes: s.pushes
  };
  line(`CENTRE16H ${arm} ${JSON.stringify(out)}`);
}

interface PushTrace {
  t: number;
  v: string;
  using: boolean;
  from: { x: number; y: number; z: number };
  inStep: boolean;
  ticks: string[];
  aired: boolean;
  landed: number | null;
}
const traces: PushTrace[] = [];

function printTrace(tr: PushTrace, bot: StepBot): void {
  const p = bot.entity?.position;
  const out = {
    t: at(tr.t),
    v: tr.v,
    shield: tr.using,
    inStep: tr.inStep,
    from: `(${r2(tr.from.x)},${r2(tr.from.y)},${r2(tr.from.z)})`,
    carried: tr.landed,
    now: p ? `(${r2(p.x)},${r2(p.y)},${r2(p.z)})` : null,
    ticks: tr.ticks.join(" | ")
  };
  line(`PUSH16H ${arm} ${JSON.stringify(out)}`);
}

function onVelocity(p: { entityId: number; velocity?: { x: number; y: number; z: number } }): void {
  const bot = tracked;
  const v = p.velocity;
  if (!bot?.entity || p.entityId !== bot.entity.id || !v || Math.hypot(v.x, v.z) < 0.05) return;
  const now = Date.now();
  const pos = bot.entity.position;
  traces.push({ t: now, v: `(${v.x.toFixed(2)},${v.y.toFixed(2)},${v.z.toFixed(2)})`, using: usingItem(bot as never), from: { x: pos.x, y: pos.y, z: pos.z }, inStep: step !== null, ticks: [], aired: false, landed: null });
  // The step under way, else the last one's 3 s after its end.
  const s = step ?? [...steps].reverse().find((x) => x.end !== undefined && now - x.end <= 3000);
  if (!s) return;
  const d = off(bot, s);
  const during = s === step;
  s.pushes.push(`${during ? "in" : "after"} ${((now - s.t0) / 1000).toFixed(2)}s from ${r2(d)} (${v.x.toFixed(2)},${v.y.toFixed(2)},${v.z.toFixed(2)})`);
  if (during) {
    s.pushed = true;
    sum.pushesIn += 1;
    sum.pushOffs.push(r2(d));
  } else {
    sum.pushesAfter += 1;
    sum.afterOffs.push(r2(d));
  }
}

beforeEach(() => {
  testT0 = Date.now();
  traces.length = 0;
  step = null;
  steps.length = 0;
  Object.assign(sum, { steps: 0, arrived: 0, ms: 0, pushesIn: 0, pushOffs: [], pushesAfter: 0, afterOffs: [] });
});
afterEach((t) => {
  for (const s of steps) print(s);
  const text = `RIM16H ${arm} ${JSON.stringify({ test: t.name.slice(0, 60), ...sum, ms: sum.steps ? Math.round(sum.ms / sum.steps) : 0 })}`;
  line(text);
});

const emit = EventEmitter.prototype.emit;
EventEmitter.prototype.emit = function (this: EventEmitter, event: string | symbol, ...args: unknown[]): boolean {
  if (event === "physicsTick") {
    const bot = this as unknown as StepBot;
    if (tracked !== bot && bot.entity && bot._client && typeof bot.getControlState === "function") {
      tracked?._client?.removeListener("entity_velocity", onVelocity as never);
      tracked = bot;
      bot._client.on("entity_velocity", onVelocity as never);
    }
    if (bot === tracked && bot.entity && traces.length > 0) {
      try {
        const e = bot.entity;
        const keys = [["forward", "f"], ["back", "b"], ["left", "l"], ["right", "r"], ["sneak", "s"], ["jump", "j"]].filter(([k]) => bot.getControlState(k)).map(([, c]) => c).join("") + (usingItem(bot as never) ? "u" : "");
        for (const tr of [...traces]) {
          tr.ticks.push(`${e.position.x.toFixed(2)} ${e.position.z.toFixed(2)} ${e.position.y.toFixed(2)} ${e.onGround ? "g" : "a"} ${keys || "-"}`);
          if (!e.onGround) tr.aired = true;
          else if (tr.aired && tr.landed === null) tr.landed = r2(Math.hypot(e.position.x - tr.from.x, e.position.z - tr.from.z));
          if (tr.ticks.length >= 16) {
            traces.splice(traces.indexOf(tr), 1);
            printTrace(tr, bot);
          }
        }
      } catch {
        // a reading's trouble: not traced
      }
    }
  }
  if (event === "physicsTick" && step) {
    const bot = this as unknown as StepBot;
    if (bot === tracked && bot.entity) {
      try {
        step.ticks += 1;
        if (bot.getControlState("sneak")) step.sneak += 1;
        const d = off(bot, step);
        const keys = ["forward", "back", "left", "right"].some((k) => bot.getControlState(k));
        if (step.last !== null && keys && bot.entity.onGround && !step.pushed && d > step.last + 0.005) step.away += 1;
        step.last = d;
        step.best = Math.min(step.best, d);
      } catch {
        // a reading's trouble: not counted
      }
    }
  }
  if (event === "rim_centre") {
    try {
      const bot = this as unknown as StepBot;
      if (tracked !== bot) {
        tracked?._client?.removeListener("entity_velocity", onVelocity as never);
        tracked = bot;
        bot._client?.on("entity_velocity", onVelocity as never);
      }
      const c = args[0] as CentreStep;
      const now = Date.now();
      if (c.phase === "start") {
        step = { t0: now, target: { ...c.target }, from: c.off, ms: c.ms, paced: c.paced, ticks: 0, sneak: 0, away: 0, last: null, best: c.off, pushed: false, pushes: [], printed: false };
        steps.push(step);
      } else if (step) {
        step.end = now;
        step.endOff = c.off;
        sum.steps += 1;
        sum.ms += now - step.t0;
        if (c.off <= 0.12) sum.arrived += 1;
        const done = step;
        step = null;
        // Printed after its 3 s (the next blow), or at the test's end.
        setTimeout(() => print(done), 3100).unref?.();
      }
    } catch (error) {
      console.log(`CENTRE16H ${arm} unread: ${String(error).slice(0, 200)}`);
    }
  }
  return emit.call(this, event, ...args);
};

const file = (process.env.CENTRE16H_FILE ?? "").trim().replace(/\.ts$/, "");
// old1 (docs/phases/old1.md): with no file named (a whole pass of the server tests, npm run test:shards or test:body) there is
// nothing to measure: a skipped test says so. The drills it wraps run as their own files in that pass, and its default arm is
// the knobs' own. A name that is no file of src/body is still an error. 19d3's wrapper names its file itself.
if (file === "") test("16h's arms wrapper", { skip: "no CENTRE16H_FILE named: an A/B wrapper, e.g. CENTRE16H=line CENTRE16H_FILE=rimBack12t.itest npm run test:file -- src/body/centreArms16h.itest.ts" }, () => undefined);
else {
  if (!/^[A-Za-z0-9]+\.itest$/.test(file)) throw new Error(`CENTRE16H_FILE=${file}: a server test file of src/body (name.itest)`);
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require(`./${file}`);
}
