// Round 19d3 (docs/phases/19d3.md): 13d's step back into the cell (rimFence.ts toTheMiddle, centre) and the shield fight's own step
// to a stand (edge.ts stepOutOfThePush from rimFence.ts guardTheRim) at the full pace with the shield down where even a hoglin's
// blocked blow carries the bot over (fightEdge.ts rimStepFast), in the window after the hoglins' swings (inBlowWindow). Offline:
// the window, the step's beginning, the reading on the drills' rims (rimFence11p's z11a corner, rimBack12t's z11r-s2 rim), the words
// the fight reads after the guard, and the step itself on prismarine's own physics (the full pace against 15l's fifth).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { FAST_STEP_MS, FAST_WINDOW_MS, inBlowWindow, PUSH_MOBS_WITHIN, raiseShieldBy, rimFightKnobs, rimStepBegins, rimStepFast, WINDOW_LOOK } from "./fightEdge";
import { blowWindowNow, centreKeys, insidePlace, standCell } from "./rimFence";
import { rimGuardKeptUp, rimGuardOnlyRead } from "./shield";
import { readSite, siteLookup } from "./testing/siteFixture";
import { installUseSlow, usingItem } from "./useSlow";

/* eslint-disable @typescript-eslint/no-require-imports */
const registry = require("minecraft-data")("1.21.11");
const WorldFor = require("prismarine-world")("1.21.11");
const ChunkFor = require("prismarine-chunk")("1.21.11");
const { Physics, PlayerState } = require(require.resolve("prismarine-physics", { paths: [require.resolve("mineflayer")] }));
/* eslint-enable @typescript-eslint/no-require-imports */

type Cell = { name: string; boundingBox: string };
const Z11A = siteLookup(readSite("11p-z11a-rim")) as unknown as (p: Vec3) => Cell | null;
const Z11R = siteLookup(readSite("12t-z11r-s2-rim")) as unknown as (p: Vec3) => Cell | null;

afterEach(() => {
  Object.assign(rimFightKnobs, { middle: true, stand: true, window: true, coming: true });
});

test("19d3 inBlowWindow: every hoglin at hand swung within FAST_WINDOW_MS; one not seen to swing, or swung longer ago: no; none at hand: yes; the knob off: always", () => {
  const now = 100_000;
  assert.equal(inBlowWindow([now - 300], now), true, "its swing 0.3 s ago: its next blow some 1.7 s off");
  assert.equal(inBlowWindow([now - FAST_WINDOW_MS], now), true, "at the window's end");
  assert.equal(inBlowWindow([now - FAST_WINDOW_MS - 1], now), false, "past it: the next blow near");
  assert.equal(inBlowWindow([0], now), false, "one that has not swung (coming at the bot): its first blow any moment");
  assert.equal(inBlowWindow([now - 300, 0], now), false, "the pair: the second at hand not yet swung");
  assert.equal(inBlowWindow([now - 300, now - 2000], now), false, "the pair: the second's blow near");
  assert.equal(inBlowWindow([now - 300, now - 900], now), true, "both in their windows");
  assert.equal(inBlowWindow([], now), true, "none at hand");
  assert.equal(inBlowWindow([now + 50], now), false, "a swing noted after now (a clock's step): not read as in the window");
  assert.equal(inBlowWindow([0], now, false), true, "the knob off");
  assert.ok(FAST_WINDOW_MS + FAST_STEP_MS + 250 <= 2050, "the step (CENTRE_MS at the full pace) and the raise's quarter second end before the next blow (2.05 s)");
  assert.equal(raiseShieldBy([now - 300, now - 900]), now - 900 + FAST_WINDOW_MS + FAST_STEP_MS, "a lowered shield up again by the earliest swing's window and step");
  assert.equal(raiseShieldBy([0, now - 300]), now - 300 + FAST_WINDOW_MS + FAST_STEP_MS, "one not seen to swing is not read");
  assert.equal(raiseShieldBy([]), Number.POSITIVE_INFINITY, "none swung: no time set");
});

test("19d3 blowWindowNow: a hoglin coming from beyond PUSH_MOBS_WITHIN that has not swung shuts the window (rimFence11p corner on the first commit); once it swung, open; one beyond WINDOW_LOOK only when named coming", () => {
  const bot = Object.assign(new EventEmitter(), { entity: { id: 1, position: new Vec3(0, 64, 0) }, entities: {} as Record<number, unknown> }) as unknown as Bot;
  const hoglin = { id: 7, name: "hoglin", position: new Vec3(4.7, 64, 0) };
  const far = { id: 8, name: "hoglin", position: new Vec3(WINDOW_LOOK + 2, 64, 0) };
  Object.assign(bot.entities, { 1: bot.entity, 7: hoglin, 8: far });
  assert.ok(hoglin.position.x > PUSH_MOBS_WITHIN);
  assert.equal(blowWindowNow(bot), false, "4.7 off, coming, not seen to swing: its first blow any moment");
  (bot as unknown as EventEmitter).emit("entitySwingArm", hoglin);
  assert.equal(blowWindowNow(bot), true, "it swung just now: its next blow some 2 s off");
  assert.equal(blowWindowNow(bot, [8]), false, "the one beyond WINDOW_LOOK named coming, not swung");
  (bot as unknown as EventEmitter).emit("entitySwingArm", { id: 9, name: "zombie", position: new Vec3(1, 64, 0) });
  assert.equal(blowWindowNow(bot), true, "a zombie's swing is not read (its blocked blow pushes nothing)");
  rimFightKnobs.coming = false;
  hoglin.position = new Vec3(PUSH_MOBS_WITHIN + 0.2, 64, 0);
  const coming = { id: 10, name: "hoglin", position: new Vec3(PUSH_MOBS_WITHIN + 0.2, 64, 1) };
  Object.assign(bot.entities, { 10: coming });
  assert.equal(blowWindowNow(bot, [10]), true, "coming off (the first commit's): one beyond PUSH_MOBS_WITHIN not read, named coming or not");
  rimFightKnobs.coming = true;
  assert.equal(blowWindowNow(bot, [10]), false, "coming on: it is read");
  rimFightKnobs.window = false;
  assert.equal(blowWindowNow(bot, [8]), true, "the knob off: always");
});

test("19d3 rimStepBegins: 19d2's step with the shield down at the reading; a raised shield lowered only for the fight's own step (lowerRaised); never without the reading or a shield", () => {
  assert.equal(rimStepBegins(true, false, true), true, "19d2's: begun with the shield down");
  assert.equal(rimStepBegins(true, true, true), false, "19d2's: a shield up stays up");
  assert.equal(rimStepBegins(true, true, true, true), true, "19d3: the rim guard's step, its raised shield lowered");
  assert.equal(rimStepBegins(true, false, false, true), false, "not where the blocked blow's push is clear");
  assert.equal(rimStepBegins(false, false, true, true), false, "no shield: the line's step (already at the full pace)");
});

test("19d3: at rimFence11p's corner (z11a) and rimBack12t's rim (z11r-s2) the blocked blow carries the bot over from the feet and from 13d's place too: the whole step back in at the full pace, the shield up at its end", () => {
  const cases = [
    { where: Z11A, what: "z11a's corner, the hoglin coming from the south-east", feet: { x: 2069.1, y: 97, z: 93.05 }, mob: { x: 2072.4, y: 98, z: 95.4, name: "hoglin" }, cell: [2069, 97, 93] },
    { where: Z11A, what: "z11a's corner, the hoglin at hand", feet: { x: 2069.1, y: 97, z: 93.05 }, mob: { x: 2071.0, y: 98, z: 94.6, name: "hoglin" }, cell: [2069, 97, 93] },
    { where: Z11A, what: "z11a, the walk's stand's cell pushed west", feet: { x: 2066.5, y: 97, z: 95.5 }, mob: { x: 2068.5, y: 98, z: 96.9, name: "hoglin" }, cell: [2066, 97, 95] },
    { where: Z11R, what: "z11r-s2's rim after a blocked push (13d's drill)", feet: { x: -386.26, y: 39, z: -694.9 }, mob: { x: -383.3, y: 39.2, z: -696.7, name: "hoglin" }, cell: [-386, 39, -696] }
  ];
  for (const c of cases) {
    const own = standCell(c.where as never, c.feet);
    assert.ok(own, c.what);
    assert.deepEqual([own.x, own.y, own.z], c.cell, c.what);
    const place = insidePlace(own, c.mob);
    assert.ok(rimStepFast(c.where, c.feet, [c.mob], 20), `${c.what}: at the feet`);
    assert.ok(rimStepFast(c.where, { x: place.x, y: own.y, z: place.z }, [c.mob], 20), `${c.what}: at 13d's place`);
    assert.equal(rimStepFast(c.where, c.feet, [{ ...c.mob, name: "zombie" }], 20), false, `${c.what}: not for a zombie`);
  }
});

test("19d3: the fight reads the fast step's words as 13d's step back in (not a read only), and keeps a shield it left up", () => {
  const guard = "hoglin's blocked blow pushes it over a deadly edge: no fence (no 4 blocks beside it stop the push); hoglin at hand, its blow's push over a deadly edge: no stand within 2 where it is not";
  const up = `${guard}; back into (-386, 39, -696), its side toward the hoglin, from 1.22 off (0.05 now), at the full pace, the shield up at its end`;
  const down = `${guard}; back into (-386, 39, -696), its side toward the hoglin, from 1.22 off (0.05 now), at the full pace, the shield down`;
  assert.equal(rimGuardOnlyRead(up), false);
  assert.equal(rimGuardOnlyRead(down), false);
  assert.equal(rimGuardKeptUp(up, true, true), true, "16h: kept up for the fight");
  assert.equal(rimGuardKeptUp(down, false, true), false, "down: the fight raises it");
  // 19d3's step to a stand inside the fight, its raised shield lowered (the words as 19d2's without ", the shield up").
  assert.equal(rimGuardKeptUp(`${guard.replace(/no stand within 2 where it is not/, "stepped to (2071, 98, 95), where it is not")}`, true, true), false, "a step of 10z's: lowered by the fight as before");
});

// ---- The step itself, mineflayer's tick by hand (centre16h.test.ts's fake) -------------------------------------------------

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

/** centre's step from `from` to `to` facing `yaw`, the shield up (the line: 15l's fifth) or down (19d3's), until within 0.06; the ticks and the end. */
function stepTicks(up: boolean, from: { x: number; z: number }, to: { x: number; z: number }, yaw: number, max = 200): { ticks: number; end: number } {
  const f = fakeBot();
  f.bot.entity.position = new Vec3(from.x, 64, from.z);
  f.bot.entity.yaw = yaw;
  if (up) f.bot.activateItem(true);
  assert.equal(usingItem(f.bot), up);
  const off = (): number => Math.hypot(f.bot.entity.position.x - to.x, f.bot.entity.position.z - to.z);
  let ticks = 0;
  while (off() > 0.06 && ticks < max) {
    const p = f.bot.entity.position;
    const keys = centreKeys(yaw, to.x - p.x, to.z - p.z, usingItem(f.bot));
    for (const k of ["forward", "back", "right", "left", "sneak"] as const) f.bot.setControlState(k, keys[k]);
    f.tick();
    ticks++;
  }
  for (const k of ["forward", "back", "right", "left", "sneak"]) f.control[k] = false;
  for (let i = 0; i < 6; i++) f.tick();
  return { ticks, end: off() };
}

test("19d3: the step back in at the full pace with the shield down (the corner's 0.8, z11r-s2's 0.69, 0.99 and 1.22) ends in half the time of the line's at 15l's fifth or less, at its place", () => {
  const to = { x: 0.67, z: 0.38 };
  for (const c of [
    { from: { x: 0.0, z: 0.21 }, what: "0.69 off" },
    { from: { x: -0.1, z: 1.0 }, what: "0.99 off" },
    { from: { x: 0.13, z: -0.21 }, what: "0.8 off" },
    { from: { x: -0.53, z: 0.88 }, what: "1.22 off" }
  ]) {
    const line = stepTicks(true, c.from, to, -Math.PI / 2);
    const fast = stepTicks(false, c.from, to, -Math.PI / 2);
    console.log(`19d3 step ${c.what}: line ${line.ticks} ticks (end ${line.end.toFixed(3)}), fast ${fast.ticks} (${fast.end.toFixed(3)})`);
    assert.ok(fast.ticks * 2 <= line.ticks, `fast ${fast.ticks} against the line's ${line.ticks}`);
    assert.ok(fast.ticks <= 12, `within 0.6 s (CENTRE_MS): ${fast.ticks} ticks`);
    // Its run-on past the place (11p's sneak braking it) goes on along the step's way: off the edge's side, not toward it.
    assert.ok(fast.end <= 0.25, `at its place, its run-on braked: ${fast.end.toFixed(3)}`);
  }
});
