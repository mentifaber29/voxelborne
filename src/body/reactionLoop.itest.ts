// Round stuck1 on the server (docs/phases/stuck1.md), the body's part: a chore that circles (reactionLoop.ts, the reflexes'
// choreHeld and noteLoop). Dieter's hole of 2026-12-08: below ground with no pickaxe, `dig_out` climbed him out, and what
// put him back below (the idle routine's hole, the clean-up of the climb's blocks) did so again and again, 118 times.
//
// The place: a closed pocket (3x3x3) in a block of dirt 9 across, DEPTH blocks of dirt over its ceiling, hanging in the sky
// away from the arena. The bot in the pocket with food and nothing to make a pickaxe of, the reflexes on, no program:
// `dig_out` climbs it out by hand in a few seconds. The test is what puts it back: when the climb has ended, the block is
// laid again and the bot set into the pocket, STARTS times. Then once more, and for WAIT_MS:
//   line: BRAIN_STUCK=watch (the check only looks): the climb begins a seventh time;
//   fix:  BRAIN_STUCK=on: it does not, the body has said "loop_hold" once, and the bot is still in the pocket.
// One MEASURE line an arm.
// Run with: npm run test:file -- src/body/reactionLoop.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { setStuck } from "../core/stuck";
import { undergroundAt } from "./gatherFood";
import { LOOP_RULES } from "./reactionLoop";
import { openArena, type Arena } from "./testing/arena";
import { fillIn, inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";

/** The dirt over the pocket: the cover that is "below ground" whatever the light says (gatherFood.ts DEEP_COVER). */
const DEPTH = 6;
const SITE = { x: 8700, z: 8700, floor: 150, half: 4 };
const TOP = SITE.floor + 3 + DEPTH;
/** How long the seventh climb is waited for (the tick looks for it every 2 s). */
const WAIT_MS = 30_000;
const CLIMB_MS = 90_000;

let arena: Arena;
const ow = (c: string): Promise<string> => inDim("overworld", c);

async function buildPlace(): Promise<void> {
  const { x, z, floor, half } = SITE;
  await fillIn("overworld", { x: x - half - 2, y: floor - 1, z: z - half - 2 }, { x: x + half + 2, y: TOP + 6, z: z + half + 2 }, "minecraft:air");
  await fillIn("overworld", { x: x - half, y: floor, z: z - half }, { x: x + half, y: TOP, z: z + half }, "minecraft:dirt");
  await fillIn("overworld", { x: x - 1, y: floor + 1, z: z - 1 }, { x: x + 1, y: floor + 3, z: z + 1 }, "minecraft:air");
  await ow(`kill @e[type=minecraft:item,x=${x - half - 2},y=${floor - 1},z=${z - half - 2},dx=${2 * half + 4},dy=${TOP - floor + 8},dz=${2 * half + 4}]`);
}

async function intoPocket(): Promise<void> {
  const bot = arena.bot;
  // What the climb dug is not carried into the next one (dirt is no pickaxe, but the same start each time is the case).
  await arena.cmd("clear {bot}");
  await arena.cmd("give {bot} minecraft:cooked_porkchop 16");
  await ow(`tp ${bot.username} ${SITE.x + 0.5} ${SITE.floor + 1} ${SITE.z + 0.5} 0 0`);
  await eventually(() => Math.abs(bot.entity.position.x - (SITE.x + 0.5)) < 0.3 && Math.abs(bot.entity.position.y - (SITE.floor + 1)) < 0.3 && bot.entity.onGround, "in the pocket", 20000);
  await eventually(() => arena.bot.inventory.items().some((i) => i.name === "cooked_porkchop"), "the food", 8000);
  await sleep(1000);
}

before(async () => {
  arena = await openArena("ChoreLoop");
  useArena(arena);
  await arena.cmd("difficulty easy");
  await ow(`forceload add ${SITE.x - SITE.half - 2} ${SITE.z - SITE.half - 2} ${SITE.x + SITE.half + 2} ${SITE.z + SITE.half + 2}`);
});

after(async () => {
  setStuck(null);
  arena?.body.reflexes.stop();
  await ow(`forceload remove ${SITE.x - SITE.half - 2} ${SITE.z - SITE.half - 2} ${SITE.x + SITE.half + 2} ${SITE.z + SITE.half + 2}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
});

// The fix first: the two arms share the bot's watch, and a finding begins its count anew, so the line starts from
// nothing after it (the fix's hold is not asked with watch).
for (const arm of ["fix", "line"] as const) {
  test(`stuck1 a climb out from below ground that begins again and again at one place: ${arm}`, async () => {
    // stuck4: "body" is what npm run agent runs with (the body's part acts, the model's watches).
    setStuck(arm === "fix" ? "body" : "watch");
    const bot = arena.bot;
    let begun = 0;
    const onStart = (r: { name: string }): void => {
      if (r.name === "dig_out") begun += 1;
    };
    (bot as unknown as { on(event: string, listener: (r: { name: string }) => void): void }).on("reaction_start", onStart);
    const cursor = arena.body.events.cursor();
    const t0 = Date.now();
    const climbs: number[] = [];
    try {
      for (let i = 1; i <= LOOP_RULES.starts; i++) {
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        await buildPlace();
        await intoPocket();
        assert.ok(undergroundAt(bot), `below ground in the pocket (climb ${i})`);
        const from = Date.now();
        arena.body.reflexes.start();
        await eventually(() => begun >= i, `climb ${i} begun`, 20_000);
        await eventually(() => bot.entity.position.y >= TOP - 0.5 && !undergroundAt(bot), `climb ${i} out under the sky`, CLIMB_MS);
        climbs.push(Math.round((Date.now() - from) / 1000));
      }
      // The seventh time below ground at the same place.
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      await buildPlace();
      await intoPocket();
      arena.body.reflexes.start();
      const until = Date.now() + WAIT_MS;
      while (Date.now() < until && begun <= LOOP_RULES.starts) await sleep(500);
    } finally {
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      (bot as unknown as { removeListener(event: string, listener: (r: { name: string }) => void): void }).removeListener("reaction_start", onStart);
    }
    const said = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" && e.name === "loop_hold" ? [String(e.detail)] : []));
    const data = { begun, climbs, seconds: Math.round((Date.now() - t0) / 1000), y: Math.floor(bot.entity.position.y), below: undergroundAt(bot), said: said.map((s) => s.slice(0, 160)) };
    console.log(`MEASURE stuck1 chore-loop ${arm} ${JSON.stringify(data)}`);
    assert.ok(Date.now() - t0 < LOOP_RULES.withinMs, `the ${LOOP_RULES.starts} climbs within the watch's five minutes: ${JSON.stringify(data)}`);
    if (arm === "line") {
      assert.equal(begun, LOOP_RULES.starts + 1, `watch: the climb begins a seventh time: ${JSON.stringify(data)}`);
      assert.equal(said.length, 0, "watch: the body says nothing");
    } else {
      assert.equal(begun, LOOP_RULES.starts, `on: the climb does not begin a seventh time: ${JSON.stringify(data)}`);
      assert.equal(said.length, 1, `on: said once: ${JSON.stringify(data)}`);
      assert.match(said[0], /^dig_out began 6 times in \d+ min round \(87\d\d, 15\d, 87\d\d\) for the same reason \(below ground with no pickaxe and nothing to make one/);
      assert.ok(undergroundAt(bot), "on: the bot is still in the pocket");
    }
  });
}
