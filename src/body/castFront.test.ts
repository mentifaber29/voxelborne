// Round 13m (docs/phases/13m.md): the front stand (castFront.ts) and the lava under the lake's top, pure: on a lake laid in memory,
// and at the real places of the z1 runs (fixtures 13m-<run>-cast: the seed mcagent-eval, the run's kept world outside its frames).
import assert from "node:assert/strict";
import test from "node:test";
import { Vec3 } from "vec3";
import { cellOf, type EdgeFrame } from "./castPortal";
import { clearLine, fillable, FRONT, FRONT_EYE, FRONT_REACH, FRONT_WAY, frontLava, frontWhy } from "./castFront";
import { castLavaNeed, framesAt, FRONT_CELLS, frontDigs, planRoom, planSite, rankSites, roomAt, type SiteBlock } from "./castSite";
import { MIN_LAVA_PAST_WATER } from "./castFind";
import { readSite, siteCells, siteLookup } from "./testing/siteFixture";

/** A lake in memory: rock below y 61, still lava 3 deep (y 58..60) for x 1..12, z -6..9, air above; the shore x <= 0 rock to y 60. */
function lake(over: Record<string, string> = {}): { at: (p: Vec3) => SiteBlock; f: EdgeFrame; set: (x: number, z: number, y: number, name: string, level?: number) => void } {
  const f: EdgeFrame = { origin: new Vec3(0, 59, 0), lake: new Vec3(1, 0, 0), along: new Vec3(0, 0, 1) };
  const cells = new Map<string, SiteBlock>(Object.entries(over).map(([k, n]) => [k, { name: n, boundingBox: n === "air" ? "empty" : "block" }]));
  const at = (p: Vec3): SiteBlock => {
    const k = `${p.x},${p.y},${p.z}`;
    const own = cells.get(k);
    if (own) return own;
    if (p.y > 60) return { name: "air", boundingBox: "empty" };
    if (p.y >= 58 && p.x >= 1 && p.x <= 12 && p.z >= -6 && p.z <= 9) return { name: "lava", boundingBox: "empty", getProperties: () => ({ level: 0 }) };
    return { name: "stone", boundingBox: "block" };
  };
  const set = (x: number, z: number, y: number, name: string, level = 0): void => {
    const p = cellOf(f, x, z, y);
    cells.set(`${p.x},${p.y},${p.z}`, { name, boundingBox: name === "lava" || name === "water" || name === "air" ? "empty" : "block", getProperties: () => ({ level }) });
  };
  return { at, f, set };
}

test("13m: the front stand (2,2,2) and its way (2,1,2) serve on the lake's lava beyond the frame (the water turns it), not with rock in them or lava beside", () => {
  const { at, f, set } = lake();
  assert.equal(frontWhy(at, f), "");
  set(2, 1, 3, "stone");
  assert.match(frontWhy(at, f), /\(2,1,3\) is stone, no room to stand/);
  set(2, 1, 3, "air");
  set(3, 1, 2, "lava");
  assert.match(frontWhy(at, f), /lava at \(3,1,2\) beside it/);
  // Its floor once step 2's water turned it: obsidian.
  const b = lake();
  b.set(2, 1, 1, "obsidian");
  assert.equal(frontWhy(b.at, b.f), "");
  assert.deepEqual(FRONT, [2, 2, 2]);
  assert.deepEqual(FRONT_WAY, [2, 1, 2]);
  const c = lake();
  c.set(2, 2, 3, "stone");
  assert.match(frontWhy(c.at, c.f), /\(2,2,3\) is stone/);
  assert.ok(FRONT_REACH <= 4.5 && FRONT_EYE === 1.62);
});

test("13m: a source under flowing lava (a top cell taken) is fillable, the bucket's ray passing the flowing lava; under a source it is not", () => {
  const { at, f, set } = lake();
  const top = cellOf(f, 3, 1, 1);
  const under = cellOf(f, 3, 1, 0);
  assert.equal(fillable(at, top), true, "the top with the air over it");
  assert.equal(fillable(at, under), false, "under a source");
  set(3, 1, 1, "lava", 2);
  assert.equal(fillable(at, under), true, "under flowing lava");
  set(3, 1, 1, "air");
  assert.equal(fillable(at, under), true, "under a cell scooped empty");
  set(3, 1, 1, "water", 1);
  assert.equal(fillable(at, under), true, "under running water");
});

test("13m: the lava the front stand's bucket takes counts the layers under the top in reach; rock over the lake cuts it", () => {
  const { at, f } = lake();
  const n = frontLava(at, f);
  // The top layer beside the frame within reach and the layers under it nearer the eyes: more than a cast's 8 (9 for a 3-long edge).
  assert.ok(n >= castLavaNeed(true), `front lava ${n}`);
  const eye = cellOf(f, ...FRONT).offset(0.5, FRONT_EYE, 0.5);
  // A layer under the top: (3,1,0) within reach, the line through the top cell's lava.
  assert.ok(eye.distanceTo(cellOf(f, 3, 1, 0).offset(0.5, 0.8, 0.5)) <= FRONT_REACH);
  assert.equal(clearLine(at, eye, cellOf(f, 3, 1, 0).offset(0.5, 0.8, 0.5), cellOf(f, 3, 1, 0)), true);
  // A lake under rock with one cell of air: the line from the eyes hits the rock over it.
  const over: Record<string, string> = {};
  for (let x = 3; x <= 12; x++) for (let z = -6; z <= 9; z++) over[`${x},61,${z}`] = "stone";
  const low = lake(over);
  assert.equal(frontLava(low.at, low.f), 0);
  // Its cells rock: counted as dug where frontDigs digs them.
  const rock = lake({ "2,61,1": "stone", "2,62,1": "stone" });
  assert.deepEqual(frontDigs(rock.at, rock.f), [[2, 1, 2], [2, 1, 3]]);
  assert.equal(frontLava(rock.at, rock.f), n);
  // Not with lava beside them (a dig would let it in), nor in a room with air beside them.
  const wet = lake({ "2,61,1": "stone", "2,62,1": "stone", "2,62,2": "lava" });
  assert.equal(frontDigs(wet.at, wet.f), null);
});

test("13m: z11r-s2's lake (the seed): every edge site there was 'too little lava past the water's run' on the line; the front stand takes enough", () => {
  const site = readSite("13m-z11r-s2-cast");
  const at = siteLookup(site);
  const tops = siteCells(site)
    .filter(({ p, state }) => /^minecraft:lava\[level=0\]/.test(state) && /air$/.test(at(p.offset(0, 1, 0))?.name ?? ""))
    .map((c) => c.p);
  let plans = 0;
  let line = 0;
  let front = 0;
  const fit: Array<ReturnType<typeof planSite> & { plan: unknown }> = [];
  for (const s of tops) {
    for (const f of framesAt(s)) {
      let r = planSite(at as never, f, false);
      if ("why" in r) {
        const r3 = planSite(at as never, f, true);
        if ("plan" in r3) r = r3;
      }
      if (!("plan" in r)) continue;
      plans++;
      if (r.plan.lavaOff >= MIN_LAVA_PAST_WATER) line++;
      r.plan.lavaFront = frontDigs(at as never, f) !== null ? frontLava(at as never, f) : 0;
      if (r.plan.lavaOff >= MIN_LAVA_PAST_WATER || r.plan.lavaFront >= castLavaNeed(r.plan.three)) {
        front++;
        fit.push(r);
      }
    }
  }
  assert.ok(plans >= 4, `edge plans at the lake: ${plans}`);
  assert.equal(line, 0, "none fit on the line");
  assert.ok(front >= 4, `fit with the front stand: ${front}`);
  // Ranked as sites with the lava they need, not last.
  const ranked = rankSites(fit.map((r) => (r as { plan: Parameters<typeof rankSites>[0][number] }).plan), new Vec3(-2217, -54, -5028));
  assert.ok(ranked.every((p) => (p.lavaFront ?? 0) >= castLavaNeed(p.three)));
});

test("13m: at the real places the front stand serves or is dug: z11m-s8's and z11y-s7's edges open over the lake, z12c-s7's way's head in rock", () => {
  const frame = (o: [number, number, number], lake: [number, number], along: [number, number]): EdgeFrame => ({ origin: new Vec3(...o), lake: new Vec3(lake[0], 0, lake[1]), along: new Vec3(along[0], 0, along[1]) });
  const z11m = siteLookup(readSite("13m-z11m-s8-cast"));
  const fm = frame([4608, -56, 8669], [0, -1], [1, 0]);
  assert.equal(frontWhy(z11m as never, fm), "");
  assert.ok(frontLava(z11m as never, fm) >= castLavaNeed(true));
  const z11y = siteLookup(readSite("13m-z11y-s7-cast"));
  const fy = frame([5843, -56, -10776], [0, -1], [-1, 0]);
  assert.equal(frontWhy(z11y as never, fy), "");
  assert.ok(frontLava(z11y as never, fy) >= castLavaNeed(true));
  const z12c = siteLookup(readSite("13m-z12c-s7-cast"));
  const fc = frame([-4493, -56, 13922], [0, -1], [-1, 0]);
  assert.deepEqual(frontDigs(z12c as never, fc), [[2, 1, 3]]);
  const r = planSite(z12c as never, fc, true);
  assert.ok("plan" in r && r.plan.digs.some((c) => c.join(",") === "2,1,3"), "the edge's plan digs the front stand's head");
});

test("13m: a room keeps its stands: no front stand dug beyond its row (the lava of every pour by the door, the way back under step 9's water)", () => {
  // A pocket of lava in rock (castSite.test's): the cave x -2..8, z -3..5, y 2..4, the pool x 2..6, z -2..3, y 0..1.
  const at0 = (p: Vec3): SiteBlock | null => {
    if (Math.abs(p.x) > 30 || Math.abs(p.z) > 30 || p.y < -6 || p.y > 12) return null;
    if (p.x >= 2 && p.x <= 6 && p.z >= -2 && p.z <= 3 && (p.y === 0 || p.y === 1)) return { name: "lava", boundingBox: "empty", getProperties: () => ({ level: 0 }) };
    if (p.x >= -2 && p.x <= 8 && p.z >= -3 && p.z <= 5 && p.y >= 2 && p.y <= 4) return { name: "air", boundingBox: "empty" };
    return { name: "stone", boundingBox: "block" };
  };
  const lava: Vec3[] = [];
  for (let x = 2; x <= 6; x++) for (let z = -2; z <= 3; z++) lava.push(new Vec3(x, 1, z));
  const r = roomAt(at0 as never, new Vec3(-2, 2, 1), lava);
  assert.ok("plan" in r && r.plan.room, JSON.stringify(r));
  const plan = r.plan;
  assert.ok(FRONT_CELLS.every((c) => !plan.digs.some((d) => d.join(",") === c.join(","))), "no front stand among the digs");
  const dug = new Set(plan.digs.map((c) => cellOf(plan.frame, ...c).toString()));
  const at1 = (p: Vec3): SiteBlock | null => (dug.has(p.toString()) ? { name: "air", boundingBox: "empty" } : at0(p));
  const again = planRoom(at1 as never, plan.frame, plan.room!.door, lava);
  assert.ok("plan" in again, JSON.stringify(again));
  assert.equal(again.plan.digs.length, 0);
  assert.notEqual(frontWhy(at1 as never, plan.frame), "", "no front stand in the room dug out: its stands");
});
