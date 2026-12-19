// 7e (lowWater.ts): the air reflex's start by the health, and how deep a chase may take the eyes under water.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { airRunningOut } from "./underwater";
import { airWhy, depthUnderWater, diveAim, diveLimit, diveRefusal, drowningAtFor, HIT_BELOW, LOW_HEALTH_DIVE, SHALLOW_DIVE } from "./lowWater";

const key = (p: Vec3): string => `${p.x},${p.y},${p.z}`;
const block = (name: string): Block => ({ name, boundingBox: name === "water" || name === "air" ? "empty" : "block", getProperties: () => ({}) }) as unknown as Block;

/** Water from y 1 to `top` (its top at top + 8/9), stone at 0 and below, air above; `extra` sets single cells. */
function sea(top: number, extra: Record<string, string> = {}): (p: Vec3) => Block | null {
  return (p: Vec3) => {
    const named = extra[key(p)];
    if (named) return block(named);
    if (p.y <= 0) return block("stone");
    return block(p.y <= top ? "water" : "air");
  };
}

function botAt(feet: Vec3, health: number, oxygen: number, blockAt: (p: Vec3) => Block | null): Bot {
  return { health, oxygenLevel: oxygen, entity: { position: feet, velocity: new Vec3(0, 0, 0) }, inventory: { items: () => [] }, blockAt } as unknown as Bot;
}

test("the air reflex's start by the health: once a second's air is lost at 4 or less, the usual 6 from 12 up, in proportion between", () => {
  for (const h of [0.5, 1.7, 2, 2.7, 4]) assert.equal(drowningAtFor(h, 6), 18, `health ${h}`);
  assert.equal(drowningAtFor(5, 6), 17);
  assert.equal(drowningAtFor(6, 6), 15);
  assert.equal(drowningAtFor(8, 6), 12);
  assert.equal(drowningAtFor(10, 6), 9);
  for (const h of [12, 14, 20]) assert.equal(drowningAtFor(h, 6), 6, `health ${h}`);
  // Never later than the usual start, and a health not known keeps it.
  assert.equal(drowningAtFor(2, 19), 19);
  assert.equal(drowningAtFor(Number.NaN, 6), 6);
  // Falling with the health in between.
  let last = 99;
  for (let h = 0; h <= 20; h += 0.5) {
    const at = drowningAtFor(h, 6);
    assert.ok(at <= last, `health ${h}: ${at} after ${last}`);
    last = at;
  }
});

test("z1n-s8's reaction would have begun at the first second under water: health 1.7, open water or the ice over it", () => {
  // Open water 13 deep (the reflex's way up is open), the eyes under, a second's air lost.
  const open = sea(13);
  const bot = botAt(new Vec3(0.5, 2, 0.5), 1.7, 18, open);
  assert.equal(airRunningOut(bot, drowningAtFor(bot.health, 6)), true);
  assert.equal(airRunningOut(bot, 6), false, "the line's start: not before 6 of 20 in open water");
  // At full health nothing changes: 6 of 20.
  const fit = botAt(new Vec3(0.5, 2, 0.5), 20, 7, open);
  assert.equal(airRunningOut(fit, drowningAtFor(fit.health, 6)), false);
  assert.equal(airRunningOut(botAt(new Vec3(0.5, 2, 0.5), 20, 6, open), drowningAtFor(20, 6)), true);
});

test("the reflex's words name the health when it brought the start forward", () => {
  assert.match(airWhy(18, 1.7, 6), /18\/20, health 1\.7: up early/);
  assert.equal(airWhy(5, 1.7, 6), "running out of air (5/20)");
  assert.equal(airWhy(6, 20, 6), "running out of air (6/20)");
});

test("the depth under the water's top: 0 out of water, from the top over the point, Infinity under a ceiling", () => {
  const blockAt = sea(12);
  // Top at 12 + 8/9.
  assert.ok(Math.abs(depthUnderWater(blockAt, { x: 0.5, y: 3.5, z: 0.5 }) - (12 + 8 / 9 - 3.5)) < 1e-9);
  assert.equal(depthUnderWater(blockAt, { x: 0.5, y: 14, z: 0.5 }), 0);
  // Ice at 12 over x 0: no air straight over the point.
  const iced = sea(12, { "0,12,0": "ice" });
  assert.equal(depthUnderWater(iced, { x: 0.5, y: 3.5, z: 0.5 }), Infinity);
  assert.ok(Number.isFinite(depthUnderWater(iced, { x: 1.5, y: 3.5, z: 0.5 })));
});

test("the dive's limit: 2 at health 6 or less; else what the air left brings the bot back up from, never less than 2", () => {
  for (const h of [1, 2, 4, LOW_HEALTH_DIVE]) assert.equal(diveLimit(h, 20), SHALLOW_DIVE);
  const full = diveLimit(20, 20);
  assert.ok(full > 20 && full < 26, `full air: ${full}`);
  assert.ok(diveLimit(20, 10) < full);
  assert.equal(diveLimit(20, 4), SHALLOW_DIVE);
});

test("mc.attack's chase: refused below the limit at low health, not at full health; the swim kept within it", () => {
  // The pond-program drill's place: water 12 deep, a salmon 9 under the top.
  const blockAt = sea(12);
  const top = 12 + 8 / 9;
  const fish = new Vec3(0.5, top - 9, 0.5);
  const hurt = botAt(new Vec3(3.5, 11.5, 0.5), 2, 20, blockAt);
  assert.match(diveRefusal(hurt, fish) ?? "", /9 under the water's top, and at health 2\/20 the bot dives no deeper than 2/);
  assert.equal(diveRefusal(botAt(new Vec3(3.5, 11.5, 0.5), 20, 20, blockAt), fish), null);
  // In reach from the limit (the eyes 2 under, the target's middle 2.5 under them): no refusal.
  assert.equal(diveRefusal(hurt, new Vec3(0.5, top - SHALLOW_DIVE - HIT_BELOW + 0.1, 0.5)), null);
  // A drop is picked up at the body: no reach to count.
  assert.ok(diveRefusal(hurt, new Vec3(0.5, top - SHALLOW_DIVE - 1, 0.5), 0.5));
  // The swim at it steers the feet no lower than the eyes 2 under the top.
  const aim = diveAim(hurt, new Vec3(0.5, top - 5, 0.5));
  assert.ok(Math.abs(aim.y - (top - SHALLOW_DIVE - 1.62)) < 1e-9, `aim ${aim.y}`);
  assert.equal(diveAim(hurt, new Vec3(0.5, top - 1, 0.5)).y, top - 1);
  // Short of air at full health: no deeper than the air brings it back up from.
  const short = botAt(new Vec3(3.5, 11.5, 0.5), 20, 5, blockAt);
  assert.match(diveRefusal(short, fish) ?? "", /the air left \(5\/20\)/);
});

test("under the sea's ice: at low health no chase under it; at full health the ceiling is the air reflex's, as before", () => {
  // Ice at y 12 over every cell from x 2 west (z1n-s8: the ice over x 12315 and west, the open water from 12316).
  const extra: Record<string, string> = {};
  for (let x = -6; x <= 2; x++) for (let z = -3; z <= 3; z++) extra[`${x},12,${z}`] = "ice";
  const blockAt = sea(12, extra);
  const fish = new Vec3(0.5, 4.5, 0.5);
  assert.match(diveRefusal(botAt(new Vec3(4.5, 11, 0.5), 1.7, 18, blockAt), fish) ?? "", /under a ceiling in the water/);
  assert.equal(diveRefusal(botAt(new Vec3(4.5, 11, 0.5), 20, 20, blockAt), fish), null);
  assert.equal(diveAim(botAt(new Vec3(4.5, 11, 0.5), 20, 20, blockAt), fish).y, fish.y);
});

test("under the sea's ice 13 down, two cells from its open water: the swim's plan to the nearest air finds it within 4 s", async () => {
  const { nearestOpenColumn, planToAir } = await import("./swim");
  // A wide sea (water from y 1 to 13, its top at 13.89), ice at y 13 over every cell from x 2 west: z1n-s8's place.
  const blockAt = (p: Vec3): Block | null => {
    if (p.y <= 0) return block("stone");
    if (p.y === 13 && p.x <= 2) return block("ice");
    return block(p.y <= 13 ? "water" : "air");
  };
  const feet = new Vec3(0.7, 1, 0.3);
  const hole = nearestOpenColumn(blockAt, feet.offset(0, 1.62, 0));
  assert.deepEqual(hole && [hole.x, hole.y, hole.z], [3.5, 13, 0.5]);
  const bot = { entity: { position: feet }, blockAt } as unknown as Bot;
  const plan = await planToAir(bot, 4);
  assert.ok(plan, "a plan to the air");
  const end = plan.cells[plan.cells.length - 1];
  assert.ok(end.x >= 3, `ends in the open column: ${end}`);
  assert.ok(plan.seconds <= 4, `${plan.seconds} s`);
  // A flooded cave (a roof over all of it): no open column, no second look.
  const roofed = (p: Vec3): Block | null => (p.y <= 0 || p.y >= 13 ? block("stone") : block("water"));
  assert.equal(nearestOpenColumn(roofed, feet.offset(0, 1.62, 0)), null);
});

test("treading water lets go of the jump when a program takes the bot, not when a reaction does (it pressed its own)", async () => {
  const { EventEmitter } = await import("node:events");
  const { treadWater } = await import("./underwater");
  // Afloat in open water 3 deep: feet in water, eyes under, open over the box.
  const blockAt = sea(3);
  const controls: Record<string, boolean> = {};
  const bot = Object.assign(new EventEmitter(), {
    health: 2,
    entity: { position: new Vec3(0.5, 1.5, 0.5), onGround: false },
    blockAt,
    getControlState: (c: string) => controls[c] === true,
    setControlState: (c: string, v: boolean) => {
      controls[c] = v;
    }
  }) as unknown as Bot;
  let idle = true;
  let reacting = false;
  treadWater(bot, () => idle, () => reacting);
  const tick = (): void => void (bot as unknown as InstanceType<typeof EventEmitter>).emit("physicsTick");
  tick();
  assert.equal(controls.jump, true, "treading");
  // The air reflex takes the bot and presses jump to rise (swimUp's jumpToAir): kept.
  idle = false;
  reacting = true;
  controls.jump = true;
  tick();
  assert.equal(controls.jump, true, "the reaction's jump kept");
  // Idle again, treading; then a program takes the bot: let go, as before.
  idle = true;
  reacting = false;
  tick();
  idle = false;
  tick();
  assert.equal(controls.jump, false, "let go for the program");
});
