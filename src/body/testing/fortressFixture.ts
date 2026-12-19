// The bisect fortress's fixture (fixtures/bisect-fortress.json.gz, made by dumpFortress.ts) as a
// module (5u): read it, keep its master copy in a world, and lay the fortress at any place from that
// copy. The conventions are fortressWay.itest's (5k, 5m), so both share one master copy per world:
// the copy stands 3000 east of the fortress's own place, built once from the fixture, and a lodestone
// under it, its place along x the fixture's version, marks it built (a new fixture is built again
// once). fortressWay.itest keeps its own code for it; this module is the fortress arena's
// (src/eval/arena), which lays the fortress either at its own place, where the world generated it
// and its structure data lie (the game's own fortress spawning), or at a place of its own, where
// there is none (only the spawners and the arena's scripted pressure).
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

/** What the fixture keeps round the bisect fortress: its starts and spawners with 20 and more round them, y 30 to 115. */
export const FORTRESS_KEPT = { x0: 10680, x1: 10790, y0: 30, y1: 115, z0: 14480, z1: 14600 } as const;
/** The master copy: this far east of the fortress's own place (fortressWay.itest's COPY_DX). */
export const MASTER_DX = 3000;
/** One clone or fill is at most 32768 blocks: slices of 3 along x (3 x 86 x 121). */
export const KEPT_SLICE = 3;
export const FORTRESS_FIXTURE = path.join(__dirname, "fixtures", "bisect-fortress.json.gz");

export interface FortressFixture {
  kept: { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number };
  /** One more for every new fixture (2: the shaft under the top start filled, 5m); 1 when absent. */
  version?: number;
  palette: string[];
  /** [y, z, runs along x: [x from kept.x0, length, palette index]]. */
  rows: Array<[number, number, Array<[number, number, number]>]>;
}

let cached: FortressFixture | null = null;

export function readFortressFixture(file = FORTRESS_FIXTURE): FortressFixture {
  if (file === FORTRESS_FIXTURE && cached) return cached;
  const fixture = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString()) as FortressFixture;
  if (file === FORTRESS_FIXTURE) cached = fixture;
  return fixture;
}

/** The block names of the fixture as a grid, for code that looks at the ground without a server. */
export interface FortressGrid {
  kept: FortressFixture["kept"];
  /** The block's name without "minecraft:" and its states ("nether_bricks"), undefined outside the box. */
  at(x: number, y: number, z: number): string | undefined;
}

let grid: FortressGrid | null = null;

export function fortressGrid(fixture: FortressFixture = readFortressFixture()): FortressGrid {
  if (grid && fixture === cached) return grid;
  const K = fixture.kept;
  const W = K.x1 - K.x0 + 1;
  const H = K.y1 - K.y0 + 1;
  const D = K.z1 - K.z0 + 1;
  const cells = new Int32Array(W * H * D).fill(-1);
  for (const [y, z, runs] of fixture.rows) for (const [dx, length, i] of runs) for (let k = 0; k < length; k++) cells[((y - K.y0) * D + (z - K.z0)) * W + dx + k] = i;
  const names = fixture.palette.map((s) => s.replace(/^minecraft:/, "").replace(/\[.*$/, ""));
  const made: FortressGrid = {
    kept: K,
    at(x, y, z) {
      if (x < K.x0 || x > K.x1 || y < K.y0 || y > K.y1 || z < K.z0 || z > K.z1) return undefined;
      const i = cells[((y - K.y0) * D + (z - K.z0)) * W + (x - K.x0)];
      return i < 0 ? undefined : names[i];
    }
  };
  if (fixture === cached) grid = made;
  return made;
}

type Send = (command: string) => Promise<string>;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** A command in loaded chunks: "not loaded" (forceloaded chunks arrive over a few ticks) is tried again. */
async function loaded(nether: Send, command: string, ok: RegExp): Promise<string> {
  let out = "";
  for (let attempt = 0; attempt < 150; attempt++) {
    out = await nether(command);
    if (ok.test(out)) return out;
    if (!/not loaded|position is not loaded/i.test(out)) break;
    await sleep(200);
  }
  throw new Error(`${command.split(" ")[0]} answered "${out}"`);
}

/** The x slices of the kept box, shifted by dx: [x0, x1] each, at most KEPT_SLICE wide. */
export function keptSlices(dx = 0): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let x = FORTRESS_KEPT.x0; x <= FORTRESS_KEPT.x1; x += KEPT_SLICE) out.push([x + dx, Math.min(FORTRESS_KEPT.x1, x + KEPT_SLICE - 1) + dx]);
  return out;
}

/** The marker under the master copy for this fixture's version (version 1 at x0, as before 5m). */
export function masterMarker(version: number): { x: number; y: number; z: number } {
  return { x: FORTRESS_KEPT.x0 + MASTER_DX + version - 1, y: FORTRESS_KEPT.y0 - 1, z: FORTRESS_KEPT.z0 };
}

/**
 * The master copy, built from the fixture when its marker is missing (an older fixture's copy, or
 * none): cleared, then bottom up (what falls has its support first). Its chunks must be loaded
 * (forceloaded) by the caller. `nether` runs a command in the Nether. Returns how it went.
 */
export async function ensureMasterCopy(nether: Send, fixture: FortressFixture = readFortressFixture()): Promise<string> {
  const version = fixture.version ?? 1;
  const m = masterMarker(version);
  const there = await loaded(nether, `execute if block ${m.x} ${m.y} ${m.z} minecraft:lodestone`, /passed|failed/i);
  if (/passed/i.test(there)) return `master copy there (fixture version ${version})`;
  for (const [x0, x1] of keptSlices(MASTER_DX)) {
    await loaded(nether, `fill ${x0} ${FORTRESS_KEPT.y0} ${FORTRESS_KEPT.z0} ${x1} ${FORTRESS_KEPT.y1} ${FORTRESS_KEPT.z1} minecraft:air`, /Successfully filled|No blocks were filled/i);
  }
  let commands = 0;
  for (const [y, z, runs] of fixture.rows) {
    for (const [dx, length, i] of runs) {
      const state = fixture.palette[i];
      if (state === "minecraft:air" || state === "minecraft:cave_air" || state === "minecraft:void_air") continue;
      const x = FORTRESS_KEPT.x0 + dx + MASTER_DX;
      await nether(length === 1 ? `setblock ${x} ${y} ${z} ${state}` : `fill ${x} ${y} ${z} ${x + length - 1} ${y} ${z} ${state}`);
      commands++;
      // A long run of commands holds nothing up, but gives the event loop back now and then.
      if (commands % 2000 === 0) await new Promise((resolve) => setImmediate(resolve));
    }
  }
  await nether(`setblock ${m.x} ${m.y} ${m.z} minecraft:lodestone`);
  return `master copy built from the fixture, version ${version} (${commands} commands)`;
}

/**
 * Lays the fortress from the master copy at the kept box shifted by `dx` and `dz` (0, 0: its own
 * place), every block with its state, in slices. Both places' chunks must be loaded. Returns the
 * slices cloned.
 */
export async function layFortress(nether: Send, dx: number, dz: number): Promise<number> {
  let n = 0;
  for (const [x0, x1] of keptSlices(0)) {
    await loaded(
      nether,
      `clone ${x0 + MASTER_DX} ${FORTRESS_KEPT.y0} ${FORTRESS_KEPT.z0} ${x1 + MASTER_DX} ${FORTRESS_KEPT.y1} ${FORTRESS_KEPT.z1} ${x0 + dx} ${FORTRESS_KEPT.y0} ${FORTRESS_KEPT.z0 + dz} replace force`,
      /cloned|Successfully|No blocks were/i
    );
    n++;
  }
  return n;
}
