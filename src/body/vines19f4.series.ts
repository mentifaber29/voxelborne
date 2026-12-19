// Round 19f4 (docs/phases/19f4.md): the way down every long column of climb plants on a place, walked in memory. For each column (a
// climb plant at the feet over a block, climbed up as the plan climbs it) of more than the plugin's maxDropDown 4, a stand beside
// the climb's top (a block under it, the feet and the head open, straight across from the top), the fix's plan from there to the
// column's foot (nav's movements: digging, towers, parkour, sprinting, maxDropDown 4; vineKnobs all on), and when it goes down the
// column (descentMoves), that plan walked as the plugin walks it (testing/planWalk walkAsPlugin) twice: with the climb down's keys
// over the plugin's (vines.ts descentKeys, as climbControl sets them) and with the plugin's keys alone. The outcome of each:
// reached, reached with a fall over 4.5 out of the climb cells (a planned drop is 4 at most), stuck (3.5 s at no target), a dig
// or a placing, out of time; and the walks whose body was off the plan's way (a cell no move of the plan crosses: out of the
// plants across, the way a slide turns into a fall; the plan's own drops off the column's side are its way).
// Places: z19d-s5's jungle (testing/vinePlace19f2) and z13c-s3's warped forest (fixtures/sites/19f3-z13c-s3-warped).
// Run (no server, a few minutes): npx tsx src/body/vines19f4.series.ts [jungle|warped]
import type { Bot } from "mineflayer";
import { Movements, goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { plannerBot, walkAsPlugin, type PlannedMove } from "./testing/planWalk";
import { readSite, siteCells } from "./testing/siteFixture";
import { vinePlace } from "./testing/vinePlace19f2";
import { CLIMB_PLANTS, noClimbTraps, vineKnobs } from "./vines";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11");
const WorldFor = require("prismarine-world")("1.21.11");
const ChunkFor = require("prismarine-chunk")("1.21.11");
const AStar = require("mineflayer-pathfinder/lib/astar");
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

const CARDINALS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
] as const;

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
  const self = m as unknown as Own;
  const plant = (p: Vec3): boolean => CLIMB_PLANTS.includes(w.getBlock(p)?.name ?? "");
  const physical = (p: Vec3): boolean => self.getBlock(p, 0, 0, 0).physical === true;
  const K = site.kept;
  const tally = new Map<string, Map<string, number>>();
  const add = (row: string, outcome: string): void => {
    const r = tally.get(row) ?? new Map<string, number>();
    r.set(outcome, (r.get(outcome) ?? 0) + 1);
    tally.set(row, r);
  };
  let columns = 0;
  let long = 0;
  const t0 = Date.now();
  for (let x = K.x0 + 1; x < K.x1; x++) {
    for (let z = K.z0 + 1; z < K.z1; z++) {
      for (let y = K.y0 + 1; y < K.y1 - 2; y++) {
        const foot = new Vec3(x, y, z);
        if (!plant(foot) || !physical(foot.offset(0, -1, 0)) || physical(foot.offset(0, 1, 0))) continue;
        columns++;
        // Climbed up as the plan climbs it (the plugin's getMoveUp through the climbables, nothing placed).
        let n: Node = { x, y, z, remainingBlocks: 64, cost: 0, toBreak: [], toPlace: [] };
        for (;;) {
          const up = self.getNeighbors.call(m, n).find((q) => q.x === n.x && q.z === n.z && q.y === n.y + 1 && q.toPlace.length === 0 && q.toBreak.length === 0);
          if (!up) break;
          n = up;
        }
        if (n.y - y <= 4) continue;
        long++;
        const stand = CARDINALS.map(([dx, dz]) => new Vec3(n.x + dx, n.y, n.z + dz)).find((s) => physical(s.offset(0, -1, 0)) && !physical(s) && !physical(s.offset(0, 1, 0)) && !plant(s));
        if (!stand) {
          add("no stand beside the top", "-");
          continue;
        }
        const plan = new AStar(stand, m, new goals.GoalBlock(x, y, z), 3000, 3000).compute() as { status: string; path: Node[] };
        const inColumn = plan.path.filter((q) => q.x === x && q.z === z && q.y < n.y && q.toBreak.length === 0 && q.toPlace.length === 0);
        if (plan.status !== "success" || inColumn.length < 3) {
          add("the plan not down the column", plan.status);
          continue;
        }
        const exit = Math.min(...inColumn.map((q) => q.y));
        add("the plan down the column", `${n.y - exit} cells down`.replace(/^\d+/, (d) => (Number(d) >= 10 ? "10+" : Number(d) >= 5 ? "5-9" : "3-4")));
        // The plan's way: for each move, the cells of its start and its end column from the end's height to one over the start's.
        const way = new Set<string>();
        let from: { x: number; y: number; z: number } = stand;
        for (const q of plan.path) {
          for (let h = Math.min(q.y, from.y); h <= Math.max(q.y, from.y) + 1; h++) {
            way.add(`${from.x},${h},${from.z}`);
            way.add(`${q.x},${h},${q.z}`);
          }
          from = q;
        }
        for (const descend of [true, false]) {
          let off = 0;
          const r = walkAsPlugin(w, new Vec3(stand.x + 0.5, stand.y, stand.z + 0.5), plan.path, {
            restTicks: 0,
            descend,
            trace: (_t, p) => {
              if (!way.has(`${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)}`)) off++;
            }
          });
          const outcome = r.end === "reached" ? (r.fall > 4.5 ? "reached, fell" : "reached") : r.end.startsWith("stuck") ? "stuck" : r.end.startsWith("a dig") ? "work" : r.end;
          add(descend ? "walked, the climb down's keys" : "walked, the plugin's keys", outcome);
          if (off > 0) add(descend ? "off the plan's way (keys)" : "off the plan's way (plugin)", "walks");
        }
      }
    }
  }
  console.log(`${name}: ${columns} columns, ${long} longer than 4, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  for (const [row, outcomes] of [...tally.entries()].sort()) {
    console.log(`  ${row.padEnd(30)} ${[...outcomes.entries()].map(([o, c]) => `${o} ${c}`).join(", ")}`);
  }
}

const which = process.argv[2];
if (!which || which === "jungle") sweep("z19d-s5's jungle", vinePlace());
if (!which || which === "warped") sweep("z13c-s3's warped forest", readSite("19f3-z13c-s3-warped"));
