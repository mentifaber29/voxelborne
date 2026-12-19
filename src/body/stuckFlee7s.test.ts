// Round 7s: the flight that stood still with a zombie at its back (flightStall.ts, reflexes.ts retreat's leg within
// RETREAT_ACROSS), the shield rule for the zombie kind (shield.ts shieldedPlain), worn-out armour in the care's read
// (caution.ts wornOut, careGearOf). The server test is stuckFlee7s.itest.ts.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { WORN_OUT_BELOW, careGearOf, cautionFor, gearOf, wornOut } from "./caution";
import { STALL_MOVE, STALL_MS, StallWatch, movedWithin, stalledIn, type Sample } from "./flightStall";
import { RETREAT_ACROSS, wayBack } from "./reflexes";
import { PLAIN_REACH_ACROSS, SWUNG_WITHIN, plainWindow, shieldKind, shieldedPlain } from "./shield";

const still = (from: number, to: number, step = 100, at = { x: 0, y: 64, z: 0 }): Sample[] => {
  const out: Sample[] = [];
  for (let t = from; t <= to; t += step) out.push({ t, ...at });
  return out;
};

test("movedWithin: the farthest the bot got from where it is now, in the window only", () => {
  const samples: Sample[] = [{ t: 0, x: -5, y: 64, z: 0 }, ...still(600, 2000)];
  assert.equal(movedWithin(samples, 2000, 1000), 0, "standing for the last second (the step 2 s ago is out of the window)");
  assert.equal(movedWithin(samples, 2000, 2500), 5, "the step within a wider window");
  const walking: Sample[] = Array.from({ length: 11 }, (_, k) => ({ t: 1000 + k * 100, x: k * 0.4, y: 64, z: 0 }));
  assert.ok(Math.abs(movedWithin(walking, 2000, 1000) - 4) < 1e-9, "a walk of 4 in the second");
});

test("stalledIn: a leg that got under 0.75 in its last second stands still; a moving one, or one younger than a second, not", () => {
  assert.equal(stalledIn(still(0, 1200), 1200, 0), true, "standing 1.2 s");
  assert.equal(stalledIn(still(0, 900), 900, 0), false, "the leg 0.9 s old: not yet");
  const walking: Sample[] = Array.from({ length: 13 }, (_, k) => ({ t: k * 100, x: k * 0.2, y: 64, z: 0 }));
  assert.equal(stalledIn(walking, 1200, 0), false, "2 blocks a second: progress");
  const creeping: Sample[] = Array.from({ length: 13 }, (_, k) => ({ t: k * 100, x: k * 0.05, y: 64, z: 0 }));
  assert.equal(stalledIn(creeping, 1200, 0), true, "0.5 a second (pushed about by blows): standing");
  // The samples before the leg began are not the leg's: a run, then a new leg that stands.
  const runThenStand: Sample[] = [...Array.from({ length: 10 }, (_, k) => ({ t: k * 100, x: k * 0.5, y: 64, z: 0 })), ...still(1000, 2100, 100, { x: 4.5, y: 64, z: 0 })];
  assert.equal(stalledIn(runThenStand, 2100, 1000), true, "the new leg stood 1.1 s");
  assert.equal(stalledIn(runThenStand, 1500, 1000), false, "the new leg 0.5 s old");
  // A tower's steps rise a block in about half a second: progress.
  const tower: Sample[] = Array.from({ length: 13 }, (_, k) => ({ t: k * 100, x: 0, y: 64 + Math.floor(k / 5), z: 0 }));
  assert.equal(stalledIn(tower, 1200, 0), false, "up a tower");
  assert.ok(STALL_MS === 1000 && STALL_MOVE === 0.75);
});

/** A fake bot for the watch: a position to move, health events. */
function watchBot(): Bot & { position: Vec3 } {
  const bot = new EventEmitter() as unknown as Bot & { position: Vec3 };
  const position = new Vec3(0.5, 64, 0.5);
  Object.assign(bot, { health: 11, entity: { position }, position });
  return bot;
}

test("StallWatch: a leg standing a second with a zombie at hand is cut once and said; with none at hand not, a hit or no hit; a hit standing still is counted", (t) => {
  t.mock.timers.enable({ apis: ["Date", "setInterval"], now: 10000 });
  const bot = watchBot();
  let atHand = [{ id: 1, name: "zombie", kind: "hostile", distance: 0.6, position: { x: 1, y: 64, z: 0.5 } }];
  const watch = new StallWatch(bot, () => atHand as never).start();
  try {
    watch.leg("the way back");
    t.mock.timers.tick(500);
    assert.equal(watch.check(), null, "half a second in");
    t.mock.timers.tick(600);
    const why = watch.check();
    assert.match(why ?? "", /^the way back: 0\.0 in 1\.1 s, zombie 0\.6 off$/);
    assert.equal(watch.count, 1);
    assert.equal(watch.check(), null, "the window starts again after a cut");
    // A hit while standing: counted as one standing still.
    (bot as unknown as { health: number }).health = 9.9;
    bot.emit("health");
    assert.equal(watch.hits, 1);
    assert.equal(watch.stillHits, 1);
    // The next leg runs: no cut, and a hit on the run is no hit standing still.
    watch.leg("to dry open ground");
    for (let k = 0; k < 12; k++) {
      bot.position.x += 0.4;
      t.mock.timers.tick(100);
    }
    assert.equal(watch.check(), null, "running");
    (bot as unknown as { health: number }).health = 8.8;
    bot.emit("health");
    assert.equal(watch.hits, 2);
    assert.equal(watch.stillHits, 1);
    // Standing with nothing at hand: no cut, with a hit in that second neither (an arrow on a slow climb, 7j's stair).
    atHand = [];
    watch.leg("a leg away");
    t.mock.timers.tick(1500);
    assert.equal(watch.check(), null, "nothing at hand");
    (bot as unknown as { health: number }).health = 7.7;
    bot.emit("health");
    assert.equal(watch.check(), null, "a hit, nothing at hand");
    assert.equal(watch.count, 1);
    assert.match(watch.text(), /^stood still 1 time with a mob at hand, another way each time \(the way back: .*\); hit 2 times standing still \(of 3 hits in the flight\)$/);
  } finally {
    watch.stop();
  }
});

test("StallWatch: nothing said for a flight that never stood still", () => {
  const bot = watchBot();
  const watch = new StallWatch(bot, () => []);
  assert.equal(watch.text(), "");
});

// ---- the retreat's leg within RETREAT_ACROSS (z1w-s1) ----

test("wayBack within RETREAT_ACROSS: the trail's far end 27 across on the hilltop is left for the farthest point within 22", () => {
  // z1w-s1's kind: along the hilltop from 27 south to the shaft's top, down the shaft to its foot, a step west.
  const trail: Array<{ x: number; y: number; z: number }> = [];
  for (let z = 28; z >= 2; z--) trail.push({ x: 0.5, y: 14, z: z + 0.5 });
  for (let y = 14; y >= 1; y--) trail.push({ x: 0.5, y, z: 1.5 });
  const here = { x: -0.5, y: 1, z: 1.5 };
  trail.push(here);
  const zombies = [{ position: { x: -1.7, y: 1, z: 1.2 } }, { position: { x: -0.3, y: 1, z: -0.7 } }];
  assert.equal(wayBack(trail, here, zombies)?.p.z, 28.5, "the line: the far end, 27 across");
  const capped = wayBack(trail, here, zombies, RETREAT_ACROSS);
  assert.ok(capped, "a point within the cap");
  assert.ok(Math.hypot(capped!.p.x - here.x, capped!.p.z - here.z) <= RETREAT_ACROSS, `within ${RETREAT_ACROSS} across`);
  assert.equal(capped!.p.z, 22.5, "the farthest within 22 across (21 along, 1 aside)");
  assert.equal(RETREAT_ACROSS, 22);
});

// ---- the shield for the zombie kind ----

test("the zombie kind by the shield rule (7s); its kind still plain for the group read; not a drowned, a spider, a husk with an axe", () => {
  for (const name of ["zombie", "husk", "zombie_villager"]) {
    assert.equal(shieldedPlain({ name }), true, name);
    assert.equal(shieldKind({ name }), "plain", `${name} stays plain`);
  }
  for (const name of ["drowned", "spider", "cave_spider", "creeper", "skeleton", "wither_skeleton"]) assert.equal(shieldedPlain({ name }), false, name);
  assert.equal(shieldedPlain({ name: "zombie", heldItem: { name: "iron_axe" } }), false, "a zombie with an axe: the axe's rule");
});

// ---- worn-out armour in the care's read ----

const piece = (name: string, max: number, left: number): { name: string; count: number; maxDurability: number; durabilityUsed: number } => ({ name, count: 1, maxDurability: max, durabilityUsed: Math.round(max * (1 - left)) });

function gearBot(pieces: Array<ReturnType<typeof piece> | null>, shield = true): Bot {
  const slots: Array<unknown> = new Array(46).fill(null);
  pieces.forEach((p, i) => (slots[5 + i] = p));
  slots[36] = { name: "stone_sword", count: 1 };
  if (shield) slots[45] = { name: "shield", count: 1 };
  return { inventory: { slots, items: () => slots.slice(9, 45).filter((s) => s !== null) } } as unknown as Bot;
}

test("wornOut: under 15 % of its durability left; a piece with no durability never", () => {
  assert.equal(WORN_OUT_BELOW, 0.15);
  assert.equal(wornOut(piece("iron_boots", 195, 0.05)), true, "5 %");
  assert.equal(wornOut(piece("golden_helmet", 77, 0.14)), true, "14 %");
  assert.equal(wornOut(piece("iron_chestplate", 240, 0.23)), false, "23 %");
  assert.equal(wornOut({ maxDurability: 0, durabilityUsed: 0 }), false, "no durability");
  assert.equal(wornOut(null), false);
});

test("z1o-open-s7's armour in the care's read: the pieces near their end left out (20 to 11 with the shield: part at night), whole armour full", () => {
  const worn = gearBot([piece("golden_helmet", 77, 0.14), piece("iron_chestplate", 240, 0.23), piece("iron_leggings", 225, 0.18), piece("iron_boots", 195, 0.05)]);
  const whole = gearBot([piece("golden_helmet", 77, 0.92), piece("iron_chestplate", 240, 0.95), piece("iron_leggings", 225, 0.95), piece("iron_boots", 195, 0.94)]);
  assert.equal(gearOf(worn).armour, 15, "gearOf (the caves', the killing ground's) as before: by the pieces");
  const g = careGearOf(worn);
  assert.equal(g.armour, 11, "the chestplate and leggings only");
  assert.equal(g.wornOut, 2);
  const night = cautionFor({ night: true, gear: g });
  assert.equal(night.armour, "part");
  assert.match(night.words, /armour 11 \(2 worn-out pieces not counted\) and a shield \(16\)/);
  assert.equal(cautionFor({ night: true, gear: careGearOf(whole) }).armour, "full");
  assert.equal(careGearOf(whole).wornOut, undefined);
  // At the defend's start (294.01) only the boots were under 15 %: 13 and the shield, still full.
  const start = gearBot([piece("golden_helmet", 77, 0.23), piece("iron_chestplate", 240, 0.26), piece("iron_leggings", 225, 0.21), piece("iron_boots", 195, 0.09)]);
  assert.equal(careGearOf(start).armour, 13);
  assert.equal(cautionFor({ night: true, gear: careGearOf(start) }).armour, "full");
});

test("plainWindow: the shield comes down only while no zombie at hand can strike (7s)", () => {
  const now = 10000;
  assert.equal(plainWindow([{ across: 1.2, dy: 0, swung: now - 100 }], now), true, "it just swung: its next blow a second off");
  assert.equal(plainWindow([{ across: 1.2, dy: 0, swung: now - 900 }], now), false, "its time nearly up, within its reach: the shield stays up");
  assert.equal(plainWindow([{ across: 1.2, dy: 0, swung: 0 }], now), false, "within its reach, never seen to swing");
  assert.equal(plainWindow([{ across: 2.6, dy: 0, swung: 0 }], now), true, "2.6 across, coming: out of its reach, struck as it comes");
  assert.equal(plainWindow([{ across: 1, dy: -2, swung: 0 }], now), true, "2 below the feet (a pillar's foot): no reach up");
  assert.equal(plainWindow([{ across: 1.2, dy: 0, swung: now - 100 }, { across: 1.4, dy: 0, swung: now - 900 }], now), false, "the other's blow due: the shield stays up");
  assert.equal(plainWindow([{ across: 1.2, dy: 0, swung: now - 100 }, { across: 1.4, dy: 0, swung: now - 300 }], now), true, "both swung lately");
  assert.equal(plainWindow([{ across: 1.2, dy: 0, swung: now - 100 }, { across: 3.5, dy: 0, swung: 0 }], now), true, "the other 3.5 off");
  assert.equal(PLAIN_REACH_ACROSS, 2);
  assert.equal(SWUNG_WITHIN, 700);
});
