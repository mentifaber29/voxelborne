// The bisect fortress of 5j kept as generated (moved here from fortressWay.itest in 5q, shared with
// fortressDig.itest): its surroundings read block by block on server 5 into the fixture
// fixtures/bisect-fortress.json.gz; the first run on a server builds them from it 3000 east (a
// lodestone under the copy marks it built, its place along x the fixture's version), every run clones
// that copy over the fortress first.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import type { Arena } from "./arena";

/** What is kept round the bisect fortress: its starts and spawners with 20 and more round them, y 30 to 115. */
export const KEPT = { x0: 10680, x1: 10790, y0: 30, y1: 115, z0: 14480, z1: 14600 };
export const COPY_DX = 3000;
/** One clone or fill is at most 32768 blocks: slices of 3 along x (3 x 86 x 121). */
const SLICE = 3;
const FIXTURE = path.join(__dirname, "fixtures", "bisect-fortress.json.gz");

interface FortressFixture {
  kept: typeof KEPT;
  /** dumpFortress.ts writes one more for every new fixture (2: the shaft under the top start filled, 5m); 1 when absent. */
  version?: number;
  palette: string[];
  /** [y, z, runs along x: [x from KEPT.x0, length, palette index]]. */
  rows: Array<[number, number, Array<[number, number, number]>]>;
}

export async function keepFortress(arena: Arena): Promise<string> {
  const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
  await nether(`forceload add ${KEPT.x0} ${KEPT.z0} ${KEPT.x1} ${KEPT.z1}`);
  await nether(`forceload add ${KEPT.x0 + COPY_DX} ${KEPT.z0} ${KEPT.x1 + COPY_DX} ${KEPT.z1}`);
  await new Promise((r) => setTimeout(r, 5000));
  const clone = async (fromDx: number, toDx: number): Promise<void> => {
    for (let x = KEPT.x0; x <= KEPT.x1; x += SLICE) {
      const x1 = Math.min(KEPT.x1, x + SLICE - 1);
      const out = await nether(`clone ${x + fromDx} ${KEPT.y0} ${KEPT.z0} ${x1 + fromDx} ${KEPT.y1} ${KEPT.z1} ${x + toDx} ${KEPT.y0} ${KEPT.z0} replace force`);
      if (!/cloned|Successfully/i.test(out)) throw new Error(`clone answered "${out}"`);
    }
  };
  // The marker under the copy, its place along x the fixture's version (version 1 at KEPT.x0, as
  // before 5m's patch): a copy from an older fixture, or one cloned from the server's own world
  // before there was a fixture, has no marker there and is built again (5m review).
  const fixture = JSON.parse(zlib.gunzipSync(fs.readFileSync(FIXTURE)).toString()) as FortressFixture;
  const version = fixture.version ?? 1;
  const marker = `${KEPT.x0 + COPY_DX + version - 1} ${KEPT.y0 - 1} ${KEPT.z0}`;
  let how = `copied back (fixture version ${version})`;
  if (!/passed/i.test(await nether(`execute if block ${marker} minecraft:lodestone`))) {
    // The copy built from the fixture: cleared, then bottom up (what falls has its support first).
    for (let x = KEPT.x0; x <= KEPT.x1; x += SLICE) {
      await nether(`fill ${x + COPY_DX} ${KEPT.y0} ${KEPT.z0} ${Math.min(KEPT.x1, x + SLICE - 1) + COPY_DX} ${KEPT.y1} ${KEPT.z1} minecraft:air`);
    }
    let commands = 0;
    for (const [y, z, runs] of fixture.rows) {
      for (const [dx, length, i] of runs) {
        const state = fixture.palette[i];
        if (state === "minecraft:air" || state === "minecraft:cave_air" || state === "minecraft:void_air") continue;
        const x = KEPT.x0 + dx + COPY_DX;
        await nether(length === 1 ? `setblock ${x} ${y} ${z} ${state}` : `fill ${x} ${y} ${z} ${x + length - 1} ${y} ${z} ${state}`);
        commands++;
      }
    }
    await nether(`setblock ${marker} minecraft:lodestone`);
    how = `built from the fixture, version ${version} (${commands} commands), then copied back`;
  }
  await clone(COPY_DX, 0);
  // The spawners' blazes (5q, round 5u's finding): the fixture holds block states only, so the copy's
  // spawners, and every clone of it over the real fortress, spawned nothing; the real bisect fortress
  // on every server this ran on had dead spawners after it. Set as the arena's reset sets them
  // (src/eval/arena/ground.ts, setSpawners).
  for (const s of BISECT_SPAWNERS) {
    const out = await nether(`setblock ${s.x} ${s.y} ${s.z} minecraft:spawner{SpawnData:{entity:{id:"minecraft:blaze"}}}`);
    if (!/Changed the block|Could not set the block/i.test(out)) throw new Error(`the spawner at ${s.x},${s.y},${s.z}: "${out}"`);
  }
  return `${how}, the spawners' blazes set`;
}

/** The bisect fortress's two blaze spawners (the near and the far one of fortressWay.itest). */
export const BISECT_SPAWNERS = [
  { x: 10703, y: 63, z: 14571 },
  { x: 10765, y: 63, z: 14539 }
];
