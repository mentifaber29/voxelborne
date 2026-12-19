// Round 16h (docs/phases/16h.md): 13d's step back into the cell (rimFence.ts centre) with the shield up at 15l's pace. Offline: the
// keys of the step (centreKeys) and the step itself on prismarine's own physics with useSlow's pace, mineflayer's tick by hand.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { centreKeys } from "./rimFence";
import { rimGuardKeptUp, rimGuardOnlyRead } from "./shield";
import { installUseSlow, useSlowKnobs, usingItem } from "./useSlow";

/* eslint-disable @typescript-eslint/no-require-imports */
const registry = require("minecraft-data")("1.21.11");
const WorldFor = require("prismarine-world")("1.21.11");
const ChunkFor = require("prismarine-chunk")("1.21.11");
const { Physics, PlayerState } = require(require.resolve("prismarine-physics", { paths: [require.resolve("mineflayer")] }));
/* eslint-enable @typescript-eslint/no-require-imports */

/** The line's keys (11p's centre as it was): toward the place, the sneak within 0.3 at any pace. */
function lineKeys(yaw: number, dx: number, dz: number): Record<string, boolean> {
  const len = Math.hypot(dx, dz);
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  const ahead = (dx * fx + dz * fz) / len;
  const right = (dx * -fz + dz * fx) / len;
  return { forward: ahead > 0.38, back: ahead < -0.38, right: right > 0.38, left: right < -0.38, sneak: len < 0.3 };
}

test("16h centreKeys: the line's keys at full pace (the sneak within 0.3); at the pace of an item in use no sneak; the knob off: the line's at any pace", () => {
  for (const yaw of [0, 0.7, Math.PI / 2, 2.4, Math.PI, -1.9]) {
    for (const [dx, dz] of [[0.5, 0], [0.2, -0.1], [-0.05, 0.25], [0.6, 0.6], [-0.9, 0.1], [0.01, -0.02]]) {
      const line = lineKeys(yaw, dx, dz);
      assert.deepEqual(centreKeys(yaw, dx, dz, false, true), line, `full pace ${yaw} (${dx}, ${dz})`);
      assert.deepEqual(centreKeys(yaw, dx, dz, true, false), line, `the knob off ${yaw} (${dx}, ${dz})`);
      assert.deepEqual(centreKeys(yaw, dx, dz, true, true), { ...line, sneak: false }, `paced ${yaw} (${dx}, ${dz})`);
    }
  }
  assert.equal(useSlowKnobs.centre, true);
});

// ---- The step on a flat stone floor, mineflayer's tick by hand (useSlow.test.ts's fake) --------------------------------

function fakeBot(): { bot: Bot; tick: () => void; control: Record<string, boolean> } {
  const w = new WorldFor(null).sync;
  for (let cx = -2; cx < 2; cx++) for (let cz = -2; cz < 2; cz++) w.setColumn(cx, cz, new ChunkFor({ minY: -64, worldHeight: 384 }));
  const stone = registry.blocksByName.stone.defaultState;
  for (let x = -20; x < 20; x++) for (let z = -20; z < 20; z++) w.setBlockStateId(new Vec3(x, 63, z), stone);
  const world = { getBlock: (p: Vec3) => w.getBlock(p) };
  const control: Record<string, boolean> = { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false };
  const slots: Array<{ name: string } | undefined> = [];
  slots[45] = { name: "shield" };
  const bot = Object.assign(new EventEmitter(), {
    version: "1.21.11",
    registry,
    _client: new EventEmitter(),
    physics: Physics(registry, world),
    entity: { id: 7, position: new Vec3(0.5, 64, 0.5), velocity: new Vec3(0, 0, 0), onGround: true, yaw: 0, pitch: 0, attributes: undefined, effects: {} },
    inventory: { slots, items: () => slots.filter(Boolean) },
    food: 20,
    game: { gameMode: "survival" },
    jumpTicks: 0,
    jumpQueued: false,
    setControlState(c: string, s: boolean) {
      control[c] = s;
    },
    getControlState: (c: string) => control[c],
    activateItem() {
      // the click
    },
    deactivateItem() {
      // the release
    }
  }) as unknown as Bot;
  Object.defineProperty(bot, "heldItem", { get: () => null });
  installUseSlow(bot);
  const tick = (): void => {
    const b = bot as unknown as { physics: { simulatePlayer: (s: unknown, w: unknown) => { apply: (b: unknown) => void } } };
    b.physics.simulatePlayer(new PlayerState(bot, control), world).apply(bot);
    bot.emit("physicsTick");
  };
  return { bot, tick, control };
}

/**
 * The step as centre makes it, the shield up: from `from` to `to` facing `yaw`, each tick the keys (the line's or the round's),
 * until within 0.06 (CENTRE_OFF / 2) or `max` ticks; then 6 ticks with no key (its run-on). The ticks taken and where it ended.
 */
function stepTicks(arm: "noslow" | "line" | "fix", from: { x: number; z: number }, to: { x: number; z: number }, yaw: number, max = 200): { ticks: number; end: number } {
  const was = { on: useSlowKnobs.on, centre: useSlowKnobs.centre };
  useSlowKnobs.on = arm !== "noslow";
  useSlowKnobs.centre = arm === "fix";
  try {
    const f = fakeBot();
    f.bot.entity.position = new Vec3(from.x, 64, from.z);
    f.bot.entity.yaw = yaw;
    f.bot.activateItem(true);
    assert.equal(usingItem(f.bot), true, "the shield up");
    const off = (): number => Math.hypot(f.bot.entity.position.x - to.x, f.bot.entity.position.z - to.z);
    let ticks = 0;
    while (off() > 0.06 && ticks < max) {
      const p = f.bot.entity.position;
      const keys = centreKeys(yaw, to.x - p.x, to.z - p.z, useSlowKnobs.on && usingItem(f.bot));
      for (const k of ["forward", "back", "right", "left", "sneak"] as const) f.bot.setControlState(k, keys[k]);
      f.tick();
      ticks++;
    }
    for (const k of ["forward", "back", "right", "left", "sneak"]) f.control[k] = false;
    for (let i = 0; i < 6; i++) f.tick();
    return { ticks, end: off() };
  } finally {
    useSlowKnobs.on = was.on;
    useSlowKnobs.centre = was.centre;
  }
}

test("16h: the step back in with the shield up, z11r-s2's 0.66 and 0.97 off (the drill's deaths): at the pace the line's sneak crawls its last 0.3; the round's walks it at the fifth and ends at its place", () => {
  // z11r-s2's rim: the place (-385.33, -695.62) in (-386, 39, -696) toward the hoglin east, the feet pushed west and north of it;
  // facing the hoglin (yaw -pi/2: east). Here at the floor's own coordinates.
  const to = { x: 0.67, z: 0.38 };
  const cases = [
    { from: { x: 0.0, z: 0.21 }, yaw: -Math.PI / 2, what: "0.69 off, straight" },
    { from: { x: -0.1, z: 1.0 }, yaw: -Math.PI / 2, what: "0.99 off, diagonal" }
  ];
  for (const c of cases) {
    const noslow = stepTicks("noslow", c.from, to, c.yaw);
    const line = stepTicks("line", c.from, to, c.yaw);
    const fix = stepTicks("fix", c.from, to, c.yaw);
    console.log(`16h step ${c.what}: noslow ${noslow.ticks} ticks (end ${noslow.end.toFixed(3)}), line ${line.ticks} (${line.end.toFixed(3)}), fix ${fix.ticks} (${fix.end.toFixed(3)})`);
    // The fix reaches its place at the fifth's walk (about 0.043 a tick, two ticks to its speed), the line's sneak takes over 3 times
    // as long for the last 0.3 (its 0.013 a tick).
    const way = Math.hypot(to.x - c.from.x, to.z - c.from.z) - 0.06;
    assert.ok(fix.ticks <= Math.ceil(way / 0.043) + 3, `fix ${fix.ticks} ticks for ${way.toFixed(2)}`);
    assert.ok(line.ticks >= fix.ticks + 6, `line ${line.ticks} against fix ${fix.ticks}`);
    assert.ok(fix.end <= 0.12, `the fix ends at its place: ${fix.end.toFixed(3)}`);
    assert.ok(noslow.ticks < fix.ticks, "the full pace is faster still (no player has it with the shield up)");
  }
});

test("16h rimGuardKeptUp: after the rim guard's step back in with the shield still up the fight keeps it; a fence's clicks, 10z's step or walk, a read only or the shield down: as before; the knob off: never", () => {
  const push = "hoglin's blocked blow pushes it over a deadly edge";
  const atHand = "hoglin at hand, its blow's push over a deadly edge";
  const back = "back into (-386, 39, -696), its side toward the hoglin, from 0.76 off (0.04 now), the shield toward it";
  const guard = `${push}: no fence (no 4 blocks beside it stop the push); ${atHand}: no stand within 2 where it is not; ${back}`;
  // z11r-s2's rim (rimBack12t): the guard's words with the step back in, the shield up after it.
  assert.equal(rimGuardOnlyRead(guard), false, "13d: not a read only");
  assert.equal(rimGuardKeptUp(guard, true, true), true, "kept up");
  assert.equal(rimGuardKeptUp(back, true, true), true, "the step alone (the fence read nothing)");
  assert.equal(rimGuardKeptUp(guard, false, true), false, "the shield down after it: lowered as before (the state with it)");
  assert.equal(rimGuardKeptUp(guard, true, false), false, "the knob off: the line");
  assert.equal(rimGuardKeptUp(`${push}: fenced it with 2 cobblestone at (-386, 39, -697), (-387, 39, -696)`, true, true), false, "the fence's clicks");
  assert.equal(rimGuardKeptUp(`${push}: no fence (no 4 blocks beside it stop the push); ${atHand}: stepped to (-1672, 33, 1091), where it is not, the shield up`, true, true), false, "10z's step");
  assert.equal(rimGuardKeptUp(`${push}: no fence (no 4 blocks beside it stop the push); ${atHand}: the step to (-1672, 33, 1091) did not get there`, true, true), false, "10z's step tried");
  assert.equal(rimGuardKeptUp(`${push}: no fence (no 4 blocks beside it stop the push); ${atHand}: no stand within 2 where it is not`, true, true), false, "a read only (rimGuardOnlyRead's)");
  assert.equal(useSlowKnobs.centre, true);
});
