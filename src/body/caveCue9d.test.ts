// Round 9d: the cave cue said reliably (caves.ts withCaveCue, caveCue). z7d-s3 (the line 055c1fa): between its cues at
// 51.4 and 110.7 min, 15 of the model's mining calls (digDown toward -54, goTo) ended below ground cut by a reflex or in an
// error, and the cue ran only after a call that ended without one. Here, in memory, 7k's built
// cave (a closed room over a corridor 5 wide and 4 high round a block of stone, as bareCaves7k.itest.ts's): a call that
// ended in an error or was cut after moving the bot says the cave in the same events as a call that ended well; one
// that did not move the bot (a refusal at once) looks for none; the error goes on as it was. The words by the gear: in
// full gear the cave first for what is looked for, out of it the cave left alone (no seal while the call was cut).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { ActionContext } from "./context";
import { Mutex } from "./context";
import { ActionError } from "./errors";
import { CUE_MOVED_ON_ERROR, forgetCaveCues, withCaveCue } from "./caves";
import type { NewBodyEvent } from "./events";
import { siteBot, siteWorld } from "./testing/siteWorld";
import type { SiteFixture } from "./testing/fixtures/dumpSite";

/** 7k's cave at the origin's frame: the room (x 17-23, y 26-29, z 37-43) and the corridor round a block of stone at y 18-21. */
function inCave(x: number, y: number, z: number): boolean {
  if (x >= 17 && x <= 23 && y >= 26 && y <= 29 && z >= 37 && z <= 43) return true;
  const ring = x >= 8 && x <= 32 && y >= 18 && y <= 21 && z >= 28 && z <= 52;
  const block = x >= 13 && x <= 27 && z >= 33 && z <= 47;
  return ring && !block;
}
const fixture = { name: "9d-cave", dim: "overworld", from: "built", kept: { x0: 0, x1: 47, y0: 0, y1: 47, z0: 0, z1: 63 }, palette: [], rows: [] } as SiteFixture;
const world = siteWorld(fixture, (x, y, z) => (inCave(x, y, z) ? "minecraft:air" : "minecraft:stone"));
const solid = siteWorld(fixture, () => "minecraft:stone");

/** The room, where a call began; the corridor's north side, where it ended (the stair broke in there). */
const ROOM = new Vec3(20.5, 26, 40.5);
const CORRIDOR = new Vec3(20.5, 18, 29.5);

type Kit = "full" | "part";
/** A bot standing at `at` with `kit` worn: full (an iron chestplate, leggings and boots, a shield: 18) or part (7p's chestplate and boots and a shield: 13); a sword, food. */
function botIn(w: ReturnType<typeof siteWorld>, at: Vec3, kit: Kit): Bot {
  const slots: Array<{ name: string; count: number } | null> = new Array(46).fill(null);
  slots[6] = { name: "iron_chestplate", count: 1 };
  if (kit === "full") slots[7] = { name: "iron_leggings", count: 1 };
  slots[8] = { name: "iron_boots", count: 1 };
  slots[45] = { name: "shield", count: 1 };
  slots[36] = { name: "stone_sword", count: 1 };
  slots[37] = { name: "stone_pickaxe", count: 1 };
  slots[38] = { name: "cooked_beef", count: 8 };
  const bot = siteBot(w, at) as unknown as Record<string, unknown>;
  Object.assign(bot, {
    health: 20,
    food: 20,
    entities: {},
    emit: () => true,
    inventory: { slots, items: () => slots.slice(9).filter((s): s is { name: string; count: number } => !!s), inventoryStart: 9, inventoryEnd: 45 }
  });
  return bot as unknown as Bot;
}

function ctxOf(bot: Bot, aborted: boolean): { ctx: ActionContext; events: NewBodyEvent[] } {
  const events: NewBodyEvent[] = [];
  const controller = new AbortController();
  if (aborted) controller.abort("reflex flee: creeper 5.7 blocks away (the test's)");
  return { ctx: { bot, signal: controller.signal, hand: new Mutex(), activity: { fighting: false }, report: (e) => events.push(e) }, events };
}

const caveLines = (events: NewBodyEvent[]): string[] => events.flatMap((e) => (e.type === "reflex" && e.name === "cave" ? [e.detail] : []));

/** A call that began at `from` and, once the bot stands at `to`, ends: with `error` (rejected) or a value. */
async function call(bot: Bot, ctx: ActionContext, from: Vec3, to: Vec3, error: ActionError | null): Promise<{ value?: unknown; thrown?: unknown }> {
  bot.entity.position = from.clone();
  let settle!: (ok: boolean) => void;
  const run = new Promise<number>((resolve, reject) => {
    settle = (ok) => (ok ? resolve(1) : reject(error));
  });
  const wrapped = withCaveCue(ctx, run);
  bot.entity.position = to.clone();
  settle(error === null);
  try {
    return { value: await wrapped };
  } catch (thrown) {
    return { thrown };
  }
}

const cut = (): ActionError => new ActionError("aborted", "stopped: reflex flee: creeper 5.7 blocks away (the test's)");

test("9d: a call cut by a reflex after its stair broke into a cave: the cue in the same events, the error thrown on", async () => {
  const bot = botIn(world, ROOM, "full");
  forgetCaveCues(bot);
  const { ctx, events } = ctxOf(bot, true);
  const error = cut();
  const r = await call(bot, ctx, ROOM, CORRIDOR, error);
  assert.equal(r.thrown, error, "the call's own error, thrown on");
  const lines = caveLines(events);
  assert.equal(lines.length, 1, JSON.stringify(events));
  assert.match(lines[0], /^a cave opened here \(in sight: \d+ free cells[^)]*\)\. In full gear a cave is the better way to ore and lava than digging on/);
  assert.match(lines[0], /explore this one first: mc\.exploreCave\(\{ want: \{ lava: true \} \}\) for a lava lake for the cast portal, mc\.exploreCave\(\{ want: \{ iron: 20 \} \}\) for iron/);
});

test("9d: a call that ended in an error (not cut) after moving the bot: the cue as well", async () => {
  const bot = botIn(world, ROOM, "full");
  forgetCaveCues(bot);
  const { ctx, events } = ctxOf(bot, false);
  const error = new ActionError("timeout", "digging diorite did not finish within 6 s");
  const r = await call(bot, ctx, ROOM, CORRIDOR, error);
  assert.equal(r.thrown, error);
  assert.equal(caveLines(events).length, 1, JSON.stringify(events));
});

test("9d: a call refused before it moved the bot looks for no cave; one that ended well as before", async () => {
  const bot = botIn(world, CORRIDOR, "full");
  forgetCaveCues(bot);
  const { ctx, events } = ctxOf(bot, false);
  const near = CORRIDOR.offset(CUE_MOVED_ON_ERROR - 0.5, 0, 0);
  const refused = await call(bot, ctx, CORRIDOR, near, new ActionError("missing_kit", "a walk into an open cave refused (the test's)"));
  assert.ok(refused.thrown instanceof ActionError);
  assert.equal(caveLines(events).length, 0, "no look: the bot did not move");
  const ok = await call(bot, ctx, CORRIDOR, CORRIDOR, null);
  assert.equal(ok.value, 1);
  assert.equal(caveLines(events).length, 1, "after a call that ended well, as before (it need not move)");
});

test("9d: in solid rock no cue after a cut call either", async () => {
  const bot = botIn(solid, ROOM, "full");
  forgetCaveCues(bot);
  const { ctx, events } = ctxOf(bot, true);
  const r = await call(bot, ctx, ROOM, CORRIDOR, cut());
  assert.ok(r.thrown instanceof ActionError);
  assert.equal(caveLines(events).length, 0);
});

test("9d: out of full gear, a cut call's cue says the cave is left alone and what is missing, with no seal (the reflex has the bot)", async () => {
  const bot = botIn(world, ROOM, "part");
  forgetCaveCues(bot);
  const { ctx, events } = ctxOf(bot, true);
  const r = await call(bot, ctx, ROOM, CORRIDOR, cut());
  assert.ok(r.thrown instanceof ActionError);
  const lines = caveLines(events);
  assert.equal(lines.length, 1, JSON.stringify(events));
  assert.match(lines[0], /^a cave opened here \(in sight: \d+ free cells[^)]*\)\. Caves only in full gear: the cave is left alone until you have full gear \(13 of 18 points \(the armour worn and 5 for a shield\); iron leggings \(7 iron\)\), and mc\.exploreCave and walks into it are refused until then/);
  assert.doesNotMatch(lines[0], /sealed|mc\.exploreCave\(\{ want/);
});

test("9d: the same limits after a cut call: once within CUE_SPACING, and the look not again within 20 s and 8 blocks", async () => {
  const bot = botIn(world, ROOM, "full");
  forgetCaveCues(bot);
  const { ctx, events } = ctxOf(bot, true);
  await call(bot, ctx, ROOM, CORRIDOR, cut());
  await call(bot, ctx, ROOM, CORRIDOR.offset(4, 0, 0), cut());
  assert.equal(caveLines(events).length, 1, "said once here");
});
