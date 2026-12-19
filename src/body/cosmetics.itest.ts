// Server tests of round 6g (cosmetics.ts, wander.ts), in the arena (testing/arena.ts), with a second
// player watching from above in spectator mode, as the owner does: what it sees of the bot's look on
// a diagonal walk (smooth with the presenter, the zigzag without), and what the server has as the
// bot's rotation (data get entity) at a bucket's pour, a dig, a placement and a bow's draw while the
// presenter was looking round just before (exactly the look mineflayer sent). Also lookAt's ticks
// with and without it, the look round seen by the watcher, and the wander on the arena's floor.
// The presenter is on here whatever MC_COSMETICS says; each comparison switches it off for its "off" half.
import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import mineflayer, { type Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { loadEvalConfig } from "../eval/config";
import { cosmeticsOn, cosmeticsReport, cosmeticsRotations, rotationGap, rotationToward, setCosmetics, wrapDeg, type Rotation } from "./cosmetics";
import { openArena, type Arena } from "./testing/arena";
import { WANDER_RADIUS, wanderAbout } from "./wander";

// Read when the arena's Body is made (in before()).
process.env.MC_COSMETICS = "on";

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
let arena: Arena;
let watcher: Bot;
/** Each test's limit: a test that hangs fails, and the file goes on to its end. */
const TEST_MS = 240000;
/** What a test leaves running (timers, the wander, the presenter switched off), undone after it however it ends. */
const cleanups: Array<() => void> = [];
const onCleanup = (fn: () => void): void => void cleanups.push(fn);
function runCleanups(): void {
  while (cleanups.length > 0) {
    try {
      cleanups.pop()?.();
    } catch {
      // the next one still runs
    }
  }
}

/** Quits a bot and waits for its end (3 s), then closes its socket if it is still open. */
async function closeBot(bot: Bot | undefined): Promise<void> {
  if (!bot) return;
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, 3000);
    bot.once("end", () => {
      clearTimeout(timer);
      resolve();
    });
    try {
      bot.quit();
    } catch {
      resolve();
    }
  });
  (bot._client as unknown as { socket?: { destroy(): void } }).socket?.destroy();
}

/** mineflayer's yaw and pitch as the game has them (degrees, wrapped). */
const game = (yaw: number, pitch: number): Rotation => ({ yaw: wrapDeg(180 - (yaw * 180) / Math.PI), pitch: (-pitch * 180) / Math.PI });

function joinWatcher(): Promise<Bot> {
  const config = loadEvalConfig();
  return new Promise((resolve, reject) => {
    const bot = mineflayer.createBot({ host: config.mcHost, port: config.mcPort, username: "LookWatcher", auth: "offline", ...(config.mcVersion !== "auto" ? { version: config.mcVersion } : {}) });
    // One that does not get in is ended, its socket closed: left open it would keep the file from ending.
    const fail = (error: Error): void => {
      clearTimeout(timer);
      bot.removeAllListeners("spawn");
      bot.on("error", () => undefined);
      void closeBot(bot);
      reject(error);
    };
    const timer = setTimeout(() => fail(new Error("the watcher did not spawn within 30 s")), 30000);
    bot.once("spawn", () => {
      clearTimeout(timer);
      resolve(bot);
    });
    bot.once("error", (e) => fail(e));
  });
}

before(async () => {
  arena = await openArena("LookTestBot");
  assert.ok(cosmeticsOn(arena.bot), "the presenter is on in this file");
  watcher = await joinWatcher();
  watcher.on("error", () => undefined);
  await arena.cmd("gamemode spectator LookWatcher");
  const c = arena.at(0, 7, 0);
  await arena.cmd(`execute in minecraft:overworld run tp LookWatcher ${c.x + 0.5} ${c.y} ${c.z + 0.5} 0 90`);
  await sleep(1500);
}, { timeout: 120000 });

afterEach(() => {
  runCleanups();
  if (arena) setCosmetics(arena.bot, true);
});

after(async () => {
  runCleanups();
  await closeBot(watcher);
  // The arena's close quits its bot within 3 s; within 10 s in all, else its bot's socket is closed here.
  if (arena) {
    await Promise.race([arena.close(), sleep(10000)]);
    (arena.bot._client as unknown as { socket?: { destroy(): void } }).socket?.destroy();
  }
  // The last resort: whatever else still holds the event loop 15 s after the bots are closed, the file
  // ends, its results already reported (the review's run stood 4.5 h after a failed walk).
  setTimeout(() => {
    console.error("cosmetics.itest: something still held the event loop 15 s after the bots were closed; ending the file");
    process.exit(process.exitCode ?? 0);
  }, 15000).unref();
}, { timeout: 60000 });

/** The bot as the watcher sees it: its head's yaw (the one a player's model turns) and its pitch, 20 times a second. */
function watch(): { looks: Array<{ t: number; yaw: number; pitch: number }>; stop: () => void } {
  const looks: Array<{ t: number; yaw: number; pitch: number }> = [];
  const timer = setInterval(() => {
    const e = Object.values(watcher.entities).find((x) => x.username === arena.bot.username);
    if (!e) return;
    const head = (e as unknown as { headYaw?: number }).headYaw ?? e.yaw;
    looks.push({ t: Date.now(), yaw: wrapDeg(180 - (head * 180) / Math.PI), pitch: (-e.pitch * 180) / Math.PI });
  }, 50);
  onCleanup(() => clearInterval(timer));
  return { looks, stop: () => clearInterval(timer) };
}

/** How often the yaw's turn goes one way by more than `deg` and then back. */
function swings(yaws: number[], deg: number): number {
  let count = 0;
  let dir = 0;
  let run = 0;
  for (let i = 1; i < yaws.length; i++) {
    const d = wrapDeg(yaws[i] - yaws[i - 1]);
    if (Math.abs(d) < 1e-6) continue;
    const s = Math.sign(d);
    if (s === dir) run += Math.abs(d);
    else {
      if (dir !== 0 && run > deg) count++;
      dir = s;
      run = Math.abs(d);
    }
  }
  return count;
}

/** The arena's floor (stone, -12..12 at y -1) and the room over it (air at the feet and the head) as the client has them. */
function floorMissing(): string | null {
  for (let dx = -12; dx <= 12; dx++) {
    for (let dz = -12; dz <= 12; dz++) {
      const f = arena.at(dx, -1, dz);
      const floor = arena.bot.blockAt(new Vec3(f.x, f.y, f.z));
      if (floor?.name !== "stone") return `the floor at (${f.x}, ${f.y}, ${f.z}) is ${floor?.name ?? "not loaded"}`;
      for (const dy of [0, 1]) {
        const a = arena.at(dx, dy, dz);
        const room = arena.bot.blockAt(new Vec3(a.x, a.y, a.z));
        if (room?.name !== "air") return `(${a.x}, ${a.y}, ${a.z}) is ${room?.name ?? "not loaded"}`;
      }
    }
  }
  return null;
}

/**
 * The bot at (dx, dz) on the whole floor, as its client has it, before a walk (the coordinator's review: a
 * goTo across the arena found no path, the floor not there yet). The arena rebuilt and the teleport sent
 * again when it is not there within 15 s; three tries, then a failure that says what is missing.
 */
async function standOnFloor(dx: number, dz: number, yaw = 0): Promise<void> {
  const p = arena.at(dx, 0, dz);
  const target = new Vec3(p.x + 0.5, p.y, p.z + 0.5);
  let why = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await arena.reset();
    await arena.cmd(`execute in minecraft:overworld run tp {bot} ${target.x} ${target.y} ${target.z} ${yaw} 0`);
    const deadline = Date.now() + 15000;
    for (;;) {
      const at = arena.bot.entity.position;
      why = at.distanceTo(target) > 0.2 ? `the bot at (${at.x.toFixed(1)}, ${at.y.toFixed(1)}, ${at.z.toFixed(1)}), not at its spot` : !arena.bot.entity.onGround ? "the bot not on the ground" : (floorMissing() ?? "");
      if (!why || Date.now() > deadline) break;
      await sleep(100);
    }
    if (!why) {
      await sleep(500);
      return;
    }
  }
  assert.fail(`the arena's floor was not ready for the walk after 3 tries: ${why}`);
}

/** The bot's rotation as the server has it. */
async function serverRotation(): Promise<Rotation> {
  const out = await arena.cmd("data get entity {bot} Rotation");
  const m = /\[(-?[\d.E-]+)f, (-?[\d.E-]+)f\]/.exec(out);
  assert.ok(m, `rotation: ${out}`);
  return { yaw: wrapDeg(Number(m[1])), pitch: Number(m[2]) };
}

/** Waits until the presenter has the server looking well away from the asked look (a look round). */
async function lookingAway(minDeg = 10, ms = 40000): Promise<void> {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    const r = cosmeticsRotations(arena.bot);
    if (r?.server && r.intended && rotationGap(r.server, r.intended) > minDeg) return;
    await sleep(100);
  }
  assert.fail(`the presenter never looked away: ${JSON.stringify(cosmeticsRotations(arena.bot))}`);
}

/**
 * Runs `action` and, 100 ms after its first packet of the kind `packet` went out, reads the server's
 * rotation: within the hold only looks mineflayer sent go out, so it is one of those, from the last one
 * before the action to the latest (mineflayer may still be stepping its look a tick at a time). Returns
 * it, the nearest of those, and how far the presenter had the server looking away just before.
 */
async function rotationAtAction(packet: string, action: () => Promise<unknown>): Promise<{ server: Rotation; asked: Rotation; gap: number; presentedBefore: number }> {
  const before = cosmeticsRotations(arena.bot);
  const presentedBefore = before?.server && before.intended ? rotationGap(before.server, before.intended) : 0;
  const client = arena.bot._client as unknown as { write: (n: string, p: Record<string, unknown>) => void };
  const write = client.write;
  // The looks asked for (above the presenter), from the last one before the action on.
  const last = before?.intended;
  const asked: Rotation[] = last ? [{ yaw: wrapDeg(last.yaw), pitch: last.pitch }] : [];
  let acted = false;
  let read: Promise<Rotation> | null = null;
  client.write = (name, params) => {
    if (name === "look" || name === "position_look") {
      if (!acted) asked.length = 0;
      asked.push({ yaw: wrapDeg(params.yaw as number), pitch: params.pitch as number });
    }
    write(name, params);
    if (name === packet && !acted) {
      acted = true;
      read = sleep(100).then(() => serverRotation());
    }
  };
  let server: Rotation;
  try {
    await action();
    assert.ok(read, `a ${packet} went out`);
    server = await (read as Promise<Rotation>);
  } finally {
    client.write = write;
  }
  let best = asked[0];
  for (const r of asked) if (rotationGap(r, server) < rotationGap(best, server)) best = r;
  return { server, asked: best, gap: rotationGap(best, server), presentedBefore };
}

test("a diagonal walk as the watcher sees it: smooth with the presenter, the zigzag without", { timeout: TEST_MS }, async () => {
  const result: Record<string, { swings: number; fastest: number; deviation: number; samples: number }> = {};
  for (const on of [false, true]) {
    await arena.reset();
    setCosmetics(arena.bot, on);
    await standOnFloor(-10, -8);
    const goal = arena.at(10, 0, 0);
    const heading = rotationToward(arena.bot.entity.position, new Vec3(goal.x + 0.5, goal.y, goal.z + 0.5), 0).yaw;
    const w = watch();
    await arena.body.api().goTo(goal, { range: 0 });
    await sleep(300);
    w.stop();
    // The middle of the walk.
    const mid = w.looks.slice(Math.floor(w.looks.length * 0.3), Math.floor(w.looks.length * 0.75)).map((l) => l.yaw);
    let fastest = 0;
    for (let i = 1; i < mid.length; i++) fastest = Math.max(fastest, Math.abs(wrapDeg(mid[i] - mid[i - 1])));
    result[on ? "on" : "off"] = { swings: swings(mid, 8), fastest, deviation: Math.max(...mid.map((y) => Math.abs(wrapDeg(y - heading)))), samples: mid.length };
  }
  console.log("6g walk as watched:", JSON.stringify(result));
  assert.ok(result.off.swings >= 2, `without the presenter the watcher sees the zigzag: ${JSON.stringify(result.off)}`);
  assert.equal(result.on.swings, 0, `with it no zigzag: ${JSON.stringify(result.on)}`);
  // The heading of the straight line from start to goal; the way the pathfinder found bends a little.
  assert.ok(result.on.deviation <= 15, `along the way's heading: ${JSON.stringify(result.on)}`);
  assert.ok(result.on.fastest < result.off.fastest / 3, `turns: ${result.on.fastest.toFixed(1)}° against ${result.off.fastest.toFixed(1)}° in 50 ms`);
  setCosmetics(arena.bot, true);
});

test("at a bucket's pour, a dig, a placement and a bow's draw the server has exactly the look mineflayer sent", { timeout: TEST_MS }, async () => {
  await arena.reset();
  setCosmetics(arena.bot, true);
  const mc = arena.body.api();
  const cases: Array<{ what: string; packet: string; setup: () => Promise<void>; action: () => Promise<unknown>; check?: () => Promise<void> }> = [
    {
      what: "a bucket's pour",
      packet: "use_item",
      setup: async () => {
        await arena.cmd("give {bot} minecraft:water_bucket 1");
      },
      action: () => mc.useOn("water_bucket", arena.at(2, 0, 1)),
      check: async () => {
        const b = arena.bot.blockAt(new Vec3(arena.at(2, 0, 1).x, arena.at(2, 0, 1).y, arena.at(2, 0, 1).z));
        assert.equal(b?.name, "water", "the water where it was poured");
      }
    },
    {
      what: "a dig",
      packet: "block_dig",
      setup: async () => {
        const c = arena.at(-2, 0, 1);
        await arena.cmd(`execute in minecraft:overworld run setblock ${c.x} ${c.y} ${c.z} minecraft:oak_planks`);
        await sleep(400);
      },
      action: () => mc.mine(arena.at(-2, 0, 1), { allowNoDrop: true })
    },
    {
      what: "a placement (a furnace faces the player)",
      packet: "block_place",
      setup: async () => {
        await arena.cmd("give {bot} minecraft:furnace 1");
      },
      action: () => mc.place("furnace", arena.at(0, 0, 2)),
      check: async () => {
        const c = arena.at(0, 0, 2);
        const b = arena.bot.blockAt(new Vec3(c.x, c.y, c.z));
        assert.equal(b?.name, "furnace");
        // A furnace faces the player who placed it: from the bot at the centre, south of it, north.
        assert.equal((b?.getProperties() as { facing?: string }).facing, "north");
      }
    },
    {
      what: "a bow's draw",
      packet: "use_item",
      setup: async () => {
        await arena.cmd("give {bot} minecraft:bow 1");
        await arena.cmd("give {bot} minecraft:arrow 8");
        const c = arena.at(6, 0, -6);
        await arena.cmd(`execute in minecraft:overworld run summon minecraft:armor_stand ${c.x + 0.5} ${c.y} ${c.z + 0.5} {Tags:["looktarget"]}`);
        await sleep(800);
      },
      action: async () => {
        const target = Object.values(arena.bot.entities).find((e) => e.name === "armor_stand");
        assert.ok(target, "the target");
        return mc.shoot(target.id, { shots: 1, heal: false }).catch((e: unknown) => e);
      }
    }
  ];
  const results: Array<Record<string, unknown>> = [];
  for (const c of cases) {
    // A fresh arena for each (the poured water would reach the bot's feet).
    await arena.reset();
    await c.setup();
    await sleep(500);
    await lookingAway();
    const r = await rotationAtAction(c.packet, c.action);
    results.push({ what: c.what, presentedBefore: Math.round(r.presentedBefore * 10) / 10, server: r.server, asked: r.asked, gap: Math.round(r.gap * 100) / 100 });
    assert.ok(r.presentedBefore > 10, `${c.what}: looked away before (${r.presentedBefore.toFixed(1)}°)`);
    assert.ok(r.gap < 0.05, `${c.what}: the server has ${JSON.stringify(r.server)}, the nearest look mineflayer sent ${JSON.stringify(r.asked)}`);
    await c.check?.();
    await sleep(300);
  }
  console.log("6g rotations at actions:", JSON.stringify(results));
  const report = cosmeticsReport(arena.bot);
  console.log("6g restores:", JSON.stringify(report?.restores));
  // One put back for each (before the first action packet of each: a placement's arm swing may go first), or (8b) let
  // go for the aim that turned the look from there to the dig or the place (aim.ts): nothing to put back then.
  const restored = Object.values(report?.restores ?? {}).reduce((a, b) => a + b, 0);
  console.log("8b aims taken over from the presenter:", report?.aims);
  assert.ok(restored + (report?.aims ?? 0) >= cases.length, `${JSON.stringify(report?.restores)}, aims ${report?.aims}`);
});

test("lookAt resolves on the same tick while the presenter looks round as with it off", { timeout: TEST_MS }, async () => {
  await arena.reset();
  const ticks = async (target: Vec3): Promise<number> => {
    let n = 0;
    const count = (): void => void n++;
    arena.bot.on("physicsTick", count);
    try {
      await arena.bot.lookAt(target);
    } finally {
      arena.bot.removeListener("physicsTick", count);
    }
    return n;
  };
  const o = arena.at(0, 0, 0);
  const a = new Vec3(o.x - 8, o.y + 2, o.z + 3);
  const b = new Vec3(o.x + 8, o.y + 1, o.z - 5);
  setCosmetics(arena.bot, false);
  await arena.bot.lookAt(a);
  await sleep(500);
  const off = await ticks(b);
  await arena.bot.lookAt(a);
  setCosmetics(arena.bot, true);
  await lookingAway();
  const on = await ticks(b);
  console.log(`6g lookAt ticks: off ${off}, on ${on}`);
  assert.ok(off >= 8, `a long turn: ${off}`);
  assert.ok(Math.abs(on - off) <= 1, `on ${on}, off ${off}`);
});

test("standing, the watcher sees it look round slowly while the bot's own look and place stay", { timeout: TEST_MS }, async () => {
  await arena.reset();
  setCosmetics(arena.bot, true);
  const yaw = arena.bot.entity.yaw;
  const pitch = arena.bot.entity.pitch;
  const at = arena.bot.entity.position.clone();
  const w = watch();
  await sleep(20000);
  w.stop();
  const yaws = w.looks.map((l) => l.yaw);
  // The fastest turn over 200 ms, a tick's worth on average (the watcher's samples bunch up two ticks at times). chk2
  // (docs/phases/chk2.md): 200 ms of the samples' own clock, per 50 ms of it. Four samples are 200 ms only where the timer
  // keeps 50 ms (there the two are the same); on Windows they come 52 to 61 ms apart, and the count of samples read the
  // same look round 1.2 times as fast as the clock does (the presenter's sent look read beside the watcher's).
  let fastest = 0;
  let bySamples = 0;
  for (let i = 4; i < yaws.length; i++) bySamples = Math.max(bySamples, Math.abs(wrapDeg(yaws[i] - yaws[i - 4])) / 4);
  for (let i = 1, j = 0; i < w.looks.length; i++) {
    while (j + 1 < i && w.looks[i].t - w.looks[j + 1].t >= 200) j++;
    const span = w.looks[i].t - w.looks[j].t;
    if (span >= 200) fastest = Math.max(fastest, (Math.abs(wrapDeg(yaws[i] - yaws[j])) * 50) / span);
  }
  const spread = Math.max(...yaws.map((y) => Math.abs(wrapDeg(y - game(yaw, pitch).yaw))));
  console.log(`6g look round: ${yaws.length} samples, spread ${spread.toFixed(1)}°, fastest ${fastest.toFixed(1)}° in 50 ms (by the count of samples ${bySamples.toFixed(1)}), glances ${JSON.stringify(cosmeticsReport(arena.bot)?.glances.slice(-8))}`);
  assert.ok(spread > 10, `it looked round: ${spread.toFixed(1)}°`);
  assert.ok(fastest < 8, `slowly: ${fastest.toFixed(1)}° in 50 ms`);
  assert.equal(arena.bot.entity.yaw, yaw);
  assert.equal(arena.bot.entity.pitch, pitch);
  assert.ok(arena.bot.entity.position.distanceTo(at) < 1e-6);
});

test("the wander on the arena's floor: short walks round its place, at its level, the key gone at once at the end", { timeout: TEST_MS }, async () => {
  await arena.reset();
  setCosmetics(arena.bot, true);
  // Its walks go on the floor round the middle: all of it there first.
  await standOnFloor(0, 0);
  await arena.cmd("time set 6000");
  const start = arena.bot.entity.position.clone();
  const walks: Array<Record<string, unknown>> = [];
  let far = 0;
  const timer = setInterval(() => (far = Math.max(far, Math.hypot(arena.bot.entity.position.x - start.x, arena.bot.entity.position.z - start.z))), 50);
  const controller = new AbortController();
  onCleanup(() => {
    clearInterval(timer);
    controller.abort("the test ended");
  });
  const done = wanderAbout(arena.bot, controller.signal, (_t, d) => walks.push(d), { pauseMs: [800, 1500] });
  await sleep(20000);
  const walking = arena.bot.getControlState("forward");
  controller.abort("a task came");
  assert.equal(arena.bot.getControlState("forward"), false, "the key let go at once");
  await done;
  clearInterval(timer);
  console.log(`6g wander: ${walks.length} walks, ${walks.filter((w) => w.ended === "arrived").length} arrived, farthest ${far.toFixed(2)}, walking at the end: ${walking}`, JSON.stringify(walks.slice(0, 6)));
  assert.ok(walks.filter((w) => w.ended === "arrived").length >= 3, JSON.stringify(walks));
  assert.ok(far <= WANDER_RADIUS + 0.8, `round its place: ${far.toFixed(2)}`);
  assert.ok(Math.abs(arena.bot.entity.position.y - start.y) < 1e-6, "at its level");
  await sleep(500);
  assert.ok(Math.hypot(arena.bot.entity.velocity.x, arena.bot.entity.velocity.z) < 0.01, "standing");
});
