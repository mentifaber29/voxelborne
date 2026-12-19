// Round 8b (aim.ts): the turn's steps, the look-first net under a click, the aim tick by tick.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { JUMP_TURN_DEG_PER_TICK, SETTLE_TICKS, aim, fromPacket, installLookFirst, lookAngle, lookFirstReport, lookMeets, sentRotation, toPacket, turnSteps, TURN_DEG_PER_TICK, type Look } from "./aim";

const DEG = Math.PI / 180;

test("turnSteps: a turn of 90 degrees down in 3 steps of at most 30, the last on the look asked", () => {
  const from: Look = { yaw: 0.4, pitch: 0 };
  const to: Look = { yaw: 0.4, pitch: -Math.PI / 2 };
  const steps = turnSteps(from, to, 30);
  assert.equal(steps.length, 3);
  let prev = from;
  for (const s of steps) {
    assert.ok(lookAngle(prev, s) <= 30 + 1e-6, `a step of ${lookAngle(prev, s)}`);
    prev = s;
  }
  assert.ok(lookAngle(steps[steps.length - 1], to) < 1e-9);
});

test("turnSteps: none when the look is there; the yaw the short way round; up to down in 6", () => {
  assert.deepEqual(turnSteps({ yaw: 1, pitch: 0.2 }, { yaw: 1 + 0.001 * DEG, pitch: 0.2 }), []);
  const round = turnSteps({ yaw: 3.0, pitch: 0 }, { yaw: -3.0, pitch: 0 });
  assert.equal(round.length, 1, "0.28 rad the short way: one step");
  assert.ok(lookAngle({ yaw: 3.0, pitch: 0 }, round[0]) < 20);
  assert.equal(turnSteps({ yaw: 0, pitch: Math.PI / 2 }, { yaw: 0, pitch: -Math.PI / 2 }, 30).length, 6);
  // 8l: the defaults, a flick: up to down in 2 ticks, in one in a jump.
  assert.equal(TURN_DEG_PER_TICK, 90);
  assert.equal(turnSteps({ yaw: 0, pitch: Math.PI / 2 }, { yaw: 0, pitch: -Math.PI / 2 }).length, 2);
  assert.equal(turnSteps({ yaw: 0, pitch: Math.PI / 2 }, { yaw: 0, pitch: -Math.PI / 2 }, JUMP_TURN_DEG_PER_TICK).length, 1);
});

test("toPacket and fromPacket: the game's degrees and mineflayer's radians, both ways", () => {
  const look: Look = { yaw: 0.7, pitch: -0.3 };
  const back = fromPacket(toPacket(look));
  assert.ok(Math.abs(back.yaw - look.yaw) < 1e-9 && Math.abs(back.pitch - look.pitch) < 1e-9);
  // mineflayer's yaw 0 looks north (-z): the game's 180.
  assert.ok(Math.abs(toPacket({ yaw: 0, pitch: 0 }).yaw - 180) < 1e-9);
  assert.ok(Math.abs(toPacket({ yaw: 0, pitch: -Math.PI / 2 }).pitch - 90) < 1e-9);
});

/** A world of full blocks for the ray: the first block a ray meets, with its face (the protocol's numbers) and the point. */
function worldOf(solid: Vec3[]): Bot["world"] {
  return {
    raycast: (from: Vec3, dir: Vec3, range: number) => {
      let best: { position: Vec3; face: number; intersect: Vec3; t: number } | null = null;
      for (const b of solid) {
        let tIn = -Infinity;
        let tOut = Infinity;
        let face = -1;
        let ok = true;
        for (const [a, low, high] of [["x", 4, 5], ["y", 0, 1], ["z", 2, 3]] as Array<["x" | "y" | "z", number, number]>) {
          if (Math.abs(dir[a]) < 1e-12) {
            if (from[a] < b[a] || from[a] > b[a] + 1) ok = false;
            continue;
          }
          let t1 = (b[a] - from[a]) / dir[a];
          let t2 = (b[a] + 1 - from[a]) / dir[a];
          const enter = dir[a] > 0 ? low : high;
          if (t1 > t2) [t1, t2] = [t2, t1];
          if (t1 > tIn) {
            tIn = t1;
            face = enter;
          }
          tOut = Math.min(tOut, t2);
        }
        if (!ok || tIn > tOut || tOut < 0 || tIn > range) continue;
        if (!best || tIn < best.t) best = { position: b, face, intersect: from.plus(dir.scaled(tIn)), t: tIn };
      }
      return best;
    }
  } as unknown as Bot["world"];
}

function fakeBot(entityLook: Look): { bot: Bot; written: Array<[string, Record<string, unknown>]> } {
  const written: Array<[string, Record<string, unknown>]> = [];
  const bot = Object.assign(new EventEmitter(), {
    _client: { write: (name: string, params: Record<string, unknown>) => void written.push([name, params]) },
    entity: { position: new Vec3(0.5, 0, 0.5), yaw: entityLook.yaw, pitch: entityLook.pitch, onGround: true, eyeHeight: 1.62 },
    entities: {},
    getControlState: () => false,
    world: worldOf([new Vec3(0, -1, 0), new Vec3(3, 0, 0)])
  }) as unknown as Bot;
  return { bot, written };
}

test("the look-first net: a place under the feet clicked with a level look gets the body's look down written first", () => {
  const { bot, written } = fakeBot({ yaw: 0, pitch: -Math.PI / 2 });
  installLookFirst(bot);
  const write = (bot._client as unknown as { write: (n: string, p: Record<string, unknown>) => void }).write;
  write("position_look", { x: 0.5, y: 0, z: 0.5, yaw: 180, pitch: 0, onGround: true });
  write("block_place", { location: { x: 0, y: -1, z: 0 }, direction: 1, hand: 0 });
  assert.deepEqual(written.map(([n]) => n), ["position_look", "look", "block_place"]);
  assert.ok(Math.abs((written[1][1].pitch as number) - 90) < 1e-4, `pitch ${written[1][1].pitch}`);
  assert.equal(lookFirstReport(bot).put.block_place, 1);
  assert.ok(Math.abs((sentRotation(bot)?.pitch ?? 0) - 90) < 1e-4);
  // Once the server has it, the next click goes as it is.
  write("block_place", { location: { x: 0, y: -1, z: 0 }, direction: 1, hand: 0 });
  assert.deepEqual(written.slice(3).map(([n]) => n), ["block_place"]);
});

test("the look-first net: a click that neither look meets goes as it is, counted; a dig whose sent look meets it gets nothing", () => {
  const { bot, written } = fakeBot({ yaw: 0, pitch: 0 });
  installLookFirst(bot);
  const write = (bot._client as unknown as { write: (n: string, p: Record<string, unknown>) => void }).write;
  write("position_look", { x: 0.5, y: 0, z: 0.5, yaw: 180, pitch: 0, onGround: true });
  write("block_place", { location: { x: 0, y: -1, z: 0 }, direction: 1, hand: 0 });
  assert.deepEqual(written.map(([n]) => n), ["position_look", "block_place"]);
  assert.equal(lookFirstReport(bot).neither.block_place, 1);
  // Looking east at the block 3 off at the feet's level, from the eyes 1.62 up: a little down.
  const pitch = Math.atan2(0.5 - 1.62, 2.5);
  write("look", { yaw: 270, pitch: -pitch / DEG, onGround: true });
  assert.ok(lookMeets(bot, new Vec3(0.5, 1.62, 0.5), fromPacket({ yaw: 270, pitch: -pitch / DEG }), { block: new Vec3(3, 0, 0), face: null }));
  write("block_dig", { status: 0, location: { x: 3, y: 0, z: 0 }, face: 4 });
  assert.deepEqual(written.slice(2).map(([n]) => n), ["look", "block_dig"]);
});

test("aim: one forced look a tick, at most 30 degrees each, resolved after the last tick's packet", async () => {
  const { bot } = fakeBot({ yaw: 0, pitch: 0 });
  installLookFirst(bot);
  const write = (bot._client as unknown as { write: (n: string, p: Record<string, unknown>) => void }).write;
  write("position_look", { x: 0.5, y: 0, z: 0.5, yaw: 180, pitch: 0, onGround: true });
  const looks: Array<[number, number, boolean | undefined]> = [];
  (bot as unknown as { look: (y: number, p: number, f?: boolean) => Promise<void> }).look = async (y, p, f) => void looks.push([y, p, f]);
  let resolved = false;
  const done = aim(bot, null, -Math.PI / 2, { settle: 0, perTick: 30 }).then(() => (resolved = true));
  for (let i = 0; i < 3; i++) {
    assert.equal(resolved, false, `not before tick ${i + 1}`);
    bot.emit("physicsTick");
    await Promise.resolve();
  }
  await done;
  assert.equal(looks.length, 3);
  assert.ok(looks.every(([, , f]) => f === true));
  assert.ok(Math.abs(looks[2][1] + Math.PI / 2) < 1e-9, "the last straight down");
  assert.ok(looks.every(([y]) => Math.abs(y) < 1e-9), "the yaw kept (north)");
});

test("aim: after a turn the look is held SETTLE_TICKS more ticks before it resolves; none when it is there already", async () => {
  const { bot } = fakeBot({ yaw: 0, pitch: 0 });
  installLookFirst(bot);
  const write = (bot._client as unknown as { write: (n: string, p: Record<string, unknown>) => void }).write;
  write("position_look", { x: 0.5, y: 0, z: 0.5, yaw: 180, pitch: 0, onGround: true });
  let looks = 0;
  (bot as unknown as { look: (y: number, p: number, f?: boolean) => Promise<void> }).look = async () => void (looks += 1);
  let resolved = false;
  const done = aim(bot, null, -0.4).then(() => (resolved = true));
  for (let i = 0; i < 1 + SETTLE_TICKS; i++) {
    assert.equal(resolved, false, `held at tick ${i + 1}`);
    // Ticks 50 ms apart: the hold is counted in ticks and in time.
    await new Promise((r) => setTimeout(r, 55));
    bot.emit("physicsTick");
    await Promise.resolve();
  }
  await done;
  assert.equal(looks, 1, "one step of 23 degrees");
  // The server has a look of (180, 0): an aim there resolves at once.
  let there = false;
  await aim(bot, 0, 0).then(() => (there = true));
  assert.equal(there, true);
});
