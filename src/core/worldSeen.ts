// Round 21h (docs/phases/21h.md), the owner's word of 2026-12-06: "the agent's memory should depend on the world, not
// on the server". What the client of a survival player knows of the world it joined, with no command and no RCON:
//
// - the hashed seed: the login packet's `worldState.hashedSeed` (and every respawn's), the first 8 bytes of the SHA-256 of
//   the world's seed, as the game sends it for biome blending. A new world of a random seed has one of its own. Two worlds
//   made from the same seed have the same one (19j4: every pool server ran `mcagent-eval` and sent
//   [-1246737360, -2002244533] at every join);
// - the world's age: `update_time`'s age, the game time in ticks. It only grows in a world (no command sets it; it is saved
//   in level.dat and goes on after a restart), so a world younger than the age last seen of a world is another one;
// - the world spawn (`spawn_position`) is left out: it is made from the seed too, so it tells nothing the hashed seed does
//   not, and an operator's /setworldspawn would make one world two.
//
// mineflayer keeps neither the hashed seed nor (before its first update) the age at the join, and the login packet comes
// before its "spawn": the watch starts when the bot is made (src/eval/runner.ts connectBot), as 19j4's watch of the
// advancements does.
import { createHash } from "node:crypto";

/** What the client has seen of its world: the hashed seed as 16 hex digits, and the world's age in ticks; null before it came. */
export interface WorldSeen {
  hashedSeed: string | null;
  age: number | null;
}

/** An i64 as protodef reads it ([high, low] 32-bit halves), a bigint or a number, as 16 hex digits (two's complement). */
export function longHex(value: unknown): string | null {
  let big: bigint | null = null;
  if (typeof value === "bigint") big = value;
  else if (typeof value === "number" && Number.isSafeInteger(value)) big = BigInt(value);
  else if (Array.isArray(value) && value.length === 2 && value.every((v) => typeof v === "number" && Number.isInteger(v))) big = (BigInt(value[0] as number) << 32n) | (BigInt(value[1] as number) & 0xffffffffn);
  if (big === null) return null;
  return BigInt.asUintN(64, big).toString(16).padStart(16, "0");
}

/** An i64 as a number (the world's age: far below 2^53 ticks). */
export function longNumber(value: unknown): number | null {
  const hex = longHex(value);
  if (hex === null) return null;
  const big = BigInt.asIntN(64, BigInt(`0x${hex}`));
  return big >= 0n && big <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(big) : null;
}

/** Java's String.hashCode. */
function javaHashCode(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (Math.imul(31, h) + text.charCodeAt(i)) | 0;
  return h;
}

/**
 * The seed a server makes a new world from, for server.properties' `level-seed` text, or null for none (a random world): a
 * number as it is, any other text by its Java string hash (`javaHashCode`), as the game takes a seed given as text.
 */
export function seedNumber(levelSeed: string): bigint | null {
  const text = levelSeed.trim();
  if (text === "") return null;
  if (/^[+-]?\d+$/.test(text)) {
    const n = BigInt(text);
    if (n >= -(2n ** 63n) && n < 2n ** 63n) return n;
  }
  return BigInt(javaHashCode(text));
}

/**
 * The hashed seed the client is sent for a world of this `level-seed` (the game's rule: SHA-256 of the seed's 8 bytes
 * little-endian, its first 8 bytes read little-endian), as 16 hex digits; null for an empty seed (a random world).
 * mcagent-eval gives b5b04c3088a82c4b, the [-1246737360, -2002244533] 19j4 read on server 5.
 */
export function hashedSeedOf(levelSeed: string): string | null {
  const seed = seedNumber(levelSeed);
  if (seed === null) return null;
  const bytes = Buffer.alloc(8);
  bytes.writeBigInt64LE(seed);
  const digest = createHash("sha256").update(bytes).digest();
  return longHex(digest.readBigInt64LE(0));
}

interface Watched {
  seen: WorldSeen;
  waiters: Array<() => void>;
}

type PacketClient = { on?: (event: string, f: (packet: Record<string, unknown>) => void) => void };

const watched = new WeakMap<object, Watched>();

/** The hashed seed of a login or respawn packet (1.20.5 on: under worldState; before: on the packet). */
export function packetHashedSeed(packet: Record<string, unknown>): string | null {
  const state = (packet.worldState ?? packet) as Record<string, unknown>;
  return longHex(state?.hashedSeed);
}

/** Watches the client's packets for the world's identity; once per bot, from its creation (before "spawn"). */
export function watchWorldSeen(bot: object): void {
  if (watched.has(bot)) return;
  const w: Watched = { seen: { hashedSeed: null, age: null }, waiters: [] };
  watched.set(bot, w);
  const told = (): void => {
    for (const wake of w.waiters.splice(0)) wake();
  };
  const client = (bot as { _client?: PacketClient })._client;
  const onWorld = (packet: Record<string, unknown>): void => {
    try {
      const hashed = packetHashedSeed(packet);
      if (hashed !== null) w.seen.hashedSeed = hashed;
      told();
    } catch {
      // a packet not read is no reason to stop
    }
  };
  client?.on?.("login", onWorld);
  client?.on?.("respawn", onWorld);
  client?.on?.("update_time", (packet) => {
    try {
      const age = longNumber(packet.age);
      // The age only grows: a later packet with a smaller one is not taken (none comes; a guard all the same).
      if (age !== null && (w.seen.age === null || age >= w.seen.age)) w.seen.age = age;
      told();
    } catch {
      // as above
    }
  });
}

/**
 * eyes1b: the name this process's memory has for the world its agents are in (src/brain/memory/worlds.ts: the key
 * `world-<hashed seed>`, with `-2`, `-3` for another world of the same seed), told once its first bot has joined; null in a
 * process that keeps no memory by world (an eval run, a test). The hashed seed alone does not tell two worlds of one seed
 * apart, and the owner's pool servers are all made from one (MC_SEED): the build tools name a settlement's world by this
 * (src/build/packageTools.ts), so that an agent on pool server 3 leaves alone what was asked for on pool server 1.
 */
let processWorld: string | null = null;

export function tellProcessWorld(key: string | null): void {
  processWorld = key && key.trim() ? key.trim() : null;
}

export function processWorldKey(): string | null {
  return processWorld;
}

/** What the client has seen of its world so far ({null, null} for a bot never watched). */
export function worldSeenOf(bot: object): WorldSeen {
  const w = watched.get(bot);
  return w ? { ...w.seen } : { hashedSeed: null, age: null };
}

/** Waits until both the hashed seed and the age have come, at most `timeoutMs`; what is known then. */
export async function waitWorldSeen(bot: object, timeoutMs = 10000): Promise<WorldSeen> {
  const w = watched.get(bot);
  if (!w) return worldSeenOf(bot);
  const deadline = Date.now() + timeoutMs;
  while (w.seen.hashedSeed === null || w.seen.age === null) {
    const left = deadline - Date.now();
    if (left <= 0) break;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, left);
      w.waiters.push(() => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
  return { ...w.seen };
}
