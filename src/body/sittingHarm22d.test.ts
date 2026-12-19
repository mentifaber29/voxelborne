// Round 22d (docs/phases/22d.md), phase 1: what of the sitting dragon hurts (sittingHarm.ts), against 4n's measurement and
// z22d's End (line 69573e66): the dragon sat at 64.0 over ground at 61, its last place (1.06, 64.0, 0.15) from the world's
// file. The reach rule of dragon.ts took every stand at 61 within 12.5 of it; the game hurts only within the head's and the
// neck's grown boxes, 9.46 across at most.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { outOfDragonReach, sittingReachKnobs } from "./dragon";
import { HIT_REACH, SITTING_HARM_ACROSS, botBox, eyesToHead, headTipStands, heading, inSittingHarm, inWingPush, outOfSittingHarm, sittingHarmBoxes, yawFacing } from "./sittingHarm";

const yawTowards = yawFacing;

const Z22D = { x: 1.06, y: 64.0, z: 0.15 };
const dragonEntity = (p: { x: number; y: number; z: number }): Entity => ({ position: new Vec3(p.x, p.y, p.z) }) as unknown as Entity;

test("22d: heading() points where yawTowards aims it, as dragon.ts dragonHead reads the yaw", () => {
  for (const to of [{ x: 5, z: 0 }, { x: 0, z: 5 }, { x: -3, z: -4 }, { x: 2, z: -7 }]) {
    const h = heading(yawTowards({ x: 0, z: 0 }, to));
    const len = Math.hypot(to.x, to.z);
    assert.ok(Math.abs(h.x - to.x / len) < 1e-9 && Math.abs(h.z - to.z / len) < 1e-9, JSON.stringify({ to, h }));
  }
});

test("22d: down, the sitting harm ends where 4n measured it (feet 66 hurt under a dragon at 69.0, 65 not) and dragon.ts's rule puts it", () => {
  const dragon = { x: 0, y: 69.0, z: 0 };
  const yaw = yawTowards(dragon, { x: 1, z: 0 });
  // Under the head, 6.5 out.
  assert.equal(inSittingHarm(dragon, yaw, { x: 6.5, y: 66, z: 0 }), true);
  assert.equal(inSittingHarm(dragon, yaw, { x: 6.5, y: 65.2, z: 0 }), false);
  assert.equal(inSittingHarm(dragon, yaw, { x: 6.5, y: 65, z: 0 }), false);
  // The yaw-free rule says the same down there.
  assert.equal(outOfSittingHarm(dragon, { x: 6.5, y: 66, z: 0 }), false);
  assert.equal(outOfSittingHarm(dragon, { x: 6.5, y: 65, z: 0 }), true);
});

test("22d: across, no heading lets the sitting head or neck touch a bot more than SITTING_HARM_ACROSS (9.46) from the dragon's middle; at a diagonal it reaches that far", () => {
  assert.ok(Math.abs(SITTING_HARM_ACROSS - 9.46) < 0.01, `${SITTING_HARM_ACROSS}`);
  const dragon = { x: 0.37, y: 64.0, z: -0.21 };
  for (let k = 0; k < 720; k++) {
    const yaw = (k * Math.PI) / 360;
    for (let j = 0; j < 360; j++) {
      const a = (j * Math.PI) / 180;
      for (const r of [SITTING_HARM_ACROSS + 0.01, 10, 11, 12.4]) {
        const feet = { x: dragon.x + Math.cos(a) * r, y: 61, z: dragon.z + Math.sin(a) * r };
        assert.equal(inSittingHarm(dragon, yaw, feet), false, JSON.stringify({ yaw, a, r }));
      }
    }
  }
  // Facing along the diagonal (+x, +z), the neck's grown box's corner.
  const yaw = yawTowards({ x: 0, z: 0 }, { x: 1, z: 1 });
  const corner = 9.4 / Math.SQRT2;
  assert.equal(inSittingHarm({ x: 0, y: 64, z: 0 }, yaw, { x: corner, y: 61, z: corner }), true);
});

test("22d: the 12.5 of dragon.ts is the wings' push (4.5 out, 6 each way and the bot's half width): it pushes there while the dragon sits, its head and neck do not reach", () => {
  const dragon = { x: 0, y: 64, z: 0 };
  const yaw = yawTowards(dragon, { x: 1, z: 0 });
  // The wings lie across the heading (here along z).
  assert.equal(inWingPush(dragon, yaw, { x: 0, y: 61, z: 10.7 }), true);
  assert.equal(inSittingHarm(dragon, yaw, { x: 0, y: 61, z: 10.7 }), false);
  assert.equal(inWingPush(dragon, yaw, { x: 0, y: 61, z: 10.9 }), false);
  // Its far corner: 6 along and 10.5 across from the middle, the bot's half width beyond: 12.5.
  assert.equal(inWingPush(dragon, yaw, { x: 6.25, y: 61, z: 10.75 }), true);
  assert.ok(Math.hypot(6.3, 10.8) <= 12.51);
  // Down to its height less 3.8, as the head and neck.
  assert.equal(inWingPush(dragon, yaw, { x: 0, y: 60.2, z: 8 }), false);
  assert.equal(inWingPush(dragon, yaw, { x: 0, y: 60.3, z: 8 }), true);
});

/** The line's reach (dragon.ts sittingReachKnobs off: 12.5 across), or 22d's (`on`). */
function reachKnobs<T>(on: boolean, run: () => T): T {
  const was = { ...sittingReachKnobs };
  sittingReachKnobs.radius = on;
  sittingReachKnobs.headTip = on;
  try {
    return run();
  } finally {
    Object.assign(sittingReachKnobs, was);
  }
}

test("22d: z22d's ground at 61 round the dragon at 64.0: the line's rule shut it all within 12.5; out of the head's and neck's harm beyond 9.96 at any heading", () => {
  const line = (x: number, z: number): boolean => reachKnobs(false, () => outOfDragonReach(dragonEntity(Z22D), { x, y: 61, z }));
  // The stands the reach reflex cut the walk in at (the last 5 s sample before each cut, feet 61, 11 to 14 out of the
  // dragon), and the cells of the death: where the breath hit at (11.3, 61, 1.5), and the walk out east at 61 that its way
  // out refused (12 to 15, 61, 2).
  const cells = [[-8, 10], [8, -7], [13, 0], [9, 10], [12, 2], [-10, 8], [11.3, 1.5], [12.5, 2.5], [13.5, 2.5], [14.5, 2.5], [15.5, 2.5]];
  for (const [x, z] of cells) {
    const across = Math.hypot(x - Z22D.x, z - Z22D.z);
    assert.ok(across > 9.96 && across <= 15, `${x}, ${z}: ${across}`);
    if (across <= 12.5) assert.equal(line(x, z), false, `the line's rule: ${x}, ${z} in reach`);
    assert.equal(outOfSittingHarm(Z22D, { x, y: 61, z }), true, `${x}, ${z}`);
  }
  // Feet 60 (a pit) is below it, as the line's rule has it.
  assert.equal(outOfSittingHarm(Z22D, { x: 5, y: 60, z: 0 }), true);
  assert.equal(line(5, 0) === false && reachKnobs(false, () => outOfDragonReach(dragonEntity(Z22D), { x: 5, y: 60, z: 0 })), true);
});

test("22d: z22d's one sitting with hits (306.9 to 307.5 min): the bot at feet 61 at (8.2, -6.1) (where the take-off's wing hit it), 9.5 from the dragon, in front of its head: out of its harm and the head within reach", () => {
  const at = { x: 8.2, y: 61, z: -6.1 };
  const yaw = yawTowards(Z22D, at);
  assert.equal(inSittingHarm(Z22D, yaw, at), false);
  assert.ok(eyesToHead(Z22D, yaw, at) <= HIT_REACH, `${eyesToHead(Z22D, yaw, at)}`);
  // The line's rule had it in reach, and the yaw-free rule too (it is inside 9.96): a stand there holds only while the head
  // points at it.
  assert.equal(reachKnobs(false, () => outOfDragonReach(dragonEntity(Z22D), at)), false);
  assert.equal(outOfSittingHarm(Z22D, at), false);
  // Turned a quarter away, its neck sweeps over it no more than its head reaches it.
  const away = yaw + Math.PI / 2;
  assert.ok(eyesToHead(Z22D, away, at) > HIT_REACH);
});

test("22d: on flat ground 3 below the sitting dragon (z22d's island) there are stands at the head's tip at every heading, clear of the head and neck now and on its turn to them, none under the head; 4 below, the stands under it come first", () => {
  for (const toward of [{ x: 1, z: 0 }, { x: 0, z: -1 }, { x: 1, z: 1 }, { x: -2, z: 1 }]) {
    const yaw = yawTowards({ x: 0, z: 0 }, toward);
    const flat61 = headTipStands(Z22D, yaw, () => 61);
    assert.ok(flat61.length > 0, JSON.stringify(toward));
    for (const s of flat61) {
      assert.equal(inSittingHarm(Z22D, yaw, s), false);
      assert.equal(inSittingHarm(Z22D, yawFacing(Z22D, s), s), false);
      assert.ok(eyesToHead(Z22D, yaw, s) <= HIT_REACH);
      assert.ok(Math.hypot(s.x - Z22D.x, s.z - Z22D.z) > 8, JSON.stringify({ toward, s }));
    }
    const flat60 = headTipStands(Z22D, yaw, () => 60);
    const h = heading(yaw);
    const first = flat60[0];
    const along = (first.x - Z22D.x) * h.x + (first.z - Z22D.z) * h.z;
    assert.ok(along < 7.5, JSON.stringify({ toward, first, along }));
  }
});

test("22d: the boxes as the game grows them: the head 1 wide grown to 3, the neck 3 wide grown to 5, both from 2 below the dragon", () => {
  const dragon = { x: 0, y: 64, z: 0 };
  const [head, neck] = sittingHarmBoxes(dragon, yawTowards(dragon, { x: 1, z: 0 }));
  assert.deepEqual([head.x0, head.x1, head.y0, head.y1, head.z1 - head.z0].map((v) => Math.round(v * 100) / 100), [5, 8, 62, 65, 3]);
  assert.deepEqual([neck.x0, neck.x1, neck.y0, neck.y1, neck.z1 - neck.z0].map((v) => Math.round(v * 100) / 100), [3, 8, 62, 67, 5]);
  const b = botBox({ x: 0, y: 61, z: 0 });
  assert.deepEqual([b.x1 - b.x0, b.y1 - b.y0].map((v) => Math.round(v * 100) / 100), [0.6, 1.8]);
});
