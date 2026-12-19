// Round xh2 (docs/phases/xh2.md): the look kept on the mob fought, and the hit's gate (fightLook.ts), their pure halves.
import assert from "node:assert/strict";
import { test } from "node:test";
import { EventEmitter } from "node:events";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { installLookFirst, lookToward, toPacket } from "./aim";
import { GATE_WAIVE_MS, HIT_SETTLE_TICKS, RESUME_TICKS, SETTLE_DEG, breaksBefore, fightLookKnobs, fightLookReport, gateAnswer, hitAllowed, keepDecision, settleKnobs, settledOver } from "./fightLook";

test("xh2: in reach the walk is stopped and the look kept; out of reach a walk keeps its yaw, and it is set again after a stop", () => {
  const v = { handles: true, inReach: true, walking: true, outTicks: 0, stopped: false };
  assert.deepEqual(keepDecision(v), { stop: true, resume: false, look: "whole" });
  assert.deepEqual(keepDecision({ ...v, walking: false, stopped: true }), { stop: false, resume: false, look: "whole" });
  // Out of reach, walking: the walk steers by its yaw; the pitch alone toward the mob.
  assert.deepEqual(keepDecision({ ...v, inReach: false, outTicks: 5 }), { stop: false, resume: false, look: "pitch" });
  // Out of reach after a stop of its own: standing and looking, then the walk again.
  assert.deepEqual(keepDecision({ ...v, inReach: false, walking: false, stopped: true, outTicks: RESUME_TICKS - 1 }), { stop: false, resume: false, look: "whole" });
  assert.deepEqual(keepDecision({ ...v, inReach: false, walking: false, stopped: true, outTicks: RESUME_TICKS }), { stop: false, resume: true, look: "pitch" });
  // Standing with no stop of its own (the fight waits for the mob, 23a3): the look turned to it.
  assert.deepEqual(keepDecision({ ...v, inReach: false, walking: false, outTicks: 40 }), { stop: false, resume: false, look: "whole" });
  // Not its fight now (in water, the shield up): nothing.
  assert.deepEqual(keepDecision({ ...v, handles: false }), { stop: false, resume: false, look: null });
});

test("xh2: the sent look is settled when it turned no more than SETTLE_DEG over the watchers' ticks", () => {
  const deg = Math.PI / 180;
  const looks = (step: number) => Array.from({ length: HIT_SETTLE_TICKS + 1 }, (_, i) => ({ yaw: i * step * deg, pitch: 0 }));
  assert.equal(settledOver(looks(SETTLE_DEG / HIT_SETTLE_TICKS)), true);
  assert.equal(settledOver(looks((SETTLE_DEG + 1) / HIT_SETTLE_TICKS)), false);
  assert.equal(settledOver(looks(0).slice(1)), false, "too few ticks sent yet");
  // A turn and back within the window is no settled look.
  assert.equal(settledOver([{ yaw: 0, pitch: 0 }, { yaw: (SETTLE_DEG + 5) * deg, pitch: 0 }, { yaw: 0, pitch: 0 }, { yaw: 0, pitch: 0 }]), false);
});

test("xh2: the gate lets a hit through on a settled look, holds it while unsettled, and waives that after GATE_WAIVE_MS", () => {
  assert.equal(gateAnswer({ on: true, settled: true, heldSinceMs: null, now: 1000 }), "hit");
  assert.equal(gateAnswer({ on: true, settled: false, heldSinceMs: null, now: 1000 }), "unsettled");
  assert.equal(gateAnswer({ on: true, settled: false, heldSinceMs: 1000, now: 1000 + GATE_WAIVE_MS - 1 }), "unsettled");
  assert.equal(gateAnswer({ on: true, settled: false, heldSinceMs: 1000, now: 1000 + GATE_WAIVE_MS }), "waived");
  assert.equal(gateAnswer({ on: false, settled: false, heldSinceMs: null, now: 0 }), "off");
});

test("xh2b: with nothing known of the look the server has (no look-first hook on the bot) the gate holds nothing; XH2B=off held it for good", () => {
  const bot = Object.assign(new EventEmitter(), { entity: { position: new Vec3(0.5, 64, 0.5), yaw: 0, pitch: 0, height: 1.8, eyeHeight: 1.62 } }) as unknown as Bot;
  const mob = { id: 7, name: "zombie", position: new Vec3(0.5, 64, -1.5), width: 0.6, height: 1.95, isValid: true } as unknown as Entity;
  const was = fightLookKnobs.unknown;
  try {
    fightLookKnobs.unknown = true;
    assert.equal(hitAllowed(bot, mob), true);
    assert.equal(fightLookReport(bot).unknown, 1);
    fightLookKnobs.unknown = false;
    assert.equal(hitAllowed(bot, mob), false, "the line: held, the look not known to be on the box");
    assert.equal(fightLookReport(bot).heldOff, 1);
  } finally {
    fightLookKnobs.unknown = was;
  }
});

test("xh2c: the gate passes a look that meets a block the click breaks before the box (grass); a torch holds it; XH2C=off held all", () => {
  const cells: Record<string, string> = {};
  const writes: Array<[string, Record<string, unknown>]> = [];
  const hardness: Record<string, number> = { short_grass: 0, powder_snow: 0.25, torch: 0 };
  const bot = Object.assign(new EventEmitter(), {
    entity: { position: new Vec3(0.5, 64, 0.5), yaw: 0, pitch: 0, height: 1.8, eyeHeight: 1.62 },
    _client: { write: (name: string, params: Record<string, unknown>) => void writes.push([name, params]) },
    blockAt: (p: Vec3) => {
      const name = cells[`${p.x},${p.y},${p.z}`] ?? "air";
      return { name, shapes: name === "stone" ? [[0, 0, 0, 1, 1, 1]] : [], getProperties: () => ({}) };
    },
    world: { raycast: () => null },
    entities: {},
    registry: { blocksByName: Object.fromEntries(Object.entries(hardness).map(([n, h]) => [n, { hardness: h }])) }
  }) as unknown as Bot;
  installLookFirst(bot);
  const eyes = new Vec3(0.5, 65.62, 0.5);
  // A chicken in short grass two south; the look the server has on its middle.
  const chicken = { id: 9, name: "chicken", position: new Vec3(0.5, 64, 2.5), width: 0.4, height: 0.7, isValid: true } as unknown as Entity;
  (bot as unknown as { _client: { write: (n: string, p: Record<string, unknown>) => void } })._client.write("position_look", { x: 0.5, y: 64, z: 0.5, ...toPacket(lookToward(eyes, new Vec3(0.5, 64.35, 2.5))) });
  const was = { ...fightLookKnobs };
  const settleWas = settleKnobs.strikeOnBox;
  try {
    fightLookKnobs.unknown = true;
    fightLookKnobs.breaks = true;
    // settle1: xh2's settling asked (the line), as when this test was written.
    settleKnobs.strikeOnBox = false;
    cells["0,64,2"] = "short_grass";
    assert.equal(breaksBefore(bot, chicken)?.name, "short_grass");
    cells["0,64,2"] = "torch";
    assert.equal(breaksBefore(bot, chicken), null, "a torch: held");
    // Nothing in the way: none (the look on the box passes as before).
    delete cells["0,64,2"];
    assert.equal(breaksBefore(bot, chicken), null);
    // The gate: the grass's look passes (then the settling, here unsettled: too few ticks), held off with the knob off.
    cells["0,64,2"] = "short_grass";
    const r = fightLookReport(bot);
    assert.equal(hitAllowed(bot, chicken), false);
    assert.equal(r.breaks, 1);
    assert.equal(r.heldUnsettled, 1);
    fightLookKnobs.breaks = false;
    assert.equal(hitAllowed(bot, chicken), false);
    assert.equal(r.heldOff, 1);
  } finally {
    Object.assign(fightLookKnobs, was);
    settleKnobs.strikeOnBox = settleWas;
  }
});
