// Round 12k (docs/phases/12k.md): the standstill watch (10k, standstill.ts) and work undone. 11t's course drill: on a pillar
// in a ravine's slot the walk's plan dug its block and placed it again every 2.7 s for 263 s (the bot between 147 and
// 149.25 on the spot); every dig and every placement changed the items carried and restarted the window, and the watch
// never cut it. The owner's rule (10k): never stand about; the watch wakes the model after about 30 s.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { forgetStandstills, StandstillWatch, type StandstillReport } from "./standstill";

interface FakeBot extends EventEmitter {
  entity: { position: Vec3 };
  inventory: { slots: Array<{ name: string; count: number } | null> };
  game: { dimension: string };
}

function fakeBot(): FakeBot {
  const bot = new EventEmitter() as FakeBot;
  bot.entity = { position: new Vec3(9078.5, 148, 9110.5) };
  bot.inventory = { slots: new Array(46).fill(null) };
  bot.inventory.slots[36] = { name: "cobblestone", count: 40 };
  bot.inventory.slots[37] = { name: "iron_pickaxe", count: 1 };
  bot.game = { dimension: "overworld" };
  return bot;
}

/** The watch on a fake clock, looked at every second (each tick: `each` first, with the second since the start). */
function watched(bot: FakeBot): { cuts: StandstillReport[]; run: (seconds: number, each: (s: number) => void) => number | null } {
  const clock = { t: 1_000_000 };
  const cuts: StandstillReport[] = [];
  const watch = new StandstillWatch(bot as unknown as Bot, { now: () => clock.t, manual: true, programStart: clock.t, calls: () => ["goTo"], reflexBusy: () => false, onCut: (r) => cuts.push(r) }).start();
  let s = 0;
  return {
    cuts,
    run: (seconds, each) => {
      for (let i = 0; i < seconds; i++) {
        clock.t += 1000;
        s += 1;
        each(s);
        watch.tick();
        if (cuts.length > 0) return s;
      }
      return null;
    }
  };
}

const cobble = (bot: FakeBot, n: number): void => {
  bot.inventory.slots[36] = { name: "cobblestone", count: n };
};

test("12k the course's pillar loop (the plan's block dug and placed again, the bot 147 to 149.25 on the spot): cut about 30 s after the first dig, not 263 s on", () => {
  const bot = fakeBot();
  forgetStandstills(bot as unknown as Bot);
  const { cuts, run } = watched(bot);
  // A cycle of 3 s as the drill's: the dig of the pillar's top (the bot down to 147, the block picked up), the tower step
  // placing it again (back on 148), the tower's jump to 149.25.
  const at = run(120, (s) => {
    const phase = s % 3;
    if (phase === 0) {
      bot.emit("diggingCompleted", { position: new Vec3(9078, 147, 9110) });
      cobble(bot, 41);
      bot.entity.position = new Vec3(9078.5, 147, 9110.5);
    } else if (phase === 1) {
      cobble(bot, 40);
      bot.entity.position = new Vec3(9078.5, 148, 9110.5);
    } else bot.entity.position = new Vec3(9078.5, 149.2, 9110.5);
  });
  assert.ok(at !== null && at >= 32 && at <= 38, `cut at ${at} s`);
  assert.ok(cuts[0].moved < 2, `moved ${cuts[0].moved}`);
});

const changed = (bot: FakeBot, x: number, y: number, z: number, full: boolean): void => {
  bot.emit("blockUpdate", { position: new Vec3(x, y, z), boundingBox: full ? "empty" : "block" }, { position: new Vec3(x, y, z), boundingBox: full ? "block" : "empty" });
};

test("12k the loop as the server drill had it (WALK_UNDO_HOLD=off): the dug block's drop off the pillar's top, the items one down at every cycle; the blocks come and gone at the same cells: cut about 30 s after the first dig", () => {
  const bot = fakeBot();
  forgetStandstills(bot as unknown as Bot);
  const { cuts, run } = watched(bot);
  let carried = 40;
  const at = run(120, (s) => {
    const phase = s % 3;
    if (phase === 0) {
      changed(bot, 9078, 147, 9110, false);
      bot.emit("diggingCompleted", { position: new Vec3(9078, 147, 9110) });
      bot.entity.position = new Vec3(9078.5, 147, 9110.5);
    } else if (phase === 1) {
      changed(bot, 9078, 147, 9110, true);
      bot.entity.position = new Vec3(9078.5, 148, 9110.5);
    } else {
      // The placement's items a look later (another packet).
      cobble(bot, --carried);
      bot.entity.position = new Vec3(9078.5, 149.2, 9110.5);
    }
  });
  assert.ok(at !== null && at >= 32 && at <= 38, `cut at ${at} s`);
});

test("12k work that goes on is still work: a tunnel's digs at new cells, a bridge's placements (the items down each time), a mine's finds (up each time)", () => {
  const cases: Array<[string, (bot: FakeBot, s: number) => void]> = [
    ["a dig at a new cell every 3 s, the block picked up then placed behind (the items alternate)", (bot, s) => {
      if (s % 3 === 0) {
        bot.emit("diggingCompleted", { position: new Vec3(9078 + s, 147, 9110) });
        cobble(bot, 41);
      } else if (s % 3 === 1) cobble(bot, 40);
    }],
    ["a block placed every 2 s (a wall round it, the items down each time)", (bot, s) => {
      if (s % 2 === 0) cobble(bot, 40 - s / 2);
    }],
    ["a block placed at a new cell round it every 2 s, the items a look later", (bot, s) => {
      if (s % 2 === 0) changed(bot, 9076 + (s % 6), 148 + Math.floor(s / 6), 9112, true);
      else cobble(bot, 40 - (s - 1) / 2);
    }],
    ["a block dug and the drop lost, a new cell each 3 s (a tunnel at a cliff's face)", (bot, s) => {
      if (s % 3 === 0) {
        changed(bot, 9079, 148, 9110 + s, false);
        bot.emit("diggingCompleted", { position: new Vec3(9079, 148, 9110 + s) });
        bot.entity.position = new Vec3(9078.5, 148, 9110.5 + s / 3);
      }
    }],
    ["a find every 4 s (the items up each time)", (bot, s) => {
      if (s % 4 === 0) cobble(bot, 40 + s / 4);
    }]
  ];
  for (const [what, each] of cases) {
    const bot = fakeBot();
    forgetStandstills(bot as unknown as Bot);
    const { cuts, run } = watched(bot);
    run(70, (s) => each(bot, s));
    assert.equal(cuts.length, 0, what);
  }
});

test("12k the same items again after the window (a craft, then the count it had 40 s before) is a change: only what came back within STANDSTILL_MS is none", () => {
  const bot = fakeBot();
  forgetStandstills(bot as unknown as Bot);
  const { cuts, run } = watched(bot);
  run(70, (s) => {
    if (s === 5) cobble(bot, 39);
    if (s === 25) cobble(bot, 41);
    if (s === 50) cobble(bot, 40);
  });
  assert.equal(cuts.length, 0, "40 last seen 45 s before: work");
});

test("star1: the blocks dug count again after the pathfinder's reset while digging took every listener for them away", () => {
  const bot = fakeBot();
  forgetStandstills(bot as unknown as Bot);
  const { cuts, run } = watched(bot);
  // A room dug from one spot with a full inventory: the items the same, a new cell every 2 s; the reset at 5 s.
  run(70, (s) => {
    if (s === 5) (bot as unknown as { removeAllListeners(e: string, l: () => void): void }).removeAllListeners("diggingCompleted", () => undefined);
    if (s % 2 === 0) bot.emit("diggingCompleted", { position: new Vec3(9078 + s, 147, 9110) });
  });
  assert.equal(cuts.length, 0);
});
