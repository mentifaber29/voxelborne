// The fortress arena's ground (5u): the bisect fortress laid from its master copy at the ground's
// place and reset before every run: every block of the kept box as the fixture has it (the runs'
// digging, walls and towers gone), the runs' blocks round it scrubbed (NETHER_FOREIGN_BLOCKS, as
// before every fortress start), all entities in and round it removed (the mobs, the drops, the
// arrows, the boats), the spawners set for the level, and on the copy the fortress's biome. Each
// command runs in the Nether over the run's RCON, on the server the run holds.
import type { Vec3Like } from "../../core/worldState";
import { ensureMasterCopy, FORTRESS_KEPT, layFortress, keptSlices, MASTER_DX } from "../../body/testing/fortressFixture";
import { NETHER_FOREIGN_BLOCKS, scrubForeignBlocks, type Box } from "../setup";
import { COPY_BIOME, GROUND_OFFSETS, RESET_MARGIN, SCRUB_Y, SPAWNERS, type ArenaGround, type SpawnerMode } from "./knobs";

export interface GroundPlace {
  ground: ArenaGround;
  dx: number;
  dz: number;
}

export function placeOf(ground: ArenaGround): GroundPlace {
  return { ground, ...GROUND_OFFSETS[ground] };
}

/** A cell in the fortress's own coordinates, where it lies on this ground. */
export function toWorld(p: Vec3Like, place: GroundPlace): Vec3Like {
  return { x: p.x + place.dx, y: p.y, z: p.z + place.dz };
}

/** The kept box on this ground. */
export function arenaBox(place: GroundPlace): Box {
  return { x0: FORTRESS_KEPT.x0 + place.dx, x1: FORTRESS_KEPT.x1 + place.dx, y0: FORTRESS_KEPT.y0, y1: FORTRESS_KEPT.y1, z0: FORTRESS_KEPT.z0 + place.dz, z1: FORTRESS_KEPT.z1 + place.dz };
}

/** The box the reset scrubs and sweeps: the kept box and RESET_MARGIN round it, y 30 to 120. */
export function resetBox(place: GroundPlace): Box {
  const b = arenaBox(place);
  return { x0: b.x0 - RESET_MARGIN, x1: b.x1 + RESET_MARGIN, y0: SCRUB_Y.y0, y1: SCRUB_Y.y1, z0: b.z0 - RESET_MARGIN, z1: b.z1 + RESET_MARGIN };
}

type Send = (command: string) => Promise<string>;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Every entity but players in the reset box, from the bedrock floor to the roof; how many went. */
export async function sweepEntities(cmd: Send, place: GroundPlace): Promise<number> {
  const b = resetBox(place);
  let killed = 0;
  // Twice: a mob killed by the first drops its loot after the command picked its targets.
  for (let pass = 0; pass < 2; pass++) {
    const out = await cmd(`execute in minecraft:the_nether run kill @e[type=!minecraft:player,x=${b.x0},y=0,z=${b.z0},dx=${b.x1 - b.x0},dy=128,dz=${b.z1 - b.z0}]`);
    const m = /Killed (\d+)/.exec(out);
    if (m) killed += Number(m[1]);
    else if (/^Killed /.test(out)) killed += 1;
  }
  return killed;
}

/** The spawners as the level wants them: blazes (the world's own), or empty (no mob). */
export async function setSpawners(cmd: Send, place: GroundPlace, mode: SpawnerMode): Promise<string[]> {
  const out: string[] = [];
  for (const s of SPAWNERS) {
    const w = toWorld(s, place);
    await cmd(`execute in minecraft:the_nether run setblock ${w.x} ${w.y} ${w.z} minecraft:air`);
    const nbt = mode === "blaze" ? `{SpawnData:{entity:{id:"minecraft:blaze"}}}` : "";
    out.push(await cmd(`execute in minecraft:the_nether run setblock ${w.x} ${w.y} ${w.z} minecraft:spawner${nbt}`));
  }
  return out;
}

export interface ResetRecord {
  ground: ArenaGround;
  offset: { dx: number; dz: number };
  master: string;
  sliced: number;
  /** Cells of the layer under the copy's box made netherrack in this reset (6u; none once it is solid). */
  floored?: number;
  scrubbed: Record<string, number>;
  killed: number;
  spawners: SpawnerMode;
  biome?: string;
  ms: number;
}

/** forceload over a box's columns, added or removed. */
async function forceload(cmd: Send, b: { x0: number; z0: number; x1: number; z1: number }, add: boolean): Promise<void> {
  await cmd(`execute in minecraft:the_nether run forceload ${add ? "add" : "remove"} ${b.x0} ${b.z0} ${b.x1} ${b.z1}`);
}

/** What a falling block of the kept box's bottom layer would fall through: replaced under the copy. */
const NOT_A_FLOOR = ["minecraft:air", "minecraft:cave_air", "minecraft:lava", "minecraft:fire", "minecraft:soul_fire"];

/**
 * The layer under the copy's kept box (y 29) made solid where it is not: the fixture's bottom layer
 * holds 460 gravel, which the fortress's own place carries and the copy's world under it (lava sea,
 * caves) does not. Without it each reset's gravel fell out of the box until the holes under it had
 * filled up with the gravel of earlier resets, so on a server's first runs two resets gave different
 * ground (6u: 17 cells "air to gravel" at y 30 and 31 on the Windows pool's fresh worlds). Netherrack,
 * the Nether's own stone; only cells the box's blocks would fall through, never the box itself; one
 * cell beyond its edges too, so the lava sea at that height does not flow back in under it.
 */
export async function floorUnderCopy(cmd: Send, place: GroundPlace): Promise<number> {
  const a = arenaBox(place);
  const y = a.y0 - 1;
  let filled = 0;
  for (const block of NOT_A_FLOOR) {
    let out = "";
    for (let attempt = 0; attempt < 100; attempt++) {
      out = await cmd(`execute in minecraft:the_nether run fill ${a.x0 - 1} ${y} ${a.z0 - 1} ${a.x1 + 1} ${y} ${a.z1 + 1} minecraft:netherrack replace ${block}`);
      if (!/not loaded/i.test(out)) break;
      await sleep(200);
    }
    const m = /filled (\d+)/i.exec(out);
    if (m) filled += Number(m[1]);
    else if (!/No blocks were filled/i.test(out)) throw new Error(`the floor under the copy: fill answered "${out}"`);
  }
  return filled;
}

/** Resets the arena's ground (see the head of this file). */
export async function resetArena(cmd: Send, place: GroundPlace, spawners: SpawnerMode): Promise<ResetRecord> {
  const t0 = Date.now();
  const nether: Send = (c) => cmd(`execute in minecraft:the_nether run ${c}`);
  const master = { x0: FORTRESS_KEPT.x0 + MASTER_DX, z0: FORTRESS_KEPT.z0, x1: FORTRESS_KEPT.x1 + MASTER_DX, z1: FORTRESS_KEPT.z1 };
  const box = resetBox(place);
  await forceload(cmd, master, true);
  await forceload(cmd, box, true);
  try {
    // The forceloaded chunks arrive over some ticks (a new place's are generated first); every
    // command below tries again on "not loaded".
    await sleep(2000);
    let killed = await sweepEntities(cmd, place);
    const how = await ensureMasterCopy(nether);
    const floored = place.ground === "copy" ? await floorUnderCopy(cmd, place) : 0;
    const sliced = await layFortress(nether, place.dx, place.dz);
    let biome: string | undefined;
    if (place.ground === "copy") {
      const a = arenaBox(place);
      for (const [x0, x1] of keptSlices(place.dx)) {
        for (let attempt = 0; attempt < 100; attempt++) {
          const out = await nether(`fillbiome ${x0} ${a.y0} ${a.z0} ${x1} ${a.y1} ${a.z1} ${COPY_BIOME}`);
          if (!/not loaded/i.test(out)) break;
          await sleep(200);
        }
      }
      biome = COPY_BIOME;
    }
    const scrubbed = await scrubForeignBlocks(cmd, box, NETHER_FOREIGN_BLOCKS, false);
    await setSpawners(cmd, place, spawners);
    killed += await sweepEntities(cmd, place);
    return { ground: place.ground, offset: { dx: place.dx, dz: place.dz }, master: how, sliced, ...(floored ? { floored } : {}), scrubbed, killed, spawners, ...(biome ? { biome } : {}), ms: Date.now() - t0 };
  } finally {
    await forceload(cmd, box, false).catch(() => undefined);
    await forceload(cmd, master, false).catch(() => undefined);
  }
}

/**
 * What the bot's blocks left on the ground after a run (5l's leftbehind.ts, here at every arena
 * run's end): cobblestone, the kit's block, which the reset leaves none of, in the reset box and
 * within 16 of each spawner. Counted without a change: each filled to sponge (the Nether makes none)
 * and back, the count from the first fill.
 */
export async function countLeftBehind(cmd: Send, place: GroundPlace): Promise<{ box: number; spawners: number[] }> {
  const nether: Send = (c) => cmd(`execute in minecraft:the_nether run ${c}`);
  const count = async (b: Box): Promise<number> => {
    const { fillSlices } = await import("../setup");
    let n = 0;
    for (const slice of fillSlices(b)) {
      for (let attempt = 0; attempt < 100; attempt++) {
        const out = await nether(`fill ${slice} minecraft:sponge replace minecraft:cobblestone`);
        if (/not loaded/i.test(out)) {
          await sleep(200);
          continue;
        }
        const m = /Successfully filled (\d+)/.exec(out);
        if (m) {
          n += Number(m[1]);
          await nether(`fill ${slice} minecraft:cobblestone replace minecraft:sponge`);
        }
        break;
      }
    }
    return n;
  };
  const box = resetBox(place);
  await forceload(cmd, box, true);
  try {
    await sleep(1000);
    const all = await count(box);
    const near: number[] = [];
    for (const s of SPAWNERS) {
      const w = toWorld(s, place);
      near.push(await count({ x0: w.x - 16, y0: w.y - 16, z0: w.z - 16, x1: w.x + 16, y1: w.y + 16, z1: w.z + 16 }));
    }
    return { box: all, spawners: near };
  } finally {
    await forceload(cmd, box, false).catch(() => undefined);
  }
}
