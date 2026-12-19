// Round below1 (tobyclara2 run 04, docs/phases/below1.md): the ball of a ghast 30 below came up past the north edge of the bridge's
// end at 42 degrees; ghast_away's hit back never swung (every look on it further down than MAX_DOWN), it burst at the bot's head and
// threw it off. The decision: a swing at a ball whose way rises takes span1's look (straight toward its ghast, else the raised one,
// where its way along the look is clear) where the raised look goes further down than MAX_DOWN (swingLook).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { belowKnobs, fireballStep, swingLook } from "./ghastHitBack";

/** run 04's bridge's end (the recording at 377 s): cobblestone north to z -45, its way back east along z -42; air elsewhere. */
const BRIDGE = new Set(["-716,64,-45", "-716,64,-44", "-716,64,-43", "-717,64,-42", "-716,64,-42", "-715,64,-42", ...Array.from({ length: 11 }, (_, i) => `${-714 + i},64,-42`)]);
const lookup = (p: Vec3): { name: string; boundingBox: string } => (BRIDGE.has(`${p.x},${p.y},${p.z}`) ? { name: "cobblestone", boundingBox: "block" } : { name: "air", boundingBox: "empty" });
/** The stand at the edge, sneaking (hitBackFireball's eyes: 1.27); the ghast's middle where it shot. */
const EYES = new Vec3(-715.5, 65 + 1.27, -45.14);
const GHAST = new Vec3(-684.33, 36.47, -62.8);

/** The run's ball from its sync at (-707.22, 57.25, -49.84) (motion -0.974, 1.018, 0.553 a tick): its feet `ticks` later. */
function ball(ticks: number): Vec3 {
  let s = { p: new Vec3(-707.22, 57.25, -49.84), v: new Vec3(-0.974, 1.018, 0.553) };
  for (let i = 0; i < ticks; i++) s = fireballStep(s.p, s.v);
  return s.p;
}

const pitch = (look: Vec3): number => (Math.atan2(look.y - EYES.y, Math.hypot(look.x - EYES.x, look.z - EYES.z)) * 180) / Math.PI;

test("below1 swingLook: run 04's ball rising into reach below the edge: the line gives no look (37.5 down), the fix the look toward the ghast", () => {
  const p = ball(6);
  assert.ok(p.offset(0, 0.5, 0).distanceTo(EYES) < 3.5, "within reach of the eyes at that tick");
  assert.equal(swingLook(lookup, EYES, p, GHAST), null, "10h's look only: further down than MAX_DOWN");
  assert.equal(swingLook(lookup, EYES, p, GHAST, { rising: false }), null, "a ball whose way does not rise: as before");
  const look = swingLook(lookup, EYES, p, GHAST, { rising: true });
  assert.ok(look, "a look for the swing");
  assert.ok(pitch(look) < -30 && pitch(look) > -50, `down toward the ghast: ${pitch(look).toFixed(1)}`);
  const toGhast = GHAST.minus(EYES).normalize();
  assert.ok(look.minus(EYES).normalize().dot(toGhast) > 0.95, "about the way to the ghast");
});

test("below1 swingLook: the knob off is the line", () => {
  belowKnobs.rising = false;
  try {
    assert.equal(swingLook(lookup, EYES, ball(6), GHAST, { rising: true }), null);
  } finally {
    belowKnobs.rising = true;
  }
});

test("below1 swingLook: a ball whose way along every look meets a block within SENT_CLEAR is not swung at (the floor by the feet)", () => {
  // Ground from y 55 to 62 under the whole place: every look down from the ball runs into it within SENT_CLEAR.
  const floored = (q: Vec3): { name: string; boundingBox: string } => (q.y <= 62 && q.y >= 55 ? { name: "netherrack", boundingBox: "block" } : lookup(q));
  assert.equal(swingLook(floored, EYES, ball(6), GHAST, { rising: true }), null);
});

test("below1 swingLook: a raised look not too far down is 10h's, rising or not; span1's downClear as before", () => {
  // A ball come level with the eyes, a ghast far east at their height: the raised look (MIN_PITCH up) as before.
  const level = new Vec3(-713.5, 65.9, -45.6);
  const far = new Vec3(-680, 66, -45);
  const a = swingLook(lookup, EYES, level, far);
  assert.ok(a);
  assert.deepEqual(swingLook(lookup, EYES, level, far, { rising: true }), a, "the same look");
  // span1: the look straight toward the ghast first, where clear (here the ball's way east along the eyes' level is).
  const s = swingLook(lookup, EYES, level, far, { downClear: true });
  assert.ok(s && Math.abs(pitch(s)) < 8.5, "span1's straight look toward a ghast at the eyes' height");
});
