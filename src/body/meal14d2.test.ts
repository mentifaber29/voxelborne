// Round 14d2 (docs/phases/14d2.md): food.ts eat when mineflayer's consume() resolves at the use's start (a slot update
// after it: its heldItemChanged listener finishes the eating task on any) and the server's meal lands 1.6 s and more after
// the use began (14d's portal meal, z11l-s5: the bar up 50 ms after "did not rise"). On the line (MEAL_HELD=off) eat says
// "did not rise" and lets go of the hand while the server still eats; with the fix it holds the hand until the meal is
// eaten (MEAL_MS from the use's start at most), and a cut lets the use go. The server test is meal14d2.itest.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import minecraftData from "minecraft-data";
import { Mutex, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { MEAL_MS, eat } from "./food";

const mcData = minecraftData("1.21.11");
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** A bot at food 14 holding 26 cooked beef; its consume() resolves at once and the "server" eats `landsMs` after the use. */
function earlyBot(landsMs: number | null): Bot & { deactivated: number; uses: number } {
  const beef = { name: "cooked_beef", count: 26, type: mcData.itemsByName.cooked_beef.id };
  const slots: Array<typeof beef | null> = new Array(46).fill(null);
  slots[36] = beef;
  const bot = {
    food: 14,
    health: 20,
    registry: mcData,
    usingHeldItem: false,
    quickBarSlot: 0,
    deactivated: 0,
    uses: 0,
    inventory: { slots, items: () => slots.filter(Boolean) },
    get heldItem() {
      return slots[36];
    },
    consume: async (): Promise<void> => {
      bot.uses += 1;
      bot.usingHeldItem = true;
      const use = bot.uses;
      if (landsMs !== null)
        setTimeout(() => {
          if (bot.uses !== use || bot.deactivated > 0) return;
          bot.food = Math.min(20, bot.food + 8);
          beef.count -= 1;
          bot.usingHeldItem = false;
        }, landsMs);
      // mineflayer: a slot update a tick after the use finishes the eating task (inventory.js, heldItemChanged).
      await sleep(60);
      bot.usingHeldItem = false;
    },
    deactivateItem: (): void => {
      bot.deactivated += 1;
      bot.usingHeldItem = false;
    }
  };
  return bot as unknown as Bot & { deactivated: number; uses: number };
}

const ctxOf = (bot: Bot, signal = new AbortController().signal): ActionContext => ({ bot, signal, hand: new Mutex(), activity: { fighting: false } });

async function withKnob<T>(value: string | undefined, fn: () => Promise<T>): Promise<T> {
  const was = process.env.MEAL_HELD;
  if (value === undefined) delete process.env.MEAL_HELD;
  else process.env.MEAL_HELD = value;
  try {
    return await fn();
  } finally {
    if (was === undefined) delete process.env.MEAL_HELD;
    else process.env.MEAL_HELD = was;
  }
}

test("14d2 eat: consume() resolved at the use's start, the server's meal at 1.75 s: the line says 'did not rise', the fix eats", async () => {
  assert.equal(MEAL_MS, 4000);
  // The line (MEAL_HELD=off): 1.5 s after consume() resolved, before the meal lands.
  await withKnob("off", async () => {
    const bot = earlyBot(1750);
    const t0 = Date.now();
    await assert.rejects(eat(ctxOf(bot)), (e: unknown) => e instanceof ActionError && /ate cooked_beef, but the hunger bar did not rise \(still 14\/20\)/.test(e.message));
    const ms = Date.now() - t0;
    assert.ok(ms >= 1500 && ms < 1740, `given up before the meal landed (${ms} ms)`);
    await sleep(300);
    assert.equal(bot.food, 20, "the server's meal went on and landed after the error (z11l-s5)");
  });
  // The fix: the hand held until the meal is eaten.
  await withKnob(undefined, async () => {
    const bot = earlyBot(1750);
    const ctx = ctxOf(bot);
    const t0 = Date.now();
    let handFreeAt = 0;
    const meal = eat(ctx);
    await sleep(200);
    // Another user of the hand (a reflex's meal, a shield, a dig) waits for it while the server eats.
    const other = ctx.hand.run(async () => {
      handFreeAt = Date.now() - t0;
    });
    const r = await meal;
    await other;
    assert.deepEqual(r, { ate: "cooked_beef", food: 20 });
    assert.ok(handFreeAt >= 1700, `the hand held until the meal was eaten (free at ${handFreeAt} ms)`);
    assert.equal(bot.uses, 1);
    assert.equal(bot.deactivated, 0);
  });
});

test("14d2 eat: a slow server's meal (3.5 s after the use) is waited for; a use the server never ate gives up at MEAL_MS; a cut lets the use go", async () => {
  // Under load: the 32 ticks take longer.
  const slow = earlyBot(3500);
  assert.equal((await eat(ctxOf(slow))).food, 20);
  // Never eaten (the use refused): 'did not rise' once MEAL_MS from the use's start is up, not later.
  const never = earlyBot(null);
  const t0 = Date.now();
  await assert.rejects(eat(ctxOf(never)), /did not rise \(still 14\/20\)/);
  const ms = Date.now() - t0;
  assert.ok(ms >= MEAL_MS - 100 && ms < MEAL_MS + 600, `given up at MEAL_MS (${ms} ms)`);
  // Cut while the server eats (a reflex's abort): aborted at once, the use let go, the hand free.
  const cut = earlyBot(1750);
  const controller = new AbortController();
  const ctx = ctxOf(cut, controller.signal);
  const meal = eat(ctx);
  setTimeout(() => controller.abort("a hit"), 500);
  const t1 = Date.now();
  await assert.rejects(meal, (e: unknown) => e instanceof ActionError && e.code === "aborted");
  assert.ok(Date.now() - t1 < 800, "at the cut");
  assert.equal(cut.deactivated, 1, "the use let go");
  assert.equal(ctx.hand.locked, false);
  await sleep(1400);
  assert.equal(cut.food, 14, "nothing eaten after the cut");
});
