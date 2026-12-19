// Round 9m: z9g-s6's death (the low-health flight's rest waited for a hand a program held for good while a zombie hit the
// standing bot): the hand's wait that honours the abort and a time (context.ts Mutex.run), the rest's meal within a time
// (reflexes.ts eatWithin), and the watch that cuts any reaction holding the bot standing while a mob strikes it
// (hurtStanding.ts). The server test is flightHang9m.itest.ts.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import minecraftData from "minecraft-data";
import { Mutex, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { eat } from "./food";
import { DELIBERATE_REACTIONS, STAND_CHAIN_MS, STAND_HITS, STAND_MOVE, STAND_WINDOW_MS, StandWatch, hurtStanding, purposeEndedAt, standPurpose, standingOnPurpose, KNOCK_MS, KNOCK_SPAN, ownWay } from "./hurtStanding";
import { RECOVER_MEAL_MS, eatWithin } from "./reflexes";

const mcData = minecraftData("1.21.11");
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Positions every 100 ms from `from` to `to` (ms before now), along x by `dx` a sample. */
function samples(now: number, from: number, to: number, dx = 0): Array<{ t: number; x: number; y: number; z: number }> {
  const out = [];
  for (let t = now - from, i = 0; t <= now - to; t += 100, i++) out.push({ t, x: 10241.5 + i * dx, y: 63, z: 6096.6 });
  return out;
}

test("hurtStanding: z9g-s6's 125.20 to 125.23 (standing, hit twice in 2 s by the zombie) is cut; a moving flight, one hit, a young reaction are not", () => {
  assert.equal(STAND_WINDOW_MS, 2000);
  assert.equal(STAND_MOVE, 0.5);
  assert.equal(STAND_HITS, 2);
  const now = 1_000_000;
  const since = now - 11_000; // the flight began 11 s before (125.01 to 125.20)
  const still = samples(now, 3000, 0);
  // The run: at (10241.5, 63, 6096.6) through every hit, 1.1 s apart.
  assert.match(hurtStanding({ now, since, samples: still, hits: [now - 1100, now], deliberateAt: 0 }) ?? "", /^stood 0\.0 in 2 s, hit 2 times by a mob$/);
  // One hit only: no cut (an arrow, a single blow as it turns).
  assert.equal(hurtStanding({ now, since, samples: still, hits: [now], deliberateAt: 0 }), null);
  // Hits older than the window: no cut.
  assert.equal(hurtStanding({ now, since, samples: still, hits: [now - 2600, now - 2100], deliberateAt: 0 }), null);
  // A flight that moves (a block every 400 ms, 5 in the window) while it is hit: no cut.
  assert.equal(hurtStanding({ now, since, samples: samples(now, 3000, 0, 0.25), hits: [now - 1100, now], deliberateAt: 0 }), null);
  // Moved just under 0.5 in the window: cut; just over: not.
  assert.ok(hurtStanding({ now, since, samples: samples(now, 2000, 0, 0.02), hits: [now - 1000, now], deliberateAt: 0 }));
  assert.equal(hurtStanding({ now, since, samples: samples(now, 2000, 0, 0.03), hits: [now - 1000, now], deliberateAt: 0 }), null);
  // A reaction younger than the window: no cut yet (the hits before it began are not its).
  assert.equal(hurtStanding({ now, since: now - 1500, samples: still, hits: [now - 1100, now], deliberateAt: 0 }), null);
  assert.equal(hurtStanding({ now, since: now - 2000, samples: still, hits: [now - 2100, now], deliberateAt: 0 }), null, "a hit before the reaction began does not count");
});

test("hurtStanding: never during a deliberate stand (a raised shield, a meal, the walls, a hole, a pillar, the fight at hand) nor for the window after one", () => {
  const now = 2_000_000;
  const since = now - 10_000;
  const still = samples(now, 3000, 0);
  const hits = [now - 1500, now - 400, now];
  assert.equal(hurtStanding({ now, since, samples: still, hits, deliberateAt: now - 100 }), null, "the shield up a moment ago");
  assert.equal(hurtStanding({ now, since, samples: still, hits, deliberateAt: now - 1900 }), null, "within the window");
  assert.ok(hurtStanding({ now, since, samples: still, hits, deliberateAt: now - 2100 }), "a stand that ended over 2 s ago");
});

test("DELIBERATE_REACTIONS: the fights, the walls, the holes, the climb, the creeper's shield and the life-saving ones; not the flights nor the chores", () => {
  for (const name of ["defend", "answer_hit", "fight_close", "fight_witch", "fight_shooters", "guard", "break_off", "dig_in", "go_below", "climb_away", "creeper_blast", "sleep", "escape_lava", "surface", "out_of_fire", "off_magma"]) {
    assert.ok(DELIBERATE_REACTIONS.has(name), name);
  }
  for (const name of ["flee", "flee_group", "flee_drowned", "swim_away", "leave_outpost", "take_cover", "junk_out", "cook", "room", "gather", "clean_up", "chickens", "arm_up", "early_gear"]) {
    assert.ok(!DELIBERATE_REACTIONS.has(name), name);
  }
});

/** A bot that stands where it is, for the watch. */
function standingBot(): Bot & { moveTo(x: number): void } {
  const bot = new EventEmitter() as unknown as Bot & { moveTo(x: number): void };
  const position = { x: 10241.5, y: 63, z: 6096.6 };
  (bot as unknown as { entity: unknown }).entity = { position };
  bot.moveTo = (x: number) => {
    position.x = x;
  };
  return bot;
}

test("StandWatch: a flight standing, two hits 1.1 s apart after 2 s: cut once, its words to onCut and the promise; a fight's reaction never; a deliberate stand holds it off", async () => {
  const bot = standingBot();
  const cuts: string[] = [];
  const events: unknown[] = [];
  bot.on("hurt_standing" as never, ((e: unknown) => events.push(e)) as never);
  const watch = new StandWatch(bot, "flee", () => null, (why) => cuts.push(why)).start();
  const fight = new StandWatch(bot, "fight_close", () => null, (why) => cuts.push(`fight: ${why}`)).start();
  let purpose = false;
  const walls = new StandWatch(bot, "flee_group", () => (purpose ? "the walls" : null), (why) => cuts.push(`walls: ${why}`)).start();
  try {
    await sleep(2000);
    purpose = true;
    for (const w of [watch, fight, walls]) w.hit();
    await sleep(1100);
    for (const w of [watch, fight, walls]) w.hit();
    const why = await Promise.race([watch.cut, sleep(500).then(() => "none")]);
    assert.match(why, /^stood 0\.0 in 2 s, hit 2 times by a mob$/);
    assert.deepEqual(cuts, [why], "the flight cut once; not the fight, not the walls");
    assert.equal(watch.firedWith, why);
    assert.deepEqual(events, [{ name: "flee", why }]);
  } finally {
    watch.stop();
    fight.stop();
    walls.stop();
  }
});

test("StandWatch carry: flights that end at once again and again stand as one (the line's \"fence\": a flight a second, 0.2 s each)", async () => {
  assert.equal(STAND_CHAIN_MS, 1500);
  const bot = standingBot();
  const cuts: string[] = [];
  // The first flight: 0.3 s, one hit after it (between the reactions).
  const first = new StandWatch(bot, "flee", () => null, (why) => cuts.push(`first: ${why}`)).start();
  await sleep(300);
  first.hit();
  first.stop();
  const carry = first.carry();
  await sleep(700);
  // The next, carrying the first's window; a second hit 1.1 s after the first, at 2.1 s of the chain.
  const second = new StandWatch(bot, "flee", () => null, (why) => cuts.push(`second: ${why}`), carry).start();
  try {
    assert.equal(second.since, first.since, "the chain's start");
    await sleep(1100);
    second.hit();
    const why = await Promise.race([second.cut, sleep(500).then(() => "none")]);
    assert.match(why, /^stood 0\.0 in 2 s, hit 2 times by a mob$/);
    assert.deepEqual(cuts, [`second: ${why}`]);
  } finally {
    second.stop();
  }
  // Without the carry the second alone is too young: no cut.
  const alone = new StandWatch(bot, "flee", () => null, (why) => cuts.push(`alone: ${why}`)).start();
  try {
    await sleep(300);
    alone.hit();
    await sleep(300);
    alone.hit();
    await sleep(200);
    assert.equal(alone.firedWith, null);
  } finally {
    alone.stop();
  }
});

test("StandWatch: a flight that moves while it is hit is not cut", async () => {
  const bot = standingBot();
  const cuts: string[] = [];
  const watch = new StandWatch(bot, "flee", () => null, (why) => cuts.push(why)).start();
  let x = 10241.5;
  const walk = setInterval(() => bot.moveTo((x += 0.3)), 100);
  try {
    await sleep(2100);
    watch.hit();
    await sleep(600);
    watch.hit();
    await sleep(300);
    assert.deepEqual(cuts, []);
  } finally {
    clearInterval(walk);
    watch.stop();
  }
});

test("standingOnPurpose: marks the stand while it runs (nested too), and when it ended", async () => {
  const bot = standingBot();
  assert.equal(standPurpose(bot), null);
  assert.equal(purposeEndedAt(bot), 0);
  await standingOnPurpose(bot, "the walls", async () => {
    assert.equal(standPurpose(bot), "the walls");
    await standingOnPurpose(bot, "the fight at hand", async () => assert.equal(standPurpose(bot), "the fight at hand"));
    assert.equal(standPurpose(bot), "the walls");
  });
  assert.equal(standPurpose(bot), null);
  assert.ok(Date.now() - purposeEndedAt(bot) < 100);
  await assert.rejects(standingOnPurpose(bot, "a pillar", async () => Promise.reject(new Error("no blocks"))), /no blocks/);
  assert.equal(standPurpose(bot), null, "let go after a throw too");
});

test("Mutex.run: the wait for the turn ends on the abort or after its ms; the queue's order is kept for those after", async () => {
  const hand = new Mutex();
  let free!: () => void;
  const holder = hand.run(() => new Promise<void>((resolve) => (free = resolve)));
  await sleep(10);
  assert.equal(hand.locked, true);
  const order: string[] = [];
  // The flight's meal (z9g-s6) waiting with the flight's signal; aborted while it waits.
  const flight = new AbortController();
  const meal = hand.run(async () => void order.push("meal"), { signal: flight.signal, what: "eating cooked_beef" });
  // One that waits with a time.
  const timed = hand.run(async () => void order.push("timed"), { ms: 150, what: "placing a block" });
  // One after them both that waits as the line waits.
  const after = hand.run(async () => void order.push("after"));
  flight.abort("hurt standing");
  await assert.rejects(meal, (e: unknown) => e instanceof ActionError && e.code === "aborted" && /eating cooked_beef: stopped: hurt standing while waiting for the hand/.test(e.message));
  await assert.rejects(timed, (e: unknown) => e instanceof ActionError && e.code === "timeout" && /placing a block: the hand was busy for 0\.2 s/.test(e.message));
  await sleep(50);
  assert.deepEqual(order, [], "the one after still waits for the holder");
  assert.equal(hand.locked, true);
  free();
  await holder;
  await after;
  assert.deepEqual(order, ["after"], "the one after runs once the holder lets go, the two that gave up never");
  assert.equal(hand.locked, false);
  // Already aborted: no wait at all.
  const gone = new AbortController();
  gone.abort("gone");
  await assert.rejects(hand.run(async () => 1, { signal: gone.signal }), /stopped: gone while waiting for the hand/);
  // A free hand with a wait given: runs as ever.
  assert.equal(await hand.run(async () => 7, { signal: new AbortController().signal, ms: 50 }), 7);
});

/** A bot at food 17 with cooked beef (eat's reads only). */
function hungryBot(): Bot {
  return { food: 17, health: 10, inventory: { slots: [...new Array(9).fill(null), { name: "cooked_beef", count: 9, type: mcData.itemsByName.cooked_beef.id }], items: () => [] }, registry: mcData, usingHeldItem: false } as unknown as Bot;
}

test("eat: its wait for a held hand ends with its abort (z9g-s6: the rest's meal waited 14 s); eatWithin gives up after its ms", async () => {
  const bot = hungryBot();
  const hand = new Mutex();
  let free!: () => void;
  void hand.run(() => new Promise<void>((resolve) => (free = resolve)));
  try {
    const controller = new AbortController();
    const ctx: ActionContext = { bot, signal: controller.signal, hand, activity: { fighting: false } };
    const meal = eat(ctx);
    setTimeout(() => controller.abort("the flight's time"), 50);
    const t0 = Date.now();
    await assert.rejects(meal, (e: unknown) => e instanceof ActionError && e.code === "aborted" && /eating cooked_beef: stopped: the flight's time while waiting for the hand/.test(e.message));
    assert.ok(Date.now() - t0 < 500, "at once");
    // The rest's meal (recover) with its own time: given up after it, the caller's signal untouched.
    assert.equal(RECOVER_MEAL_MS, 4000);
    const rest = new AbortController();
    const t1 = Date.now();
    await assert.rejects(eatWithin({ bot, signal: rest.signal, hand, activity: { fighting: false } }, 200), /the meal took too long while waiting for the hand/);
    assert.ok(Date.now() - t1 < 700, "within its time");
    assert.equal(rest.signal.aborted, false);
  } finally {
    free();
  }
});

test("hurtStanding (10n): a blow's push is taken out of the bot's way: a bot standing hung and thrown by each blow is cut; a flight is not, nor one pinned where it cannot be thrown", () => {
  assert.equal(KNOCK_SPAN, 5);
  assert.equal(KNOCK_MS, 800);
  const now = 1_000_000;
  const since = now - 5000;
  // Two zombie blows 1.1 s apart, each a push of 0.4 a tick east (motion10n's probe: 1.99 blocks in about 16 ticks).
  const hits = [now - 1900, now - 800];
  const pushes = hits.map((t) => ({ t, x: 0.4, z: 0 }));
  const way = (north: number): Array<{ t: number; x: number; y: number; z: number }> => {
    const out = [];
    let x = 0;
    for (let t = now - 3000, i = 0; t <= now; t += 100, i++) {
      for (const h of hits) if (t > h && t <= h + 700) x += 2 / 7;
      out.push({ t, x, y: 63, z: i * north });
    }
    return out;
  };
  const thrown = way(0);
  // Without the pushes (as the line's watch reads it): moved 4 in the window, no cut.
  assert.equal(hurtStanding({ now, since, samples: thrown, hits, deliberateAt: 0 }), null);
  // With them: its own way 0, cut.
  assert.match(hurtStanding({ now, since, samples: thrown, hits, deliberateAt: 0, pushes }) ?? "", /^stood 0\.0 in 2 s, hit 2 times by a mob$/);
  // A flight north (a block every 400 ms) thrown east by the same blows: its own way kept, no cut.
  const running = way(0.25);
  assert.equal(hurtStanding({ now, since, samples: running, hits, deliberateAt: 0, pushes }), null);
  assert.ok(ownWay(running, pushes).every((s) => Math.abs(s.x) < 1e-9), "the pushes east taken out, the way north kept");
  // A flight east, the pushes' own way (a block every 400 ms on top of them): beyond the pushes its way stays, no cut.
  const east = thrown.map((s, i) => ({ ...s, x: s.x + i * 0.25 }));
  assert.equal(hurtStanding({ now, since, samples: east, hits, deliberateAt: 0, pushes }), null);
  // Pinned (against a wall: the pushes move it nowhere): nothing taken, cut as before.
  const pinned = thrown.map((s) => ({ ...s, x: 0 }));
  assert.match(hurtStanding({ now, since, samples: pinned, hits, deliberateAt: 0, pushes }) ?? "", /^stood 0\.0/);
  // The blow's hop (a block up and down again within 0.6 s of each blow): taken out, cut while still in the air too.
  const hopping = thrown.map((s) => {
    let y = 63;
    for (const h of hits) if (s.t > h && s.t < h + 600) y = 63 + Math.sin(((s.t - h) / 600) * Math.PI);
    return { ...s, y };
  });
  assert.match(hurtStanding({ now: now - 500, since, samples: hopping.filter((s) => s.t <= now - 500), hits, deliberateAt: 0, pushes }) ?? "", /^stood 0\.0/, "in the air after the second blow");
  // A push takes out no more than KNOCK_SPAN times its speed: thrown 4 by one push of 0.4 a tick, 2 stay.
  const one = [{ t: now - 1900, x: 0.4, z: 0 }];
  const far = ownWay(thrown.map((s, i) => ({ ...s, x: Math.min(4, Math.max(0, (s.t - (now - 1900)) / 700) * 4), z: 0 * i })), one);
  assert.ok(Math.abs(far[far.length - 1].x - 2) < 1e-9, `2 left of 4: ${far[far.length - 1].x}`);
});
