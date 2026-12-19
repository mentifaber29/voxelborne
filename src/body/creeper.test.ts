// A fusing creeper (6j): its swell by the clock from the metadata, the run out of its reach over the
// ground, and the answer (run when in time with the shield's lead to spare, else the shield, else run).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { FUSE_TICKS, IGNITED, OUT_AT, SAFE_AT, SHIELD_LEAD_MS, SWELL_DIR, answerFuse, bestRun, fuseToMeet, fusing, handRaised, isFusing, noteSwell, runMs, swellAt, watchCreepers, type CellAt } from "./creeper";

test("the swell by the clock: up a tick while its direction is 1, down while -1, 30 at most", () => {
  const s = { dir: 1, swell: 0, at: 0, ignited: false, powered: false };
  assert.equal(swellAt(s, 500), 10);
  assert.equal(swellAt(s, 5000), FUSE_TICKS);
  assert.equal(swellAt({ ...s, dir: -1, swell: 12 }, 250), 7);
  assert.equal(swellAt({ ...s, dir: -1, swell: 3 }, 1000), 0);
});

function fakeBot(): { bot: Bot; emitter: EventEmitter } {
  const emitter = new EventEmitter();
  const bot = Object.assign(emitter, {
    entity: { position: new Vec3(0, 64, 0) },
    entities: {} as Record<number, unknown>,
    blockAt: () => null
  }) as unknown as Bot;
  return { bot, emitter };
}

test("noteSwell from the metadata: 16 the direction, 18 ignited (it goes off whatever)", () => {
  const { bot } = fakeBot();
  const c = { id: 7, name: "creeper", metadata: [] as unknown[] };
  assert.equal(noteSwell(bot, c, 0)?.dir, -1);
  c.metadata[SWELL_DIR] = 1;
  const s = noteSwell(bot, c, 1000);
  assert.equal(s?.dir, 1);
  assert.equal(s?.swell, 0, "it was idle up to now");
  assert.equal(isFusing(bot, c), true);
  // Back to -1 after 0.4 s: the swell 8 then, going down.
  c.metadata[SWELL_DIR] = -1;
  assert.equal(noteSwell(bot, c, 1400)?.swell, 8);
  assert.equal(isFusing(bot, c), false);
  const lit = { id: 8, name: "creeper", metadata: [] as unknown[] };
  lit.metadata[SWELL_DIR] = -1;
  lit.metadata[IGNITED] = true;
  assert.equal(noteSwell(bot, lit, 0)?.dir, 1, "ignited: it swells to the end");
  assert.equal(noteSwell(bot, { id: 9, name: "zombie", metadata: [] }, 0), null);
});

test("fusing and fuseToMeet: the soonest blast first, within 7 (14 for a charged one), the time left by the swell", () => {
  const { bot, emitter } = fakeBot();
  let fused = 0;
  watchCreepers(bot, () => (fused += 1));
  const creeper = (id: number, x: number, dir: number, extra: Record<number, unknown> = {}): void => {
    const metadata: unknown[] = [];
    metadata[SWELL_DIR] = dir;
    for (const [k, v] of Object.entries(extra)) metadata[Number(k)] = v;
    const e = { id, name: "creeper", position: new Vec3(x, 64, 0), metadata, isValid: true };
    (bot.entities as Record<number, unknown>)[id] = e;
    emitter.emit("entityUpdate", e);
  };
  creeper(1, 3, 1);
  creeper(2, 10, 1);
  creeper(3, 2, -1);
  assert.equal(fused, 2);
  const f = fusing(bot);
  assert.deepEqual(f.map((x) => x.id).sort(), [1, 2]);
  const meet = fuseToMeet(bot);
  assert.equal(meet?.id, 1);
  assert.ok(meet && meet.msLeft <= FUSE_TICKS * 50 && meet.msLeft > 1300, String(meet?.msLeft));
  assert.match(meet?.why ?? "", /^a creeper fusing 3\.0 blocks away, its blast in about 1\.\d s$/);
  // The one 10 off: not met (its swell stops once the bot is beyond 7); a charged one 10 off is.
  delete (bot.entities as Record<number, unknown>)[1];
  emitter.emit("entityGone", { id: 1, name: "creeper" });
  assert.equal(fuseToMeet(bot), null);
  creeper(2, 10, 1, { 17: true });
  assert.equal(fuseToMeet(bot)?.id, 2);
});

/** A world of cells: a floor at y 63 everywhere unless said, walls and holes by position. */
function world(walls: Array<[number, number, number]> = [], holes: Array<[number, number]> = [], lava: Array<[number, number]> = []): CellAt {
  const wall = new Set(walls.map(([x, y, z]) => `${x},${y},${z}`));
  const hole = new Set(holes.map(([x, z]) => `${x},${z}`));
  const hot = new Set(lava.map(([x, z]) => `${x},${z}`));
  return (x, y, z) => {
    if (wall.has(`${x},${y},${z}`)) return { name: "stone", boundingBox: "block" };
    if (y === 63) {
      if (hot.has(`${x},${z}`)) return { name: "lava", boundingBox: "empty" };
      return hole.has(`${x},${z}`) ? { name: "air", boundingBox: "empty" } : { name: "grass_block", boundingBox: "block" };
    }
    if (y < 63) return hole.has(`${x},${z}`) ? { name: "air", boundingBox: "empty" } : { name: "stone", boundingBox: "block" };
    return { name: "air", boundingBox: "empty" };
  };
}

test("the run out in the open: straight away from it, past the blast's reach (6.3), with room to 7.4 and beyond", () => {
  const from = { x: 0.5, y: 64, z: 0.5 };
  const creeper = { x: 2.5, y: 64, z: 0.5 };
  const run = bestRun(world(), from, creeper);
  assert.ok(run?.out);
  // 2 off: 4.3 more to run, west (yaw a quarter turn: -x); the ground goes on (the sprint runs to 7.4).
  assert.ok(run && run.blocks >= 4.3 && run.blocks <= 5, String(run?.blocks));
  assert.ok(run && run.room >= 8, String(run?.room));
  assert.ok(run && Math.abs(run.yaw - Math.PI / 2) < 1e-9, String(run?.yaw));
  // 4.5 blocks sprinting: about 0.95 s with the start, in time at a fresh fuse (1.45 s less the shield's lead).
  assert.ok(runMs(run!, true) <= 1450 - SHIELD_LEAD_MS, String(runMs(run!, true)));
  assert.ok(SAFE_AT > 6 && OUT_AT > 7);
});

test("the run is over safe ground only: a wall, a pit and lava behind leave the side ways, or none", () => {
  const from = { x: 0.5, y: 64, z: 0.5 };
  const creeper = { x: 2.5, y: 64, z: 0.5 };
  // A wall two high west of the bot, from z -6 to 6: the run goes round to the sides (north or south, a longer run).
  const walls: Array<[number, number, number]> = [];
  for (let z = -6; z <= 6; z++) for (const y of [64, 65]) walls.push([-2, y, z]);
  const side = bestRun(world(walls), from, creeper);
  assert.ok(side?.out);
  assert.ok(Math.abs(Math.sin(side!.yaw)) < 0.95, "not straight west into the wall");
  // Boxed in on three sides, the creeper on the fourth: no run gets out.
  const box: Array<[number, number, number]> = [];
  for (let d = -2; d <= 2; d++) for (const y of [64, 65]) box.push([-1, y, d], [d, y, -1], [d, y, 2]);
  const boxed = bestRun(world(box), from, creeper);
  assert.equal(boxed?.out ?? false, false);
  // Lava west and a deep pit to the sides: none over them.
  const lava: Array<[number, number]> = [];
  const holes: Array<[number, number]> = [];
  for (let z = -8; z <= 8; z++) for (let x = -9; x <= -1; x++) lava.push([x, z]);
  for (let x = -9; x <= 9; x++) for (const z of [-2, 2]) holes.push([x, z]);
  const hot = bestRun(world([], holes, lava), from, creeper);
  assert.equal(hot?.out ?? false, false, "no run through lava or into a pit");
});

test("the answer: run when it gets out with the shield's lead to spare; else the shield; no shield, run anyway", () => {
  const run = { yaw: 0, blocks: 3, room: 8, jumps: 0, out: true, end: 6.4 };
  const ms = runMs(run, true);
  assert.equal(answerFuse(ms + SHIELD_LEAD_MS + 50, run, true, true).what, "run");
  assert.equal(answerFuse(ms + SHIELD_LEAD_MS - 50, run, true, true).what, "shield");
  assert.equal(answerFuse(ms + SHIELD_LEAD_MS - 50, run, true, false).what, "run_anyway");
  assert.equal(answerFuse(1500, null, true, true).what, "shield");
  assert.equal(answerFuse(1500, { ...run, out: false }, true, true).what, "shield", "a run that does not get out is no way out");
  // A fresh fuse 2 off in the open: 4.5 to run, 0.95 s: the run (as the line's flight got out, 6 of 6).
  const fresh = { yaw: 0, blocks: 4.5, room: 8, jumps: 0, out: true, end: 6.5 };
  assert.equal(answerFuse(1450, fresh, true, true).what, "run");
  // Along a wall from 2 off: 6 blocks sideways, 1.22 s: the shield.
  assert.equal(answerFuse(1450, { ...fresh, blocks: 6 }, true, true).what, "shield");
  // Not sprinting (food 6 or less): 4.5 at 4.3 a second is 1.2 s: the shield.
  assert.equal(answerFuse(1450, fresh, false, true).what, "shield");
});

test("7a: the hand raised as the server has it: the bot's own living-entity flags, bit 1 (not mineflayer's usingHeldItem)", () => {
  const registry = { entitiesByName: { player: { metadataKeys: ["shared_flags", "air_supply", "custom_name", "custom_name_visible", "silent", "no_gravity", "pose", "ticks_frozen", "living_entity_flags"] } } };
  const bot = (flags: unknown, usingHeldItem: boolean): Bot => ({ registry, entity: { metadata: { 8: flags } }, usingHeldItem }) as unknown as Bot;
  assert.equal(handRaised(bot(3, false)), true);
  assert.equal(handRaised(bot(1, false)), true);
  assert.equal(handRaised(bot(2, true)), false);
  assert.equal(handRaised(bot(undefined, true)), false);
});
