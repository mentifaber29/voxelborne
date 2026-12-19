// Remakes bisect-fortress.json.gz, fortressWay.itest's fixture (5k): the bisect fortress's
// surroundings read block by block, states included, by a bot on a pool server, written as a palette
// and runs along x per (y, z). Made on 2026-11-17 from server 5 (seed mcagent-eval, Minecraft
// 1.21.11), whose fortress the coordinator took as the reference (5j's and the coordinator's planner
// numbers were measured on it). A structure file cannot be had by command: a structure block powered
// by redstone saves to memory only; only its own button writes the file.
// To remake it (another seed or version): on a server whose fortress is as that world generates it
// (a fresh world, or one no run has gone to), under the server's lock, with the box below covering
// the test's starts and spawners (fortressWay.itest's KEPT, the same numbers):
//   npx tsx ~/.cache/voxelborne/review-tools/lockrun.ts <n> fixture -- \
//     npx tsx src/body/testing/fixtures/dumpFortress.ts src/body/testing/fixtures/bisect-fortress.json.gz
// The dump applies PATCHES (below) and writes the fixture's `version`, one more than the file it
// replaces; fortressWay.itest's marker under its copy carries that version, so every server builds
// its copy again once from a new fixture. To patch the fixture in place (no server):
//   npx tsx src/body/testing/fixtures/dumpFortress.ts --patch src/body/testing/fixtures/bisect-fortress.json.gz
import fs from "node:fs";
import zlib from "node:zlib";
import { Vec3 } from "vec3";
import { openArena } from "../arena";

const KEPT = { x0: 10680, x1: 10790, y0: 30, y1: 115, z0: 14480, z1: 14600 };

interface Fixture {
  kept: typeof KEPT;
  from: string;
  /** One more for every fixture written (fortressWay.itest builds its copy again for a new one); 1 when absent. */
  version?: number;
  patches?: string[];
  palette: string[];
  rows: Array<[number, number, Array<[number, number, number]>]>;
}

/**
 * Cells of the dump that a run had changed before it, put back as the world generates them, each
 * cell from what its four neighbours on its level hold (the most of them, not air; a tie to the
 * first of x-1, x+1, z-1, z+1). Only cells that are air are filled.
 */
const PATCHES: Array<{ x: number; z: number; y0: number; y1: number; why: string }> = [
  {
    // 5m review: fortressWay's top start (10721, 96, 14506) stood over a 1x1 shaft of air from y 95
    // down to 76 (blackstone at 75), dug in server 5's world before the dump: the bot fell 20 blocks
    // after the tp. Its neighbours are solid all the way down.
    x: 10721,
    z: 14506,
    y0: 76,
    y1: 95,
    why: "the shaft under the top start (10721, 76..95, 14506), filled from its neighbours"
  }
];

const AIRS = new Set(["minecraft:air", "minecraft:cave_air", "minecraft:void_air"]);

/** Applies PATCHES to the fixture; the cells filled, "x,y,z state". */
export function patchFixture(data: Fixture): string[] {
  const rowAt = new Map(data.rows.map((r) => [`${r[0]},${r[1]}`, r] as const));
  const expand = (y: number, z: number): number[] => {
    const row = rowAt.get(`${y},${z}`);
    if (!row) throw new Error(`no row at y ${y}, z ${z}`);
    const cells: number[] = [];
    for (const [, length, i] of row[2]) for (let k = 0; k < length; k++) cells.push(i);
    return cells;
  };
  const write = (y: number, z: number, cells: number[]): void => {
    const runs: Array<[number, number, number]> = [];
    cells.forEach((i, dx) => {
      if (runs.length && runs[runs.length - 1][2] === i) runs[runs.length - 1][1]++;
      else runs.push([dx, 1, i]);
    });
    rowAt.get(`${y},${z}`)![2] = runs;
  };
  const filled: string[] = [];
  for (const patch of PATCHES) {
    for (let y = patch.y0; y <= patch.y1; y++) {
      const dx = patch.x - data.kept.x0;
      const row = expand(y, patch.z);
      if (!AIRS.has(data.palette[row[dx]])) continue;
      const around = [row[dx - 1], row[dx + 1], expand(y, patch.z - 1)[dx], expand(y, patch.z + 1)[dx]].filter((i) => !AIRS.has(data.palette[i]));
      if (around.length === 0) throw new Error(`nothing round (${patch.x}, ${y}, ${patch.z}) to fill it from`);
      const count = (i: number): number => around.filter((j) => j === i).length;
      const best = around.reduce((a, b) => (count(b) > count(a) ? b : a));
      row[dx] = best;
      write(y, patch.z, row);
      filled.push(`${patch.x},${y},${patch.z} ${data.palette[best]}`);
    }
  }
  if (filled.length) data.patches = [...(data.patches ?? []), ...PATCHES.map((p) => p.why)];
  return filled;
}

/** The version of the fixture a new one replaces (1 when absent or none there). */
function previousVersion(file: string): number {
  if (!fs.existsSync(file)) return 0;
  return (JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString()) as Fixture).version ?? 1;
}

async function main(): Promise<void> {
  if (process.argv[2] === "--patch") {
    const file = process.argv[3];
    const data = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString()) as Fixture;
    const filled = patchFixture(data);
    if (filled.length === 0) {
      console.log("nothing to patch");
      return;
    }
    data.version = (data.version ?? 1) + 1;
    fs.writeFileSync(file, zlib.gzipSync(JSON.stringify(data)));
    console.log(`version ${data.version}: ${filled.length} cells filled: ${filled.join("; ")}`);
    return;
  }
  const out = process.argv[2];
  const arena = await openArena("FortressDumpBot");
  const bot = arena.bot;
  try {
    await arena.cmd(`execute in minecraft:the_nether run forceload add ${KEPT.x0} ${KEPT.z0} ${KEPT.x1} ${KEPT.z1}`);
    await arena.cmd("gamemode spectator {bot}");
    await arena.cmd(`execute in minecraft:the_nether run tp {bot} ${(KEPT.x0 + KEPT.x1) / 2} 80 ${(KEPT.z0 + KEPT.z1) / 2}`);
    const corners = [new Vec3(KEPT.x0, 60, KEPT.z0), new Vec3(KEPT.x1, 60, KEPT.z0), new Vec3(KEPT.x0, 60, KEPT.z1), new Vec3(KEPT.x1, 60, KEPT.z1)];
    const deadline = Date.now() + 60000;
    while (Date.now() < deadline && (!String(bot.game.dimension).includes("nether") || corners.some((c) => !bot.blockAt(c)))) await new Promise((r) => setTimeout(r, 500));
    await new Promise((r) => setTimeout(r, 5000));
    if (corners.some((c) => !bot.blockAt(c))) throw new Error("the region did not load at the client");
    const palette: string[] = [];
    const index = new Map<string, number>();
    const rows: Array<[number, number, Array<[number, number, number]>]> = [];
    let blocks = 0;
    for (let y = KEPT.y0; y <= KEPT.y1; y++) {
      for (let z = KEPT.z0; z <= KEPT.z1; z++) {
        const runs: Array<[number, number, number]> = [];
        let last = -1;
        for (let x = KEPT.x0; x <= KEPT.x1; x++) {
          const b = bot.blockAt(new Vec3(x, y, z));
          if (!b) throw new Error(`unloaded at ${x},${y},${z}`);
          const props = Object.entries((b.getProperties?.() ?? {}) as Record<string, unknown>)
            .map(([k, v]) => `${k}=${String(v)}`)
            .sort();
          const state = `minecraft:${b.name}${props.length ? `[${props.join(",")}]` : ""}`;
          let i = index.get(state);
          if (i === undefined) {
            i = palette.length;
            palette.push(state);
            index.set(state, i);
          }
          if (i === last) runs[runs.length - 1][1]++;
          else runs.push([x - KEPT.x0, 1, i]);
          last = i;
          blocks++;
        }
        rows.push([y, z, runs]);
      }
    }
    const data: Fixture = { kept: KEPT, from: "server 5, 2026-11-17 (the coordinator's reference)", version: previousVersion(out) + 1, palette, rows };
    const filled = patchFixture(data);
    if (filled.length) console.log(`patched: ${filled.join("; ")}`);
    fs.writeFileSync(out, zlib.gzipSync(JSON.stringify(data)));
    const runs = rows.reduce((n, r) => n + r[2].length, 0);
    console.log(`${blocks} blocks, ${palette.length} states, ${runs} runs, ${fs.statSync(out).size} bytes`);
  } finally {
    await arena.cmd(`execute in minecraft:the_nether run forceload remove ${KEPT.x0} ${KEPT.z0} ${KEPT.x1} ${KEPT.z1}`).catch(() => undefined);
    await arena.cmd("gamemode survival {bot}").catch(() => undefined);
    await arena.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
    await new Promise((r) => setTimeout(r, 2000));
    await arena.close();
  }
}
main().then(() => process.exit(0), (e) => {
  console.error(String(e instanceof Error ? e.stack : e));
  process.exit(1);
});
