// Round dig1 (docs/phases/dig1.md): a dig's watch (digWatch.ts): the progress by the tick under each tick's conditions, the end held
// for the server's own check, and the watch on a fake bot: mineflayer's timer held off, the end written after the tick, the look
// turned back onto the block, the dig given up when no point of it is seen.
// Round head2 (docs/phases/head2.md; tobycm5 run 10): a dig begun with the physics off (a body held on a boat's top: no tick at
// all) is begun and counted by the clock; on the line (the knob off) its end never goes out.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { digTick, digWatchKnobs, digWatchReport, lostWords, stillBegun, watchDig, type DigCount, type DigWatchHooks } from "./digWatch";

function ticksTo(msOf: (tick: number) => number, limit = 10_000): number {
  let count: DigCount = { progress: 0, ticks: 0 };
  for (let i = 1; i <= limit; i++) {
    const r = digTick(count, msOf(i));
    count = r.count;
    if (r.end) return i;
  }
  return -1;
}

test("dig1: under the same conditions the end goes out on the tick mineflayer's time names", () => {
  for (const ms of [100, 150, 750, 1150, 3750, 28_750]) assert.equal(ticksTo(() => ms), ms / 50, `${ms} ms`);
});

test("dig1: a dig that goes on in water (five times slower) ends later, by the ticks of each condition", () => {
  // 10 ticks dry of 20 (half the block), then in water at 100 ticks the block: the progress is there after 50 more (tick 60), but
  // the server's share then is 0.01 x 61 = 0.61, under 0.7: held to tick 70, where the server breaks it at the end.
  assert.equal(ticksTo((t) => (t <= 10 ? 1000 : 5000)), 70);
  // Begun in water, out of it after 20 of 100 ticks (a fifth): the rest at 20 a block, 16 more.
  assert.equal(ticksTo((t) => (t <= 20 ? 5000 : 1000)), 36);
});

test("dig1: an end the server would leave to its delayed destroy is held until its check passes", () => {
  // 19 ticks dry (0.95), then off the ground and in water (25 times slower): the progress reaches 1 at tick 24, but the server's
  // share then is 0.002 a tick: 0.7 needs 350 ticks of it; held until then.
  const slow = 25_000;
  const end = ticksTo((t) => (t <= 19 ? 1000 : slow));
  assert.equal(end, 350);
  // Back on dry ground after the progress is there: the end goes out on the first tick the share passes (20 ticks: 0.05 x 20 = 1).
  assert.equal(ticksTo((t) => (t <= 19 ? 1000 : t <= 30 ? slow : 1000)), 31);
});

test("dig1: a block broken at once counts as one tick; one never broken never ends", () => {
  assert.equal(ticksTo(() => 0), 1);
  assert.equal(ticksTo(() => Infinity, 500), -1);
});

test("dig1: the words of a dig given up", () => {
  assert.equal(
    lostWords("coal_ore", "(-85, 59, -189)", 2140, "it is 4.7 from the eyes, beyond the 4.5 a player reaches"),
    "cannot dig coal_ore at (-85, 59, -189): given up 2.1 s into the dig, it left the crosshair: it is 4.7 from the eyes, beyond the 4.5 a player reaches"
  );
});

// ---- the watch on a fake bot ---------------------------------------------------------------------------------------------------

interface FakeBot extends EventEmitter {
  entity: { position: Vec3; yaw: number; pitch: number; onGround: boolean };
  targetDigBlock: unknown;
  targetDigFace: number | null;
  digTime: (block: unknown) => number;
  stopDigging: () => void;
  look: (yaw: number, pitch: number, force: boolean) => Promise<void>;
  getControlState: (c: string) => boolean;
  _client: { write: (name: string, params: Record<string, unknown>) => void };
  _updateBlockState: (p: Vec3, id: number) => void;
  written: Array<{ name: string; params: Record<string, unknown> }>;
  looks: Array<{ yaw: number; pitch: number }>;
  readsOfDigTime: number;
}

const block = { name: "stone", position: new Vec3(2, 64, 0) };

function fakeBot(ms: number): { bot: FakeBot; dig: () => Promise<void>; timerMs: () => number | null } {
  const bot = new EventEmitter() as FakeBot;
  bot.entity = { position: new Vec3(0.5, 64, 0.5), yaw: 0, pitch: 0, onGround: true };
  bot.targetDigBlock = null;
  bot.targetDigFace = 4;
  bot.written = [];
  bot.looks = [];
  bot.readsOfDigTime = 0;
  bot.digTime = () => {
    bot.readsOfDigTime += 1;
    return ms;
  };
  bot.getControlState = () => false;
  bot.look = async (yaw, pitch) => {
    bot.entity.yaw = yaw;
    bot.entity.pitch = pitch;
    bot.looks.push({ yaw, pitch });
  };
  bot._client = { write: (name, params) => void bot.written.push({ name, params }) };
  let timer: number | null = null;
  let settle: { ok: () => void; no: (e: Error) => void } | null = null;
  bot._updateBlockState = () => {
    bot.targetDigBlock = null;
    settle?.ok();
  };
  bot.stopDigging = () => {
    bot.written.push({ name: "block_dig", params: { status: 1 } });
    bot.targetDigBlock = null;
    settle?.no(new Error("Digging aborted"));
  };
  // mineflayer's dig as it goes: the time read first, then (after its look) the start and the timer.
  const dig = (): Promise<void> => {
    timer = bot.digTime(block);
    return new Promise<void>((ok, no) => {
      settle = { ok, no };
      queueMicrotask(() => {
        bot.written.push({ name: "block_dig", params: { status: 0 } });
        bot.targetDigBlock = block;
      });
    });
  };
  return { bot, dig, timerMs: () => timer };
}

function hooks(seen: { see: boolean; meet: boolean }): DigWatchHooks {
  return {
    sight: () => (seen.see ? { point: new Vec3(2, 64.5, 0.5) } : { why: "it is 4.7 from the eyes, beyond the 4.5 a player reaches" }),
    meets: () => seen.meet,
    where: "(2, 64, 0)",
    lost: (words) => new Error(words)
  };
}

async function ticks(bot: FakeBot, n: number): Promise<void> {
  for (let i = 0; i < n; i++) {
    bot.emit("physicsTick");
    await new Promise((r) => setImmediate(r));
  }
}

test("dig1: mineflayer's timer is held off, and the end goes out on the tick the progress is there, after the tick", async () => {
  assert.equal(digWatchKnobs.on, true);
  const { bot, dig, timerMs } = fakeBot(250);
  const seen = { see: true, meet: true };
  const done = watchDig(bot as never, block as never, dig, hooks(seen));
  assert.ok((timerMs() ?? 0) > 1e9, "mineflayer's one read of the time is the hold");
  await new Promise((r) => setImmediate(r));
  await ticks(bot, 4);
  assert.equal(bot.written.filter((w) => w.params.status === 2).length, 0, "no end before the fifth tick");
  await ticks(bot, 1);
  await done;
  const ends = bot.written.filter((w) => w.params.status === 2);
  assert.equal(ends.length, 1);
  assert.deepEqual(ends[0].params.location, block.position);
  assert.equal(ends[0].params.face, 4);
});

test("dig1: a look that does not meet the block is turned back onto it; no point seen gives the dig up with the words", async () => {
  const { bot, dig } = fakeBot(1000);
  const seen = { see: true, meet: false };
  const before = digWatchReport(bot as never).turns;
  const done = watchDig(bot as never, block as never, dig, { ...hooks(seen), meets: (_eyes, look) => seen.meet || bot.looks.some((l) => l.yaw === look.yaw && l.pitch === look.pitch) });
  const outcome = done.then(
    () => null,
    (error: unknown) => error
  );
  await new Promise((r) => setImmediate(r));
  await ticks(bot, 3);
  assert.ok(digWatchReport(bot as never).turns > before, "turned");
  assert.ok(bot.looks.length >= 1);
  seen.see = false;
  bot.looks.length = 0;
  bot.entity.yaw = 1;
  await ticks(bot, 1);
  const error = await outcome;
  assert.match(String(error), /given up .* s into the dig, it left the crosshair: it is 4\.7 from the eyes/);
  assert.equal(bot.written.filter((w) => w.params.status === 1).length, 1, "aborted");
  assert.equal(bot.written.filter((w) => w.params.status === 2).length, 0, "no end");
});

test("dig1: a block broken at once is mineflayer's as before (no watch)", async () => {
  const { bot, dig, timerMs } = fakeBot(0);
  const digs = digWatchReport(bot as never).digs;
  const done = watchDig(bot as never, block as never, dig, hooks({ see: true, meet: true }));
  assert.equal(timerMs(), 0);
  assert.equal(digWatchReport(bot as never).digs, digs);
  await new Promise((r) => setImmediate(r));
  bot._updateBlockState(block.position, 0);
  await done;
});

test("dig1b: a tick run back to back with the one that decided the end keeps the look until the end is written", async () => {
  for (const endKeep of [false, true]) {
    const was = digWatchKnobs.endKeep;
    digWatchKnobs.endKeep = endKeep;
    try {
      const { bot, dig } = fakeBot(250);
      const done = watchDig(bot as never, block as never, dig, hooks({ see: true, meet: true }));
      await new Promise((r) => setImmediate(r));
      await ticks(bot, 4);
      // mineflayer's physics owed two ticks: the fifth (the end decided) and the sixth run in one go, the sixth's look gone off.
      bot.emit("physicsTick");
      const looks = bot.looks.length;
      bot.entity.yaw = 2;
      bot.emit("physicsTick");
      const keptInSixth = bot.looks.length > looks;
      await new Promise((r) => setImmediate(r));
      await done;
      assert.equal(bot.written.filter((w) => w.params.status === 2).length, 1, "one end");
      assert.equal(keptInSixth, endKeep, endKeep ? "the sixth tick kept the look" : "the line: the sixth tick's look left as it was");
    } finally {
      digWatchKnobs.endKeep = was;
    }
  }
});

// ---- head2: a dig that no physics tick begins ----------------------------------------------------------------------------------

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

test("head2: a dig whose start is out and that no tick begins is begun by the clock once the physics has stood 300 ms", () => {
  // Not while its start is not out (still turning to it), whatever was seen before.
  assert.deepEqual(stillBegun(true, false, 0, 1000), { seen: 0, begin: false });
  assert.deepEqual(stillBegun(true, false, 900, 1000), { seen: 0, begin: false });
  // The clock's first sight of it is only noted; a tick that comes within 300 ms begins it as before.
  assert.deepEqual(stillBegun(true, true, 0, 1000), { seen: 1000, begin: false });
  assert.deepEqual(stillBegun(true, true, 1000, 1299), { seen: 1000, begin: false });
  assert.deepEqual(stillBegun(true, true, 1000, 1300), { seen: 1000, begin: true });
  // The line: never.
  assert.deepEqual(stillBegun(false, true, 1000, 99_000), { seen: 0, begin: false });
});

test("head2: with no physics tick at all the dig ends by the clock (tobycm5 run 10's free_head on the boat's top); on the line never", async () => {
  for (const stillStart of [false, true]) {
    const was = digWatchKnobs.stillStart;
    digWatchKnobs.stillStart = stillStart;
    try {
      const { bot, dig } = fakeBot(250);
      const before = digWatchReport(bot as never).still;
      const done = watchDig(bot as never, block as never, dig, hooks({ see: true, meet: true }));
      let settled = false;
      const outcome = done.then(
        () => {
          settled = true;
          return null;
        },
        (error: unknown) => {
          settled = true;
          return error;
        }
      );
      // No tick: the clock alone (its first sight of the start, 300 ms of no tick, then the block's 250 ms).
      await wait(1100);
      const ends = bot.written.filter((w) => w.params.status === 2);
      if (stillStart) {
        assert.equal(settled, true, "ended with no tick");
        assert.equal(await outcome, null);
        assert.equal(ends.length, 1, "one end written");
        assert.deepEqual(ends[0].params.location, block.position);
        assert.equal(digWatchReport(bot as never).still, before + 1);
      } else {
        // The line: the start out, mineflayer's timer held off, no end: the dig hangs until someone stops it (the reflex's limit).
        assert.equal(settled, false, "the line: still digging");
        assert.equal(ends.length, 0);
        assert.equal(digWatchReport(bot as never).still, before);
        bot.stopDigging();
        assert.match(String(await outcome), /Digging aborted/);
      }
    } finally {
      digWatchKnobs.stillStart = was;
    }
  }
});

test("head2: a dig the clock began keeps its look by the tick's rule: no point of the block seen gives it up with the words", async () => {
  const { bot, dig } = fakeBot(5000);
  const done = watchDig(bot as never, block as never, dig, hooks({ see: false, meet: false }));
  const error = await done.then(
    () => null,
    (e: unknown) => e
  );
  assert.match(String(error), /cannot dig stone at \(2, 64, 0\): given up .* s into the dig, it left the crosshair: it is 4\.7 from the eyes/);
  assert.equal(bot.written.filter((w) => w.params.status === 1).length, 1, "aborted");
  assert.equal(bot.written.filter((w) => w.params.status === 2).length, 0, "no end");
});

test("head2: a dig that ticks begin is the ticks' as before (the clock begins none)", async () => {
  const { bot, dig } = fakeBot(250);
  const before = digWatchReport(bot as never).still;
  const done = watchDig(bot as never, block as never, dig, hooks({ see: true, meet: true }));
  await new Promise((r) => setImmediate(r));
  // A clock run between the start and the first tick only notes it.
  await wait(150);
  await ticks(bot, 4);
  assert.equal(bot.written.filter((w) => w.params.status === 2).length, 0, "no end before the fifth tick");
  await ticks(bot, 1);
  await done;
  assert.equal(bot.written.filter((w) => w.params.status === 2).length, 1);
  assert.equal(digWatchReport(bot as never).still, before);
});
