// Round 14v (docs/phases/14v.md): the pearl out of the lava lands wherever an aim exists whose whole spread puts the body on a
// landing (lavaPearl.ts pearlAimKnobs.spread). Without a server: the server's spread as the aim draws it, and z14f-s6's place
// (the fixture 14p-z14f-s6-bridge, server 6's world copy at the death) from the run's eyes in the lava sea and from other
// spots in it, the line's aim (the knob off) against the fix's, each judged by 2000 throws of the server's own spread.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import type { Lookup } from "./lavaFlow";
import { aimPearl, arrivalCell, arrivesOnLanding, lookDirection, PEARL_FROM_EYES, PEARL_SPEED, PEARL_SPREAD, pearlAimKnobs, pearlFlight, QUICK_REACH, spreadDraws, type PearlAim } from "./lavaPearl";
import { readSite, siteLookup } from "./testing/siteFixture";

type At = { x: number; y: number; z: number };
const SITE = siteLookup(readSite("14p-z14f-s6-bridge")) as unknown as Lookup;
/** z14f-s6's eyes in the lava sea when escape_lava threw ("pitch 24.7 from the eyes at y 30.64", the body at (1024.1, 29, -141.9)). */
const RUN_EYES: At = { x: 1024.1, y: 30.64, z: -141.9 };
const STILL = { x: 0, y: 0, z: 0 };

function withSpread<T>(on: boolean, f: () => T): T {
  const was = pearlAimKnobs.spread;
  pearlAimKnobs.spread = on;
  try {
    return f();
  } finally {
    pearlAimKnobs.spread = was;
  }
}

/** As the escape looks (lavaEscape.ts pearlOut): within 16 first, then 32; the fix's look within 32 also when the one within 16 holds not. */
function escapeAim(eyes: At, fix: boolean): PearlAim | null {
  return withSpread(fix, () => {
    const quick = aimPearl(SITE, eyes, STILL, QUICK_REACH);
    if (!quick) return aimPearl(SITE, eyes, STILL);
    if (!fix || quick.holds) return quick;
    const all = aimPearl(SITE, eyes, STILL);
    return all && (all.holds || (all.share ?? 0) > (quick.share ?? 0)) ? all : quick;
  });
}

/** The server's throws (the unit direction plus triangle(0, 0.0172275) a part), seeded. */
function serverSpread(n: number, seed = 20261130): Vec3[] {
  let s = seed;
  const random = (): number => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 1_000_000) / 1_000_000;
  };
  const tri = (): number => PEARL_SPREAD * (random() - random());
  return Array.from({ length: n }, () => new Vec3(tri(), tri(), tri()));
}
const THROWS = serverSpread(2000);

/** The share of the server's throws at the aim whose teleport puts the body on a landing. */
function landed(eyes: At, aim: PearlAim): number {
  const from = new Vec3(eyes.x, eyes.y - PEARL_FROM_EYES, eyes.z);
  const d = lookDirection(aim.yaw, aim.pitch);
  let n = 0;
  for (const t of THROWS) {
    const hit = pearlFlight(SITE, from, d.plus(t).scaled(PEARL_SPEED), 0);
    if (hit && arrivesOnLanding(SITE, hit.from)) n++;
  }
  return n / THROWS.length;
}

test("14v: the spread's draws: 64, each part every quantile of the server's triangle once, within its reach, its deviation the triangle's", () => {
  const draws = spreadDraws();
  assert.equal(draws.length, 64);
  for (const part of ["x", "y", "z"] as const) {
    const values = draws.map((d) => d[part]).sort((a, b) => a - b);
    assert.ok(Math.abs(values.reduce((a, b) => a + b, 0)) < 1e-9, "the quantiles lie even about 0");
    assert.ok(values[63] < PEARL_SPREAD && values[63] > 0.85 * PEARL_SPREAD, `the outermost ${values[63]}`);
    assert.ok(Math.abs(values[0] + values[63]) < 1e-12);
    const deviation = Math.sqrt(values.reduce((a, b) => a + b * b, 0) / values.length);
    assert.ok(Math.abs(deviation - PEARL_SPREAD / Math.sqrt(6)) < 0.0004, `${deviation} against ${PEARL_SPREAD / Math.sqrt(6)}`);
  }
  assert.deepEqual(spreadDraws(), draws, "the same draws twice");
});

test("14v: arrivalCell is arrivesOnLanding's read: the landing the body comes down in, none over the lava", () => {
  // Over the islet's floor (the fix's teleport point from the run's eyes), and over the lava beside the ledge (the run's).
  assert.deepEqual(arrivalCell(SITE, { x: 1026.91, y: 33.68, z: -145.71 })?.toArray(), [1026, 33, -146]);
  assert.equal(arrivalCell(SITE, { x: 1044.0, y: 35.7, z: -153.5 }), null);
  assert.equal(arrivesOnLanding(SITE, { x: 1044.0, y: 35.7, z: -153.5 }), false);
});

test("14v: z14f-s6 from the run's eyes: the line's loose aim at the rim's landing 24 off lands about half the server's throws; the fix's at the islet 4 off holds, a throw at the step's side", () => {
  const line = escapeAim(RUN_EYES, false);
  assert.ok(line, "the line's aim");
  assert.deepEqual(line.cell.toArray(), [1044, 36, -155], "the run's landing (it aimed at (1045, 36, -155) from a little further)");
  assert.equal(line.holds, false);
  assert.ok(line.ticks >= 19, `${line.ticks} ticks`);
  const lineLanded = landed(RUN_EYES, line);
  assert.ok(lineLanded > 0.45 && lineLanded < 0.7, `the line's ${lineLanded}`);
  const fix = escapeAim(RUN_EYES, true);
  assert.ok(fix && fix.holds && fix.share === 1, JSON.stringify(fix));
  assert.ok(fix.distance < 6 && fix.ticks <= 6, `${fix.distance} off, ${fix.ticks} ticks`);
  assert.ok(landed(RUN_EYES, fix) >= 0.99, "the fix's");
  // The islet's floor 2.5 over the eyes: no throw from the lava comes down on its top; this one hits the step's side behind it
  // and the teleport (a tick short of the hit) puts the body over the floor.
  const hit = pearlFlight(SITE, new Vec3(RUN_EYES.x, RUN_EYES.y - PEARL_FROM_EYES, RUN_EYES.z), lookDirection(fix.yaw, fix.pitch).scaled(PEARL_SPEED))!;
  assert.equal(hit.face, "side");
  assert.deepEqual(arrivalCell(SITE, hit.from)?.toArray(), fix.cell.toArray());
});

test("14v: other spots in that lava (within 0.4 of the run's, the second fall's, along the bridge): the line's none or loose, the fix's holds and lands", () => {
  const spots: At[] = [
    { x: 1024.5, y: 30.64, z: -141.5 },
    { x: 1023.8, y: 30.64, z: -142.2 },
    { x: 1043.5, y: 30.6, z: -153.5 },
    { x: 1031.5, y: 30.64, z: -142.5 },
    { x: 1025.5, y: 29.4, z: -142.5 }
  ];
  for (const eyes of spots) {
    const line = escapeAim(eyes, false);
    assert.ok(!line || !line.holds || landed(eyes, line) < 0.7, `the line from ${JSON.stringify(eyes)}`);
    const fix = escapeAim(eyes, true);
    assert.ok(fix && fix.holds, `the fix from ${JSON.stringify(eyes)}`);
    assert.ok(fix.ticks <= 15, `${fix.ticks} ticks`);
    assert.ok(landed(eyes, fix) >= 0.98, `the fix from ${JSON.stringify(eyes)}: ${landed(eyes, fix)}`);
  }
});

test("14v: the knob off is the line: no share read, the aim as before", () => {
  const line = withSpread(false, () => aimPearl(SITE, RUN_EYES, STILL));
  assert.ok(line);
  assert.equal(line.share, undefined);
  assert.equal(pearlAimKnobs.spread, true, "on by default");
});
