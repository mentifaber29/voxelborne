// Round 10k: the standstill watch (standstill.ts): the rule, the declared waits, the repeats, the last line, and the
// watch on a bot without a server (a fake clock, the ticks by hand).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import {
  REPEAT_WITHIN_MS,
  STANDSTILL_MS,
  StandstillWatch,
  beginWait,
  callsToMatch,
  declaredWait,
  forgetStandstills,
  lastWord,
  repeatsOf,
  standstill,
  standstillOn,
  standstillWords,
  waitingOnPurpose,
  type StandstillReport
} from "./standstill";
import { standstillHint } from "../brain/render";

const still = (from: number, to: number, step = 1000, at = { x: 0, y: 64, z: 0 }): Array<{ t: number; x: number; y: number; z: number }> => {
  const out = [];
  for (let t = from; t <= to; t += step) out.push({ t, ...at });
  return out;
};

test("10k rule: not before the window has run, a stand once it has, a walk of 2 blocks in it is none", () => {
  assert.equal(standstill({ now: 29_000, since: 0, samples: still(0, 29_000) }), null, "29 s: not yet");
  const stood = standstill({ now: 30_000, since: 0, samples: still(0, 30_000) });
  assert.ok(stood, "30 s standing");
  assert.equal(stood.ms, 30_000);
  assert.equal(stood.moved, 0);
  // 2 blocks from where it is now within the window: no stand.
  const walked = still(0, 30_000).map((s) => (s.t < 10_000 ? { ...s, x: -2.1 } : s));
  assert.equal(standstill({ now: 30_000, since: 0, samples: walked }), null);
  // The window slides: a walk 31 s ago is out of it.
  const before = still(0, 40_000).map((s) => (s.t < 9_000 ? { ...s, x: -5 } : s));
  assert.ok(standstill({ now: 40_000, since: 0, samples: before }), "the walk before the window does not count");
});

test("10k rule: the shuffle of a stuck search (a block at each refused walk) stands; a held event loop does not", () => {
  // z9w-s3 121 to 122 min: 44,46,-276 to 44,47,-275 to 44,47,-274, a block every 20 s.
  const shuffle = still(0, 30_000).map((s) => ({ ...s, y: s.t >= 20_000 ? 65 : 64, z: s.t >= 10_000 ? 1 : 0 }));
  assert.ok(standstill({ now: 30_000, since: 0, samples: shuffle }), "1.4 blocks in 30 s stands");
  // Two samples in 30 s: the event loop was held, the bot could not move; no stand of the program's.
  assert.equal(standstill({ now: 30_000, since: 0, samples: [{ t: 0, x: 0, y: 64, z: 0 }, { t: 30_000, x: 0, y: 64, z: 0 }] }), null);
});

test("10k declared waits: the innermost that holds, ended once, also when the work throws", async () => {
  const bot = {} as Bot;
  assert.equal(declaredWait(bot), null);
  const endOuter = beginWait(bot, "mc.wait");
  let cooking = true;
  const endInner = beginWait(bot, "cooking at its station", () => cooking);
  assert.equal(declaredWait(bot), "cooking at its station");
  cooking = false;
  assert.equal(declaredWait(bot), "mc.wait", "an inner wait that does not hold leaves the outer");
  endInner();
  endInner();
  endOuter();
  assert.equal(declaredWait(bot), null);
  const throwing = beginWait(bot, "a wait whose test throws", () => {
    throw new Error("no world");
  });
  assert.equal(declaredWait(bot), null, "a test that throws holds not");
  throwing();
  await assert.rejects(waitingOnPurpose(bot, "a smelt", async () => {
    assert.equal(declaredWait(bot), "a smelt");
    throw new Error("the furnace is gone");
  }));
  assert.equal(declaredWait(bot), null, "ended with the throw");
});

test("10k repeats: the same call at the same place within minutes; another call, place, dimension or later is none", () => {
  const at = { x: 3304, y: 71, z: 8143 };
  const cut = { t: 600_000, position: at, dimension: "overworld", calls: ["gatherFood"] };
  const before = { t: 400_000, position: { x: 3306, y: 71, z: 8144 }, dimension: "overworld", calls: ["gatherFood"] };
  assert.equal(repeatsOf([before], cut).length, 1);
  assert.equal(repeatsOf([{ ...before, calls: ["goTo"] }], cut).length, 0, "another call");
  assert.equal(repeatsOf([{ ...before, position: { x: 3320, y: 71, z: 8143 } }], cut).length, 0, "16 blocks off");
  assert.equal(repeatsOf([{ ...before, dimension: "the_nether" }], cut).length, 0, "another dimension");
  assert.equal(repeatsOf([{ ...before, t: cut.t - REPEAT_WITHIN_MS - 1 }], cut).length, 0, "too long ago");
  assert.equal(repeatsOf([{ ...before, calls: [] }], { ...cut, calls: [] }).length, 1, "between calls both");
  assert.equal(repeatsOf([{ ...before, calls: ["findSpawner", "goTo"] }], { ...cut, calls: ["goTo"] }).length, 1, "a call in common");
});

test("10k last line: the latest failure in the window before the latest of any kind", () => {
  const lines = [
    { t: 1000, text: "spawner_search: walk to 253,69,840: unreachable: no path" },
    { t: 5000, text: "gather_food: {\"backToLoad\":\"failed\",\"why\":\"no path (the pathfinder found no move from here)\"}" },
    { t: 6000, text: "cook_watch: {\"back\":\"beef\"}" }
  ];
  assert.match(lastWord(lines, 0)?.text ?? "", /backToLoad/);
  assert.equal(lastWord(lines, 5500)?.text, "cook_watch: {\"back\":\"beef\"}", "no failure since: the latest");
  assert.equal(lastWord([], 0), null);
});

test("10k switch: the caller's word, MC_STANDSTILL on or off over it", () => {
  assert.equal(standstillOn(true, {}), true);
  assert.equal(standstillOn(undefined, {}), false);
  assert.equal(standstillOn(true, { MC_STANDSTILL: "off" }), false);
  assert.equal(standstillOn(undefined, { MC_STANDSTILL: "on" }), true);
});

// ---- the watch on a fake bot ---------------------------------------------------------------------------------------

interface FakeBot extends EventEmitter {
  entity: { position: Vec3 };
  inventory: { slots: Array<{ name: string; count: number } | null> };
  game: { dimension: string };
  usingHeldItem: boolean;
  isSleeping: boolean;
}

function fakeBot(): FakeBot {
  const bot = new EventEmitter() as FakeBot;
  bot.entity = { position: new Vec3(3303.5, 71, 8142.5) };
  bot.inventory = { slots: new Array(46).fill(null) };
  bot.inventory.slots[36] = { name: "beef", count: 5 };
  bot.game = { dimension: "overworld" };
  bot.usingHeldItem = false;
  bot.isSleeping = false;
  return bot;
}

function watchOn(bot: FakeBot, o: { calls?: string[]; busy?: () => boolean; at?: number } = {}): { watch: StandstillWatch; cuts: StandstillReport[]; clock: { t: number }; run: (ms: number, each?: (t: number) => void) => void } {
  const clock = { t: o.at ?? 1_000_000 };
  const cuts: StandstillReport[] = [];
  const watch = new StandstillWatch(bot as unknown as Bot, {
    now: () => clock.t,
    manual: true,
    programStart: clock.t,
    calls: () => o.calls ?? ["gatherFood"],
    reflexBusy: o.busy ?? (() => false),
    onCut: (r) => cuts.push(r)
  }).start();
  const run = (ms: number, each?: (t: number) => void): void => {
    const end = clock.t + ms;
    while (clock.t < end) {
      clock.t += 1000;
      each?.(clock.t);
      watch.tick();
    }
  };
  return { watch, cuts, clock, run };
}

test("10k watch: z10a-s5's stand in gatherFood is cut at 30 s, with the call, the place and its last line", () => {
  const bot = fakeBot();
  forgetStandstills(bot as unknown as Bot);
  const { cuts, run, watch } = watchOn(bot);
  bot.emit("gather_food", { backToLoad: "failed", why: "back to the furnace with 5 beef: no path from (3303.5, 71, 8142.5) (the pathfinder found no move from here)" });
  run(29_000);
  assert.equal(cuts.length, 0, "29 s: standing, not yet");
  run(2_000);
  assert.equal(cuts.length, 1, "cut at 30 s");
  const r = cuts[0];
  assert.equal(r.seconds, 30);
  assert.deepEqual(r.calls, ["gatherFood"]);
  assert.deepEqual(r.position, { x: 3303, y: 71, z: 8142 }, "the block it stands in");
  assert.match(r.lastLine?.text ?? "", /no move from here/);
  assert.equal(r.again, undefined);
  const words = standstillWords(r);
  assert.match(words, /^standstill: the bot stood still 30 s \(moved 0\.0 blocks\) at \(3303, 71, 8142\) in the overworld in mc\.gatherFood/);
  assert.doesNotMatch(words, /reflex/, "no reflex's hint for it (render.ts)");
  run(60_000);
  assert.equal(cuts.length, 1, "once");
  watch.stop();
  assert.equal(bot.listenerCount("gather_food"), 0, "its listeners gone");
});

test("10k watch: mc.wait for 60 s is never cut; standing on after it is, 30 s later", () => {
  const bot = fakeBot();
  forgetStandstills(bot as unknown as Bot);
  const { cuts, run } = watchOn(bot, { calls: ["wait"] });
  const end = beginWait(bot as unknown as Bot, "mc.wait");
  run(60_000);
  assert.equal(cuts.length, 0, "the model's own wait");
  end();
  run(29_000);
  assert.equal(cuts.length, 0);
  run(2_000);
  assert.equal(cuts.length, 1, "the stand after the wait");
});

test("10k watch: a wait stops the clock, it does not restart it: half a second of a hunt's wait between walks refused for 20 s hides no stand", () => {
  const bot = fakeBot();
  forgetStandstills(bot as unknown as Bot);
  const { cuts, run, clock } = watchOn(bot, { calls: ["pearlHunt"] });
  const t0 = clock.t;
  let end: (() => void) | null = null;
  run(60_000, (t) => {
    end?.();
    end = null;
    if ((t - t0) % 20_000 === 0) end = beginWait(bot as unknown as Bot, "the pearl hunt waiting for endermen");
  });
  assert.equal(cuts.length, 1, "cut");
  assert.equal(cuts[0].seconds, 30, "30 s of its own standing");
  assert.equal(cuts[0].programSeconds, 31, "one second of it a wait");
});

test("10k watch: the cooking wait counts only while its station is at hand (z10a-s5: the load out of reach)", () => {
  const bot = fakeBot();
  forgetStandstills(bot as unknown as Bot);
  let atHand = true;
  const { cuts, run } = watchOn(bot);
  const end = beginWait(bot as unknown as Bot, "cooking at its station", () => atHand);
  run(90_000);
  assert.equal(cuts.length, 0, "cooking at hand: 90 s, no cut");
  atHand = false;
  run(31_000);
  assert.equal(cuts.length, 1, "out of reach: cut");
  end();
});

test("10k watch: work in place is no stand (items, a dig, a hit near, the reflexes, asleep, another dimension)", () => {
  const cases: Array<[string, (bot: FakeBot, t: number) => void, (() => boolean)?]> = [
    ["the items change every 10 s (a dig, a craft, a bucket)", (bot, t) => {
      if (t % 10_000 === 0) bot.inventory.slots[37] = { name: "cobblestone", count: (bot.inventory.slots[37]?.count ?? 0) + 1 };
    }],
    ["a block dug every 10 s (no drop)", (bot, t) => {
      if (t % 10_000 === 0) bot.emit("diggingCompleted", {});
    }],
    ["a mob 3 blocks off hurt every 10 s", (bot, t) => {
      if (t % 10_000 === 0) bot.emit("entityHurt", { type: "mob", position: bot.entity.position.offset(3, 0, 0) });
    }],
    ["asleep", (bot) => {
      bot.isSleeping = true;
    }],
    ["the reflexes", () => undefined, () => true]
  ];
  for (const [what, each, busy] of cases) {
    const bot = fakeBot();
    forgetStandstills(bot as unknown as Bot);
    const { cuts, run } = watchOn(bot, busy ? { busy } : {});
    run(120_000, (t) => each(bot, t));
    assert.equal(cuts.length, 0, what);
  }
  // Another dimension (through a portal) starts the window over once.
  const traveller = fakeBot();
  forgetStandstills(traveller as unknown as Bot);
  const tr = watchOn(traveller, { calls: ["enterPortal"] });
  tr.run(31_000, (t) => {
    if (t === 1_020_000) traveller.game.dimension = "the_nether";
  });
  assert.equal(tr.cuts.length, 0, "the dimension changed at 20 s");
  tr.run(20_000);
  assert.equal(tr.cuts.length, 1, "30 s after it: cut");
  assert.equal(tr.cuts[0].dimension, "the_nether");
  // A shield held up in a program's call is no work (z10e-s3: mc.attack under a magma cube 4 up, "the shield up", 55 s).
  const shielded = fakeBot();
  forgetStandstills(shielded as unknown as Bot);
  const sh = watchOn(shielded, { calls: ["attack"] });
  shielded.usingHeldItem = true;
  sh.run(31_000);
  assert.equal(sh.cuts.length, 1, "the shield up and standing: cut");
  // A mob hurt far off, or a player near, is none of the bot's work.
  const bot = fakeBot();
  forgetStandstills(bot as unknown as Bot);
  const { cuts, run } = watchOn(bot);
  run(31_000, (t) => {
    if (t % 5_000 === 0) {
      bot.emit("entityHurt", { type: "mob", position: bot.entity.position.offset(12, 0, 0) });
      bot.emit("entityHurt", { type: "player", position: bot.entity.position.offset(1, 0, 0) });
    }
  });
  assert.equal(cuts.length, 1, "a mob 12 off and a player near: still a stand");
});

test("10k watch: a walk is no stand, the slow shuffle of a stuck search is", () => {
  const walker = fakeBot();
  forgetStandstills(walker as unknown as Bot);
  const w = watchOn(walker, { calls: ["goTo"] });
  w.run(120_000, (t) => {
    if (t % 10_000 === 0) walker.entity.position = walker.entity.position.offset(1, 0, 0);
  });
  assert.equal(w.cuts.length, 0, "a block every 10 s: 3 in 30 s");
  const shuffler = fakeBot();
  forgetStandstills(shuffler as unknown as Bot);
  const s = watchOn(shuffler, { calls: ["findFortress"] });
  s.run(31_000, (t) => {
    if (t % 20_000 === 0) shuffler.entity.position = shuffler.entity.position.offset(0, 0, 1);
  });
  assert.equal(s.cuts.length, 1, "a block every 20 s stands");
});

test("10k watch: a program's failed call is its last line; the second cut at the same place says it is a repeat", () => {
  const bot = fakeBot();
  forgetStandstills(bot as unknown as Bot);
  const first = watchOn(bot, { calls: ["attack"] });
  bot.emit("mc_call_error", { name: "goTo", message: "goTo (274, 63, 842): no path from (277.5, 65, 842.5) (the pathfinder found no move from here)" });
  first.run(31_000);
  assert.equal(first.cuts.length, 1);
  assert.match(first.cuts[0].lastLine?.text ?? "", /^mc\.goTo failed: .*no move from here/);
  assert.equal(first.cuts[0].again, undefined);
  const second = watchOn(bot, { calls: ["attack"], at: first.clock.t + 90_000 });
  second.run(31_000);
  assert.equal(second.cuts.length, 1);
  assert.deepEqual(second.cuts[0].again, { times: 1, minutesAgo: 2 });
  assert.match(standstillWords(second.cuts[0]), /stopped so at this place once before, 2 min ago, with the same call/);
  assert.match(standstillHint(second.cuts[0]), /^Woken again: mc\.attack stood still at this place 2 times within 2 min\. Do not run it here again as it was/);
  assert.match(standstillHint(first.cuts[0]), /^Woken by the standstill watch: the bot stood still 30 s in mc\.attack/);
});

test("10k watch: the window's time is STANDSTILL_MS", () => {
  assert.equal(STANDSTILL_MS, 30_000, "the owner's 30 seconds or so");
});

test("a cut between calls is matched by the call its fresh last line names (the coordinator's review, rev10k)", () => {
  const now = 100_000;
  assert.deepEqual(callsToMatch(["goTo"], null, now), ["goTo"]);
  assert.deepEqual(callsToMatch([], { text: "mc.goTo failed: goTo (9, 0, 0): no path from (0, 0, 0)", t: now - 200 }, now), ["goTo"]);
  assert.deepEqual(callsToMatch([], { text: "mc.goTo failed: ...", t: now - 9000 }, now), [], "a stale line names nothing");
  assert.deepEqual(callsToMatch([], { text: "waiting for nothing", t: now - 200 }, now), [], "a line of the program's own");
  const before = { t: now - 60_000, position: { x: 0, y: 64, z: 0 }, dimension: "overworld", calls: callsToMatch([], { text: "mc.goTo failed: x", t: now - 60_100 }, now - 60_000) };
  const cut = { t: now, position: { x: 0, y: 64, z: 0 }, dimension: "overworld", calls: ["goTo"] };
  assert.equal(repeatsOf([before], cut).length, 1, "between calls, then in the call: the same stand again");
});
