// A box of a world read from its region files on disk (6d), in the format of dumpSite.ts: for a place
// as a run left it on a server another job holds, read from a copy of its .mca files, no RCON and no
// connection to that server. The 1.21 chunk format: per section its block_states palette and the
// indices packed into longs (no entry across two longs), in y, z, x order.
//   tsx src/body/testing/fixtures/regionSite.ts <name> <regionDir> <x0> <y0> <z0> <x1> <y1> <z1> <out.json.gz> [note]
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import type { SiteFixture } from "./dumpSite";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const nbt = require("prismarine-nbt") as { parse(data: Buffer): Promise<{ parsed: unknown }>; simplify(data: unknown): unknown };

interface Section {
  Y: number;
  block_states?: { palette: Array<{ Name: string; Properties?: Record<string, string> }>; data?: Array<[number, number]> | bigint[] };
}

const regions = new Map<string, Buffer | null>();
const chunks = new Map<string, Map<number, string[]> | null>();

function region(dir: string, rx: number, rz: number): Buffer | null {
  const key = `${rx},${rz}`;
  if (!regions.has(key)) {
    const file = path.join(dir, `r.${rx}.${rz}.mca`);
    regions.set(key, fs.existsSync(file) ? fs.readFileSync(file) : null);
  }
  return regions.get(key)!;
}

function toBig(v: [number, number] | bigint): bigint {
  if (typeof v === "bigint") return BigInt.asUintN(64, v);
  return (BigInt.asUintN(32, BigInt(v[0])) << 32n) | BigInt.asUintN(32, BigInt(v[1]));
}

async function chunk(dir: string, cx: number, cz: number): Promise<Map<number, string[]> | null> {
  const key = `${cx},${cz}`;
  if (chunks.has(key)) return chunks.get(key)!;
  const buf = region(dir, Math.floor(cx / 32), Math.floor(cz / 32));
  let out: Map<number, string[]> | null = null;
  if (buf) {
    const i = ((cx & 31) + (cz & 31) * 32) * 4;
    const offset = ((buf[i] << 16) | (buf[i + 1] << 8) | buf[i + 2]) * 4096;
    if (offset > 0) {
      const length = buf.readUInt32BE(offset);
      const kind = buf[offset + 4];
      const raw = buf.subarray(offset + 5, offset + 4 + length);
      const data = kind === 2 ? zlib.inflateSync(raw) : kind === 1 ? zlib.gunzipSync(raw) : raw;
      const parsed = nbt.simplify((await nbt.parse(data)).parsed) as { sections?: Section[]; Status?: string };
      out = new Map();
      for (const s of parsed.sections ?? []) {
        const bs = s.block_states;
        if (!bs) continue;
        const names = bs.palette.map((p) => {
          const props = Object.entries(p.Properties ?? {}).map(([k, v]) => `${k}=${v}`).sort();
          return `${p.Name}${props.length ? `[${props.join(",")}]` : ""}`;
        });
        const cells: string[] = new Array(4096);
        if (!bs.data || names.length === 1) cells.fill(names[0]);
        else {
          const bits = Math.max(4, Math.ceil(Math.log2(names.length)));
          const per = Math.floor(64 / bits);
          const mask = (1n << BigInt(bits)) - 1n;
          const longs = (bs.data as Array<[number, number] | bigint>).map(toBig);
          for (let n = 0; n < 4096; n++) {
            const word = longs[Math.floor(n / per)];
            cells[n] = names[Number((word >> BigInt((n % per) * bits)) & mask)];
          }
        }
        out.set(Number(s.Y), cells);
      }
    }
  }
  chunks.set(key, out);
  return out;
}

async function blockAt(dir: string, x: number, y: number, z: number): Promise<string | null> {
  const c = await chunk(dir, Math.floor(x / 16), Math.floor(z / 16));
  if (!c) return null;
  const s = c.get(Math.floor(y / 16));
  if (!s) return "minecraft:air";
  return s[((y & 15) * 16 + (z & 15)) * 16 + (x & 15)];
}

async function main(): Promise<void> {
  const [name, dir, ...rest] = process.argv.slice(2);
  const [x0, y0, z0, x1, y1, z1] = rest.slice(0, 6).map(Number);
  const out = rest[6];
  const note = rest[7] ?? "";
  if (!out) throw new Error("usage: regionSite.ts <name> <regionDir> <x0> <y0> <z0> <x1> <y1> <z1> <out.json.gz> [note]");
  const palette: string[] = [];
  const index = new Map<string, number>();
  const rows: SiteFixture["rows"] = [];
  for (let y = y0; y <= y1; y++) {
    for (let z = z0; z <= z1; z++) {
      const runs: Array<[number, number, number]> = [];
      let last = -1;
      for (let x = x0; x <= x1; x++) {
        const state = await blockAt(dir, x, y, z);
        if (state === null) throw new Error(`no chunk at ${x},${z} in ${dir}`);
        let i = index.get(state);
        if (i === undefined) {
          i = palette.length;
          palette.push(state);
          index.set(state, i);
        }
        if (i === last) runs[runs.length - 1][1]++;
        else runs.push([x - x0, 1, i]);
        last = i;
      }
      rows.push([y, z, runs]);
    }
  }
  // 11t: the dimension from the region folder's place in the world (DIM-1/region: the Nether, DIM1/region: the End).
  const parent = path.basename(path.dirname(path.resolve(dir)));
  const dim = parent === "DIM-1" ? "the_nether" : parent === "DIM1" ? "the_end" : "overworld";
  // pub1: the folder by its last three parts (the world, its dimension, region), never its whole path: a fixture is
  // published, and a path as typed carried the home directory and the scratch folders of the machine it was made on.
  const shown = path.resolve(dir).split(/[\\/]+/).filter(Boolean).slice(-3).join("/");
  const data: SiteFixture = { name, dim, kept: { x0, x1, y0, y1, z0, z1 }, from: `region files ${shown}${note ? `, ${note}` : ""}`, palette, rows };
  fs.writeFileSync(out, zlib.gzipSync(JSON.stringify(data)));
  console.log(`${name}: ${palette.length} states, ${rows.reduce((n, r) => n + r[2].length, 0)} runs, ${fs.statSync(out).size} bytes`);
}

if (require.main === module)
  main().then(
    () => process.exit(0),
    (e: unknown) => {
      console.error(String(e instanceof Error ? e.stack : e));
      process.exit(1);
    }
  );
