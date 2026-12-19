// Round settle1 (docs/phases/settle1.md; cm4gc-02, "slain by Enderman" in a warped forest at 108.8 min): the owner's word of
// 2026-12-14, a hit as soon as the look the server has meets the mob's box, no settling of the look first (fightLook.ts
// settleKnobs.strikeOnBox; off, xh2's settling: the line e60f487e).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { installLookFirst, lookToward, toPacket } from "./aim";
import { GATE_WAIVE_MS, fightLookKnobs, fightLookReport, gateAnswer, hitAllowed, settleKnobs } from "./fightLook";

/** A bot at (0.5, 64, 0.5) whose look the server has is written (aim.ts's hook), the mobs in `entities`, air all round. */
function fightBot(entities: Record<number, unknown>): Bot {
  const bot = Object.assign(new EventEmitter(), {
    entity: { id: 1, position: new Vec3(0.5, 64, 0.5), yaw: 0, pitch: 0, height: 1.8, eyeHeight: 1.62 },
    _client: { write: () => undefined },
    blockAt: () => ({ name: "air", shapes: [], getProperties: () => ({}) }),
    world: { raycast: () => null },
    entities,
    players: {},
    registry: { blocksByName: {} }
  }) as unknown as Bot;
  installLookFirst(bot);
  return bot;
}

function enderman(id: number, x: number): Entity {
  return { id, name: "enderman", type: "hostile", position: new Vec3(x, 64, 0.5), width: 0.6, height: 2.9, isValid: true, metadata: [] } as unknown as Entity;
}

function lookAt(bot: Bot, point: Vec3): void {
  const eyes = new Vec3(0.5, 65.62, 0.5);
  (bot as unknown as { _client: { write: (n: string, p: Record<string, unknown>) => void } })._client.write("position_look", { x: 0.5, y: 64, z: 0.5, ...toPacket(lookToward(eyes, point)) });
}

test("settle1: with the settling dropped the gate's answer is a hit for a look on the box, settled or not; the line's answers stay", () => {
  // settle false (settleKnobs.strikeOnBox on): a hit at once, no hold, no waiver.
  assert.equal(gateAnswer({ on: true, settled: false, heldSinceMs: null, now: 1000, settle: false }), "hit");
  assert.equal(gateAnswer({ on: true, settled: false, heldSinceMs: 1000, now: 1000 + GATE_WAIVE_MS - 1, settle: false }), "hit");
  assert.equal(gateAnswer({ on: true, settled: true, heldSinceMs: null, now: 1000, settle: false }), "hit");
  assert.equal(gateAnswer({ on: false, settled: false, heldSinceMs: null, now: 1000, settle: false }), "off");
  // The line (settle true or left out): xh2's settling.
  assert.equal(gateAnswer({ on: true, settled: false, heldSinceMs: null, now: 1000, settle: true }), "unsettled");
  assert.equal(gateAnswer({ on: true, settled: false, heldSinceMs: null, now: 1000 }), "unsettled");
  assert.equal(gateAnswer({ on: true, settled: false, heldSinceMs: 1000, now: 1000 + GATE_WAIVE_MS, settle: true }), "waived");
});

test("settle1 (cm4gc-02): a look just turned onto the enderman's box passes the gate at once; the knob off held it unsettled", () => {
  const foe = enderman(19241, 1.4);
  const was = { ...fightLookKnobs };
  const settleWas = settleKnobs.strikeOnBox;
  try {
    fightLookKnobs.gate = true;
    fightLookKnobs.unknown = true;
    for (const on of [true, false]) {
      settleKnobs.strikeOnBox = on;
      const bot = fightBot({ 19241: foe });
      const r = fightLookReport(bot);
      // The look the server has was elsewhere (a turn of 90 degrees), then on the enderman's middle: no tick between.
      lookAt(bot, new Vec3(0.5, 65.62, 3));
      lookAt(bot, new Vec3(1.4, 65.5, 0.5));
      assert.equal(hitAllowed(bot, foe), on, `strikeOnBox ${on}`);
      assert.equal(r.heldUnsettled, on ? 0 : 1);
      assert.equal(r.heldOff, 0);
    }
  } finally {
    Object.assign(fightLookKnobs, was);
    settleKnobs.strikeOnBox = settleWas;
  }
});

test("settle1: the look must still meet the box: a look past the enderman is held off with the knob on", () => {
  const foe = enderman(19171, 1.4);
  const was = { ...fightLookKnobs };
  const settleWas = settleKnobs.strikeOnBox;
  try {
    fightLookKnobs.gate = true;
    fightLookKnobs.unknown = true;
    settleKnobs.strikeOnBox = true;
    const bot = fightBot({ 19171: foe });
    const r = fightLookReport(bot);
    lookAt(bot, new Vec3(0.5, 65.62, 3));
    assert.equal(hitAllowed(bot, foe), false);
    assert.equal(r.heldOff, 1);
    assert.equal(r.heldUnsettled, 0);
  } finally {
    Object.assign(fightLookKnobs, was);
    settleKnobs.strikeOnBox = settleWas;
  }
});

// ---- settle1: the enderman at hand that swings while the one fought is out of reach (enderAside.ts) ----------------------------

test("settle1 (cm4gc-02): with the one fought out of reach, the angry enderman at hand that swung within the window is fought", async () => {
  const { asideSwinger } = await import("./enderAside");
  const now = 10_000;
  const b = { id: 19241, swung: now - 200, angry: true, inReach: true, known: true };
  assert.equal(asideSwinger(false, [b], now, 450, true), 19241);
  // The one fought in reach: nothing changes.
  assert.equal(asideSwinger(true, [b], now, 450, true), null);
  // The knob off: the line, each fight on its one enderman.
  assert.equal(asideSwinger(false, [b], now, 450, false), null);
});

test("settle1: an enderman that did not swing lately, is calm, out of reach or not known is not fought instead; of two, the last swing", async () => {
  const { asideSwinger } = await import("./enderAside");
  const now = 10_000;
  const one = { id: 2, swung: now - 200, angry: true, inReach: true, known: true };
  assert.equal(asideSwinger(false, [{ ...one, swung: now - 450 }], now, 450, true), null, "its window over");
  assert.equal(asideSwinger(false, [{ ...one, swung: 0 }], now, 450, true), null, "never swung");
  assert.equal(asideSwinger(false, [{ ...one, angry: false }], now, 450, true), null, "calm");
  assert.equal(asideSwinger(false, [{ ...one, inReach: false }], now, 450, true), null, "out of reach");
  assert.equal(asideSwinger(false, [{ ...one, known: false }], now, 450, true), null, "not known (the vanilla rule)");
  assert.equal(asideSwinger(false, [one, { ...one, id: 3, swung: now - 50 }], now, 450, true), 3);
});
