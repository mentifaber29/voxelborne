// site5 (docs/phases/site5.md), the owner's word of 2026-12-10, after site3 closed an agent's own build from its start: "one
// that was started should be able to be torn down too, how can I best build that in", and on the proposal (a tool that
// takes the build down as it was built, then frees its ground): "Yes, with tearing down".
//
// A build is taken down by what it set: its structure, cell for cell. A design lives in the process's library only, so a
// process started anew would not know what its house of yesterday was made of. Every build an agent starts keeps its
// structure here, by its owner and its place: in the process's memory, and with a directory named (the world's memory,
// `builds/<bot>/<name>@<x>_<y>_<z>.schem`, set by src/brain/cli.ts beside sites.json) on disk too. A build taken down drops
// its plan. A team's worker process names no directory: its builds' plans are its own memory only.
import fs from "node:fs";
import path from "node:path";
import type { Vec3Like } from "../core/worldState";
import { readSchematic, writeSchematic, type Structure } from "./schematic";

/** A build's plan: what it was named in the library, where its north-west bottom corner is, its structure. */
export interface OwnPlan {
  name: string;
  origin: Vec3Like;
  structure: Structure;
}

let dir: string | null = null;
const kept = new Map<string, Map<string, OwnPlan>>();

/** The directory the plans are kept in (the world's `builds/`), or null for the process's memory only. */
export function keepPlansIn(to: string | null): void {
  dir = to;
  kept.clear();
}

const placeKey = (o: Vec3Like): string => `${o.x}_${o.y}_${o.z}`;
const fileName = (plan: { name: string; origin: Vec3Like }): string => `${plan.name.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 60)}@${placeKey(plan.origin)}.schem`;
const ownerDir = (owner: string): string | null => (dir ? path.join(dir, owner.replace(/[^A-Za-z0-9_-]/g, "_")) : null);
const FILE = /^(.+)@(-?\d+)_(-?\d+)_(-?\d+)\.schem$/;

function ownerPlans(owner: string): Map<string, OwnPlan> {
  let plans = kept.get(owner);
  if (plans) return plans;
  plans = new Map();
  kept.set(owner, plans);
  const d = ownerDir(owner);
  if (!d || !fs.existsSync(d)) return plans;
  for (const f of fs.readdirSync(d)) {
    const m = FILE.exec(f);
    if (!m) continue;
    try {
      const origin = { x: Number(m[2]), y: Number(m[3]), z: Number(m[4]) };
      plans.set(placeKey(origin), { name: m[1]!, origin, structure: readSchematic(fs.readFileSync(path.join(d, f))) });
    } catch {
      // a damaged plan is no plan: the build is then freed as one of before (its lock lifted)
    }
  }
  return plans;
}

/** Keeps a build's plan, replacing what was kept for the same place. Never throws: a plan not written is said by its absence. */
export function savePlan(owner: string, plan: OwnPlan): void {
  const plans = ownerPlans(owner);
  const before = plans.get(placeKey(plan.origin));
  plans.set(placeKey(plan.origin), plan);
  const d = ownerDir(owner);
  if (!d) return;
  try {
    fs.mkdirSync(d, { recursive: true });
    if (before && fileName(before) !== fileName(plan)) fs.rmSync(path.join(d, fileName(before)), { force: true });
    const file = path.join(d, fileName(plan));
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, writeSchematic(plan.structure));
    fs.renameSync(tmp, file);
  } catch {
    // kept in memory all the same
  }
}

/** The plans an owner's builds left, the newest kept for each place. */
export function plansOf(owner: string): OwnPlan[] {
  return [...ownerPlans(owner).values()];
}

/** Drops the plan of a build that is taken down. */
export function dropPlan(owner: string, origin: Vec3Like): void {
  const plans = ownerPlans(owner);
  const plan = plans.get(placeKey(origin));
  plans.delete(placeKey(origin));
  const d = ownerDir(owner);
  if (d && plan) fs.rmSync(path.join(d, fileName(plan)), { force: true });
}
