// chk2 (the owner, 2026-12-10: the slow look round while standing has to be as it was): the look round's glances turn at
// 75°/s whatever their size (cosmetics.ts glanceKnobs.steady), so their eased middle stays at 5.6° a tick, as 6g's record
// has the look round; the line turned every glance within 1.6 s, a glance at a sound behind at 8.4° a tick.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { glanceAt, glanceKnobs, glanceTurnMs, nextGlance, rotationGap, steadyGlanceMs, wrapDeg, type Glance } from "./cosmetics";

/** The largest turn of the yaw in one tick (50 ms) over the glance's turn. */
function fastestTick(g: Glance): number {
  let fastest = 0;
  let last = glanceAt(g, g.startAt).yaw;
  for (let t = g.startAt + 50; t <= g.startAt + g.turnMs + 50; t += 50) {
    const yaw = glanceAt(g, t).yaw;
    fastest = Math.max(fastest, Math.abs(wrapDeg(yaw - last)));
    last = yaw;
  }
  return fastest;
}

test("chk2: a glance's time at 75°/s, the shortest 0.35 s; the line's within 1.6 s", () => {
  assert.equal(steadyGlanceMs(10), 350);
  assert.equal(steadyGlanceMs(90), glanceTurnMs(90));
  assert.ok(Math.abs(steadyGlanceMs(160) - 2133.33) < 0.01);
  assert.equal(glanceTurnMs(160), 1600);
});

test("chk2: a glance at a sound behind and a turn across the look round, at most 5.6° a tick (the line: over 7)", () => {
  const eyes = new Vec3(0.5, 65.62, 0.5);
  const from = { yaw: 0, pitch: 0 };
  const glances = (): Glance[] => {
    const out: Glance[] = [];
    // A sound on each side of the bot, one of them behind it; rng 0.1: the sound is looked at.
    for (const point of [new Vec3(0.5, 65.62, 10.5), new Vec3(0.5, 65.62, -9.5)]) out.push(nextGlance(from, from, 0, () => 0.1, { sound: { what: "sound x", point }, mob: null }, eyes));
    // A turn of the head from one side of the look round to the other (base 0, from 80 to about -80).
    const seq = [0.9, 0.9, 0.5, 0.0, 0.0];
    let i = 0;
    out.push(nextGlance({ yaw: 80, pitch: 0 }, from, 0, () => seq[i++ % seq.length], { sound: null, mob: null }, eyes));
    return out;
  };
  const was = glanceKnobs.steady;
  try {
    glanceKnobs.steady = true;
    const steady = glances();
    assert.ok(steady.some((g) => rotationGap(g.from, g.to) > 150), `a large turn among them: ${steady.map((g) => rotationGap(g.from, g.to).toFixed(0)).join(", ")}`);
    for (const g of steady) assert.ok(fastestTick(g) <= 5.7, `${rotationGap(g.from, g.to).toFixed(0)}° in ${g.turnMs.toFixed(0)} ms: ${fastestTick(g).toFixed(2)}° a tick`);
    glanceKnobs.steady = false;
    const line = glances();
    assert.ok(Math.max(...line.map(fastestTick)) > 7, `the line: ${line.map(fastestTick).map((v) => v.toFixed(2)).join(", ")}`);
  } finally {
    glanceKnobs.steady = was;
  }
});
