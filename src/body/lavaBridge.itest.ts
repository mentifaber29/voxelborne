// Bridging over lava (5k), on the server: a channel of lava across a platform in the sky, no way
// round. Calm: goTo bridges across. A ghast appearing mid-bridge: the bridge is given up and the bot
// walks back to the firm ground it came from. Too few blocks: no bridge. The test bot wears fire
// resistance, so a fall into the lava shows as a failure here, not as a dead bot.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { goTo } from "./nav";
import { bridgeAcross, bridgeCubeKnobs, forgetLavaBridgePause, lavaBridgeEvents, lavaGapOnTheWay } from "./lavaBridge";

// old5b (docs/phases/old5b.md): LAVA_BRIDGE_SMALL_CUBES=line counts every magma cube for the bridge's 16 again (the line).
if (process.env.LAVA_BRIDGE_SMALL_CUBES === "line") bridgeCubeKnobs.smallLetBe = false;

let arena: Arena;

before(async () => {
  arena = await openArena("LavaBridgeBot");
});

after(async () => {
  await arena?.close();
});

/** A stone platform at y 119 (feet 120) from x -20 to 40, z -20 to 20 round P, the lava channel at x +3 to +14 a block under its floor. */
const P = { x: 9500, y: 120, z: 9300 };
const CHANNEL = { x0: P.x + 3, x1: P.x + 14 };
const run = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

beforeEach(async () => {
  await arena.reset();
  // A test's bridge given up does not pause the next test's.
  forgetLavaBridgePause(arena.bot);
  await run(`forceload add ${P.x - 24} ${P.z - 24} ${P.x + 44} ${P.z + 24}`);
  await run(`fill ${P.x - 20} ${P.y - 3} ${P.z - 20} ${P.x + 40} ${P.y - 1} ${P.z + 20} minecraft:stone`);
  await run(`fill ${P.x - 20} ${P.y} ${P.z - 20} ${P.x + 40} ${P.y + 12} ${P.z + 20} minecraft:air`);
  // Walls round it, as ground round a lava lake: the pathfinder's search stays on the platform
  // (open sky round it had it plan bridges out into the air in every direction until its 10 s ran out).
  await run(`fill ${P.x - 21} ${P.y} ${P.z - 21} ${P.x + 41} ${P.y + 3} ${P.z + 21} minecraft:barrier outline`);
  await run(`fill ${P.x - 20} ${P.y} ${P.z - 20} ${P.x + 40} ${P.y + 12} ${P.z + 20} minecraft:air`);
  // The channel: the floor at y 119 gone, lava at 118 over stone at 117.
  await run(`fill ${CHANNEL.x0} ${P.y - 1} ${P.z - 20} ${CHANNEL.x1} ${P.y - 1} ${P.z + 20} minecraft:air`);
  await run(`fill ${CHANNEL.x0} ${P.y - 2} ${P.z - 20} ${CHANNEL.x1} ${P.y - 2} ${P.z + 20} minecraft:lava`);
  await arena.cmd("kill @e[type=minecraft:fireball]");
  // Calm, as the tests mean it: no mob that spawned on the platform in the dark (a zombie 16 off ended
  // the calm bridge once, as the rule says it should).
  await run(`kill @e[type=!minecraft:player,x=${P.x - 24},y=${P.y - 8},z=${P.z - 24},dx=68,dy=24,dz=48]`);
  await run(`tp {bot} ${P.x + 0.5} ${P.y} ${P.z + 0.5}`);
  await eventually(() => Math.abs(arena.bot.entity.position.x - (P.x + 0.5)) < 0.4 && arena.bot.entity.onGround, "on the platform", 10000);
  await arena.cmd("effect give {bot} minecraft:fire_resistance 120 0 true");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 5 true");
  await sleep(500);
});

/** The pathfinder's plans and resets meanwhile (for the diagnostics). */
function watchPaths(): { stop: () => string[] } {
  const bot = arena.bot as unknown as { on(e: string, f: (...a: unknown[]) => void): void; removeListener(e: string, f: (...a: unknown[]) => void): void; entity: { position: Vec3 } };
  const lines: string[] = [];
  const t0 = Date.now();
  const onUpdate = (...a: unknown[]): void => {
    const r = a[0] as { status: string; path: Array<{ x: number; y: number; z: number; toPlace?: unknown[] }> };
    const places = r.path.filter((n) => (n.toPlace?.length ?? 0) > 0).length;
    const key = `${r.status} ${r.path.length} ${places} ${r.path.length ? r.path[r.path.length - 1].x - P.x : "-"}`;
    if (key === last) return;
    last = key;
    lines.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${r.status} ${r.path.length} nodes, ${places} places, to x ${r.path.length ? r.path[r.path.length - 1].x - P.x : "-"}, bot x ${(bot.entity.position.x - P.x).toFixed(1)}`);
  };
  let last = "";
  const onReset = (...a: unknown[]): void => {
    lines.push(`${((Date.now() - t0) / 1000).toFixed(1)} reset ${String(a[0])}`);
  };
  const onBlock = (...a: unknown[]): void => {
    const [old, now] = a as [{ name: string; position: Vec3 } | null, { name: string; position: Vec3 } | null];
    const q = now?.position ?? old?.position;
    if (!q || q.y !== P.y - 1 || q.x < CHANNEL.x0 || q.x > CHANNEL.x1) return;
    lines.push(`${((Date.now() - t0) / 1000).toFixed(1)} block at x ${q.x - P.x}: ${old?.name} -> ${now?.name}`);
  };
  bot.on("blockUpdate", onBlock);
  bot.on("path_update", onUpdate);
  bot.on("path_reset", onReset);
  return {
    stop: () => {
      bot.removeListener("path_update", onUpdate);
      bot.removeListener("path_reset", onReset);
      bot.removeListener("blockUpdate", onBlock);
      return lines.slice(0, 120);
    }
  };
}

/** Watches for a fall: the feet under the bridge's level, or in lava. */
function watchFall(): { stop: () => { lowest: number; inLava: number } } {
  const bot = arena.bot;
  let lowest = bot.entity.position.y;
  let inLava = 0;
  const timer = setInterval(() => {
    lowest = Math.min(lowest, bot.entity.position.y);
    if (bot.blockAt(bot.entity.position)?.name === "lava") inLava++;
  }, 50);
  return { stop: () => (clearInterval(timer), { lowest, inLava }) };
}

const lavaBridged = (): number => {
  let n = 0;
  for (let x = CHANNEL.x0; x <= CHANNEL.x1; x++) for (let z = P.z - 20; z <= P.z + 20; z++) if (arena.bot.blockAt(new Vec3(x, P.y - 1, z))?.boundingBox === "block") n++;
  return n;
};

test("calm: goTo bridges over the lava channel (no way round), sneaking back to each edge, and is across, no fall", async (t) => {
  await arena.cmd("give {bot} minecraft:cobblestone 32");
  await sleep(500);
  const cursor = lavaBridgeEvents(arena.bot).length;
  const fall = watchFall();
  const paths = watchPaths();
  const outcome = await goTo(arena.body.context(), { x: P.x + 20.5, y: P.y, z: P.z + 0.5 }, { range: 1, timeoutMs: 120000 }).then(
    (r) => JSON.stringify(r),
    (e: unknown) => `error: ${e instanceof Error ? e.message : String(e)}`
  );
  const f = fall.stop();
  t.diagnostic(`${outcome}; ${lavaBridged()} blocks over the lava; lowest feet ${f.lowest.toFixed(2)}, in lava ${f.inLava} samples; ${lavaBridgeEvents(arena.bot).slice(cursor).join(" | ")}`);
  t.diagnostic(`paths: ${paths.stop().join(" | ")}`);
  assert.ok(arena.bot.entity.position.x > CHANNEL.x1 + 1, `across: at x ${(arena.bot.entity.position.x - P.x).toFixed(1)}; ${outcome}`);
  assert.ok(f.lowest > P.y - 0.5 && f.inLava === 0, `no fall: lowest feet ${f.lowest.toFixed(2)}`);
});

test("off the bridge's line at the shore, a wall beside the bridge's last cell (k6b): onto the line's middle first, then across, no fall", async (t) => {
  await arena.cmd("give {bot} minecraft:cobblestone 32");
  // k6b: the pathfinder left the bot a quarter block off the shore cell's middle; beside the last
  // cell a netherrack wall caught its side, and the bridge was given up after 9 of 10.
  await run(`fill ${CHANNEL.x1} ${P.y} ${P.z + 1} ${CHANNEL.x1} ${P.y + 1} ${P.z + 1} minecraft:netherrack`);
  await run(`tp {bot} ${P.x + 2.5} ${P.y} ${P.z + 0.78}`);
  const bot = arena.bot;
  await eventually(() => Math.abs(bot.entity.position.x - (P.x + 2.5)) < 0.05 && Math.abs(bot.entity.position.z - (P.z + 0.78)) < 0.05 && bot.entity.onGround, "on the shore, off the line", 10000);
  await sleep(500);
  const gap = lavaGapOnTheWay((p) => bot.blockAt(p), bot.entity.position.floored(), { x: P.x + 20.5, y: P.y, z: P.z + 0.5 });
  assert.ok(gap && gap.length === 12 && gap.shore.x === P.x + 2, `the gap: ${JSON.stringify(gap)}`);
  const cursor = lavaBridgeEvents(bot).length;
  const fall = watchFall();
  const outcome = await bridgeAcross(arena.body.context(), gap).then(
    (n) => `placed ${n}`,
    (e: unknown) => `error: ${e instanceof Error ? e.message : String(e)}`
  );
  const f = fall.stop();
  t.diagnostic(`${outcome}; at (${(bot.entity.position.x - P.x).toFixed(2)}, ${(bot.entity.position.z - P.z).toFixed(2)}); lowest feet ${f.lowest.toFixed(2)}; ${lavaBridgeEvents(bot).slice(cursor).join(" | ")}`);
  assert.ok(bot.entity.position.x > CHANNEL.x1 + 1, `across: at x ${(bot.entity.position.x - P.x).toFixed(1)}; ${outcome}`);
  assert.ok(f.lowest > P.y - 0.5 && f.inLava === 0, `no fall: lowest feet ${f.lowest.toFixed(2)}`);
});

test("a lake 50 wide with an island of 3 in it (5m): one bridge over both stretches, the island walked, across, no fall", async (t) => {
  // The box made longer for it: the platform to x +62, the channel x +3 to +52, the island x +25 to +27.
  await run(`forceload add ${P.x - 24} ${P.z - 24} ${P.x + 68} ${P.z + 24}`);
  await run(`fill ${P.x - 21} ${P.y - 3} ${P.z - 21} ${P.x + 65} ${P.y + 3} ${P.z + 21} minecraft:barrier outline`);
  await run(`fill ${P.x - 20} ${P.y - 3} ${P.z - 20} ${P.x + 64} ${P.y - 1} ${P.z + 20} minecraft:stone`);
  await run(`fill ${P.x - 20} ${P.y} ${P.z - 20} ${P.x + 64} ${P.y + 2} ${P.z + 20} minecraft:air`);
  await run(`fill ${P.x + 3} ${P.y - 1} ${P.z - 20} ${P.x + 52} ${P.y - 1} ${P.z + 20} minecraft:air`);
  await run(`fill ${P.x + 3} ${P.y - 2} ${P.z - 20} ${P.x + 52} ${P.y - 2} ${P.z + 20} minecraft:lava`);
  await run(`fill ${P.x + 25} ${P.y - 2} ${P.z - 20} ${P.x + 27} ${P.y - 1} ${P.z + 20} minecraft:stone`);
  await arena.cmd("give {bot} minecraft:cobblestone 64");
  await sleep(1500);
  const bot = arena.bot;
  const cursor = lavaBridgeEvents(bot).length;
  const fall = watchFall();
  const outcome = await goTo(arena.body.context(), { x: P.x + 58.5, y: P.y, z: P.z + 0.5 }, { range: 1, timeoutMs: 240000 }).then(
    (r) => JSON.stringify(r),
    (e: unknown) => `error: ${e instanceof Error ? e.message : String(e)}`
  );
  const f = fall.stop();
  const events = lavaBridgeEvents(bot).slice(cursor);
  t.diagnostic(`${outcome}; lowest feet ${f.lowest.toFixed(2)}, in lava ${f.inLava}; ${events.join(" | ")}`);
  assert.ok(bot.entity.position.x > P.x + 53, `across: at x ${(bot.entity.position.x - P.x).toFixed(1)}; ${outcome}`);
  assert.ok(f.lowest > P.y - 0.5 && f.inLava === 0, `no fall: lowest ${f.lowest.toFixed(2)}`);
  assert.ok(events.some((e) => /bridging 47 over lava/.test(e)), `one bridge of 47 placed: ${events.join(" | ")}`);
});

test("a ghast's fireball fired at the bot mid-bridge: the bridge given up, back to the firm ground it came from, no fall", async (t) => {
  await arena.cmd("give {bot} minecraft:cobblestone 32");
  await sleep(500);
  const bot = arena.bot;
  const cursor = lavaBridgeEvents(bot).length;
  const fall = watchFall();
  const going = goTo(arena.body.context(), { x: P.x + 20.5, y: P.y, z: P.z + 0.5 }, { range: 1, timeoutMs: 120000 }).then(
    (r) => JSON.stringify(r),
    (e: unknown) => `error: ${e instanceof Error ? e.message : String(e)}`
  );
  // On the bridge, two blocks out over the lava: a ghast's fireball fired at it from 24 off (a ghast
  // in sight alone does not end a bridge; what is fired at the bot does). Slow, and aimed a little
  // short so its blast does not reach the bot: the test is the guard, not the burn.
  await eventually(() => bot.entity.position.x > CHANNEL.x0 + 1.5, "two blocks out on the bridge", 60000);
  const q = bot.entity.position;
  await run(`summon minecraft:fireball ${q.x.toFixed(1)} ${(P.y + 8).toFixed(1)} ${(q.z + 22).toFixed(1)} {ExplosionPower:0b,Motion:[0.0d,-0.03d,-0.09d],acceleration_power:0.0d}`);
  const out = Math.max(0, bot.entity.position.x - (CHANNEL.x0 - 0.5));
  // Off the bridge's line while it flees: the middle's distance from the line z P.z + 0.5.
  let offLine = 0;
  const trail: string[] = [];
  const line = setInterval(() => {
    offLine = Math.max(offLine, Math.abs(bot.entity.position.z - (P.z + 0.5)));
    trail.push(`${(bot.entity.position.x - P.x).toFixed(2)}${bot.getControlState("sprint") ? "s" : ""}${bot.getControlState("sneak") ? "c" : ""}`);
  }, 50);
  const onForced = (): void => {
    trail.push(`F${(bot.entity.position.x - P.x).toFixed(2)}`);
  };
  const onTick = (): void => {
    trail.push(`t${(bot.entity.position.x - P.x).toFixed(2)}`);
  };
  bot.on("forcedMove", onForced);
  bot.on("physicsTick", onTick);
  const started = Date.now();
  const outcome = await going;
  bot.removeListener("forcedMove", onForced);
  bot.removeListener("physicsTick", onTick);
  const ms = Date.now() - started;
  clearInterval(line);
  await sleep(1500);
  const f = fall.stop();
  const events = lavaBridgeEvents(bot).slice(cursor);
  // A sneak back over the same way at the game's sneaking speed (1.31 a second).
  t.diagnostic(`back over ${out.toFixed(1)} blocks in ${ms} ms (sneaking about ${Math.round((out / 1.31) * 1000)} ms), at most ${offLine.toFixed(2)} off the line; x every 50 ms (s sprinting, c sneaking): ${trail.join(" ")}`);
  assert.ok(offLine < 0.5, `never off the bridge: ${offLine.toFixed(2)} off its line`);
  // The sprint back, in game ticks, against a sneak back over the same blocks.
  const backLine = events.find((e) => /blocks sprinted in/.test(e)) ?? "";
  const m = /([\d.]+) blocks sprinted in (\d+) ticks/.exec(backLine);
  assert.ok(m && Number(m[2]) * 50 < (Number(m[1]) / 1.31) * 1000 * 0.5, `quicker than half a sneak back: ${backLine}`);
  t.diagnostic(`${outcome}; at x ${(bot.entity.position.x - P.x).toFixed(1)}; lowest feet ${f.lowest.toFixed(2)}, in lava ${f.inLava}; ${events.join(" | ")}`);
  assert.ok(events.some((e) => /bridge given up after \d+: a fireball coming/.test(e)), events.join(" | "));
  assert.ok(bot.entity.position.x < CHANNEL.x0, `back on the firm ground: at x ${(bot.entity.position.x - P.x).toFixed(1)}`);
  assert.ok(f.lowest > P.y - 0.5 && f.inLava === 0, `no fall: lowest feet ${f.lowest.toFixed(2)}`);
  await arena.cmd("kill @e[type=minecraft:fireball]");
});

for (const blocks of [10, 18]) {
  test(`too few blocks (${blocks}, the bridge 12 and a reserve of 8): no bridge over the lava`, async (t) => {
    await arena.cmd(`give {bot} minecraft:cobblestone ${blocks}`);
    await sleep(500);
    const cursor = lavaBridgeEvents(arena.bot).length;
    const outcome = await goTo(arena.body.context(), { x: P.x + 20.5, y: P.y, z: P.z + 0.5 }, { range: 1, timeoutMs: 30000 }).then(
      (r) => JSON.stringify(r),
      (e: unknown) => `error: ${e instanceof Error ? e.message : String(e)}`
    );
    t.diagnostic(`${outcome}; ${lavaBridged()} blocks over the lava; ${lavaBridgeEvents(arena.bot).slice(cursor).join(" | ")}`);
    // 5q: calm (full health, no mob) the walk weighs no lava beside a cell, and the way round the
    // channel's end (48 moves, the weigh-up's "way round") is walked within the 30 s at times: across
    // that way is no bridge. What is asserted is that none is built.
    assert.ok(lavaBridged() <= 1, `${lavaBridged()} blocks placed over the lava; at x ${(arena.bot.entity.position.x - P.x).toFixed(1)}`);
  });
}

test("in a fortress-like spot (nether bricks round the platform, no mob): the bridge is no different (the fortress rule is gone)", async (t) => {
  await run(`fill ${P.x - 20} ${P.y} ${P.z - 20} ${P.x + 40} ${P.y + 2} ${P.z - 18} minecraft:nether_bricks`);
  await run(`fill ${P.x - 20} ${P.y} ${P.z + 18} ${P.x + 40} ${P.y + 2} ${P.z + 20} minecraft:nether_bricks`);
  await run(`fill ${P.x - 2} ${P.y - 1} ${P.z - 3} ${P.x + 2} ${P.y - 1} ${P.z + 3} minecraft:nether_bricks`);
  await arena.cmd("give {bot} minecraft:cobblestone 32");
  await sleep(500);
  const cursor = lavaBridgeEvents(arena.bot).length;
  const fall = watchFall();
  const outcome = await goTo(arena.body.context(), { x: P.x + 20.5, y: P.y, z: P.z + 0.5 }, { range: 1, timeoutMs: 120000 }).then(
    (r) => JSON.stringify(r),
    (e: unknown) => `error: ${e instanceof Error ? e.message : String(e)}`
  );
  const f = fall.stop();
  t.diagnostic(`${outcome}; ${lavaBridged()} blocks over the lava; lowest feet ${f.lowest.toFixed(2)}; ${lavaBridgeEvents(arena.bot).slice(cursor).join(" | ")}`);
  assert.ok(arena.bot.entity.position.x > CHANNEL.x1 + 1, `across: at x ${(arena.bot.entity.position.x - P.x).toFixed(1)}; ${outcome}`);
  assert.ok(f.lowest > P.y - 0.5 && f.inLava === 0, `no fall: lowest feet ${f.lowest.toFixed(2)}`);
});

test("mc.bridge at low health: refused with the reason, nothing placed", async () => {
  await arena.cmd("give {bot} minecraft:cobblestone 32");
  await arena.cmd("damage {bot} 8");
  await sleep(800);
  const { bridgeTo } = await import("./lavaBridge");
  const { runGoal } = await import("./nav");
  const outcome = await bridgeTo(arena.body.context(), { x: P.x + 20.5, z: P.z + 0.5 }, (c, g, t, w) => runGoal(c, g, t, w).then(() => 0)).then(
    (r) => JSON.stringify(r),
    (e: unknown) => `error: ${e instanceof Error ? e.message : String(e)}`
  );
  assert.match(outcome, /no bridge over the lava now: health/, outcome);
  assert.equal(lavaBridged(), 0);
});

// old5b (docs/phases/old5b.md; 12o, the owner's word: the smallest magma cubes are let be): a magma cube held still 9 off on the
// platform behind the bot, the bridge's 16-block rule asked. A small one (size 1) does not count: the bridge goes over the lava. A
// medium one (size 2) counts as before: no bridge (the way round, 48). LAVA_BRIDGE_SMALL_CUBES=line: the small one counts too.
for (const [size, name] of [[0, "small"], [1, "medium"]] as const) {
  test(`a ${name} magma cube 9 off behind the bot: ${size === 0 ? "let be, goTo bridges over the lava and is across" : "it counts, no bridge"}`, async (t) => {
    await arena.cmd("give {bot} minecraft:cobblestone 32");
    await run(`summon minecraft:magma_cube ${P.x - 8.5} ${P.y} ${P.z + 0.5} {Size:${size},NoAI:1b,PersistenceRequired:1b}`);
    const bot = arena.bot;
    const seen = (): { metadata: unknown[] } | undefined => Object.values(bot.entities).find((e) => e.name === "magma_cube") as { metadata: unknown[] } | undefined;
    // A small cube's size is the game's default and is not sent (cubeFight.ts cubeSize): seen is enough for it.
    await eventually(() => seen() !== undefined && (size === 0 || typeof seen()?.metadata?.[16] === "number"), "the cube seen with its size", 10000);
    await sleep(500);
    const cursor = lavaBridgeEvents(bot).length;
    const fall = watchFall();
    const outcome = await goTo(arena.body.context(), { x: P.x + 20.5, y: P.y, z: P.z + 0.5 }, { range: 1, timeoutMs: size === 0 ? 120000 : 30000 }).then(
      (r) => JSON.stringify(r),
      (e: unknown) => `error: ${e instanceof Error ? e.message : String(e)}`
    );
    const f = fall.stop();
    const events = lavaBridgeEvents(bot).slice(cursor).join(" | ");
    console.log(`CUBE5B ${JSON.stringify({ name, line: !bridgeCubeKnobs.smallLetBe, size: seen()?.metadata?.[16], across: bot.entity.position.x > CHANNEL.x1 + 1, bridged: lavaBridged(), lowest: f.lowest, outcome: outcome.slice(0, 200), events: events.slice(0, 300) })}`);
    t.diagnostic(`${outcome}; ${lavaBridged()} blocks over the lava; lowest feet ${f.lowest.toFixed(2)}; ${events}`);
    try {
      if (size === 0) {
        assert.ok(bot.entity.position.x > CHANNEL.x1 + 1, `across: at x ${(bot.entity.position.x - P.x).toFixed(1)}; ${outcome}; ${events}`);
        // Over the bridge, not the way round (old5b's lb2: the line refused the bridge for the small cube and walked round, 48).
        assert.ok(lavaBridged() >= 3 && !/a magma_cube/.test(events), `the bridge, not refused for the cube: ${lavaBridged()} blocks over the lava; ${events}`);
        assert.ok(f.lowest > P.y - 0.5 && f.inLava === 0, `no fall: lowest feet ${f.lowest.toFixed(2)}`);
      } else {
        assert.ok(lavaBridged() <= 1, `${lavaBridged()} blocks placed over the lava with a medium magma cube 9 off; ${outcome}`);
      }
    } finally {
      // Made small first: a /kill splits a bigger cube as a death does.
      const box = `x=${P.x - 24},y=${P.y - 8},z=${P.z - 24},dx=68,dy=24,dz=48`;
      await run(`execute as @e[type=minecraft:magma_cube,${box}] run data merge entity @s {Size:0}`);
      await run(`kill @e[type=minecraft:magma_cube,${box}]`);
    }
  });
}
