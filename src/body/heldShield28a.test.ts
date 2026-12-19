// Round 28a (docs/phases/28a.md): the guard of a held blow (heldShield.ts), on z28e's records (snap-c8d85c7e, 227.6 to 227.8 min,
// the Nether at (531, 68, -158)): the crosshair's verdict without a hit, the strikers read, the shield's facing, the knob.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import {
  GUARD_ARC_DEG,
  bearingApart,
  bearingOf,
  coveringArc,
  guardFacing,
  guardsHeldBlow,
  heldGuard,
  heldShieldKnobs,
  heldShieldReport,
  noteGuard,
  resetHeldShield,
  strikersOf,
  type Striker
} from "./heldShield";
import { boxOfEntity, frontBlowKnobs, frontOnto, heldByCrosshair, lookAtPoint, neutralSwingKnobs } from "./neutralSwing";
import { provoke } from "./threats";

const EYES = 1.62;
/** The enderman's metadata keys as minecraft-data has them (gaze.ts reads "creepy" by its index). */
const KEYS = [...Array(16).fill("x"), "carry_state", "creepy", "stared_at"];
const CREEPY = KEYS.indexOf("creepy");
const STARED = KEYS.indexOf("stared_at");

let nextId = 40000;
function enderman(x: number, y: number, z: number, opts: { id?: number; angry?: boolean } = {}): Entity {
  const metadata: unknown[] = [];
  // 28a2 (gaze.ts angryAtBot): angry at the bot, its target a player (creepy) that is the bot (stared_at, no other player near).
  if (opts.angry) metadata[CREEPY] = metadata[STARED] = true;
  return { id: opts.id ?? nextId++, name: "enderman", type: "hostile", position: new Vec3(x, y, z), width: 0.6, height: 2.9, isValid: true, metadata } as unknown as Entity;
}

function fakeBot(at: Vec3, others: Entity[]): Bot {
  const emitter = new EventEmitter();
  const self = { id: 1, name: "player", type: "player", position: at, yaw: 0, pitch: 0, onGround: true, height: 1.8, width: 0.6, eyeHeight: EYES };
  return Object.assign(emitter, {
    entity: self,
    entities: Object.fromEntries([[1, self], ...others.map((e) => [e.id, e])]),
    heldItem: { name: "diamond_sword" },
    inventory: { slots: new Array(46).fill(null) },
    registry: { entitiesByName: { enderman: { id: 30, metadataKeys: KEYS } } },
    // No block anywhere: the reach rule's rays are free.
    world: { raycast: () => null },
    blockAt: () => null
  }) as unknown as Bot;
}

/** The look asked at a point, as the fights' lookAt before a blow. */
function lookAt(bot: Bot, p: Vec3): void {
  const l = lookAtPoint(bot.entity.position.offset(0, EYES, 0), p);
  bot.entity.yaw = l.yaw;
  bot.entity.pitch = l.pitch;
}

function seamOf(bot: Bot, target: Entity): Parameters<typeof heldByCrosshair>[2] {
  return {
    box: () => (bot.entities[target.id] ? boxOfEntity(target) : null),
    eyes: () => bot.entity.position.offset(0, EYES, 0),
    point: () => target.position.offset(0, 1.45, 0),
    free: () => true
  };
}

function withKnob<T>(on: boolean, fn: () => T): T {
  const was = heldShieldKnobs.on;
  heldShieldKnobs.on = on;
  try {
    return fn();
  } finally {
    heldShieldKnobs.on = was;
  }
}

/** 28a2: the front blow's knob (FRONT28A2): off, the line 33c2f132 where 28a's guard was measured. */
function withFront<T>(on: boolean, fn: () => T): T {
  const was = frontBlowKnobs.on;
  frontBlowKnobs.on = on;
  try {
    return fn();
  } finally {
    frontBlowKnobs.on = was;
  }
}

const striker = (id: number, dx: number, dz: number, struck = 0): Striker => ({ id, dx, dz, struck });

// ---- z28e's places ----------------------------------------------------------------------------------------------

/** 227.7462 (observe): the bot on the ground at (530.8, 68, -158.3), fight_close at #33744 since 227.6965. */
const Z28E_7462 = { bot: new Vec3(530.8, 68, -158.3), e34256: new Vec3(530.3, 68, -158.5), e35310: new Vec3(530.4, 68, -158.8), e33744: new Vec3(529.5, 68, -161) };
/** 227.7609 (hurt, the shield "up"): #34256's blow from (530.1, 68, -158.1); #35310 and #33744 as at 227.7462. */
const Z28E_7609_34256 = new Vec3(530.1, 68, -158.1);

test("28a: z28e 227.7462, the blow at #33744 is held by nm1's crosshair: #35310 and #34256 stand before it, no part of it free", () => {
  const t = enderman(Z28E_7462.e33744.x, 68, Z28E_7462.e33744.z, { id: 33744, angry: true });
  const a = enderman(Z28E_7462.e34256.x, 68, Z28E_7462.e34256.z, { id: 34256, angry: true });
  const c = enderman(Z28E_7462.e35310.x, 68, Z28E_7462.e35310.z, { id: 35310, angry: true });
  const bot = fakeBot(Z28E_7462.bot.clone(), [t, a, c]);
  lookAt(bot, t.position.offset(0, 1.45, 0));
  // 28a2: the line 33c2f132 (FRONT28A2=off): an enderman angry at the bot before it spared, the blow held.
  const held = withFront(false, () => heldByCrosshair(bot, t, seamOf(bot, t)));
  assert.ok(held, "held");
  assert.ok(held.id === 35310 || held.id === 34256, `held by one of the two before it, not ${held.id}`);
  // 28a2: the fix: the two before it are angry at the bot (#35310 by the world's save, #34256 struck the bot): the blow goes to
  // the first of them in the crosshair, never held, never through to #33744.
  const onto = withFront(true, () => frontOnto(bot, t, seamOf(bot, t)));
  assert.ok(onto && (onto.id === 35310 || onto.id === 34256), `the blow to one of the two before it, not ${onto?.id}`);
  assert.equal(withFront(true, () => heldByCrosshair(bot, t, seamOf(bot, t))), null);
  // Calm, the two before it (28a's arena, neutralSwing's rule): held on the fix as on the line.
  const calmBot = fakeBot(Z28E_7462.bot.clone(), [t, enderman(a.position.x, 68, a.position.z, { id: 34257 }), enderman(c.position.x, 68, c.position.z, { id: 35311 })]);
  lookAt(calmBot, t.position.offset(0, 1.45, 0));
  assert.ok(withFront(true, () => heldByCrosshair(calmBot, t, seamOf(calmBot, t))), "calm ones before it: held");
  assert.equal(withFront(true, () => frontOnto(calmBot, t, seamOf(calmBot, t))), null);
  // nm1's line (the crosshair knob off): the blow would go through, never held.
  const was = neutralSwingKnobs.crosshair;
  neutralSwingKnobs.crosshair = false;
  try {
    assert.equal(heldByCrosshair(bot, t, seamOf(bot, t)), null);
  } finally {
    neutralSwingKnobs.crosshair = was;
  }
  // The two gone: free.
  const alone = fakeBot(Z28E_7462.bot.clone(), [t]);
  lookAt(alone, t.position.offset(0, 1.45, 0));
  assert.equal(heldByCrosshair(alone, t, seamOf(alone, t)), null);
});

test("28a: z28e 227.7609, the guard faces the arc of #33744, #35310 and #34256: #34256's blow (read 82 to 104 degrees off the run's facing) within 90", () => {
  const me = Z28E_7462.bot;
  const s = [
    striker(33744, Z28E_7462.e33744.x - me.x, Z28E_7462.e33744.z - me.z),
    striker(35310, Z28E_7462.e35310.x - me.x, Z28E_7462.e35310.z - me.z),
    striker(34256, Z28E_7609_34256.x - me.x, Z28E_7609_34256.z - me.z)
  ];
  const facing = guardFacing(s, 0);
  assert.ok(facing !== null);
  for (const x of s) assert.ok(bearingApart(facing, bearingOf(x.dx, x.dz)) <= GUARD_ARC_DEG / 2 + 1e-9, `#${x.id} ${bearingApart(facing, bearingOf(x.dx, x.dz)).toFixed(1)} off`);
  // The run's facing at 227.7462 (F3 yaw 156.5: the bearing -156.5, toward #33744) and at 227.7236 (yaw 178): #34256's blow 82
  // and 104 degrees off, past a raised shield (vanilla blocks within 90).
  const blow = bearingOf(Z28E_7609_34256.x - me.x, Z28E_7609_34256.z - me.z);
  assert.ok(bearingApart(-156.5, blow) > 80 && bearingApart(-178, blow) > 90);
  assert.ok(bearingApart(facing, blow) < 45);
});

test("28a: coveringArc, the smallest arc round the circle", () => {
  assert.equal(coveringArc([]), null);
  assert.deepEqual(coveringArc([30]), { from: 30, width: 0 });
  assert.deepEqual(coveringArc([10, 50]), { from: 10, width: 40 });
  // Across north (bearing 180 = -180): 170 and -170 are 20 apart, not 340.
  const a = coveringArc([170, -170])!;
  assert.equal(a.from, 170);
  assert.ok(Math.abs(a.width - 20) < 1e-9);
  // Across south (0): 350 and 20.
  const b = coveringArc([350, 20])!;
  assert.equal(b.from, 350);
  assert.ok(Math.abs(b.width - 30) < 1e-9);
});

test("28a: guardFacing, the arc's middle while it is narrow enough; else the last striker; else the nearest", () => {
  // Two a quarter round apart: the middle between them.
  const mid = guardFacing([striker(1, 1, 0), striker(2, 0, 1)], 0)!;
  assert.ok(Math.abs(bearingApart(mid, 45)) < 1e-9);
  // Two opposite each other (180 apart, wider than GUARD_ARC_DEG): the one that struck last within STRUCK_MS.
  const now = 100_000;
  const opposite = [striker(1, 1, 0, now - 500), striker(2, -2, 0, now - 100)];
  assert.ok(bearingApart(guardFacing(opposite, now)!, bearingOf(-2, 0)) < 1e-9);
  // Neither struck lately: the nearest.
  const stale = [striker(1, 1, 0, now - 5000), striker(2, -2, 0)];
  assert.ok(bearingApart(guardFacing(stale, now)!, bearingOf(1, 0)) < 1e-9);
  assert.equal(guardFacing([], now), null);
});

test("28a: guardsHeldBlow, only an enderman in reach whose blow is held, the knob on", () => {
  assert.equal(guardsHeldBlow(true, "enderman", true, true), true);
  assert.equal(guardsHeldBlow(false, "enderman", true, true), false);
  assert.equal(guardsHeldBlow(true, "enderman", false, true), false);
  assert.equal(guardsHeldBlow(true, "enderman", true, false), false);
  assert.equal(guardsHeldBlow(true, "wither_skeleton", true, true), false);
  assert.equal(guardsHeldBlow(true, undefined, true, true), false);
});

test("28a: strikersOf, the one fought and the angry endermen at hand (the game's flag, or the body's provoked), not a calm one nor a far one", () => {
  const me = new Vec3(0, 64, 0);
  const fought = enderman(2.8, 64, 0);
  const angry = enderman(-1, 64, 0.5, { angry: true });
  const calm = enderman(0, 64, 1.2);
  const far = enderman(0, 64, -4, { angry: true });
  const provoked = enderman(1, 64, -1);
  const below = enderman(1, 60, 1, { angry: true });
  const bot = fakeBot(me, [fought, angry, calm, far, provoked, below]);
  provoke(bot, provoked);
  const ids = strikersOf(bot, fought).map((s) => s.id).sort((a, b) => a - b);
  assert.deepEqual(ids, [fought.id, angry.id, provoked.id].sort((a, b) => a - b));
});

test("28a: heldGuard on z28e 227.7462: held, the shield's look at the strikers' feet (no eyes looked into), every angry one at hand within the arc", () => {
  const t = enderman(Z28E_7462.e33744.x, 68, Z28E_7462.e33744.z, { id: 33744, angry: true });
  const a = enderman(Z28E_7462.e34256.x, 68, Z28E_7462.e34256.z, { id: 34256, angry: true });
  const c = enderman(Z28E_7462.e35310.x, 68, Z28E_7462.e35310.z, { id: 35310, angry: true });
  const bot = fakeBot(Z28E_7462.bot.clone(), [t, a, c]);
  lookAt(bot, t.position.offset(0, 1.45, 0));
  // 28a2: the fix: the blow goes to the one before it, angry at the bot: no held blow, no guard (the fight strikes).
  assert.equal(withFront(true, () => withKnob(true, () => heldGuard(bot, t, true))), null);
  // The rest on the line 33c2f132 (FRONT28A2=off), where 28a's guard holds z28e's blow.
  withFront(false, () => {
    const g = withKnob(true, () => heldGuard(bot, t, true));
    assert.ok(g, "guarded");
    assert.deepEqual([...g.strikers].sort(), [33744, 34256, 35310].sort());
    const me = bot.entity.position;
    // The look at foot height (0.3 over the bot's feet), not up at an enderman's eyes (2.55).
    assert.ok(Math.abs(g.face.y - (me.y + 0.3)) < 1e-9);
    const facing = bearingOf(g.face.x - me.x, g.face.z - me.z);
    for (const e of [t, a, c]) assert.ok(bearingApart(facing, bearingOf(e.position.x - me.x, e.position.z - me.z)) <= GUARD_ARC_DEG / 2 + 1e-6);
    // The line (HELD28A=off), out of reach, not an enderman: no guard (the fights as before).
    assert.equal(withKnob(false, () => heldGuard(bot, t, true)), null);
    assert.equal(withKnob(true, () => heldGuard(bot, t, false)), null);
    const pig = { ...t, id: 777, name: "zombified_piglin" } as unknown as Entity;
    assert.equal(withKnob(true, () => heldGuard(bot, pig, true)), null);
    // The blow free (the two before it gone): no guard, the fight strikes as before.
    const alone = fakeBot(Z28E_7462.bot.clone(), [t]);
    lookAt(alone, t.position.offset(0, 1.45, 0));
    assert.equal(withKnob(true, () => heldGuard(alone, t, true)), null);
  });
});

test("28a: noteGuard counts the ticks, one would-be blow a cooldown and the spells, and says the first of a spell to the trace once", () => {
  const t = enderman(2, 64, 0, { id: 501 });
  const bot = fakeBot(new Vec3(0, 64, 0), [t]);
  resetHeldShield(bot);
  const lines: string[] = [];
  bot.on("neutral_swing" as never, ((s: string) => lines.push(s)) as never);
  const g = { blocker: { id: 502, name: "enderman", box: boxOfEntity(t) }, face: new Vec3(1, 64.3, 0), strikers: [501, 503] };
  // A spell from 10.0 s (the blows due at 10.0 and 10.66 s counted, 10.05 and 10.4 s within the cooldown), another at 12 s.
  noteGuard(bot, t, g, true, 10_000);
  noteGuard(bot, t, g, true, 10_050);
  noteGuard(bot, t, g, false, 10_100);
  noteGuard(bot, t, g, true, 10_400);
  noteGuard(bot, t, g, true, 10_660);
  noteGuard(bot, t, g, true, 12_000);
  const r = heldShieldReport(bot);
  assert.equal(r.ticks, 6);
  assert.equal(r.blows, 3);
  assert.equal(r.spells, 2);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /a hit at enderman #501 not tried: enderman #502 in the crosshair before it, no part of it free; the shield kept up toward #501, #503/);
});

test("28a: the server test's arena (heldShield28a.itest.ts): no part of A or B free past the calm pair and the other, from anywhere in the bot's niche, jumping too", () => {
  // The bot's cell at (0.5, 0, 0.5); the niche lets it slide 0.2 back and to either side (barrier cells round it) and C's box
  // stops it 0.05 forward. C and D 0.65 in front, 0.31 to either side; A and B at 1.3 in front, 0.4 to either side.
  const at = (dx: number, dz: number): Vec3 => new Vec3(0.5 + dx, 0, 0.5 + dz);
  const pair = [enderman(...xz(at(0.65, 0.31))), enderman(...xz(at(0.65, -0.31)))];
  const a = enderman(...xz(at(1.3, 0.4)), { angry: true });
  const b = enderman(...xz(at(1.3, -0.4)), { angry: true });
  let tried = 0;
  for (const dx of [-0.2, -0.1, 0, 0.05]) {
    for (const dz of [-0.2, -0.1, 0, 0.1, 0.2]) {
      for (const up of [0, 0.4, 0.8, 1.25]) {
        for (const target of [a, b]) {
          const bot = fakeBot(at(dx, dz).offset(0, up, 0), [...pair, a, b]);
          lookAt(bot, target.position.offset(0, 1.45, 0));
          tried += 1;
          assert.ok(heldByCrosshair(bot, target, seamOf(bot, target)), `the blow at ${target === a ? "A" : "B"} free from (${dx}, +${up}, ${dz})`);
        }
      }
    }
  }
  assert.equal(tried, 160);
  // One calm enderman alone (the third measurement's arena): a slide of 0.2 aside frees a part of the far one past it.
  const one = enderman(...xz(at(0.65, 0)));
  const aside = fakeBot(at(-0.2, -0.2), [one, a, b]);
  lookAt(aside, b.position.offset(0, 1.45, 0));
  assert.equal(heldByCrosshair(aside, b, seamOf(aside, b)), null);
});

function xz(p: Vec3): [number, number, number] {
  return [p.x, p.y, p.z];
}
