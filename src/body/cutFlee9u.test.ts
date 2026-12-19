// Round 9u, the owner's word (2026-11-24): after 9m's watch cut a reaction that held the bot standing while mobs struck it,
// in danger the flight first, then the situation read as ever (from a group away, a single mob fought). The answer to a cut
// (hurtStanding.ts afterCut) and what the watch hands the reflexes for the bound on the flight after a cut (its window's
// start, one for a whole chain). The server test is cutFlee9u.itest.ts.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { bodyInWeb } from "./cobweb";
import { StandWatch, afterCut, hurtStanding } from "./hurtStanding";

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

test("afterCut: in danger by the tick's own readings (the group's flight, the low-health flight) the flight first; else, or when the flight after the last cut is cut again, the fight where it stands", () => {
  // 9m's answer, unchanged where nothing calls for a flight: one zombie at hand at health 16, two in the full kit at 20.
  assert.equal(afterCut({ group: false, low: false, ofCutFlight: false }), "fight");
  // The tick's group flight would run (5r: three zombies at hand and a skeleton in sight, armoured).
  assert.equal(afterCut({ group: true, low: false, ofCutFlight: false }), "flight");
  // The low-health flight would (9m's hang: 9.1 with two zombies within 8, fleeAt 12).
  assert.equal(afterCut({ group: false, low: true, ofCutFlight: false }), "flight");
  assert.equal(afterCut({ group: true, low: true, ofCutFlight: false }), "flight");
  // The bound: the flight after a cut cut in its turn (or ended where it began): the fight, in danger or not.
  for (const group of [false, true]) for (const low of [false, true]) assert.equal(afterCut({ group, low, ofCutFlight: true }), "fight", `group ${group}, low ${low}`);
  // In a cobweb (8y: 0.1 a second): no flight, the fight where it stands.
  for (const group of [false, true]) for (const low of [false, true]) assert.equal(afterCut({ group, low, ofCutFlight: false, webbed: true }), "fight", `webbed, group ${group}, low ${low}`);
  assert.equal(afterCut({ group: false, low: true, ofCutFlight: false, webbed: false }), "flight");
});

test("bodyInWeb: z6c-s3's cell in the broken spawner's webs (stuckWeb8y's \"web\") is in a web; a cell beside them, the box's edge short of one, not", () => {
  // stuckWeb8y's webs: (6282, -10..-9, -13871..-13870).
  const webs = new Set(["6282,-10,-13871", "6282,-10,-13870", "6282,-9,-13871", "6282,-9,-13870"]);
  const isWeb = (p: Vec3): boolean => webs.has(`${p.x},${p.y},${p.z}`);
  assert.equal(bodyInWeb(isWeb, { x: 6282.5, y: -9.3, z: -13870.2 }), true, "the run's place: the feet in a web");
  assert.equal(bodyInWeb(isWeb, { x: 6282.5, y: -11, z: -13870.5 }), true, "below them: the head in a web");
  assert.equal(bodyInWeb(isWeb, { x: 6284.5, y: -10, z: -13871.5 }), false, "the nook beside them");
  // The box 0.6 across: at x 6283.31 its west edge is at 6283.01, short of the web's cell (6282..6283).
  assert.equal(bodyInWeb(isWeb, { x: 6283.31, y: -10, z: -13870.5 }), false);
  assert.equal(bodyInWeb(isWeb, { x: 6283.29, y: -10, z: -13870.5 }), true);
  // On the ground above them (feet at -8): none.
  assert.equal(bodyInWeb(isWeb, { x: 6282.5, y: -8, z: -13870.5 }), false);
});

test("hurtStanding with `from` (the flight after a cut): under 2.5 from where it began it stands, however it moves about; away from there, or any other reaction, as 9m's", () => {
  const now = 1_000_000;
  const since = now - 2100;
  // The fix's "group" rep 1 of the first round: the way out through the water at the water's edge, 0.6 to and fro in
  // each 2 s (9m's watch: no cut), hit 2 times.
  const jiggle = [];
  for (let t = now - 2000, i = 0; t <= now; t += 100, i++) jiggle.push({ t, x: 10259.5 + (i % 6 < 3 ? 0.3 : -0.3), y: 62.2, z: 6119.5 });
  const hits = [now - 1100, now - 200];
  assert.equal(hurtStanding({ now, since, samples: jiggle, hits, deliberateAt: 0 }), null, "9m's rule: it moved 0.6");
  const from = { x: 10259.8, y: 62.2, z: 6119.5, within: 2.5 };
  assert.match(hurtStanding({ now, since, samples: jiggle, hits, deliberateAt: 0, from }) ?? "", /^0\.\d from where the flight began after 2\.1 s, hit 2 times by a mob in 2 s$/);
  // Away from there (3 blocks on), the same jiggle: no cut.
  assert.equal(hurtStanding({ now, since, samples: jiggle, hits, deliberateAt: 0, from: { ...from, x: from.x - 3 } }), null);
  // Still the window's rules: one hit, a flight younger than 2 s, a deliberate stand in the window: no cut.
  assert.equal(hurtStanding({ now, since, samples: jiggle, hits: [now - 200], deliberateAt: 0, from }), null);
  assert.equal(hurtStanding({ now, since: now - 1500, samples: jiggle, hits, deliberateAt: 0, from }), null);
  assert.equal(hurtStanding({ now, since, samples: jiggle, hits, deliberateAt: now - 500, from }), null);
});

test("StandWatch hands its cut the window's start: its own for a reaction alone, the first's for a chain (the bound on the flight after a cut)", async () => {
  const bot = standingBot();
  const cuts: Array<{ why: string; since: number }> = [];
  const alone = new StandWatch(bot, "flee", () => null, (why, since) => cuts.push({ why, since })).start();
  try {
    await sleep(2000);
    alone.hit();
    await sleep(300);
    alone.hit();
    await Promise.race([alone.cut, sleep(500)]);
    assert.equal(cuts.length, 1);
    assert.equal(cuts[0].since, alone.since);
  } finally {
    alone.stop();
  }
  // A flight of 0.3 s (the flight after a cut that ends at once), the next begun 0.5 s later carrying its window, cut: the
  // first one's start, so the reflexes read the cut as of the flight after the cut.
  const first = new StandWatch(bot, "flee", () => null, () => cuts.push({ why: "first", since: -1 })).start();
  await sleep(300);
  first.hit();
  first.stop();
  const carry = first.carry();
  await sleep(500);
  const second = new StandWatch(bot, "flee", () => null, (why, since) => cuts.push({ why, since }), carry).start();
  try {
    await sleep(1400);
    second.hit();
    await Promise.race([second.cut, sleep(500)]);
    assert.equal(cuts.length, 2, "the chain cut once");
    assert.equal(cuts[1].since, first.since);
    assert.notEqual(first.since, alone.since);
  } finally {
    second.stop();
  }
});

/** A bot that stands where it is, for the watch. */
function standingBot(): Bot {
  const bot = new EventEmitter() as unknown as Bot;
  (bot as unknown as { entity: unknown }).entity = { position: { x: 0.5, y: 64, z: 0.5 } };
  return bot;
}
