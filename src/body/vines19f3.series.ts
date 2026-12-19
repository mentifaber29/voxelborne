// Round 19f3 (docs/phases/19f3.md): every move the plugin offers from a hold in a column of climb plants, walked in memory. With
// the plants as climbables (vineKnobs.climb) the plugin plans a climb up a column a cell at a time (its getMoveUp), and from each
// cell of the climb (a hold: vines.ts hangingNode) its own getNeighbors offers everything it offers from a stand: a dig, a tower or
// a bridge's placing, a parkour jump, a diagonal, a step out, a drop. This series takes every column on a place (a climb plant at
// the feet over a block), climbs it as the plan would, and walks the climb with each move the plugin offers from each hold
// (testing/planWalk walkAsPlugin: the plugin's targets and keys over prismarine's physics in the body's climbing world), the move
// sorted by vines.ts hangingMoveRefused (refused: "work", "jump", "diagonal"; kept: null). The outcome of each: reached, reached
// with a fall over 1.5 out of the plants, stuck (3.5 s at no target), or work (a dig or a placing: the plugin digs only on the
// ground and its tower needs a jump from one, not walked). The movements as nav.ts has them (digging, towers, parkour, sprinting).
// Places: z19d-s5's jungle (testing/vinePlace19f2) and z13c-s3's warped forest (fixtures/sites/19f3-z13c-s3-warped).
// Run (no server, a few minutes): npx tsx src/body/vines19f3.series.ts [jungle|warped]
import type { Bot } from "mineflayer";
import { Movements } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { plannerBot, walkAsPlugin, type PlannedMove } from "./testing/planWalk";
import { readSite, siteCells } from "./testing/siteFixture";
import { vinePlace } from "./testing/vinePlace19f2";
import { CLIMB_PLANTS, hangingMoveRefused, hangingNode, noClimbTraps, vineKnobs } from "./vines";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11");
const WorldFor = require("prismarine-world")("1.21.11");
const ChunkFor = require("prismarine-chunk")("1.21.11");
/* eslint-enable @typescript-eslint/no-require-imports */

type World = Bot["world"] & { setColumn: (x: number, z: number, c: unknown) => void; setBlockStateId: (p: Vec3, id: number) => void; getBlock: (p: Vec3) => { name: string } | null };
type Node = PlannedMove & { remainingBlocks?: number; cost?: number; toBreak: Vec3[]; toPlace: Vec3[] };
type Own = { getNeighbors(this: Movements, n: Node): Node[]; getBlock(p: Vec3, dx: number, dy: number, dz: number): { physical?: boolean; liquid?: boolean } };

const ids = new Map<string, number>();
const stateId = (state: string): number => {
  let id = ids.get(state);
  if (id === undefined) {
    id = BlockFor.fromString(state, 0).stateId as number;
    ids.set(state, id);
  }
  return id;
};

function worldOf(site: SiteFixture): World {
  const K = site.kept;
  const w = new WorldFor(null).sync as World;
  for (let cx = Math.floor(K.x0 / 16) - 1; cx <= Math.floor(K.x1 / 16) + 1; cx++) for (let cz = Math.floor(K.z0 / 16) - 1; cz <= Math.floor(K.z1 / 16) + 1; cz++) w.setColumn(cx, cz, new ChunkFor({ minY: -64, worldHeight: 384 }));
  for (const { p, state } of siteCells(site)) w.setBlockStateId(p, stateId(state));
  return w;
}

function kindOf(n: Node, q: Node): string {
  const dx = q.x - n.x;
  const dy = q.y - n.y;
  const dz = q.z - n.z;
  if (q.toBreak.length > 0 || q.toPlace.length > 0) return q.toPlace.length > 0 ? "placing" : "dig";
  if (q.parkour) return "parkour";
  if (dx === 0 && dz === 0) return dy > 0 ? "climb" : "down";
  if (Math.abs(dx) + Math.abs(dz) === 2) return `diagonal${dy > 0 ? " up" : dy < 0 ? " down" : ""}`;
  return dy > 0 ? "step out up" : dy < 0 ? "drop" : "step out";
}

function sweep(name: string, site: SiteFixture): void {
  for (const k of Object.keys(vineKnobs) as Array<keyof typeof vineKnobs>) vineKnobs[k] = true;
  const w = worldOf(site);
  const bot = plannerBot(w);
  const m = new Movements(bot);
  m.canDig = true;
  m.allowParkour = true;
  m.allowSprinting = true;
  m.allow1by1towers = true;
  m.maxDropDown = 4;
  noClimbTraps(bot, m);
  const own = Movements.prototype as unknown as Own;
  const self = m as unknown as Own;
  const plant = (p: Vec3): boolean => CLIMB_PLANTS.includes(w.getBlock(p)?.name ?? "");
  const physical = (p: Vec3): boolean => self.getBlock(p, 0, 0, 0).physical === true;
  const liquid = (p: Vec3): boolean => self.getBlock(p, 0, 0, 0).liquid === true;
  const K = site.kept;
  const tally = new Map<string, Map<string, number>>();
  const add = (row: string, outcome: string): void => {
    const r = tally.get(row) ?? new Map<string, number>();
    r.set(outcome, (r.get(outcome) ?? 0) + 1);
    tally.set(row, r);
  };
  let columns = 0;
  let holds = 0;
  const t0 = Date.now();
  for (let x = K.x0 + 1; x < K.x1; x++) {
    for (let z = K.z0 + 1; z < K.z1; z++) {
      for (let y = K.y0 + 1; y < K.y1 - 2; y++) {
        const foot = new Vec3(x, y, z);
        if (!plant(foot) || !physical(foot.offset(0, -1, 0)) || physical(foot.offset(0, 1, 0))) continue;
        columns++;
        const climb: Node[] = [];
        let n: Node = { x, y, z, remainingBlocks: 64, cost: 0, toBreak: [], toPlace: [] };
        for (;;) {
          const up = self.getNeighbors.call(m, n).find((q) => q.x === n.x && q.z === n.z && q.y === n.y + 1 && q.toPlace.length === 0 && q.toBreak.length === 0);
          if (!up) break;
          climb.push(up);
          n = up;
          if (!hangingNode(plant, physical, liquid, n)) continue;
          holds++;
          for (const q of own.getNeighbors.call(m, n)) {
            const kind = kindOf(n, q);
            if (kind === "climb") continue;
            const refused = hangingMoveRefused(n, q) ?? "kept";
            const row = `${refused.padEnd(8)} ${kind}`;
            if (refused === "work") {
              add(row, "work");
              continue;
            }
            const r = walkAsPlugin(w, new Vec3(x + 0.5, y, z + 0.5), [...climb, q], 0);
            add(row, r.end === "reached" ? (r.fall > 1.5 ? "reached, fell" : "reached") : r.end.startsWith("stuck") ? "stuck" : r.end.startsWith("a dig") ? "work" : r.end);
          }
        }
      }
    }
  }
  console.log(`${name}: ${columns} columns, ${holds} holds, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  for (const [row, outcomes] of [...tally.entries()].sort()) {
    const total = [...outcomes.values()].reduce((a, b) => a + b, 0);
    console.log(`  ${row.padEnd(26)} ${String(total).padStart(5)}  ${[...outcomes.entries()].map(([o, c]) => `${o} ${c}`).join(", ")}`);
  }
}

const which = process.argv[2];
if (!which || which === "jungle") sweep("z19d-s5's jungle", vinePlace());
if (!which || which === "warped") sweep("z13c-s3's warped forest", readSite("19f3-z13c-s3-warped"));
