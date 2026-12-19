// A box of a world read from a run's recording (round cube1), in the format of dumpSite.ts: for a place whose world was not
// kept (the cloud's runs keep their recordings, ServerReplay's .mcpr, and not their worlds unless asked). The recording holds
// what the server sent the bot: whole chunks as they came into its view and every block change after, so the box is the
// world as the bot's client had it at the time asked (a chunk the bot never had in view is not in it: the box refused).
// The time is the recording's own (seconds from its start; a piece of 30 minutes starts where the one before ended), or
// "death" for the moment its player's health went to 0.
//   unzip <piece>.mcpr recording.tmcpr -d <dir>
//   tsx src/body/testing/fixtures/replaySite.ts <name> <dir>/recording.tmcpr <at|death> <x0> <y0> <z0> <x1> <y1> <z1> <out.json.gz> [note]
import fs from "node:fs";
import zlib from "node:zlib";
import type { SiteFixture } from "./dumpSite";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const mcp = require("minecraft-protocol") as { createDeserializer(o: { state: string; isServer: boolean; version: string }): { parsePacketBuffer(b: Buffer): { data: { name: string; params: Record<string, unknown> } } } };
// eslint-disable-next-line @typescript-eslint/no-require-imports
const registry = require("prismarine-registry")("1.21.11");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const Chunk = require("prismarine-chunk")(registry);
// eslint-disable-next-line @typescript-eslint/no-require-imports
const Block = require("prismarine-block")(registry);

interface ChunkColumn {
  load(data: Buffer): void;
  getBlockStateId(p: { x: number; y: number; z: number }): number;
  setBlockStateId(p: { x: number; y: number; z: number }, id: number): void;
}

/** The world in a recording's chunks at a time: the block state id at a cell (null where no chunk was sent). */
export function replayWorld(file: string, at: number | "death", within: { x0: number; z0: number; x1: number; z1: number }): { stateAt: (x: number, y: number, z: number) => number | null; time: number; dim: string } {
  const buf = fs.readFileSync(file);
  const des = { configuration: mcp.createDeserializer({ state: "configuration", isServer: false, version: "1.21.11" }), play: mcp.createDeserializer({ state: "play", isServer: false, version: "1.21.11" }) };
  const packets = function* (): Generator<{ t: number; name: string; params: Record<string, unknown> }> {
    let state: "configuration" | "play" = "configuration";
    let off = 0;
    while (off + 8 <= buf.length) {
      const t = buf.readInt32BE(off);
      const len = buf.readInt32BE(off + 4);
      const data = buf.subarray(off + 8, off + 8 + len);
      off += 8 + len;
      let p: { name: string; params: Record<string, unknown> };
      try {
        p = des[state].parsePacketBuffer(data).data;
      } catch {
        continue;
      }
      if (state === "configuration" && p.name === "finish_configuration") {
        state = "play";
        continue;
      }
      if (p.name === "start_configuration") {
        state = "configuration";
        continue;
      }
      yield { t, ...p };
    }
  };
  let until = typeof at === "number" ? at * 1000 : Infinity;
  if (at === "death") {
    for (const p of packets()) {
      if (p.name === "update_health" && Number(p.params.health) <= 0) {
        until = p.t;
        break;
      }
    }
    if (!Number.isFinite(until)) throw new Error("no death in the recording");
  }
  const cx0 = Math.floor(within.x0 / 16);
  const cx1 = Math.floor(within.x1 / 16);
  const cz0 = Math.floor(within.z0 / 16);
  const cz1 = Math.floor(within.z1 / 16);
  const chunks = new Map<string, ChunkColumn>();
  let minY = 0;
  let height = 256;
  let dim = "?";
  for (const p of packets()) {
    if (p.t > until) break;
    const d = p.params as Record<string, unknown>;
    if (p.name === "login" || p.name === "respawn") {
      const w = (d.worldState ?? d) as Record<string, unknown>;
      dim = String(w.name ?? w.worldName ?? "?");
      [minY, height] = /overworld/.test(dim) ? [-64, 384] : [0, 256];
      chunks.clear();
    }
    if (p.name === "map_chunk") {
      const x = Number(d.x);
      const z = Number(d.z);
      if (x < cx0 || x > cx1 || z < cz0 || z > cz1) continue;
      const c = new Chunk({ minY, worldHeight: height }) as ChunkColumn;
      c.load(d.chunkData as Buffer);
      chunks.set(`${x},${z}`, c);
    }
    const set = (x: number, y: number, z: number, id: number): void => {
      chunks.get(`${Math.floor(x / 16)},${Math.floor(z / 16)}`)?.setBlockStateId({ x: ((x % 16) + 16) % 16, y, z: ((z % 16) + 16) % 16 }, id);
    };
    if (p.name === "block_change") {
      const l = d.location as { x: number; y: number; z: number };
      set(l.x, l.y, l.z, Number(d.type));
    }
    if (p.name === "multi_block_change") {
      const c = d.chunkCoordinates as { x: number; y: number; z: number };
      for (const r of d.records as Array<number | bigint>) {
        const v = BigInt.asUintN(64, BigInt(r));
        set(c.x * 16 + Number((v >> 8n) & 15n), c.y * 16 + Number(v & 15n), c.z * 16 + Number((v >> 4n) & 15n), Number(v >> 12n));
      }
    }
  }
  const stateAt = (x: number, y: number, z: number): number | null => {
    const c = chunks.get(`${Math.floor(x / 16)},${Math.floor(z / 16)}`);
    return c ? c.getBlockStateId({ x: ((x % 16) + 16) % 16, y, z: ((z % 16) + 16) % 16 }) : null;
  };
  return { stateAt, time: until / 1000, dim };
}

/** A block state id as dumpSite.ts writes it: minecraft:name[key=value,...], the keys sorted. */
function stateString(id: number): string {
  const b = Block.fromStateId(id, 0) as { name: string; getProperties(): Record<string, unknown> };
  const props = Object.entries(b.getProperties() ?? {})
    .map(([k, v]) => `${k}=${String(v)}`)
    .sort();
  return `minecraft:${b.name}${props.length ? `[${props.join(",")}]` : ""}`;
}

/** The box of a recording at a time as a site fixture. */
export function replaySite(name: string, file: string, at: number | "death", box: SiteFixture["kept"], note = ""): SiteFixture {
  const world = replayWorld(file, at, box);
  const palette: string[] = [];
  const index = new Map<string, number>();
  const rows: SiteFixture["rows"] = [];
  for (let y = box.y0; y <= box.y1; y++) {
    for (let z = box.z0; z <= box.z1; z++) {
      const runs: Array<[number, number, number]> = [];
      let last = -1;
      for (let x = box.x0; x <= box.x1; x++) {
        const id = world.stateAt(x, y, z);
        if (id === null) throw new Error(`no chunk in the recording at ${x},${y},${z}`);
        const state = stateString(id);
        let i = index.get(state);
        if (i === undefined) {
          i = palette.length;
          palette.push(state);
          index.set(state, i);
        }
        if (i === last) runs[runs.length - 1][1]++;
        else runs.push([x - box.x0, 1, i]);
        last = i;
      }
      rows.push([y, z, runs]);
    }
  }
  const dim = world.dim.replace(/^minecraft:/, "");
  // pub1: the recording's file name alone, also from a path typed with backslashes (a fixture is published).
  return { name, dim, kept: box, from: `${file.split(/[\\/]+/).slice(-1)[0]} at ${world.time.toFixed(1)} s of its recording${note ? `; ${note}` : ""}`, palette, rows };
}

if (require.main === module) {
  const [name, file, at, ...rest] = process.argv.slice(2);
  const [x0, y0, z0, x1, y1, z1] = rest.slice(0, 6).map(Number);
  const out = rest[6];
  const note = rest[7] ?? "";
  if (!out || [x0, y0, z0, x1, y1, z1].some((n) => !Number.isFinite(n))) throw new Error("usage: replaySite.ts <name> <recording.tmcpr> <at|death> <x0> <y0> <z0> <x1> <y1> <z1> <out.json.gz> [note]");
  const box = { x0: Math.min(x0, x1), x1: Math.max(x0, x1), y0: Math.min(y0, y1), y1: Math.max(y0, y1), z0: Math.min(z0, z1), z1: Math.max(z0, z1) };
  const site = replaySite(name, file, at === "death" ? "death" : Number(at), box, note);
  fs.writeFileSync(out, zlib.gzipSync(JSON.stringify(site)));
  const cells = (box.x1 - box.x0 + 1) * (box.y1 - box.y0 + 1) * (box.z1 - box.z0 + 1);
  console.log(`${out}: ${cells} cells, ${site.palette.length} states, ${site.from}`);
}
