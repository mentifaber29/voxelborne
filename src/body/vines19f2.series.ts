// Round 19f2 (docs/phases/19f2.md): every parkour jump and diagonal step mineflayer-pathfinder plans on z19d-s5's jungle place
// (testing/vinePlace19f2, in memory) with a vine in its cells, each walked alone from rest at its node's middle with the plugin's
// own key decision over prismarine's physics (testing/planWalk walkPlan): it goes, or a vine stops it (the same move goes with the
// vines round it taken out), or it stops without vines too. And which of them vines.ts's rules take out. One line "SWEEP {...}" a
// kind of move and the rules' counts; the record's table. No server; a few minutes:
//   npx tsx --test src/body/vines19f2.series.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { Movements } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { plannerBot, walkPlan, type MemoryWorld } from "./testing/planWalk";
import { siteCells } from "./testing/siteFixture";
import { vinePlace } from "./testing/vinePlace19f2";
import { diagonalCornerInVine, jumpThroughVine } from "./vines";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11");
const WorldFor = require("prismarine-world")("1.21.11");
const ChunkFor = require("prismarine-chunk")("1.21.11");
/* eslint-enable @typescript-eslint/no-require-imports */

type W = MemoryWorld & { setColumn(x: number, z: number, c: unknown): void; setBlockStateId(p: Vec3, id: number): void; getBlockStateId(p: Vec3): number };
type Move = { x: number; y: number; z: number; parkour?: boolean; toBreak: Vec3[]; toPlace: Vec3[] };

test("19f2: the sweep of the real place's moves by vines", { timeout: 1_800_000 }, () => {
  const place = vinePlace();
  const K = place.kept;
  const w = new WorldFor(null).sync as W;
  for (let cx = Math.floor(K.x0 / 16) - 1; cx <= Math.floor(K.x1 / 16) + 1; cx++) {
    for (let cz = Math.floor(K.z0 / 16) - 1; cz <= Math.floor(K.z1 / 16) + 1; cz++) w.setColumn(cx, cz, new ChunkFor({ minY: -64, worldHeight: 384 }));
  }
  const ids = new Map<string, number>();
  for (const { p, state } of siteCells(place)) {
    if (!ids.has(state)) ids.set(state, BlockFor.fromString(state, 0).stateId as number);
    w.setBlockStateId(p, ids.get(state)!);
  }
  // The walk's Movements without digging (a move that digs is not walked here) and without the rules: every move the line plans.
  const m = new Movements(plannerBot(w));
  m.canDig = false;
  m.allowParkour = true;
  m.allowSprinting = true;
  m.allow1by1towers = false;
  const isVine = (p: Vec3): boolean => w.getBlock(p)?.name === "vine";
  const blocked = (p: Vec3): boolean => (m as unknown as { getBlock(p: Vec3, dx: number, dy: number, dz: number): { physical: boolean } }).getBlock(p, 0, 0, 0).physical;
  const counts: Record<string, Record<string, number>> = {};
  const count = (kind: string, what: string): void => {
    counts[kind] ??= {};
    counts[kind][what] = (counts[kind][what] ?? 0) + 1;
  };
  const kept: string[] = [];
  for (let x = K.x0 + 2; x <= K.x1 - 2; x++) {
    for (let z = K.z0 + 2; z <= K.z1 - 2; z++) {
      for (let y = K.y0 + 1; y <= K.y1 - 3; y++) {
        const feet = w.getBlock(new Vec3(x, y, z)) as { boundingBox: string; name: string };
        const head = w.getBlock(new Vec3(x, y + 1, z)) as { boundingBox: string };
        const floor = w.getBlock(new Vec3(x, y - 1, z)) as { boundingBox: string };
        if (feet.boundingBox !== "empty" || head.boundingBox !== "empty" || floor.boundingBox !== "block" || feet.name.includes("water")) continue;
        const node = { x, y, z, remainingBlocks: 0, cost: 0, toBreak: [], toPlace: [] };
        for (const n of (m as unknown as { getNeighbors(n: unknown): Move[] }).getNeighbors(node)) {
          const dx = n.x - x;
          const dz = n.z - z;
          const diagonal = Math.abs(dx) === 1 && Math.abs(dz) === 1;
          if ((!n.parkour && !diagonal) || n.toBreak.length > 0 || n.toPlace.length > 0) continue;
          // A vine in the move's cells: the box from the node to the next, the lower feet to the higher head.
          const [x0, x1, z0, z1] = [Math.min(x, n.x), Math.max(x, n.x), Math.min(z, n.z), Math.max(z, n.z)];
          const near: Vec3[] = [];
          for (let a = x0; a <= x1; a++) for (let b = z0; b <= z1; b++) for (let c = Math.min(y, n.y); c <= Math.max(y, n.y) + 1; c++) if (isVine(new Vec3(a, c, b))) near.push(new Vec3(a, c, b));
          if (near.length === 0) continue;
          const kind = n.parkour ? "jumps" : "diagonals";
          const start = new Vec3(x + 0.5, y, z + 0.5);
          let walked = walkPlan(w, start, [n]) === "reached" ? "go" : "";
          if (!walked) {
            // The control: the same move with every vine round it taken out.
            const taken: Array<[Vec3, number]> = [];
            for (let a = x0 - 2; a <= x1 + 2; a++) {
              for (let b = z0 - 2; b <= z1 + 2; b++) {
                for (let c = Math.min(y, n.y) - 2; c <= Math.max(y, n.y) + 4; c++) {
                  const q = new Vec3(a, c, b);
                  if (isVine(q)) taken.push([q, w.getBlockStateId(q)]);
                }
              }
            }
            for (const [q] of taken) w.setBlockStateId(q, 0);
            walked = walkPlan(w, start, [n]) === "reached" ? "stopped by vines" : "stopped without vines too";
            for (const [q, id] of taken) w.setBlockStateId(q, id);
          }
          const out = n.parkour ? jumpThroughVine(isVine, node, n) !== null : diagonalCornerInVine(isVine, blocked, node, { x: dx, z: dz }, n.y, n.toBreak) !== null;
          count(kind, walked);
          if (out) count(kind, `${walked}, taken out`);
          if (walked === "stopped by vines" && !out) kept.push(`${kind} (${x}, ${y}, ${z}) to (${n.x}, ${n.y}, ${n.z})`);
        }
      }
    }
  }
  for (const [kind, c] of Object.entries(counts)) console.log(`SWEEP ${JSON.stringify({ kind, ...c })}`);
  console.log(`SWEEP kept though a vine stops them: ${kept.join("; ")}`);
  // The run's two stands among the moves taken out.
  assert.ok((counts.jumps?.["stopped by vines, taken out"] ?? 0) > 0 && (counts.diagonals?.["stopped by vines, taken out"] ?? 0) > 0);
});
