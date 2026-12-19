// Round 14z (docs/phases/14z.md), no server: z14j-s1's end. goTo's boat (boatDrop.ts boatDown) judged its edges in one piece
// from the shelf over the lava sea and held the event loop 28 s; the server's keep-alive ran out. The kick's shelf
// (fixtures/sites/14z-z14j-s1-shelf, read from the kick's copy of the run's world), the bot where the loop was held, the
// vanilla profile; no pathfinder, so each edge it would walk to and lean out at is "could not get to the edge to look down".
// Line (boatJudgeKnobs.slices off) against fix: the same refusal, word for word, and the loop's longest hold.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { boatDown, boatJudgeKnobs, JUDGE_SLICE_MS } from "./boatDrop";
import type { ActionContext } from "./context";
import { ActionError } from "./errors";
import { VANILLA, setPerception } from "./perception";
import { readSite } from "./testing/siteFixture";
import { siteBot, siteWorld } from "./testing/siteWorld";

const SHELF = readSite("14z-z14j-s1-shelf");
const WORLD = siteWorld(SHELF, (_x, y) => (y <= 0 || y >= 127 ? "minecraft:bedrock" : y < 32 ? "minecraft:lava[level=0]" : "minecraft:air"));
/** Where the loop was held (the trace's loop_lag at [-120, 41, -20]): feet in (-120, 41, -21), on netherrack. */
const HELD_AT = new Vec3(-119.5, 41, -20.5);

function botAt(at: Vec3): Bot {
  const bot = siteBot(WORLD, at) as unknown as Record<string, unknown>;
  bot.game = { dimension: "minecraft:the_nether", serverViewDistance: 10, minY: 0, height: 256 };
  (bot.entity as Record<string, unknown>).onGround = true;
  (bot.entity as Record<string, unknown>).velocity = new Vec3(0, 0, 0);
  const slots: Array<{ name: string; count: number } | null> = new Array(46).fill(null);
  slots[36] = { name: "oak_boat", count: 2 };
  bot.inventory = { slots, items: () => slots.filter(Boolean) };
  bot.health = 20;
  bot.emit = () => true;
  bot.setControlState = () => undefined;
  bot.pathfinder = {};
  setPerception(bot as unknown as Bot, VANILLA);
  return bot as unknown as Bot;
}

/** boatDown toward the portal with the knob as given: its refusal, and the loop's longest hold while it ran (ms). */
async function judged(slices: boolean): Promise<{ said: string; heldMs: number }> {
  const bot = botAt(HELD_AT);
  const ctx = { bot, signal: new AbortController().signal, activity: { fighting: false } } as unknown as ActionContext;
  const was = boatJudgeKnobs.slices;
  boatJudgeKnobs.slices = slices;
  let last = performance.now();
  let heldMs = 0;
  const tick = (): void => {
    const now = performance.now();
    heldMs = Math.max(heldMs, now - last);
    last = now;
  };
  const timer = setInterval(tick, 5);
  try {
    const said = await boatDown(ctx, { toward: { x: -25, y: 33, z: 320 } }).then(
      (r) => `ok ${JSON.stringify(r)}`,
      (e: unknown) => (e instanceof ActionError ? `${e.code}: ${e.message}` : `error: ${String(e)}`)
    );
    tick();
    return { said, heldMs: Math.round(heldMs) };
  } finally {
    clearInterval(timer);
    boatJudgeKnobs.slices = was;
  }
}

test("14z: the knob is on by default, the slice the plugin's tick", () => {
  assert.equal(boatJudgeKnobs.slices, true);
  assert.equal(JUDGE_SLICE_MS, 40);
});

test("14z: from where z14j-s1's loop was held, the boat's edges judged in slices: the same refusal as in one piece, the loop held a fraction as long", { timeout: 120000 }, async (t) => {
  const line = await judged(false);
  const fix = await judged(true);
  t.diagnostic(`line: held ${line.heldMs} ms; fix: held ${fix.heldMs} ms; ${fix.said.slice(0, 300)}`);
  assert.match(line.said, /^failed: no safe boat drop here: /);
  assert.equal(fix.said, line.said, "the same edges judged, the same reasons");
  assert.ok(line.heldMs >= 1000, `the line held the loop ${line.heldMs} ms`);
  assert.ok(fix.heldMs * 4 <= line.heldMs, `the fix held it ${fix.heldMs} ms against the line's ${line.heldMs}`);
});
