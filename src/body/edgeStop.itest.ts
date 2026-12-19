// The plugin's stop at a block's edge (5q, item 2). The pathfinder's fullStop (before a dig, before a
// placement, at a node, at the walk's end) sets the bot on the middle of the cell its position floors
// to when it is more than 0.2 off it. Over a block's edge the bot's position floors to the cell beside
// (no floor there): the stop put it wholly over the gap. 5o's k6 B fell 14 blocks so (sneaking back to
// bridge), and the coordinator's r1 run on 5p's tree died so (sprinting west at (-2640.1, 50, -1510.1)
// over the block at (-2640, 49, -1510), set on the middle of (-2641, -1511), 18.8 into the lava sea).
// Here: the bot over a gap's edge, the stop done in the plugin's own place among the tick's listeners
// (the plugin's listener wrapped, as its fullStop does it: keys off, the sideways speed 0, the middle),
// and nav's guard (keepTheRecentringOnTheFloor) is what is measured: the bot onto the block it stood on,
// not into the gap. The gap is 3 deep, floored: the test needs no fall to tell.
// 5t: the stop again and again in the air beside the block the bot left, its feet below that block's
// top (n4 run C, kicked for flying: the guard put the box into the block tick after tick, the server
// set it back each time), and a walk timed out in the middle of its jump over a gap, the stops after it.
// Needs a running server (npm run server:up); servers in the pool by MC_SERVER.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { ControlState } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import { runGoal } from "./nav";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

let arena: Arena;

before(async () => {
  arena = await openArena("EdgeStopBot");
});

after(async () => {
  await arena?.close();
});

type Listener = (...a: unknown[]) => void;

/**
 * The plugin's tick listener wrapped so that, once asked, its fullStop follows it in the same tick;
 * or in every tick while `again` holds, a key pressed after each (5t: the plugin's re-planned walk
 * presses forward, its placement's start stops it, tick after tick, in the air).
 */
function stopInThePluginsPlace(bot: Arena["bot"]): { stopNow: () => void; stopEachTickWhile: (again: () => boolean, press?: ControlState) => void; restore: () => void } {
  const all = bot.listeners("physicsTick") as Listener[];
  const plugin = all.find((f) => f.name === "monitorMovement");
  assert.ok(plugin, "the pathfinder's physicsTick listener (monitorMovement)");
  let pending = false;
  let each: { again: () => boolean; press?: ControlState } | null = null;
  const wrapped: Listener = (...a) => {
    plugin!(...a);
    const again = each !== null && each.again();
    // Once the stops are over, the key let go (the walk is over too).
    if (each?.press && !again && bot.controlState[each.press]) bot.setControlState(each.press, false);
    if (!pending && !again) return;
    pending = false;
    bot.clearControlStates();
    bot.entity.velocity.x = 0;
    bot.entity.velocity.z = 0;
    const cx = Math.floor(bot.entity.position.x) + 0.5;
    const cz = Math.floor(bot.entity.position.z) + 0.5;
    if (Math.abs(bot.entity.position.x - cx) > 0.2) bot.entity.position.x = cx;
    if (Math.abs(bot.entity.position.z - cz) > 0.2) bot.entity.position.z = cz;
    if (again && each?.press) bot.setControlState(each.press, true);
  };
  const swap = (from: Listener, to: Listener): void => {
    const list = bot.listeners("physicsTick") as Listener[];
    bot.removeAllListeners("physicsTick");
    for (const f of list) bot.on("physicsTick", f === from ? to : f);
  };
  swap(plugin!, wrapped);
  return {
    stopNow: () => (pending = true),
    stopEachTickWhile: (again, press) => (each = { again, press }),
    restore: () => {
      each = null;
      swap(wrapped, plugin!);
    }
  };
}

for (const [name, dx, dz] of [
  ["east", 1, 0],
  ["west", -1, 0],
  ["south-west, as the r1 run's", -1, 1]
] as const) {
  test(`the plugin's stop over a block's edge (${name}): the bot onto the block it stood on, not into the gap`, async () => {
    await arena.reset();
    const o = arena.origin;
    const bot = arena.bot;
    // The gap: the floor gone beside the bot's block in that direction (and round it), 3 deep, floored.
    const gx = o.x + dx;
    const gz = o.z + dz;
    await arena.cmd(`fill ${gx - 1} ${o.y - 1} ${gz - 1} ${gx + 1} ${o.y - 1} ${gz + 1} minecraft:air`);
    await arena.cmd(`setblock ${o.x} ${o.y - 1} ${o.z} minecraft:stone`);
    await arena.cmd(`fill ${gx - 1} ${o.y - 4} ${gz - 1} ${gx + 1} ${o.y - 4} ${gz + 1} minecraft:stone`);
    // Over the edge: 0.6 past the block's middle toward the gap (its position floors to the gap's cell).
    const at = { x: o.x + 0.5 + 0.6 * dx, y: o.y, z: o.z + 0.5 + 0.6 * dz };
    await arena.cmd(`tp {bot} ${at.x} ${at.y} ${at.z}`);
    await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - at.x) < 0.05 && Math.abs(bot.entity.position.z - at.z) < 0.05, "over the edge", 10000);
    await sleep(500);
    const floored = bot.entity.position.floored();
    assert.ok(floored.x !== o.x || floored.z !== o.z, `the position floors to the gap's cell: ${floored}`);
    const kept: string[] = [];
    const onKept = (...a: unknown[]): void => {
      kept.push(String(a[0]));
    };
    bot.on("recentre_kept" as never, onKept as never);
    const stop = stopInThePluginsPlace(bot);
    let lowest = bot.entity.position.y;
    const watch = (): void => {
      lowest = Math.min(lowest, bot.entity.position.y);
    };
    bot.on("physicsTick", watch);
    try {
      stop.stopNow();
      await sleep(1500);
    } finally {
      stop.restore();
      bot.removeListener("physicsTick", watch);
      bot.removeListener("recentre_kept" as never, onKept as never);
    }
    const p = bot.entity.position;
    console.log(`EDGE ${name}: kept ${kept.join("; ") || "none"}; now ${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}, lowest y ${lowest.toFixed(2)}`);
    assert.ok(lowest > o.y - 0.5, `fell: lowest y ${lowest.toFixed(2)} (from ${o.y})`);
    assert.equal(kept.length, 1, "the guard took the stop once");
    assert.ok(Math.floor(p.x) === o.x && Math.floor(p.z) === o.z, `on the block it stood on: ${p}`);
  });
}

test("the plugin's stop in the middle of a jump over a gap: no speed, over the block it left, down there, not into the gap", async () => {
  await arena.reset();
  const o = arena.origin;
  const bot = arena.bot;
  // A gap 2 wide east of the bot's block, 3 deep, floored; the far side at the same height.
  await arena.cmd(`fill ${o.x + 1} ${o.y - 1} ${o.z - 1} ${o.x + 2} ${o.y - 1} ${o.z + 1} minecraft:air`);
  await arena.cmd(`fill ${o.x + 1} ${o.y - 4} ${o.z - 1} ${o.x + 2} ${o.y - 4} ${o.z + 1} minecraft:stone`);
  await arena.cmd(`tp {bot} ${o.x + 0.5} ${o.y} ${o.z + 0.5} -90 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - o.x - 0.5) < 0.05, "at the gap", 10000);
  await sleep(500);
  const kept: string[] = [];
  const onKept = (...a: unknown[]): void => {
    kept.push(String(a[0]));
  };
  bot.on("recentre_kept" as never, onKept as never);
  const stop = stopInThePluginsPlace(bot);
  let lowest = bot.entity.position.y;
  let stopped = false;
  // A sprint jump east; the stop asked as the bot is over the gap's first cell.
  const tick = (): void => {
    lowest = Math.min(lowest, bot.entity.position.y);
    // Just past the block's edge (a sprint jump makes 0.3 to 0.4 a tick: at 1.3 the first tick past
    // it came at 2.06 on server 2, over half a block beyond the block, where the guard leaves the bot).
    if (!stopped && !bot.entity.onGround && bot.entity.position.x >= o.x + 1.0) {
      stopped = true;
      stop.stopNow();
    }
  };
  bot.on("physicsTick", tick);
  try {
    await bot.look(-Math.PI / 2, 0, true);
    bot.setControlState("sprint", true);
    bot.setControlState("forward", true);
    await sleep(150);
    bot.setControlState("jump", true);
    await sleep(250);
    bot.setControlState("jump", false);
    await sleep(1500);
  } finally {
    bot.clearControlStates();
    stop.restore();
    bot.removeListener("physicsTick", tick);
    bot.removeListener("recentre_kept" as never, onKept as never);
  }
  const p = bot.entity.position;
  console.log(`JUMP: stopped ${stopped}; kept ${kept.join("; ") || "none"}; now ${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}, lowest y ${lowest.toFixed(2)}`);
  assert.ok(stopped, "the stop came in the air over the gap");
  assert.ok(kept.some((k) => k.startsWith("in the air")), "the guard took the stop");
  assert.ok(lowest > o.y - 0.5, `not into the gap: lowest y ${lowest.toFixed(2)}, at ${p}`);
});

/**
 * A gap east of the bot's block 2 wide across the whole box (no way round it), 3 deep: through the
 * box's barrier floor, floored under it (a fall of 3, no damage).
 */
async function gapAcrossTheBox(o: { x: number; y: number; z: number }): Promise<void> {
  await arena.cmd(`fill ${o.x + 1} ${o.y - 2} ${o.z - 12} ${o.x + 2} ${o.y - 1} ${o.z + 12} minecraft:air`);
  await arena.cmd(`fill ${o.x + 1} ${o.y - 4} ${o.z - 12} ${o.x + 2} ${o.y - 4} ${o.z + 12} minecraft:stone`);
}

/** Where a fall ended: on the block it left (the floor's top at o.y) or in the gap (at o.y - 3), else null. */
function landedOn(o: { x: number; y: number; z: number }, p: { x: number; y: number; z: number }): "its block" | "the gap" | null {
  if (Math.floor(p.x) === o.x && Math.abs(p.y - o.y) < 0.01) return "its block";
  if ((Math.floor(p.x) === o.x + 1 || Math.floor(p.x) === o.x + 2) && Math.abs(p.y - (o.y - 3)) < 0.01) return "the gap";
  return null;
}

/** A bot's fall watched tick by tick from `armed()` on: the tick it came down, where, its kick. */
function watchTheFall(bot: Arena["bot"], armed: () => boolean): { ticks: () => number; armedAt: () => number; landedAt: () => number; landing: () => { x: number; y: number; z: number } | null; kicked: () => string; stop: () => void } {
  let ticks = 0;
  let armedAt = -1;
  let landedAt = -1;
  let landing: { x: number; y: number; z: number } | null = null;
  let kicked = "";
  const tick = (): void => {
    ticks++;
    if (armedAt < 0 && armed()) armedAt = ticks;
    if (armedAt >= 0 && landedAt < 0 && bot.entity.onGround) {
      landedAt = ticks;
      const p = bot.entity.position;
      landing = { x: p.x, y: p.y, z: p.z };
    }
  };
  const onKick = (reason: unknown): void => {
    kicked = JSON.stringify(reason);
  };
  bot.on("physicsTick", tick);
  bot.on("kicked", onKick);
  return {
    ticks: () => ticks,
    armedAt: () => armedAt,
    landedAt: () => landedAt,
    landing: () => landing,
    kicked: () => kicked,
    stop: () => {
      bot.removeListener("physicsTick", tick);
      bot.removeListener("kicked", onKick);
    }
  };
}

test("the plugin's stop again and again in the air beside the block it left, the feet below its top (5t, n4 C's kick): set back once at most, down within a second, not kicked", async () => {
  await arena.reset();
  const o = arena.origin;
  const bot = arena.bot;
  await gapAcrossTheBox(o);
  await arena.cmd(`tp {bot} ${o.x + 0.5} ${o.y} ${o.z + 0.5} -90 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - o.x - 0.5) < 0.05, "on its block", 10000);
  await bot.look(-Math.PI / 2, 0, true);
  await sleep(500);
  // Where n4 C's bot hung: beside the block's side in the air, the feet a quarter below its top, its
  // box 0.48 past the block, the plugin's middle 0.28 back toward it.
  const hang = { x: o.x + 1.78, y: o.y - 0.25, z: o.z + 0.5 };
  const kept: string[] = [];
  const onKept = (...a: unknown[]): void => {
    kept.push(String(a[0]));
  };
  bot.on("recentre_kept" as never, onKept as never);
  const fall = watchTheFall(bot, () => !bot.entity.onGround && Math.abs(bot.entity.position.x - hang.x) < 0.05 && bot.entity.position.y < o.y);
  const stop = stopInThePluginsPlace(bot);
  const started = Date.now();
  // The walk's key pressed as the bot is there in the air (some speed for the stop's tick), then the
  // stop every tick while it is in the air, the key again after each, for at most 6 s.
  const press = (): void => {
    if (fall.armedAt() >= 0 && fall.landedAt() < 0 && !bot.controlState.forward) bot.setControlState("forward", true);
  };
  bot.on("physicsTick", press);
  stop.stopEachTickWhile(() => fall.armedAt() >= 0 && fall.ticks() > fall.armedAt() && fall.landedAt() < 0 && Date.now() - started < 6000, "forward");
  try {
    await arena.cmd(`tp {bot} ${hang.x} ${hang.y} ${hang.z} -90 0`);
    await eventually(() => fall.landedAt() >= 0 || fall.kicked() !== "", "down or kicked", 8000).catch(() => undefined);
    // The server's kick for floating comes after 80 ticks: time for it.
    await sleep(1500);
  } finally {
    bot.removeListener("physicsTick", press);
    bot.clearControlStates();
    stop.restore();
    fall.stop();
    bot.removeListener("recentre_kept" as never, onKept as never);
  }
  const landing = fall.landing();
  const down = fall.landedAt() >= 0 ? fall.landedAt() - fall.armedAt() : -1;
  console.log(`HANG: armed at tick ${fall.armedAt()}, down after ${down} ticks at ${landing ? `${landing.x.toFixed(2)},${landing.y.toFixed(2)},${landing.z.toFixed(2)}` : "-"} (${landing ? landedOn(o, landing) : "-"}); kept ${kept.length}: ${kept.join("; ") || "none"}; kicked ${fall.kicked() || "no"}`);
  assert.equal(fall.kicked(), "", "not kicked");
  assert.ok(fall.armedAt() >= 0, "in the air beside the block, the feet below its top");
  assert.ok(down >= 0 && down <= 20, `down within a second: ${down} ticks`);
  assert.ok(landing && landedOn(o, landing), `on its block or in the gap: ${JSON.stringify(landing)}`);
  assert.ok(kept.length <= 2, `the guard at most twice in the fall: ${kept.join(" | ")}`);
});

test("a walk that times out in the middle of its jump over a gap, the plugin's stops in the air after it: down within a second, on its block or in the gap, not kicked", async (t) => {
  await arena.reset();
  const o = arena.origin;
  const bot = arena.bot;
  await gapAcrossTheBox(o);
  const start = async (): Promise<void> => {
    await arena.cmd(`tp {bot} ${o.x + 0.5} ${o.y} ${o.z + 0.5} -90 0`);
    await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - o.x - 0.5) < 0.05 && Math.abs(bot.entity.position.y - o.y) < 0.01, "on its block", 10000);
    await sleep(700);
  };
  // The walk itself (runGoal, goTo's walk on land), its timeout as given.
  const goal = new goals.GoalBlock(o.x + 5, o.y, o.z);
  // The walk's jump timed on a first walk across: its take-off and its landing, from the walk's start.
  await start();
  let t0 = Date.now();
  let takeOff = -1;
  let land = -1;
  const time = (): void => {
    if (takeOff < 0 && !bot.entity.onGround && bot.entity.position.x > o.x + 0.6) takeOff = Date.now() - t0;
    if (takeOff >= 0 && land < 0 && bot.entity.onGround) land = Date.now() - t0;
  };
  bot.on("physicsTick", time);
  try {
    await runGoal(arena.body.context(), goal, 20000, "the walk across");
  } finally {
    bot.removeListener("physicsTick", time);
  }
  console.log(`WALK TIMED: take-off ${takeOff} ms, landing ${land} ms, at ${bot.entity.position}`);
  assert.ok(takeOff > 0 && land > takeOff && bot.entity.position.x > o.x + 3, "the walk jumps the gap");
  // The timeout aimed at 0.4 of the flight after this walk's own take-off, each try from the last
  // one's (the plan's time varies; on the line's server once all five tries of a fixed step missed).
  // Then, if the timeout never came in the air, the walk's end staged: its own cancel (the timeout's,
  // stopNavigation) by its context's signal, at the tick it is over the gap. Neither: not reproduced
  // (a skip, not a failure of the guard).
  const flight = land - takeOff;
  let timeoutMs = Math.max(50, takeOff + Math.round(0.4 * flight));
  let done = false;
  const TIMED_TRIES = 6;
  for (let attempt = 1; attempt <= TIMED_TRIES + 2 && !done; attempt++) {
    const staged = attempt > TIMED_TRIES;
    await start();
    const kept: string[] = [];
    const onKept = (...a: unknown[]): void => {
      kept.push(String(a[0]));
    };
    bot.on("recentre_kept" as never, onKept as never);
    let timedOutInTheAir = false;
    let shortOfTheGap = false;
    // The cancel sets the plugin's goal to none (stopNavigation), at once: in the air over the gap,
    // the walk stopped there; the next walk's plugin stops it there, tick after tick.
    const onGoal = (...a: unknown[]): void => {
      if (a[0] !== null || timedOutInTheAir || Date.now() - t0 < 20) return;
      if (!bot.entity.onGround && bot.entity.position.x > o.x + 1) timedOutInTheAir = true;
      else shortOfTheGap = !bot.entity.onGround;
    };
    bot.on("goal_updated" as never, onGoal as never);
    const fall = watchTheFall(bot, () => timedOutInTheAir);
    const stop = stopInThePluginsPlace(bot);
    stop.stopEachTickWhile(() => timedOutInTheAir && fall.landedAt() < 0, "forward");
    const controller = new AbortController();
    let tookOff = -1;
    const look = (): void => {
      if (tookOff < 0 && !bot.entity.onGround && bot.entity.position.x > o.x + 0.6) tookOff = Date.now() - t0;
      if (staged && !controller.signal.aborted && !bot.entity.onGround && bot.entity.position.x > o.x + 1.3) controller.abort(new Error("the walk's end staged over the gap"));
    };
    bot.on("physicsTick", look);
    let said = "";
    t0 = Date.now();
    try {
      await runGoal(arena.body.context(controller.signal), goal, staged ? 20000 : timeoutMs, "the walk across").then(
        () => (said = "arrived"),
        (e: unknown) => (said = e instanceof Error ? e.message : String(e))
      );
      if (timedOutInTheAir) await eventually(() => fall.landedAt() >= 0 || fall.kicked() !== "", "down or kicked", 8000).catch(() => undefined);
      await sleep(1500);
    } finally {
      bot.clearControlStates();
      stop.restore();
      fall.stop();
      bot.removeListener("physicsTick", look);
      bot.removeListener("goal_updated" as never, onGoal as never);
      bot.removeListener("recentre_kept" as never, onKept as never);
    }
    const p = bot.entity.position;
    const landing = fall.landing();
    const down = fall.landedAt() >= 0 ? fall.landedAt() - fall.armedAt() : -1;
    console.log(`WALK ${attempt}${staged ? " (staged)" : ""}: timeout ${staged ? "-" : `${timeoutMs} ms`}, took off at ${tookOff} ms, ${said.slice(0, 90)}; in the air ${timedOutInTheAir}; down after ${down} ticks at ${landing ? `${landing.x.toFixed(2)},${landing.y.toFixed(2)}` : "-"} (${landing ? landedOn(o, landing) : "-"}); kept ${kept.length}: ${kept.join("; ") || "none"}; kicked ${fall.kicked() || "no"}; now ${p.x.toFixed(2)},${p.y.toFixed(2)}`);
    assert.equal(fall.kicked(), "", "not kicked");
    if (!timedOutInTheAir) {
      // Aimed again from this try's take-off; none (stopped before the jump): later; in the air
      // short of the gap: a little later.
      if (!staged) timeoutMs = Math.max(50, tookOff >= 0 && !shortOfTheGap ? tookOff + Math.round(0.4 * flight) : timeoutMs + (shortOfTheGap ? 60 : 150));
      continue;
    }
    done = true;
    assert.ok(down >= 0 && down <= 20, `down within a second: ${down} ticks`);
    assert.ok(landing && landedOn(o, landing), `on its block or in the gap: ${JSON.stringify(landing)}`);
    assert.ok(kept.length <= 2, `the guard at most twice in the fall: ${kept.join(" | ")}`);
  }
  if (!done) {
    console.log("WALK not reproduced: the walk's end never came in the air over the gap");
    t.skip("not reproduced: the walk's end never came in the air over the gap (the guard not tested)");
  }
});
