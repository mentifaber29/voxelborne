// 12e: a stronghold of the seed kept as it generated, for the drill's reps (server 6's copy of z11f-s5r's stronghold
// flooded after the earlier arms dug into it: no two reps met the same place). Before any arm goes in, its box (the
// stronghold's bricks and a margin of the rock round them, and the column over its start up to the sky, where the
// surface arms dig their stair) is cloned to a store far off in the same world; before each rep it is cloned back, the
// mobs and items in it killed. The clone keeps every block's state and its block entity (the chests' loot tables, the
// spawners), which a fixture of states (siteFixture.ts) would not. The store is marked by a gold block under its
// corner, so a later test run finds it made and does not keep a stronghold an arm has been in.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Bot } from "mineflayer";

export interface Box {
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
}

export interface StrongholdCopy {
  corner: { x: number; z: number };
  /** The stronghold's bricks and the rock round them. */
  box: Box;
  /** The column over the start, from the box's top up (the surface arms' stair). */
  column: Box;
  /** Where the store lies: the box moved by this across. */
  shift: { x: number; z: number };
}

type Send = (command: string) => Promise<string>;
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** The store's shift: 4,096 south of the stronghold (no stronghold ring is that narrow; the store is overwritten anyway). */
export const STORE_SHIFT = { x: 0, z: 4096 };
const MARGIN = 5;
/** Per clone command, under the game's commandModificationBlockLimit (32,768). */
const SLICE = 16;

/** The stronghold's box from its bricks seen by a bot over the start (the chunks round it loaded). */
export function strongholdBox(bot: Bot, corner: { x: number; z: number }): { box: Box; column: Box; bricks: number } {
  const names = ["stone_bricks", "mossy_stone_bricks", "cracked_stone_bricks", "infested_stone_bricks", "infested_mossy_stone_bricks", "infested_cracked_stone_bricks", "end_portal_frame", "iron_bars", "oak_door", "iron_door", "bookshelf"];
  const ids = names.map((n) => bot.registry.blocksByName[n]?.id).filter((id): id is number => id !== undefined);
  const found = bot.findBlocks({ matching: ids, maxDistance: 150, count: 60000 }).filter((b) => b.y <= 60 && Math.abs(b.x - corner.x) <= 130 && Math.abs(b.z - corner.z) <= 130);
  const xs = found.map((b) => b.x);
  const ys = found.map((b) => b.y);
  const zs = found.map((b) => b.z);
  const box: Box = {
    x0: Math.min(...xs) - MARGIN,
    x1: Math.max(...xs) + MARGIN,
    y0: Math.max(-64, Math.min(...ys) - MARGIN),
    y1: Math.min(100, Math.max(...ys) + MARGIN),
    z0: Math.min(...zs) - MARGIN,
    z1: Math.max(...zs) + MARGIN
  };
  const column: Box = { x0: corner.x - 6, x1: corner.x + 13, z0: corner.z - 6, z1: corner.z + 13, y0: box.y1 + 1, y1: 200 };
  return { box, column, bricks: found.length };
}

/** Where a server's copies are written down (its box as kept: the box read again after an arm could differ). */
function copyFile(corner: { x: number; z: number }): string {
  return path.join(os.homedir(), ".cache", "voxelborne", "stronghold-copies", `server${process.env.MC_SERVER ?? "x"}-${corner.x}_${corner.z}.json`);
}

/** The copy written down for this stronghold on this server, if any. */
export function copyKept(corner: { x: number; z: number }): StrongholdCopy | null {
  try {
    return JSON.parse(fs.readFileSync(copyFile(corner), "utf8")) as StrongholdCopy;
  } catch {
    return null;
  }
}

function writeCopy(c: StrongholdCopy): void {
  fs.mkdirSync(path.dirname(copyFile(c.corner)), { recursive: true });
  fs.writeFileSync(copyFile(c.corner), JSON.stringify(c));
}

function shifted(b: Box, s: { x: number; z: number }): Box {
  return { x0: b.x0 + s.x, x1: b.x1 + s.x, y0: b.y0, y1: b.y1, z0: b.z0 + s.z, z1: b.z1 + s.z };
}

/** Forceloads the box's chunks (at most 256 a command) and waits until each is loaded (a clone into one being generated stalls the server). */
async function load(send: Send, b: Box): Promise<void> {
  const cx0 = Math.floor(b.x0 / 16);
  const cx1 = Math.floor(b.x1 / 16);
  const cz0 = Math.floor(b.z0 / 16);
  const cz1 = Math.floor(b.z1 / 16);
  for (let cx = cx0; cx <= cx1; cx += 8) await send(`forceload add ${cx * 16} ${cz0 * 16} ${Math.min(cx1, cx + 7) * 16} ${cz1 * 16}`);
  const deadline = Date.now() + 300_000;
  for (let cx = cx0; cx <= cx1; cx++) {
    for (let cz = cz0; cz <= cz1; cz++) {
      for (;;) {
        const out = await send(`execute if loaded ${cx * 16} ${b.y0} ${cz * 16}`).catch(() => "");
        if (/passed/i.test(out)) break;
        if (Date.now() > deadline) throw new Error(`the chunk at ${cx * 16} ${cz * 16} did not load in 300 s`);
        await sleep(400);
      }
    }
  }
}

async function unload(send: Send, b: Box): Promise<void> {
  const cx0 = Math.floor(b.x0 / 16);
  const cx1 = Math.floor(b.x1 / 16);
  for (let cx = cx0; cx <= cx1; cx += 8) await send(`forceload remove ${cx * 16} ${b.z0} ${Math.min(cx1, cx + 7) * 16} ${b.z1}`).catch(() => "");
}

/** The box cloned from `from` to `to` (the same size) in slices, every block and block entity as it is. Returns the commands. */
async function cloneBox(send: Send, from: Box, to: { x: number; z: number }): Promise<number> {
  let n = 0;
  const height = from.y1 - from.y0 + 1;
  const ySlice = Math.max(1, Math.floor(32768 / (SLICE * SLICE)));
  for (let x = from.x0; x <= from.x1; x += SLICE) {
    for (let z = from.z0; z <= from.z1; z += SLICE) {
      for (let y = from.y0; y < from.y0 + height; y += ySlice) {
        const x1 = Math.min(from.x1, x + SLICE - 1);
        const z1 = Math.min(from.z1, z + SLICE - 1);
        const y1 = Math.min(from.y1, y + ySlice - 1);
        const out = await send(`clone ${x} ${y} ${z} ${x1} ${y1} ${z1} ${x + to.x - from.x0} ${y} ${z + to.z - from.z0} replace force`);
        if (/not loaded|too many|Cannot|error|Unknown/i.test(out) && !/No blocks/i.test(out)) throw new Error(`clone at ${x} ${y} ${z}: ${out}`);
        n++;
      }
    }
  }
  return n;
}

function marker(c: StrongholdCopy): { x: number; y: number; z: number } {
  const s = shifted(c.box, c.shift);
  return { x: s.x0 - 1, y: -63, z: s.z0 - 1 };
}

/** Whether the store of this stronghold is made (its marker there). */
export async function stored(send: Send, c: StrongholdCopy): Promise<boolean> {
  const s = shifted(c.box, c.shift);
  await load(send, { ...s, x0: s.x0 - 1, z0: s.z0 - 1, x1: s.x0, z1: s.z0 });
  const m = marker(c);
  const out = await send(`execute if block ${m.x} ${m.y} ${m.z} minecraft:gold_block`);
  await unload(send, { ...s, x0: s.x0 - 1, z0: s.z0 - 1, x1: s.x0, z1: s.z0 });
  return /passed/i.test(out);
}

/** The stronghold's box and its start's column cloned to the store, the marker set. */
export async function keep(send: Send, c: StrongholdCopy): Promise<number> {
  await send("gamerule commandModificationBlockLimit 32768");
  let n = 0;
  for (const b of [c.box, c.column]) {
    const s = shifted(b, c.shift);
    await load(send, b);
    await load(send, s);
    n += await cloneBox(send, b, { x: s.x0, z: s.z0 });
    await unload(send, s);
    await unload(send, b);
  }
  const m = marker(c);
  await load(send, { x0: m.x, x1: m.x, z0: m.z, z1: m.z, y0: m.y, y1: m.y });
  await send(`setblock ${m.x} ${m.y} ${m.z} minecraft:gold_block`);
  await unload(send, { x0: m.x, x1: m.x, z0: m.z, z1: m.z, y0: m.y, y1: m.y });
  writeCopy(c);
  return n;
}

/** The stronghold as it generated: cloned back from the store; its mobs, items and orbs killed. */
export async function restore(send: Send, c: StrongholdCopy): Promise<number> {
  let n = 0;
  for (const b of [c.box, c.column]) {
    const s = shifted(b, c.shift);
    await load(send, b);
    await load(send, s);
    n += await cloneBox(send, s, { x: b.x0, z: b.z0 });
    await unload(send, s);
  }
  const b = c.box;
  await send(`kill @e[type=!minecraft:player,x=${b.x0},y=${b.y0},z=${b.z0},dx=${b.x1 - b.x0},dy=${c.column.y1 - b.y0},dz=${b.z1 - b.z0}]`);
  await unload(send, b);
  return n;
}
