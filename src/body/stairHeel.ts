// Round 10m3 (docs/phases/10m3.md), the owner's word on 10m2's question 1 (his 168, 2026-12-05: "yes, a round"): the
// zombie at the heels on the one-wide stair. With 10m2 the wave's flight goes back up the bot's own stair (zombieWave10m "wave":
// up the stair 6 of 8), and the one zombie that follows at 1 to 2 strikes once a second all the way up (a blow a step: 10m's
// open point 1). At the stair's cut (z10b-s2's second stair dug the first one's floor away: the retreat climbs it again with a
// tower of 3, 10m) a blow knocked the bot off its tower's first block into the dead end south of it (the first stair's lowest
// step), 9m's watch cut the flight standing there, and the fight in the one-wide passage took it from 6.7 to its death (10m2's
// fix, rep 6: 8 blows from y 15 to 22, 13 in all). No seal went in behind it: 7c's seal wants two steps between the bot and
// the nearest (sealBehind.ts sealPlan), and the zombie at the heels never left them.
//
// The owner's two options were measured, the line against each, on 10m2's drill (zombieWave10m.itest.ts "wave" 8 reps an arm,
// "low" 6), and the better is kept: one turn and blow to push it back (a hit's knockback down the stair) before the tower (the
// bot at the tower's foot or the step before it: out of its reach once the tower's first block is under its feet), or before
// a seal block (7c's seal behind it wants two steps of room). "wave": blows 38 to 18, on the stair below its cut 10 to 2;
// "low": blows 8 to 4, at the tower's foot 4 to 0. The other option, the walls on the stair's step where the follower is the
// only one (bunker), walled in at the stair's foot or in the cave's narrow passages with the follower in the cell behind
// ("cannot close") and took 68 blows on "wave", the lowest 2: taken out (the record's 2.4; its code in the round's first commit).
// Only in the retreat's legs along the trail (10m: a wave's flight, or a mob at hand out of full gear below ground), with a
// zombie of the wave's kinds (zombieWave.ts WAVE_KINDS) within HEEL_AT behind the bot (farther from the leg's point than the
// bot), on a one-wide stair or tunnel (narrowAt: at most two ways from the bot's cell, on and back). Every other flight,
// every other mob and every other place as before. The pure halves here; reflexes.ts retreat acts (sealBehind.ts legWithSeal's
// `heel` stop: the leg cut, the blow, the leg walked again).
import type { Vec3Like } from "../core/worldState";
import { WAVE_KINDS } from "./zombieWave";

/** 10m3: the blow at the zombie at the heels; STAIR10M3=off is the line. */
export const stairHeelKnobs = { blow: process.env.STAIR10M3 !== "off" };

/** A follower this near (centre to centre) behind the bot is at its heels: its next blow reaches the bot (10m2's rep 6: 1.2 to 1.9). */
export const HEEL_AT = 2.5;
/** The hostiles looked at for the one at the heels: within this (HEEL_AT and the knockback's block). */
export const HEEL_LOOK = 4;
/** One answer at most this often (a zombie's blows come a second apart: plainCrowd.ts BLOW_S). */
export const HEEL_GAP_MS = 1500;
/** The tower's blow this soon after another (a mob hit again within its half second after a hit takes nothing). */
export const HEEL_TOWER_GAP_MS = 600;
/** At most this many before a seal block in one flight (7c's tries: sealBehind.ts SEAL_TRIES). */
export const HEEL_SEAL_BLOWS = 2;

export type CellLookup = (x: number, y: number, z: number) => { boundingBox: string } | null | undefined;

const solid = (lookup: CellLookup, x: number, y: number, z: number): boolean => lookup(x, y, z)?.boundingBox === "block";
const open = (lookup: CellLookup, x: number, y: number, z: number): boolean => {
  const b = lookup(x, y, z);
  return !!b && b.boundingBox !== "block";
};

/**
 * Whether the bot's cell `feet` is in a one-wide stair or tunnel (pure): of its four sides at most two lead on (a cell
 * beside it a step up, level or a step down with room for a body and a floor under it; a step up with the head room over
 * the bot's own cell). The cave and every place two wide or more have three or more.
 */
export function narrowAt(lookup: CellLookup, feet: Vec3Like): boolean {
  const x = Math.floor(feet.x);
  const y = Math.floor(feet.y + 0.05);
  const z = Math.floor(feet.z);
  let ways = 0;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    for (const dy of [0, 1, -1]) {
      const fy = y + dy;
      if (dy === 1 && !open(lookup, x, y + 2, z)) continue;
      if (open(lookup, x + dx, fy, z + dz) && open(lookup, x + dx, fy + 1, z + dz) && solid(lookup, x + dx, fy - 1, z + dz)) {
        ways += 1;
        break;
      }
    }
  }
  return ways <= 2;
}

/** A node of the pathfinder's plan: its feet (a block's corner or centre) and the blocks it places (`jump`: a tower's step, placed under the feet in a jump: mineflayer-pathfinder's getMoveUp). */
export interface PlanNode {
  x: number;
  y: number;
  z: number;
  toPlace?: ReadonlyArray<{ x: number; y: number; z: number; dx: number; dy: number; dz: number; jump?: boolean }>;
}

const cellKey = (x: number, y: number, z: number): string => `${Math.floor(x)},${Math.floor(y + 0.05)},${Math.floor(z)}`;

/**
 * The plan's tower (pure): the cells of the two nodes before its first tower step (a node that places a block under its own
 * feet in a jump, its `jump` place: its foot, where the bot stands as it jumps, and the step before it), keyed "x,y,z"; null
 * when the plan has none. A step up onto a block placed ahead (the same place, no `jump`) is no tower.
 */
export function towerApproach(path: ReadonlyArray<PlanNode>): { foot: string; cells: Set<string> } | null {
  for (let i = 0; i < path.length; i++) {
    const n = path[i];
    const fx = Math.floor(n.x);
    const fz = Math.floor(n.z);
    const fy = Math.floor(n.y + 0.05);
    const under = (n.toPlace ?? []).some((t) => t.jump === true && t.x + t.dx === fx && t.y + t.dy === fy - 1 && t.z + t.dz === fz);
    if (!under) continue;
    const foot = `${fx},${fy - 1},${fz}`;
    const cells = new Set<string>([foot]);
    for (const k of [i - 1, i - 2]) if (k >= 0) cells.add(cellKey(path[k].x, path[k].y, path[k].z));
    return { foot, cells };
  }
  return null;
}

/** What the bot reads at one moment of a leg along the trail (reflexes.ts retreat's heel stop). */
export interface HeelScene {
  /** The nearest of the wave's kinds behind the bot (farther from the leg's point than the bot), not a baby, or null. */
  heel: { name: string; distance: number } | null;
  /** narrowAt the bot's cell. */
  narrow: boolean;
  /** The bot at the leg's tower's foot or the step before it (towerApproach), that tower not answered yet. */
  towerAhead: boolean;
  /** A seal could still go in against the heel's kind (sealBehind.ts SealWatch.open). */
  sealOpen: boolean;
  /** The blows given before a seal block in this flight. */
  sealBlows: number;
  /** Milliseconds since the last answer (Infinity before the first). */
  since: number;
}

/** 10m3 (pure): the moment for the blow at the zombie at the heels now (before the tower, before a seal block), or null. */
export function heelMoment(scene: HeelScene, on = stairHeelKnobs.blow): { moment: "tower" | "seal" } | null {
  if (!on || !scene.heel || !WAVE_KINDS.has(scene.heel.name) || scene.heel.distance > HEEL_AT || !scene.narrow) return null;
  if (scene.towerAhead && scene.since >= HEEL_TOWER_GAP_MS) return { moment: "tower" };
  if (scene.sealOpen && scene.sealBlows < HEEL_SEAL_BLOWS && scene.since >= HEEL_GAP_MS) return { moment: "seal" };
  return null;
}
