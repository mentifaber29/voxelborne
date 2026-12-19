// The place before a run's cast (13m), from two fixtures of the same box: `seed`, read by dumpSite.ts on a pool server whose
// world never generated the box (every pool server runs the seed mcagent-eval: the place as generated), and `kept`, read by
// regionSite.ts from the run's kept world on disk (world.<run>-death): the run's ways, digs and the world's own changes. The
// kept world's states, but the seed's in each frame's box of the run's casts (scheme x -2..3, z -2..5, y -1..7: the frames, their
// sites, rooms and front stands undone) and wherever either has lava or water (the lake as generated: the cells the casts
// scooped, the water's obsidian, the water). With no kept world ("-"): the seed, the bot's way before the call dug from the
// trace's state positions (rounded there: a tunnel two wide and two high along them).
//   tsx src/body/testing/fixtures/mergeSite.ts <name> <seed.json.gz> <kept.json.gz|-> <out.json.gz> '<frames json>' ['<way json>']
//   frames: [{"o":[x,y,z],"lake":[lx,lz],"along":[ax,az]}, ...]; way: [[x,y,z], ...] (feet positions, oldest first)
import fs from "node:fs";
import zlib from "node:zlib";
import type { SiteFixture } from "./dumpSite";

function cellsOf(file: string): { fixture: SiteFixture; at: Map<string, string> } {
  const fixture = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString()) as SiteFixture;
  const at = new Map<string, string>();
  for (const [y, z, runs] of fixture.rows) for (const [dx, n, i] of runs) for (let k = 0; k < n; k++) at.set(`${fixture.kept.x0 + dx + k},${y},${z}`, fixture.palette[i]);
  return { fixture, at };
}

function main(): void {
  const [name, seedFile, keptFile, out, framesJson, wayJson] = process.argv.slice(2);
  if (!framesJson) throw new Error("usage: mergeSite.ts <name> <seed.json.gz> <kept.json.gz|-> <out.json.gz> '<frames json>' ['<way json>']");
  const seed = cellsOf(seedFile);
  const kept = keptFile === "-" ? null : cellsOf(keptFile);
  const frames = JSON.parse(framesJson) as Array<{ o: [number, number, number]; lake: [number, number]; along: [number, number] }>;
  const way = (wayJson ? JSON.parse(wayJson) : []) as Array<[number, number, number]>;
  const liquid = (s: string | undefined): boolean => /^minecraft:(lava|water|bubble_column)/.test(s ?? "");
  const inFrameBox = (x: number, y: number, z: number): boolean =>
    frames.some(({ o, lake, along }) => {
      const dx = x - o[0];
      const dz = z - o[2];
      const sx = dx * lake[0] + dz * lake[1];
      const sz = dx * along[0] + dz * along[1];
      const sy = y - o[1];
      return sx >= -2 && sx <= 3 && sz >= -2 && sz <= 5 && sy >= -1 && sy <= 7;
    });
  const dug = new Set<string>();
  for (let i = 1; i < way.length; i++) {
    const [a, b] = [way[i - 1], way[i]];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * 3));
    for (let k = 0; k <= n; k++) {
      const rx = Math.round(a[0] + ((b[0] - a[0]) * k) / n);
      const y = Math.floor(a[1] + ((b[1] - a[1]) * k) / n);
      const rz = Math.round(a[2] + ((b[2] - a[2]) * k) / n);
      for (const x of [rx - 1, rx]) for (const z of [rz - 1, rz]) for (const dy of [0, 1]) dug.add(`${x},${y + dy},${z}`);
    }
  }
  const K = seed.fixture.kept;
  const palette: string[] = [];
  const index = new Map<string, number>();
  const rows: SiteFixture["rows"] = [];
  let fromKept = 0;
  let dugOnWay = 0;
  for (let y = K.y0; y <= K.y1; y++) {
    for (let z = K.z0; z <= K.z1; z++) {
      const runs: Array<[number, number, number]> = [];
      let last = -1;
      for (let x = K.x0; x <= K.x1; x++) {
        const k = `${x},${y},${z}`;
        const s = seed.at.get(k) ?? "minecraft:air";
        let state = s;
        if (kept) {
          const d = kept.at.get(k);
          if (d !== undefined && !inFrameBox(x, y, z) && !liquid(s) && !liquid(d)) {
            if (d !== s) fromKept++;
            state = d;
          }
        } else if (dug.has(k) && !liquid(s) && !/air$/.test(s) && !inFrameBox(x, y, z)) {
          state = "minecraft:air";
          dugOnWay++;
        }
        let i = index.get(state);
        if (i === undefined) {
          i = palette.length;
          palette.push(state);
          index.set(state, i);
        }
        if (i === last) runs[runs.length - 1][1]++;
        else runs.push([x - K.x0, 1, i]);
        last = i;
      }
      rows.push([y, z, runs]);
    }
  }
  const from = `${seed.fixture.from}; ${kept ? `the kept world's (${kept.fixture.from}) outside the frames' boxes and the liquids` : "the bot's way before the call dug from its trace"}`;
  fs.writeFileSync(out, zlib.gzipSync(JSON.stringify({ name, dim: seed.fixture.dim, kept: K, from, palette, rows } satisfies SiteFixture)));
  console.log(`${name}: ${fromKept} cells from the kept world, ${dugOnWay} dug on the way, ${palette.length} states`);
}

main();
