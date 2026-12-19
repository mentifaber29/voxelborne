// Round 19d7 (docs/phases/19d7.md): the rim drills measured with a load on the bot's event loop that is set, not left to the
// arm wrappers. The rim rounds 19d2 to 19d6 measured through a chain of arm wrappers (rimFirstFenceArms19d6 -> rimFencedArms19d5
// -> rimNoStandArms19d4 -> rimFightArms19d3 -> centreArms16h -> rimStepArms19d2 -> pushStandArms16d -> the file), each patching
// EventEmitter.prototype.emit and reading the place in every physicsTick; 19d6's coordinator's review found its gain only in
// that chain (rimFence11p farpair: the fix 0 of 4 dead through the chain, 3 of 4 through a bare wrapper). This wrapper runs any
// rim drill (PUSH16D_FILE, as the chain's) with:
//   LOAD19D7_CHAIN  the layer of the old chain entered (cumulative from the inside: 16d, 19d2, 16h, 19d3, 19d4, 19d5, 19d6), or
//                   none (default): the file required as it is.
//   LOAD19D7_TICK_MS  a synthetic load: ms burnt (a busy wait) in each physicsTick, before its listeners (as the chain's work is).
//   LOAD19D7_EMIT_US  a synthetic load: microseconds burnt in each emit of any EventEmitter.
//   LOAD19D7_HOLD  <ms>/<every ms>: a synthetic stall: the loop held (a busy wait) that long, that often (a real run's process in
//                   the Nether: its loop's p99 45 ms and max 70 ms in the median 5 s window, holds of 40 to 80 ms).
//   LOAD19D7_SPIN  1: the event loop kept awake (a setImmediate spin), so its timers fire on time as in a real run's process (the
//                   eval runner's `state` records: the loop's p99 10 to 12 ms at a 10 ms resolution) and not on Windows' 15.6 ms steps
//                   (a drill's process: setTimeout(25) fires after 31 ms, mineflayer's 50 ms physics interval after 62).
//   LOAD19D7_ROUND, LOAD19D7_ARM  the round measured (19d3, 19d4, 19d5, 19d6) and its arm (line: its own knobs off; fix: on),
//                   set on the knob objects after the chain (if any) is loaded; every other rim knob at its default (on).
//   LOAD19D7_KNOBS  any knob of any body module set on top, for a later round's arms without a wrapper of its own:
//                   <module>:<object>.<field>=<true|false|number>, comma-separated, e.g. rimFence:rimNoStandKnobs.before=false
//                   (the module required from src/body, the object and the field must exist, the value of the field's type).
//   LOAD19D7_LOG  a file the lines go to as well.
// 19d9 (docs/phases/19d9.md): one CORNER19D9 line a test as well, in both arms of pushCornerKnobs.closed: every reading of 10z
// (blowsCarryOver) and 16d (pushClearStandRead) that met a diagonal closed by two blocks (fightEdge.ts pushCornerReads), grouped
// by the reading, the feet's cell and both answers (the line's, the fix's), and 10z's steps (push_stand, push_step).
// The setting's name ends in @linux where the file runs in the box (npm run box --, the agent's container, as the eval runs: Linux's
// timers, the port forwarder between the bot and the server).
// On the PC (Windows: every timer on 15.6 ms steps, the bot's physics every ~61 ms with a catch-up tick behind):
//   npx tsx tools/coordinator/lockrun.ts 2 "19d7 farpair" -- env LOAD19D7_ROUND=19d6 LOAD19D7_ARM=line PUSH16D_FILE=rimFence11p.itest
//   RIMFENCE11P=farpair RIMFENCE11P_ASSERT=0 npx tsx --test --test-concurrency=1 --test-force-exit src/body/rimLoad19d7.itest.ts
// In the box, as every eval run's agent runs (Linux: timers on time, the physics every 50 ms; the bot and RCON through the box's
// forwarder), the lock taken on the PC around it (the setting the rim rounds measure in from 19d7 on):
//   npx tsx tools/coordinator/lockrun.ts 2 "19d7 farpair box" -- npm run box -- -e MC_SERVER=2 -e LOAD19D7_ROUND=19d6
//   -e LOAD19D7_ARM=line -e PUSH16D_FILE=rimFence11p.itest -e RIMFENCE11P=farpair -e RIMFENCE11P_ASSERT=0
//   npx tsx --test --test-concurrency=1 --test-force-exit src/body/rimLoad19d7.itest.ts
// One line a test (`LOAD19D7 {...}`): the setting, and what the bot's process carried in it, from the first reaction to the
// test's end ("fight") and over the whole test: the event loop's delay (perf_hooks monitorEventLoopDelay at 10 ms, as the eval
// runner's `state` records: p50, p99, max; and per 5 s window p99 and max, as those records), the physics ticks a second, the
// gaps between them (p50, p90, max, the share that came within 5 ms of the one before: the catch-up ticks of a late timer), the
// wrappers' own work in each physicsTick (the chain's and the burn's, from the outermost emit patch to the innermost) and the
// physicsTick listeners' (the body's own) in microseconds.
import { EventEmitter } from "node:events";
import fs from "node:fs";
import { monitorEventLoopDelay, performance, type IntervalHistogram } from "node:perf_hooks";
import { after, afterEach, beforeEach } from "node:test";
// rimFence first, as the drills and the old chain load it (the same order of the modules' first loads).
import { rimNoStandKnobs } from "./rimFence";
import { pushStandKnobs, rimFightKnobs, rimStepKnobs } from "./fightEdge";
import { useSlowKnobs } from "./useSlow";
import { pushCornerKnobs, pushCornerReads, type PushCornerRead } from "./fightEdge";

/** The old chain's layers by name, each the entry that loads the ones inside it. */
const ENTRY: Record<string, string> = {
  "16d": "pushStandArms16d.itest",
  "19d2": "rimStepArms19d2.itest",
  "16h": "centreArms16h.itest",
  "19d3": "rimFightArms19d3.itest",
  "19d4": "rimNoStandArms19d4.itest",
  "19d5": "rimFencedArms19d5.itest",
  "19d6": "rimFirstFenceArms19d6.itest"
};
const CHAIN = (process.env.LOAD19D7_CHAIN ?? "none").trim();
if (CHAIN !== "none" && !ENTRY[CHAIN]) throw new Error(`LOAD19D7_CHAIN=${CHAIN}: none or one of ${Object.keys(ENTRY).join(", ")}`);
const TICK_MS = Number(process.env.LOAD19D7_TICK_MS ?? 0);
const EMIT_US = Number(process.env.LOAD19D7_EMIT_US ?? 0);
if (!(TICK_MS >= 0) || !(EMIT_US >= 0)) throw new Error("LOAD19D7_TICK_MS and LOAD19D7_EMIT_US: 0 or more");
const SPIN = (process.env.LOAD19D7_SPIN ?? "0").trim() === "1";
const HOLD = /^(\d+(?:\.\d+)?)\/(\d+)$/.exec((process.env.LOAD19D7_HOLD ?? "").trim());
const HOLD_MS = HOLD ? Number(HOLD[1]) : 0;
const HOLD_EVERY = HOLD ? Number(HOLD[2]) : 0;
if ((process.env.LOAD19D7_HOLD ?? "").trim() && !HOLD) throw new Error("LOAD19D7_HOLD: <ms>/<every ms>, as 40/800");
const ROUND = (process.env.LOAD19D7_ROUND ?? "").trim();
const ARM = (process.env.LOAD19D7_ARM ?? "fix").trim();
if (ROUND && !["19d3", "19d4", "19d5", "19d6"].includes(ROUND)) throw new Error(`LOAD19D7_ROUND=${ROUND}: 19d3, 19d4, 19d5 or 19d6`);
if (ARM !== "line" && ARM !== "fix") throw new Error(`LOAD19D7_ARM=${ARM}: line or fix`);
const LOG = (process.env.LOAD19D7_LOG ?? "").trim();

function line(text: string): void {
  console.log(text);
  if (LOG) fs.appendFileSync(LOG, `${text}\n`);
}

/** LOAD19D7_KNOBS: each `<module>:<object>.<field>=<value>`, checked against the module's own object; the settings applied. */
function setKnobs(text: string): Record<string, unknown> {
  const set: Record<string, unknown> = {};
  for (const item of text.split(",").map((x) => x.trim()).filter((x) => x.length > 0)) {
    const m = /^([A-Za-z0-9]+):([A-Za-z0-9_]+)\.([A-Za-z0-9_]+)=(true|false|-?\d+(?:\.\d+)?)$/.exec(item);
    if (!m) throw new Error(`LOAD19D7_KNOBS: ${item}: <module>:<object>.<field>=<true|false|number>`);
    const [, mod, name, field, raw] = m;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const obj = (require(`./${mod}`) as Record<string, unknown>)[name];
    if (!obj || typeof obj !== "object" || !(field in obj)) throw new Error(`LOAD19D7_KNOBS: ${item}: no ${name}.${field} in ${mod}`);
    const value = raw === "true" ? true : raw === "false" ? false : Number(raw);
    const before = (obj as Record<string, unknown>)[field];
    if (typeof before !== typeof value) throw new Error(`LOAD19D7_KNOBS: ${item}: ${name}.${field} is a ${typeof before}`);
    (obj as Record<string, unknown>)[field] = value;
    set[`${mod}:${name}.${field}`] = value;
  }
  return set;
}

/** Every rim knob at its default (on), then the round's own off for its line (each round's wrapper's "line"). */
function setArm(): void {
  Object.assign(pushStandKnobs, { open: true });
  Object.assign(rimStepKnobs, { fast: true });
  Object.assign(useSlowKnobs, { on: true, steps: true, jumps: true, centre: true });
  Object.assign(rimFightKnobs, { middle: true, stand: true, window: true, coming: true });
  Object.assign(rimNoStandKnobs, { fence: true, back: true, keep: true, defend: true, before: true });
  if (ARM !== "line") return;
  if (ROUND === "19d3") Object.assign(rimFightKnobs, { middle: false, stand: false });
  if (ROUND === "19d4") Object.assign(rimNoStandKnobs, { fence: false, back: false });
  if (ROUND === "19d5") Object.assign(rimNoStandKnobs, { keep: false, defend: false });
  if (ROUND === "19d6") Object.assign(rimNoStandKnobs, { before: false });
}

const burn = (ms: number): void => {
  const until = performance.now() + ms;
  while (performance.now() < until) {
    // the load itself
  }
};

// The probes: `inner` installed before the chain (so it runs right before the listeners), the burn and `outer` after it.
interface TickRead {
  outerAt: number;
  innerAt: number;
}
let tickRead: TickRead | null = null;
/** The physicsTicks of the test: when each began, the wrappers' work and the listeners' (µs). */
const ticks: Array<{ at: number; work: number; listen: number }> = [];
let fightFrom: number | null = null;
/** The bot's first death in the test (its `death` event). */
let deathAt: number | null = null;
let testFrom = performance.now();
const testLoop: IntervalHistogram = monitorEventLoopDelay({ resolution: 10 });
const fightLoop: IntervalHistogram = monitorEventLoopDelay({ resolution: 10 });
const windowLoop: IntervalHistogram = monitorEventLoopDelay({ resolution: 10 });
let windowFrom = 0;
const windows: string[] = [];

const original = EventEmitter.prototype.emit;
EventEmitter.prototype.emit = function (this: EventEmitter, event: string | symbol, ...args: unknown[]): boolean {
  if (event !== "physicsTick" || !tickRead) return original.call(this, event, ...args);
  const read = tickRead;
  tickRead = null;
  read.innerAt = performance.now();
  try {
    return original.call(this, event, ...args);
  } finally {
    const end = performance.now();
    ticks.push({ at: read.outerAt, work: Math.round((read.innerAt - read.outerAt) * 1000), listen: Math.round((end - read.innerAt) * 1000) });
  }
};

// Without a file named (npm run test:body's pass over every file) nothing runs.
const FILE = (process.env.PUSH16D_FILE ?? "").trim().replace(/\.ts$/, "");
if (FILE) {
  if (!/^[A-Za-z0-9]+\.itest$/.test(FILE)) throw new Error(`PUSH16D_FILE=${FILE}: a server test file of src/body (name.itest)`);
  if (CHAIN === "16h") process.env.CENTRE16H_FILE ||= "rimStepArms19d2.itest";
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require(CHAIN === "none" ? `./${FILE}` : `./${ENTRY[CHAIN]}`);
  setArm();
  const knobsSet = setKnobs(process.env.LOAD19D7_KNOBS ?? "");

  if (TICK_MS > 0 || EMIT_US > 0) {
    const inner = EventEmitter.prototype.emit;
    EventEmitter.prototype.emit = function (this: EventEmitter, event: string | symbol, ...args: unknown[]): boolean {
      if (EMIT_US > 0) burn(EMIT_US / 1000);
      if (TICK_MS > 0 && event === "physicsTick") burn(TICK_MS);
      return inner.call(this, event, ...args);
    };
  }
  if (HOLD_MS > 0) {
    const hold = setInterval(() => burn(HOLD_MS), HOLD_EVERY);
    after(() => clearInterval(hold));
  }
  if (SPIN) {
    // The loop never waits in its poll while an immediate is queued: every timer is checked each turn (one core busy). A ref'd
    // immediate (an unref'd one lets the poll wait), stopped after the file's tests.
    let spinning = true;
    const spin = (): void => {
      if (spinning) setImmediate(spin);
    };
    spin();
    after(() => {
      spinning = false;
    });
  }
  const chained = EventEmitter.prototype.emit;
  EventEmitter.prototype.emit = function (this: EventEmitter, event: string | symbol, ...args: unknown[]): boolean {
    if (event === "physicsTick") {
      tickRead = { outerAt: performance.now(), innerAt: 0 };
      cornerBotIs(this);
    }
    else if (event === "death" && deathAt === null) deathAt = performance.now();
    else if (event === "reaction_start" && fightFrom === null) {
      fightFrom = performance.now();
      fightLoop.reset();
      windowFrom = fightFrom;
      windowLoop.reset();
    }
    return chained.call(this, event, ...args);
  };
  line(`LOAD19D7 setup ${JSON.stringify({ chain: CHAIN, tickMs: TICK_MS, emitUs: EMIT_US, spin: SPIN, hold: HOLD_MS ? `${HOLD_MS}/${HOLD_EVERY}` : null, round: ROUND || null, arm: ARM, file: FILE, knobsSet, knobs: { pushStandKnobs, rimStepKnobs, useSlowKnobs, rimFightKnobs, rimNoStandKnobs } })}`);
} else console.log("LOAD19D7: no PUSH16D_FILE, nothing to run");

const windowTimer = setInterval(() => {
  if (fightFrom === null || performance.now() - windowFrom < 5000) return;
  windows.push(`${Math.round(windowLoop.percentile(99) / 1e6)}/${Math.round(windowLoop.max / 1e6)}`);
  windowFrom = performance.now();
  windowLoop.reset();
}, 250);
windowTimer.unref();

const ms = (h: IntervalHistogram, p: number): number => Math.round((h.percentile(p) / 1e6) * 10) / 10;
const q = (xs: number[], p: number): number | null => {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))];
};

beforeEach(() => {
  ticks.length = 0;
  fightFrom = null;
  deathAt = null;
  testFrom = performance.now();
  windows.length = 0;
  for (const h of [testLoop, fightLoop, windowLoop]) {
    h.reset();
    h.enable();
  }
});
afterEach((t) => {
  const end = performance.now();
  const from = fightFrom ?? testFrom;
  const inFight = ticks.filter((k) => k.at >= from);
  const gaps = inFight.slice(1).map((k, i) => Math.round((k.at - inFight[i].at) * 10) / 10);
  const sinceFight = (at: number): number => Math.round((at - from) / 10) / 100;
  // The stalls: the gaps of 90 ms or more between two physicsTicks, and the ticks whose listeners took 30 ms or more, each at its
  // time from the first reaction (s), the first 12; with the death's time, whether one came before it.
  const stalls = inFight.slice(1).flatMap((k, i) => (k.at - inFight[i].at >= 90 ? [[sinceFight(inFight[i].at), Math.round(k.at - inFight[i].at)]] : [])).slice(0, 12);
  const slowTicks = inFight.filter((k) => k.listen >= 30000).map((k) => [sinceFight(k.at), Math.round(k.listen / 1000)]).slice(0, 12);
  const summary = {
    test: t.name.slice(0, 40),
    setting: `${CHAIN}${TICK_MS ? `+${TICK_MS}ms/tick` : ""}${EMIT_US ? `+${EMIT_US}us/emit` : ""}${SPIN ? "+spin" : ""}${HOLD_MS ? `+hold${HOLD_MS}/${HOLD_EVERY}` : ""}${process.platform === "win32" ? "" : `@${process.platform}`}`,
    round: ROUND || null,
    arm: ARM,
    fightS: fightFrom === null ? null : Math.round((end - fightFrom) / 100) / 10,
    loop: fightFrom === null ? null : { p50: ms(fightLoop, 50), p99: ms(fightLoop, 99), max: Math.round(fightLoop.max / 1e5) / 10 },
    windows,
    deathAtS: deathAt === null ? null : sinceFight(deathAt),
    stalls,
    slowTicks,
    testLoop: { p50: ms(testLoop, 50), p99: ms(testLoop, 99), max: Math.round(testLoop.max / 1e5) / 10 },
    ticksPerS: fightFrom === null ? null : Math.round((inFight.length / Math.max(0.001, (end - fightFrom) / 1000)) * 10) / 10,
    gapMs: { p50: q(gaps, 0.5), p90: q(gaps, 0.9), max: q(gaps, 1), within5: gaps.length ? Math.round((gaps.filter((g) => g < 5).length / gaps.length) * 100) / 100 : null },
    workUs: { mean: inFight.length ? Math.round(inFight.reduce((s, k) => s + k.work, 0) / inFight.length) : null, p99: q(inFight.map((k) => k.work), 0.99) },
    listenUs: { mean: inFight.length ? Math.round(inFight.reduce((s, k) => s + k.listen, 0) / inFight.length) : null, p99: q(inFight.map((k) => k.listen), 0.99) }
  };
  for (const h of [testLoop, fightLoop, windowLoop]) h.disable();
  line(`LOAD19D7 ${JSON.stringify(summary)}`);
});

// ---- 19d9 (docs/phases/19d9.md): the readings that met a diagonal closed by two blocks, in both arms ---------------------------
interface CornerBot extends EventEmitter {
  entity?: { position: { x: number; y: number; z: number } };
}
let cornerBot: CornerBot | null = null;
/** The readings of the test, grouped: the reading, at the bot's feet or not, the feet's cell, both answers, the diagonals. */
const cornerGroups = new Map<string, { n: number; first: number; last: number; differ: boolean; feet: boolean }>();
const cornerSteps: string[] = [];
const sinceFightS = (at: number): number => Math.round((at - (fightFrom ?? testFrom)) / 10) / 100;
const cellOf = (p: { x: number; y: number; z: number }): string => `${Math.floor(p.x)},${Math.floor(p.y + 0.2)},${Math.floor(p.z)}`;

/** The bot (the physicsTick's emitter): its feet for the readings, its 10z steps noted. */
function cornerBotIs(bot: unknown): void {
  if (cornerBot === bot) return;
  cornerBot = bot as CornerBot;
  cornerBot.on("push_stand", (d: { feet: { x: number; y: number; z: number }; cell: { x: number; y: number; z: number } | null; push: string | null; blocked: boolean }) => {
    cornerSteps.push(`${sinceFightS(performance.now())}s stand from ${cellOf(d.feet)} ${d.cell ? `${d.cell.x},${d.cell.y},${d.cell.z} ${d.push}` : "none"}`);
  });
  cornerBot.on("push_step", (d: { cell: { x: number; y: number; z: number }; fast: boolean; ms: number; there: boolean }) => {
    cornerSteps.push(`${sinceFightS(performance.now())}s step to ${d.cell.x},${d.cell.y},${d.cell.z} ${d.there ? "there" : "not there"} ${d.ms}ms${d.fast ? " fast" : ""}`);
  });
}

if (FILE) {
  pushCornerReads.seen = (read: PushCornerRead): void => {
    const pos = cornerBot?.entity?.position;
    const atFeet = !!pos && Math.hypot(pos.x - read.feet.x, pos.y - read.feet.y, pos.z - read.feet.z) < 0.05;
    const key = `${read.reading}${read.blocked ? " blocked" : ""} ${atFeet ? "feet" : "at"} ${cellOf(read.feet)}: line ${read.line} / fix ${read.fix} [${read.corners.join(" ")}]`;
    const now = sinceFightS(performance.now());
    const g = cornerGroups.get(key);
    if (g) {
      g.n += 1;
      g.last = now;
    } else cornerGroups.set(key, { n: 1, first: now, last: now, differ: read.line !== read.fix, feet: atFeet });
  };
  after(() => {
    pushCornerReads.seen = null;
  });
}

beforeEach(() => {
  cornerGroups.clear();
  cornerSteps.length = 0;
});
afterEach((t) => {
  if (!FILE) return;
  const groups = [...cornerGroups].map(([key, g]) => ({ key, ...g }));
  const differ = groups.filter((g) => g.differ);
  const feetDiffer = differ.filter((g) => g.feet);
  const count = (gs: typeof groups): number => gs.reduce((n, g) => n + g.n, 0);
  line(
    `CORNER19D9 ${JSON.stringify({
      test: t.name.slice(0, 40),
      closed: pushCornerKnobs.closed,
      met: count(groups),
      differ: count(differ),
      // At the bot's own feet, the line's answer and the fix's not the same: where the code acts (10z's reading, 16d's stand).
      feetDiffer: { blows: count(feetDiffer.filter((g) => g.key.startsWith("blows"))), stand: count(feetDiffer.filter((g) => g.key.startsWith("stand"))) },
      firstFeetDifferS: feetDiffer.length ? Math.min(...feetDiffer.map((g) => g.first)) : null,
      groups: groups.sort((a, b) => a.first - b.first).slice(0, 24).map((g) => `${g.first}..${g.last}s x${g.n} ${g.key}`),
      steps: cornerSteps.slice(0, 16)
    })}`
  );
});
