// 14f: the fortress tour (fortressTour.ts) walked on a site fixture without a server: the floor the eyes would see from each
// stop (a ray to each floor block's top within the reach, blocks stopping it), the legs walked straight cell to cell along the
// way the tour plans (a part its floors do not lead to: there in a straight line, as a dig or a bridge would get there), the
// spawner in sight (a ray to its middle within 64) ending it. Pure on the fixture: the order and the coverage of the tour, not
// the body's walk. For the unit tests and for comparing the orders (tsx src/body/testing/tourSim.ts <site> <x,y,z> [order]).
import { Vec3 } from "vec3";
import { FORTRESS_FLOOR_BLOCK } from "../fortressAccess";
import { cellKey, INFER_BIN, legEnd, markVisited, newTour, noteFloor, noteSeen, planTour, type Tour, type TourOrder } from "../fortressTour";
import { readSite, siteLookup } from "./siteFixture";

type Lookup = ReturnType<typeof siteLookup>;

/** Whether the line from `a` to `b` passes no full block (but the target's own cell). */
export function clearLine(lookup: Lookup, a: Vec3, b: Vec3, target: { x: number; y: number; z: number }): boolean {
  const d = b.minus(a);
  const n = Math.ceil(d.norm() * 4);
  for (let i = 1; i < n; i++) {
    const p = a.plus(d.scaled(i / n));
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    const z = Math.floor(p.z);
    if (x === target.x && y === target.y && z === target.z) continue;
    const c = lookup(new Vec3(x, y, z));
    if (c && c.boundingBox === "block") return false;
  }
  return true;
}

export interface SimResult {
  /** Blocks walked until the first spawner came into sight (null: never). */
  walkedToSpawner: number | null;
  spawner: string | null;
  legs: number;
  reaches: number;
  walked: number;
  cells: number;
  visited: number;
  /** Steps onto a cell first walked in an earlier leg (passing back over walked floor). */
  revisits: number;
  steps: number;
  /** Every spawner in sight, and the blocks walked when it came (with stopAtSpawner false: the whole tour). */
  found: Array<{ spawner: string; walked: number }>;
}

/**
 * The tour from `start` until a spawner is in sight (within 64, a clear line from the eyes to its middle) or nothing is left,
 * `maxLegs` at most. `see` within `reach` of the eyes: every fortress floor block in the box with a clear line to its top's
 * middle. Spawners from the fixture's palette.
 */
export function simulateTour(site: string, start: { x: number; y: number; z: number }, order: TourOrder = "nearest", options: { reach?: number; maxLegs?: number; stopAtSpawner?: boolean } = {}): SimResult & { tour: Tour } {
  const fixture = readSite(site);
  const lookup = siteLookup(fixture);
  const K = fixture.kept;
  const reach = options.reach ?? 32;
  const floors: Array<{ x: number; y: number; z: number; name: string }> = [];
  const spawners: Vec3[] = [];
  for (const [y, z, runs] of fixture.rows) {
    for (const [dx, length, i] of runs) {
      const state = fixture.palette[i];
      const name = state.replace(/^minecraft:/, "").replace(/\[.*$/, "");
      if (name === "spawner") for (let k = 0; k < length; k++) spawners.push(new Vec3(K.x0 + dx + k, y, z));
      if (!FORTRESS_FLOOR_BLOCK.test(name)) continue;
      for (let k = 0; k < length; k++) floors.push({ x: K.x0 + dx + k, y, z, name });
    }
  }
  const tour = newTour();
  let spawnersLeft = spawners;
  let feet = new Vec3(start.x + 0.5, start.y, start.z + 0.5);
  const look = (): string | null => {
    const eye = feet.offset(0, 1.62, 0);
    const near = floors.filter((b) => Math.abs(b.x + 0.5 - eye.x) <= reach && Math.abs(b.z + 0.5 - eye.z) <= reach && Math.abs(b.y + 0.5 - eye.y) <= reach);
    const seen = near.filter((b) => {
      const top = new Vec3(b.x + 0.5, b.y + 1, b.z + 0.5);
      return eye.y > b.y + 1 && top.distanceTo(eye) <= reach && clearLine(lookup, eye, top.offset(0, 0.05, 0), b);
    });
    // The bricks seen at all (a ray to the middle of a face): by them the floor nearest (inferNear), once a bin.
    const faces = (b: { x: number; y: number; z: number }): Vec3[] => [new Vec3(b.x + 0.5, b.y + 0.5, b.z - 0.02), new Vec3(b.x + 0.5, b.y + 0.5, b.z + 1.02), new Vec3(b.x - 0.02, b.y + 0.5, b.z + 0.5), new Vec3(b.x + 1.02, b.y + 0.5, b.z + 0.5), new Vec3(b.x + 0.5, b.y - 0.02, b.z + 0.5), new Vec3(b.x + 0.5, b.y + 1.02, b.z + 0.5)];
    const bricks = near.filter((b) => {
      if (tour.inferredBins.has(`${Math.floor(b.x / INFER_BIN)},${Math.floor(b.y / INFER_BIN)},${Math.floor(b.z / INFER_BIN)}`)) return false;
      return faces(b).some((f) => f.distanceTo(eye) <= reach && clearLine(lookup, eye, f, b));
    });
    noteSeen(tour, lookup, [...seen, ...bricks], eye.y);
    noteFloor(tour, lookup, Math.floor(feet.x), Math.floor(feet.y), Math.floor(feet.z));
    markVisited(tour, feet);
    for (const s of spawnersLeft) {
      const mid = s.offset(0.5, 0.5, 0.5);
      if (mid.distanceTo(eye) <= 64 && clearLine(lookup, eye, mid, s)) return `${s.x},${s.y},${s.z}`;
    }
    return null;
  };
  const out: SimResult = { walkedToSpawner: null, spawner: null, legs: 0, reaches: 0, walked: 0, cells: 0, visited: 0, revisits: 0, steps: 0, found: [] };
  const firstLeg = new Map<string, number>();
  let legNo = 0;
  const stepped = (p: Vec3): void => {
    const k = cellKey(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z));
    const first = firstLeg.get(k);
    if (first === undefined) firstLeg.set(k, legNo);
    else if (first < legNo) out.revisits++;
    out.steps++;
  };
  let seen = look();
  for (let i = 0; i < (options.maxLegs ?? 400) && !(seen && options.stopAtSpawner !== false); i++) {
    const plan = planTour(tour, feet, 0, order);
    if (!plan) break;
    tour.target = cellKey(plan.target.x, plan.target.y, plan.target.z);
    const path = plan.path && plan.path.length > 1 ? plan.path.slice(0, legEnd(plan.path).steps + 1) : [{ x: Math.floor(feet.x), y: Math.floor(feet.y), z: Math.floor(feet.z) }, plan.target];
    if (plan.path) out.legs++;
    else {
      out.reaches++;
      if (process.env.SIM_TRACE === "1") console.log(`reach from ${feet.floored()} to ${plan.target.x},${plan.target.y},${plan.target.z} at walked ${Math.round(out.walked)}`);
    }
    legNo++;
    // Walked cell by cell (a reach in a straight line), the eyes looking at each.
    for (let j = 1; j < path.length && !seen; j++) {
      const c = path[j];
      const next = new Vec3(c.x + 0.5, c.y, c.z + 0.5);
      const steps = Math.max(1, Math.ceil(next.distanceTo(feet)));
      const from = feet.clone();
      for (let k = 1; k <= steps && !seen; k++) {
        const p = from.plus(next.minus(from).scaled(k / steps));
        out.walked += p.distanceTo(feet);
        feet = p;
        stepped(feet);
        markVisited(tour, feet);
        if (k === steps || k % 3 === 0) seen = look();
      }
      if (!plan.path) break;
    }
    if (seen && out.spawner === null) {
      out.spawner = seen;
      out.walkedToSpawner = Math.round(out.walked);
    }
    if (seen && !out.found.some((f) => f.spawner === seen)) out.found.push({ spawner: seen, walked: Math.round(out.walked) });
    if (options.stopAtSpawner === false) {
      seen = null;
      spawnersLeft = spawnersLeft.filter((s) => !out.found.some((f) => f.spawner === `${s.x},${s.y},${s.z}`));
    }
    if (!plan.path && !seen) {
      // A reach: there (as a dig or a bridge gets there), or, when the straight way is no floor, failed.
      const t = plan.target;
      if (!noteFloor(tour, lookup, t.x, t.y, t.z) && !tour.cells.has(cellKey(t.x, t.y, t.z))) break;
    }
  }
  out.cells = [...tour.cells.values()].filter((c) => !c.roof && !c.rim).length;
  out.visited = [...tour.visited].filter((k) => {
    const c = tour.cells.get(k)!;
    return !c.roof && !c.rim;
  }).length;
  out.walked = Math.round(out.walked);
  return { ...out, tour };
}

if (require.main === module) {
  const [site, at, order] = process.argv.slice(2);
  const [x, y, z] = at.split(",").map(Number);
  const r = simulateTour(site, { x, y, z }, (order as TourOrder) ?? "nearest", { stopAtSpawner: process.env.SIM_ALL !== "1" });
  const { tour, ...rest } = r;
  console.log(JSON.stringify({ ...rest, roofs: [...tour.cells.values()].filter((c) => c.roof).length, rims: [...tour.cells.values()].filter((c) => c.rim).length }));
}
