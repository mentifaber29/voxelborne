// The End's main island as the game makes it from the pool's seed, for the End reset (setup.ts):
// which cells of y 40 to 66 are end stone, over x and z from -112 to 111. Runs dig end stone (the
// way up from the arrival platform, pits, the breath reflex's two down) and place it (towers and
// bridges of the end stone they dug), and the game's respawn of the dragon rebuilds only the
// pillars and cages, so without this every server's island drifts its own way: after dozens of
// runs server 1's differed from a new world's in 452 cells (see docs/phases/4e.md). Above y 66 the
// island has no end stone (the pillars are obsidian): end stone up there was placed by a run.
//
// Made on 2026-11-14 from the Ends of pool servers 1, 2 and 3 (one seed, mcagent-eval): every cell
// as at least two of the three had it, so what the runs on one server dug or placed drops out
// (server 1 was off in 452 cells, server 2 in 2, server 3 in 19). Made again with
// `npx tsx src/eval/endIsland.ts survey 1 2 3`, which prints the data for ISLAND_DATA.
import zlib from "node:zlib";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";

export const ISLAND_X0 = -112;
export const ISLAND_Z0 = -112;
export const ISLAND_SIZE = 224;
/** The lowest layer the reference holds: runs do not dig deeper than this into the island. */
export const ISLAND_Y0 = 40;
/** The highest end stone of the island as the game makes it. */
export const ISLAND_TOP = 66;
/** End stone above the island is looked for up to here (the highest crystal stands at 104). */
export const ISLAND_CEILING = 127;

/** One cell what the island's reference says and the world has. */
export type IslandCell = "end_stone" | "air" | "other";

/** What the reset sets in one box (a column run, merged along x) to make the island as the reference has it. */
export interface IslandFix {
  x0: number;
  x1: number;
  z: number;
  y0: number;
  y1: number;
  block: "end_stone" | "air";
}

export interface IslandDiff {
  fixes: IslandFix[];
  /** Cells of end stone the world lacks (dug by runs). */
  added: number;
  /** Cells of end stone the reference lacks (placed by runs). */
  removed: number;
  /** Columns that could not be read (their chunk not at the client). */
  unread: number;
}

let decoded: Uint32Array | null = null;

/** The reference: one bit mask per column, index (z - ISLAND_Z0) * ISLAND_SIZE + (x - ISLAND_X0), bit y - ISLAND_Y0 set for end stone. */
export function islandReference(): Uint32Array {
  if (!decoded) {
    const raw = zlib.inflateRawSync(Buffer.from(ISLAND_DATA.join(""), "base64"));
    decoded = new Uint32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
    if (decoded.length !== ISLAND_SIZE * ISLAND_SIZE) throw new Error(`the island reference holds ${decoded.length} columns, not ${ISLAND_SIZE * ISLAND_SIZE}`);
  }
  return decoded;
}

/** True when the reference has end stone at this cell. */
export function referenceEndStone(x: number, y: number, z: number, reference = islandReference()): boolean {
  if (y < ISLAND_Y0 || y > ISLAND_TOP) return false;
  const i = x - ISLAND_X0;
  const k = z - ISLAND_Z0;
  if (i < 0 || k < 0 || i >= ISLAND_SIZE || k >= ISLAND_SIZE) return false;
  return ((reference[k * ISLAND_SIZE + i] >>> (y - ISLAND_Y0)) & 1) === 1;
}

/**
 * Where the world differs from the reference in end stone, as boxes to fill: end stone where the
 * reference has it and the world has air, air where the world has end stone the reference has
 * not (up to ISLAND_CEILING). Any other block (obsidian of a pillar, the portal's bedrock, a
 * gateway) is left as it is. `read` gives null for a cell whose chunk is not known; such a column
 * is left out and counted.
 */
export function islandDiff(read: (x: number, y: number, z: number) => IslandCell | null, reference = islandReference()): IslandDiff {
  const fixes: IslandFix[] = [];
  let added = 0;
  let removed = 0;
  let unread = 0;
  // Column runs first, then runs of the same run in the next column (x + 1) merged into one box.
  let open = new Map<string, IslandFix>();
  for (let k = 0; k < ISLAND_SIZE; k++) {
    const z = ISLAND_Z0 + k;
    open = new Map();
    for (let i = 0; i < ISLAND_SIZE; i++) {
      const x = ISLAND_X0 + i;
      if (read(x, ISLAND_Y0, z) === null) {
        unread += 1;
        continue;
      }
      const runs: Array<{ y0: number; y1: number; block: "end_stone" | "air" }> = [];
      for (let y = ISLAND_Y0; y <= ISLAND_CEILING; y++) {
        const has = read(x, y, z);
        const want = referenceEndStone(x, y, z, reference);
        let block: "end_stone" | "air" | null = null;
        if (want && has === "air") block = "end_stone";
        else if (!want && has === "end_stone") block = "air";
        if (!block) continue;
        if (block === "end_stone") added += 1;
        else removed += 1;
        const last = runs[runs.length - 1];
        if (last && last.block === block && last.y1 === y - 1) last.y1 = y;
        else runs.push({ y0: y, y1: y, block });
      }
      const next = new Map<string, IslandFix>();
      for (const run of runs) {
        const key = `${run.y0},${run.y1},${run.block}`;
        const before = open.get(key);
        if (before && before.x1 === x - 1) {
          before.x1 = x;
          next.set(key, before);
        } else {
          const fix = { x0: x, x1: x, z, ...run };
          fixes.push(fix);
          next.set(key, fix);
        }
      }
      open = next;
    }
  }
  return { fixes, added, removed, unread };
}

/**
 * Chunks of the island that the client does not have yet: unknown, or (mineflayer makes an empty
 * column when a chunk's light comes before its blocks) with less than half the end stone the
 * reference has in them. No run digs out half a chunk of the island. Measured on server 1: right
 * after the teleport above the island's middle the corners were known at once, while twelve
 * chunks in the west still read as air (12340 cells); a second later all had arrived.
 */
export function chunksNotArrived(read: (x: number, y: number, z: number) => IslandCell | null, reference = islandReference()): string[] {
  const missing: string[] = [];
  for (let cz = Math.floor(ISLAND_Z0 / 16); cz * 16 < ISLAND_Z0 + ISLAND_SIZE; cz++) {
    for (let cx = Math.floor(ISLAND_X0 / 16); cx * 16 < ISLAND_X0 + ISLAND_SIZE; cx++) {
      let want = 0;
      let has = 0;
      let unknown = false;
      for (let x = cx * 16; x < cx * 16 + 16 && !unknown; x++) {
        for (let z = cz * 16; z < cz * 16 + 16 && !unknown; z++) {
          for (let y = ISLAND_Y0; y <= ISLAND_TOP; y++) {
            if (!referenceEndStone(x, y, z, reference)) continue;
            want += 1;
            const cell = read(x, y, z);
            if (cell === null) {
              unknown = true;
              break;
            }
            if (cell === "end_stone") has += 1;
          }
        }
      }
      if (unknown || (want >= 64 && has * 2 < want)) missing.push(`${cx},${cz}`);
    }
  }
  return missing;
}

/**
 * Waits until the client has every chunk of the island (chunksNotArrived), at most `timeoutMs`,
 * and returns a reader that gives null for the chunks still missing then.
 */
export async function islandInView(bot: Bot, timeoutMs: number): Promise<{ read: (x: number, y: number, z: number) => IslandCell | null; missing: string[] }> {
  const read = clientIslandReader(bot);
  const deadline = Date.now() + timeoutMs;
  let missing = chunksNotArrived(read);
  while (missing.length > 0 && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 200));
    missing = chunksNotArrived(read);
  }
  const gone = new Set(missing);
  return { read: (x, y, z) => (gone.has(`${Math.floor(x / 16)},${Math.floor(z / 16)}`) ? null : read(x, y, z)), missing };
}

/** The island as the bot's client has it, cell by cell; null where the chunk has not arrived. */
export function clientIslandReader(bot: Bot): (x: number, y: number, z: number) => IslandCell | null {
  const p = new Vec3(0, 0, 0);
  const endStone = bot.registry.blocksByName.end_stone.id;
  const airs = new Set(["air", "cave_air", "void_air"].map((name) => bot.registry.blocksByName[name]?.id).filter((id): id is number => id !== undefined));
  const world = bot.world as unknown as { getBlockStateId(pos: Vec3): number | undefined };
  return (x, y, z) => {
    p.x = x;
    p.y = y;
    p.z = z;
    const state = world.getBlockStateId(p);
    if (state === undefined || state === null) return null;
    const id = bot.registry.blocksByStateId[state]?.id;
    if (id === endStone) return "end_stone";
    return id !== undefined && airs.has(id) ? "air" : "other";
  };
}

/**
 * The survey that made ISLAND_DATA: connects to each pool server named, as the eval bot in
 * spectator mode above the island, reads which cells of y 40 to 66 are end stone, and prints the
 * cells as the majority of the servers has them, as the lines of ISLAND_DATA. Holds each server's
 * lock while it reads, and sends the bot back to the overworld in survival afterwards.
 */
async function survey(servers: number[]): Promise<void> {
  const { default: mineflayer } = await import("mineflayer");
  const { RconClient } = await import("../server/rcon");
  const { ServerLock } = await import("../server/lock");
  const { configForServer, loadEvalConfig } = await import("./config");
  const base = loadEvalConfig();
  const columns: Uint32Array[] = [];
  for (const n of servers) {
    const config = configForServer(base, n);
    const lock = ServerLock.acquire({ host: config.mcHost, port: config.mcPort, server: n }, "End island survey");
    const rcon = await RconClient.connect({ host: config.rconHost, port: config.rconPort, password: config.rconPassword, timeoutMs: 60000 });
    const bot = mineflayer.createBot({ host: config.mcHost, port: config.mcPort, username: config.botUsername, auth: "offline", ...(config.mcVersion !== "auto" ? { version: config.mcVersion } : {}) });
    bot.on("error", () => undefined);
    await new Promise<void>((resolve) => bot.once("spawn", () => resolve()));
    try {
      await rcon.send(`gamemode spectator ${bot.username}`);
      await rcon.send(`execute in minecraft:the_end run tp ${bot.username} 0.5 120 20.5`);
      for (let wait = 0; wait < 100 && !String(bot.game.dimension).includes("end"); wait++) await new Promise((r) => setTimeout(r, 100));
      await new Promise((r) => setTimeout(r, 2000));
      const { read, missing } = await islandInView(bot, 30000);
      if (missing.length > 0) throw new Error(`server ${n}: chunks ${missing.join(" ")} of the island did not arrive`);
      const masks = new Uint32Array(ISLAND_SIZE * ISLAND_SIZE);
      for (let k = 0; k < ISLAND_SIZE; k++) {
        for (let i = 0; i < ISLAND_SIZE; i++) {
          let m = 0;
          for (let y = ISLAND_Y0; y <= ISLAND_TOP; y++) if (read(ISLAND_X0 + i, y, ISLAND_Z0 + k) === "end_stone") m |= 1 << (y - ISLAND_Y0);
          masks[k * ISLAND_SIZE + i] = m;
        }
      }
      columns.push(masks);
    } finally {
      await rcon.send(`execute in minecraft:overworld run spreadplayers 0 0 0 32 false ${bot.username}`).catch(() => undefined);
      await new Promise((r) => setTimeout(r, 1000));
      await rcon.send(`gamemode survival ${bot.username}`).catch(() => undefined);
      rcon.close();
      bot.quit();
      lock.release();
    }
  }
  const majority = new Uint32Array(ISLAND_SIZE * ISLAND_SIZE);
  const off = servers.map(() => 0);
  for (let c = 0; c < majority.length; c++) {
    for (let bit = 0; bit <= ISLAND_TOP - ISLAND_Y0; bit++) {
      const votes = columns.map((masks) => (masks[c] >>> bit) & 1);
      const yes = votes.reduce((a, v) => a + v, 0) * 2 > votes.length ? 1 : 0;
      if (yes) majority[c] |= 1 << bit;
      votes.forEach((v, j) => {
        if (v !== yes) off[j] += 1;
      });
    }
  }
  const data = zlib.deflateRawSync(Buffer.from(majority.buffer), { level: 9 }).toString("base64");
  console.error(`cells off the majority per server (y ${ISLAND_Y0} to ${ISLAND_TOP}): ${servers.map((n, j) => `server ${n}: ${off[j]}`).join(", ")}`);
  console.log((data.match(/.{1,120}/g) ?? []).map((line) => `  "${line}",`).join("\n"));
}

if (require.main === module) {
  const [command, ...rest] = process.argv.slice(2);
  if (command !== "survey" || rest.length === 0) {
    console.error("usage: npx tsx src/eval/endIsland.ts survey <server> [<server> ...]");
    process.exit(2);
  }
  survey(rest.map(Number)).then(
    () => process.exit(0),
    (error) => {
      console.error(error instanceof Error ? error.message : error);
      process.exit(1);
    }
  );
}

/** base64 of the raw deflate of the reference's column masks (a Uint32Array, little-endian). */
const ISLAND_DATA = [
  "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",
];
