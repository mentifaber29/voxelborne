// Round 22c2 (docs/phases/22c2.md): a long dig is a wait to the standstill watch (standstill.ts digWait, digSpans.ts).
// z22c (the Nether, in its arrival portal, 171 to 215 min) dug the frame's obsidian with an iron pickaxe, 41.7 s a block as
// the game reckons it, and the watch (10k) cut 14 programs at 30 s, each before its block broke. The rule: one block's dig
// of DIG_WAIT_MIN_MS or more stops the watch's clock from its start till it ends, its game time and the margin at most; a
// cell gets one dig's time in all its digs of a program (aborted and begun again, or back and dug again), so a stuck dig is
// still cut; a dig of seconds is as before.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { beginDig, digSpansOf, forgetDigs, noteDig, type DigSpan } from "./digSpans";
import { DIG_WAIT_MARGIN_MS, DIG_WAIT_MIN_MS, StandstillWatch, digWait, digWaitKnobs, forgetStandstills, type StandstillReport } from "./standstill";

/** z22c's dig: obsidian with an iron pickaxe (6 / 50 / 100 a tick: 834 ticks). */
const OBSIDIAN_IRON_MS = 41_700;
const FRAME = "50,37,-91";
const span = (o: Partial<DigSpan> & { start: number }): DigSpan => ({ cell: FRAME, name: "obsidian", expectedMs: OBSIDIAN_IRON_MS, ...o });

test("22c2 the decision: a dig of 41.7 s is a wait from its start to its game time and the margin; ended, begun before the program or of seconds it is none", () => {
  const from = 1_000_000;
  const dig = span({ start: from + 500 });
  assert.equal(digWait({ spans: [], now: from + 1000, from }), null, "no dig");
  for (const at of [1000, 30_000, 42_200, 500 + OBSIDIAN_IRON_MS + DIG_WAIT_MARGIN_MS]) assert.equal(digWait({ spans: [dig], now: from + at, from }), dig, `${at} ms in`);
  assert.equal(digWait({ spans: [dig], now: from + 500 + OBSIDIAN_IRON_MS + DIG_WAIT_MARGIN_MS + 1, from }), null, "past its game time and the margin: a dig whose end never came");
  assert.equal(digWait({ spans: [{ ...dig, end: from + 42_200 }], now: from + 42_300, from }), null, "ended");
  assert.equal(digWait({ spans: [dig], now: from + 10_000, from: from + 1000 }), null, "begun before the program");
  // A dig of seconds: netherrack by hand, stone with the stone pickaxe, the 11t loop's digs, 17k's basalt.
  for (const ms of [400, 600, 1250, 2700, DIG_WAIT_MIN_MS - 1]) assert.equal(digWait({ spans: [span({ start: from, expectedMs: ms, name: "stone" })], now: from + 200, from }), null, `${ms} ms`);
  const five = span({ start: from, expectedMs: DIG_WAIT_MIN_MS, name: "obsidian" });
  assert.equal(digWait({ spans: [five], now: from + 200, from }), five, "DIG_WAIT_MIN_MS itself is a wait");
  // The newest dig not ended is the one under way (mineflayer's next dig stops the last: its end comes a moment later).
  const short = span({ start: from + 2000, cell: "51,37,-91", expectedMs: 600, name: "netherrack" });
  assert.equal(digWait({ spans: [dig, short], now: from + 2100, from }), null, "the dig under way is the short one");
});

test("22c2 the decision: a block dug again and again shares one dig's time (aborted and begun again; back and dug again); another block has its own", () => {
  const from = 1_000_000;
  // Aborted every 10 s and begun again half a second later.
  const spans: DigSpan[] = [];
  for (let i = 0; i < 4; i++) spans.push(span({ start: from + 500 + i * 10_500, end: from + 500 + i * 10_500 + 10_000 }));
  const fifth = span({ start: from + 500 + 4 * 10_500 });
  spans.push(fifth);
  const left = OBSIDIAN_IRON_MS + DIG_WAIT_MARGIN_MS - 40_000;
  assert.equal(digWait({ spans, now: fifth.start + left, from }), fifth, "the fifth dig gets what the four left of one dig's time");
  assert.equal(digWait({ spans, now: fifth.start + left + 1, from }), null, "past it: the clock runs");
  // The block broke for the client (41.7 s) and is back: the next dig of it has the margin only.
  const broke = span({ start: from + 500, end: from + 500 + OBSIDIAN_IRON_MS });
  const again = span({ start: from + 42_700 });
  assert.equal(digWait({ spans: [broke, again], now: again.start + DIG_WAIT_MARGIN_MS, from }), again);
  assert.equal(digWait({ spans: [broke, again], now: again.start + DIG_WAIT_MARGIN_MS + 1, from }), null);
  // Another block (the next frame block) has its own dig's time; so has the same cell's dig of an earlier program.
  const other = span({ start: from + 42_700, cell: "50,38,-91" });
  assert.equal(digWait({ spans: [broke, other], now: other.start + 30_000, from }), other);
  assert.equal(digWait({ spans: [broke, again], now: again.start + 30_000, from: from + 42_000 }), again, "the earlier dig was another program's");
  // A dig of seconds before it at the cell does not count (it was no wait); the longest of the long ones is one dig's time.
  const quick = span({ start: from, end: from + 3000, expectedMs: 3000 });
  const inWater = span({ start: from + 3500, end: from + 13_500, expectedMs: 5 * OBSIDIAN_IRON_MS });
  const dry = span({ start: from + 14_000 });
  assert.equal(digWait({ spans: [quick, dry], now: dry.start + OBSIDIAN_IRON_MS, from }), dry);
  assert.equal(digWait({ spans: [inWater, dry], now: dry.start + OBSIDIAN_IRON_MS, from }), dry, "after a dig of 208 s aborted at 10 s");
});

test("22c2 noteDig: the game's time as bot.digTime gives it at the start; none where it throws or is endless", () => {
  const bot = { digTime: (): number => OBSIDIAN_IRON_MS } as unknown as Bot;
  forgetDigs(bot);
  const end = noteDig(bot, { name: "obsidian", position: { x: 50, y: 37, z: -91 } });
  const [noted] = digSpansOf(bot);
  assert.equal(noted.cell, FRAME);
  assert.equal(noted.expectedMs, OBSIDIAN_IRON_MS);
  assert.equal(noted.end, undefined);
  end();
  assert.ok(typeof noted.end === "number", "ended");
  const throwing = { digTime: (): number => { throw new Error("no entity"); } } as unknown as Bot;
  noteDig(throwing, { name: "obsidian", position: { x: 0, y: 0, z: 0 } })();
  assert.equal(digSpansOf(throwing).length, 0);
  const endless = { digTime: (): number => Infinity } as unknown as Bot;
  noteDig(endless, { name: "bedrock", position: { x: 0, y: 0, z: 0 } })();
  assert.equal(digSpansOf(endless).length, 0);
});

// ---- the watch on a fake bot -----------------------------------------------------------------------------------------

interface FakeBot extends EventEmitter {
  entity: { position: Vec3 };
  inventory: { slots: Array<{ name: string; count: number } | null> };
  game: { dimension: string };
}

function fakeBot(): FakeBot {
  const bot = new EventEmitter() as FakeBot;
  bot.entity = { position: new Vec3(49.5, 37, -90.5) };
  bot.inventory = { slots: new Array(46).fill(null) };
  bot.inventory.slots[36] = { name: "iron_pickaxe", count: 1 };
  bot.inventory.slots[37] = { name: "cobblestone", count: 64 };
  bot.game = { dimension: "the_nether" };
  forgetStandstills(bot as unknown as Bot);
  forgetDigs(bot as unknown as Bot);
  return bot;
}

/** A dig on the fake bot: begun now on the fake clock; `end(broke)` ends it, a break with the client's diggingCompleted. */
function digger(bot: FakeBot, clock: { t: number }): { dig: (cell: Vec3, ms?: number) => (broke: boolean) => void } {
  return {
    dig: (cell, ms = OBSIDIAN_IRON_MS) => {
      const end = beginDig(bot as unknown as Bot, cell, "obsidian", ms, clock.t);
      return (broke) => {
        end(clock.t);
        if (broke) bot.emit("diggingCompleted", { position: cell });
      };
    }
  };
}

/** The watch as Body.runProgram has it, on a fake clock in steps of 100 ms (`each` at every step), looked at every second. */
function program(bot: FakeBot, each: (ms: number, clock: { t: number }) => void, seconds: number): { cutAt: number | null; cut: StandstillReport | null } {
  const clock = { t: 1_000_000 };
  const start = clock.t;
  const cuts: StandstillReport[] = [];
  const watch = new StandstillWatch(bot as unknown as Bot, { now: () => clock.t, manual: true, programStart: start, calls: () => ["mine"], reflexBusy: () => false, onCut: (r) => cuts.push(r) }).start();
  try {
    for (let ms = 100; ms <= seconds * 1000; ms += 100) {
      clock.t = start + ms;
      each(ms, clock);
      if (ms % 1000 === 0) watch.tick();
      if (cuts.length > 0) return { cutAt: ms, cut: cuts[0] };
    }
    return { cutAt: null, cut: null };
  } finally {
    watch.stop();
  }
}

const FRAME_BLOCK = new Vec3(50, 37, -91);

/** z22c's program at 186.7 min: mc.mine of the frame block, its dig of 41.7 s begun half a second in; then nothing more. */
function frameDig(bot: FakeBot): (ms: number, clock: { t: number }) => void {
  let end: ((broke: boolean) => void) | null = null;
  return (ms, clock) => {
    if (ms === 500) end = digger(bot, clock).dig(FRAME_BLOCK);
    if (ms === 500 + OBSIDIAN_IRON_MS && end) end(true);
  };
}

const withKnob = <T>(on: boolean, fn: () => T): T => {
  const was = digWaitKnobs.on;
  digWaitKnobs.on = on;
  try {
    return fn();
  } finally {
    digWaitKnobs.on = was;
  }
};

test("22c2 the watch: z22c's frame block (41.7 s) is cut at 30 s on the line; with the dig a wait it breaks, and the stand after it is cut 30 s on", (t) => {
  const bot = fakeBot();
  const line = withKnob(false, () => program(bot, frameDig(bot), 90));
  assert.ok(line.cutAt !== null && line.cutAt >= 30_000 && line.cutAt <= 31_000, `line cut at ${line.cutAt}`);
  const fixBot = fakeBot();
  const fix = withKnob(true, () => program(fixBot, frameDig(fixBot), 90));
  assert.ok(fix.cutAt !== null, "the stand after the break is cut");
  assert.ok(fix.cutAt >= 72_000 && fix.cutAt <= 74_000, `cut at ${fix.cutAt}: 30 s after the break at 42.2 s`);
  assert.equal(fix.cut?.seconds, 30);
  t.diagnostic(`line cut at ${line.cutAt} ms; fix: the block broke at 42200 ms, the stand after it cut at ${fix.cutAt} ms`);
});

test("22c2 the watch: two frame blocks in a row, each 41.7 s, both break with no cut", () => {
  const bot = fakeBot();
  let end: ((broke: boolean) => void) | null = null;
  const r = withKnob(true, () =>
    program(bot, (ms, clock) => {
      if (ms === 500) end = digger(bot, clock).dig(FRAME_BLOCK);
      if (ms === 500 + OBSIDIAN_IRON_MS) end?.(true);
      if (ms === 43_000) end = digger(bot, clock).dig(new Vec3(50, 38, -91));
      if (ms === 43_000 + OBSIDIAN_IRON_MS) end?.(true);
    }, 86)
  );
  assert.equal(r.cutAt, null);
});

test("22c2 the watch: a dig aborted every 10 s and begun again on the same block is still cut, one dig's time later than the line", (t) => {
  const run = (on: boolean): number | null => {
    const bot = fakeBot();
    let end: ((broke: boolean) => void) | null = null;
    return withKnob(on, () =>
      program(bot, (ms, clock) => {
        const phase = (ms - 500) % 10_500;
        if (ms >= 500 && phase === 0) end = digger(bot, clock).dig(FRAME_BLOCK);
        if (ms >= 500 && phase === 10_000) end?.(false);
      }, 150)
    ).cutAt;
  };
  const line = run(false);
  const fix = run(true);
  assert.ok(line !== null && line >= 30_000 && line <= 32_000, `line cut at ${line}`);
  // One dig's time and the margin (43.7 s) of waits in all, the clock's 30 s after it.
  assert.ok(fix !== null && fix >= 72_000 && fix <= 78_000, `fix cut at ${fix}`);
  t.diagnostic(`line cut at ${line} ms, fix at ${fix} ms`);
});

test("22c2 the watch: a block that breaks for the client and is back each time (a dig that never breaks) is still cut", (t) => {
  const run = (on: boolean, ms: number): number | null => {
    const bot = fakeBot();
    let end: ((broke: boolean) => void) | null = null;
    let next = 500;
    return withKnob(on, () =>
      program(bot, (t, clock) => {
        if (t === next) {
          end = digger(bot, clock).dig(FRAME_BLOCK, ms);
          next = t + ms + 500;
        }
        if (t === next - 500 && end) end(true);
      }, 200)
    ).cutAt;
  };
  const line = run(false, OBSIDIAN_IRON_MS);
  assert.ok(line !== null && line >= 30_000 && line <= 31_000, `line cut at ${line}`);
  const fix = run(true, OBSIDIAN_IRON_MS);
  assert.ok(fix !== null && fix >= 72_000 && fix <= 78_000, `fix cut at ${fix} (the second dig has the margin, then 30 s)`);
  // Shorter long digs (obsidian with a diamond pickaxe, 9.4 s): the second break within 30 s is work redone (12k), still cut.
  const diamond = run(true, 9_400);
  assert.ok(diamond !== null && diamond <= 50_000, `diamond: cut at ${diamond}`);
  t.diagnostic(`line cut at ${line} ms, fix at ${fix} ms, 9.4 s digs at ${diamond} ms`);
});

test("22c2 the watch: a dig of seconds under way when the window runs out is cut as before", () => {
  for (const on of [false, true]) {
    const bot = fakeBot();
    const r = withKnob(on, () =>
      program(bot, (ms, clock) => {
        if (ms === 28_000) digger(bot, clock).dig(new Vec3(51, 37, -91), 3000);
      }, 40)
    );
    assert.ok(r.cutAt !== null && r.cutAt >= 30_000 && r.cutAt <= 31_000, `knob ${on}: cut at ${r.cutAt}`);
  }
});
