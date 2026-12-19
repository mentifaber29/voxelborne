// The inventory full of spoil (phase 5s). In 5m's review r1 R060 the digDown stairs and the
// tunnels to lava filled the inventory: 576 cobbled deepslate, 180 cobblestone, 110 tuff, 24 gravel,
// 13 dripstone blocks; no free slot from 1,727 s to the death at 2,779 s (17 minutes), the obsidian
// and pointed dripstone it mined left lying ("missedDrops"), and the model, with no way to throw
// anything out, tried mc.placeNearby("leaf_litter") five times to make room. A player throws the
// spoil out. When the inventory is down to 2 free slots or fewer, the body keeps 128 plain blocks
// (cobblestone first: bridges, pillars, walls) and throws out the rest of the spoil, behind the bot,
// between programs (a reaction of its own). Never the goal's own items (loot.ts's wanted).
//
// 10g, the owner (2026-11-25, translated): "The throw-away-junk skill should drop the items somewhere he does not pick
// them up again right away, or remember and throw them again." z10a-s5 at 119.7 to 121.0 min threw 10 basalt and 3
// netherrack four times in 80 s on the top beam of a Nether portal: the throw went along the beam (the most open cells
// at the feet and the eyes), the items lay on it 3 blocks off, and the walks along it picked them up again (at 119.7
// at once). So: into lava within a throw first (castKit.ts's rule: gone for good), else a way where they fall off the
// bot's level (2 or more down), else the most open way as before; never a way whose throw from about here came back
// (THROW_BACK_NEAR). The thrown stacks are remembered (their item entities): one the bot picks up again is thrown out
// again at the next quiet moment whatever the free slots (junkWanted), and a throw that comes back within the 3 s it is
// watched is thrown again at once another way (THROW_AGAIN times at most).
//
// room1b (docs/phases/room1.md, section room1b), the owner's word of 2026-12-12 on room1's question (translated: "yes, set the junk
// reflex to 192 too"): the junk reflex keeps 192 plain blocks in every world and task, as the room does since room1
// (roomChoice.ts PLAIN_KEPT_ROOM1). cmp1-haiku's reflex threw its plain blocks down to 128 eight times from 33.8 to 87.1 min (362,
// 282, 57, 62, 64, 14 and 67 cobblestone among them), and it came into the Nether at 89.7 with 125. JUNK_KEEP_192=off: 128
// (KEEP_BLOCKS, the line).
//
// tower1 (endKit.ts, docs/phases/tower1.md): in the End's keep (endBlocksKept) the 192 are the End's gate's count (endKit.ts
// towerBlocksIn, pillar.ts PILLAR_BLOCKS), not this list's: dripstone, calcite, sandstone and mud fill no tower, the
// stronghold's bricks do (junkSurplusOf; END_KEEP_GATE_COUNT=off: this list's, the line).
//
// throw2 (makeRoom.ts throwBack, docs/phases/throw2.md): what this reflex threw and the bot picks up again inside a call (a strip
// mine's walk back along its tunnel) is thrown out again by the room at the call's next step, not left for the model's question at
// the next need (junkCameBack, junkBackOut); between programs this reflex throws it again as before.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { isEndRun, strongholdOnFor } from "./bowLock";
import { guarded, sleep, type ActionContext } from "./context";
import { keepTowerBlocks, towerKeepKnobs } from "./endKit";
import { isWorth } from "./loot";
import { noteThrown } from "./makeRoom";
import { blockInSight } from "./sight";
import { isWoodItem } from "./woodReserve";

/** Plain blocks kept, all kinds together, in this order of preference; the rest of them is spoil. room1b: the line's. */
export const KEEP_BLOCKS = 128;
/** room1b (junkKeepKnobs.room1b, the owner's word of 2026-12-12): the plain blocks the junk reflex keeps, in every world. */
export const KEEP_BLOCKS_ROOM1B = 192;
export const junkKeepKnobs = { room1b: (process.env.JUNK_KEEP_192 ?? "on").trim().toLowerCase() !== "off" };
/** room1b: the plain blocks kept outside the End's gate: 192, the line's 128 with JUNK_KEEP_192=off. */
export const keepBlocksNow = (): number => (junkKeepKnobs.room1b ? KEEP_BLOCKS_ROOM1B : KEEP_BLOCKS);
/**
 * 19k2 (round 20g, docs/phases/20g.md; 19k's open point 5): in the End run (bowLock.ts isEndRun) the End's gate's 192 blocks
 * for the towers (endKit.ts END_BLOCKS_NO_ARROWS) kept, the owner's word of 2026-12-04; z19a-s1's junk reflex threw
 * its blocks from 228 to 157 twenty seconds before the portal. JUNK_END_KEEP=off: 128 as before.
 */
export const END_RUN_KEEP_BLOCKS = 192;
/**
 * 20g2 (docs/phases/20g2.md), the owner's word of 2026-12-04 on 20g's question 10: the 192 "only from the
 * stronghold on", before that the 128: `stronghold` keeps them only once the End run's stronghold is known (bowLock.ts
 * strongholdOnFor: its point located by mc.findStronghold, or its blocks seen, marked once and kept; or the bot in the End).
 * JUNK_END_STRONGHOLD=off: 20g's 192 from the End run's start.
 */
export const junkEndKnobs = {
  on: (process.env.JUNK_END_KEEP ?? "on").trim().toLowerCase() !== "off",
  stronghold: (process.env.JUNK_END_STRONGHOLD ?? "on").trim().toLowerCase() !== "off"
};
/**
 * Whether the End's 192 blocks are kept now: the End run (junkEndKnobs.on), 20g2: from the stronghold on. 20f3 (makeRoom.ts
 * plainKeptOf): the room's own throw asks the same test, not a second one.
 */
export const endBlocksKept = (bot: Bot): boolean => junkEndKnobs.on && isEndRun(bot) && (!junkEndKnobs.stronghold || strongholdOnFor(bot));
/**
 * The plain blocks kept now: END_RUN_KEEP_BLOCKS in the End run (junkEndKnobs.on; 20g2: from the stronghold on), else KEEP_BLOCKS.
 * room1b: else keepBlocksNow (192), and the End's no fewer.
 */
export const keepBlocksOf = (bot: Bot): number => (endBlocksKept(bot) ? Math.max(END_RUN_KEEP_BLOCKS, keepBlocksNow()) : keepBlocksNow());
const PLAIN_BLOCKS = [
  "cobblestone",
  "cobbled_deepslate",
  "blackstone",
  "netherrack",
  "stone",
  "deepslate",
  "dirt",
  "coarse_dirt",
  "andesite",
  "diorite",
  "granite",
  "tuff",
  "calcite",
  "basalt",
  "smooth_basalt",
  "dripstone_block",
  "sandstone",
  "end_stone",
  "mud",
  "rooted_dirt"
];
/** Spoil of no use as a block (or a hazard: it falls), kept only up to the count given. */
const SPOIL_KEEP: Record<string, number> = { pointed_dripstone: 0, gravel: 16, sand: 0, red_sand: 0, leaf_litter: 0, moss_carpet: 0, short_grass: 0, cobweb: 0, poisonous_potato: 0 };
/** Thrown out at this many free slots or fewer. */
export const FULL_AT_FREE = 2;

/** Free slots in the main inventory and the hotbar. */
export function freeSlots(bot: Bot): number {
  const slots = bot.inventory.slots;
  let free = 0;
  for (let i = bot.inventory.inventoryStart; i < bot.inventory.inventoryEnd; i++) if (!slots[i]) free += 1;
  return free;
}

/**
 * The spoil to throw out of `counts` (item name to count): plain blocks beyond KEEP_BLOCKS (the
 * preferred kinds kept first) and the useless kinds beyond their few; never a kind `keep` names, and
 * never wood (6c, the owner's rule: logs, planks, stems and sticks are the reserve for emergency
 * crafts, woodReserve.ts), whatever the lists above come to hold. room1b: beyond keepBlocksNow (192) by default.
 */
export function junkSurplus(counts: Record<string, number>, keep: (name: string) => boolean = () => false, keepBlocks = keepBlocksNow()): Array<{ name: string; count: number }> {
  const out: Array<{ name: string; count: number }> = [];
  let kept = 0;
  for (const name of PLAIN_BLOCKS) {
    const n = counts[name] ?? 0;
    if (n <= 0) continue;
    if (keep(name) || isWoodItem(name)) continue;
    const stay = Math.min(n, Math.max(0, keepBlocks - kept));
    kept += stay;
    if (n - stay > 0) out.push({ name, count: n - stay });
  }
  for (const [name, limit] of Object.entries(SPOIL_KEEP)) {
    const n = counts[name] ?? 0;
    if (n > limit && !keep(name) && !isWoodItem(name)) out.push({ name, count: n - limit });
  }
  // The least wanted first: the spoil kinds, then the plain blocks from the end of the list.
  const want = (name: string): number => (name in SPOIL_KEEP ? 0 : PLAIN_BLOCKS.length - PLAIN_BLOCKS.indexOf(name));
  return out.sort((a, b) => want(a.name) - want(b.name));
}

function countsOf(bot: Bot): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const item of bot.inventory.items()) counts[item.name] = (counts[item.name] ?? 0) + item.count;
  return counts;
}

/**
 * The spoil to throw now: junkSurplus with the bot's keep (keepBlocksOf). tower1 (endKit.ts towerKeepKnobs.gateCount): in the End's
 * keep (endBlocksKept) cut so that the towers' blocks the End's gate counts (endKit.ts towerBlocksIn: the stronghold's bricks too,
 * not dripstone, calcite, sandstone or mud) stay at the keep; what lies above it goes as before.
 */
export function junkSurplusOf(bot: Bot): Array<{ name: string; count: number }> {
  const counts = countsOf(bot);
  const surplus = junkSurplus(counts, (name) => isWorth(bot, name), keepBlocksOf(bot));
  return towerKeepKnobs.gateCount && endBlocksKept(bot) ? keepTowerBlocks(counts, surplus, keepBlocksOf(bot)) : surplus;
}

/**
 * Where a throw lands out of reach: the bot picks up what lies within about a block of it once the
 * thrown items' 2 s are up, and they fly 2 to 3 blocks. In 5s's second r1 run, at the foot of a
 * digDown stair and in a 1-wide tunnel at y -54 to -58, six throws in two minutes came back so: the
 * items hit the tunnel's wall behind the bot and lay at its feet. The yaw of the direction (of 8)
 * with THROW_ROOM or more open cells at the feet and the eyes; null when there is none. 10g: of those, one where
 * the items fall off the bot's level (no floor within a block under the feet's level 2 and 3 out) first, then the
 * most open; one where they land in water (it carries them back) last; none in `avoid` (a throw from about here came back).
 */
export const THROW_ROOM = 3;
const LIQUID = /^(water|lava|bubble_column)$/;
export function throwYaw(bot: Pick<Bot, "entity" | "blockAt">, avoid: readonly number[] = []): number | null {
  const p = bot.entity.position;
  const cell = (x: number, y: number, z: number) => bot.blockAt(new Vec3(Math.floor(x), Math.floor(y), Math.floor(z)));
  const open = (x: number, y: number, z: number): boolean => cell(x, y, z)?.boundingBox === "empty";
  let best: { yaw: number; score: number } | null = null;
  for (let k = 0; k < 8; k++) {
    const yaw = (k * Math.PI) / 4;
    if (avoid.some((a) => Math.abs(Math.atan2(Math.sin(a - yaw), Math.cos(a - yaw))) < Math.PI / 8 + 1e-6)) continue;
    // mineflayer's yaw: 0 faces -z, a quarter turn faces -x.
    const dx = -Math.sin(yaw);
    const dz = -Math.cos(yaw);
    let room = 0;
    for (let d = 1; d <= 4; d++) {
      const x = p.x + dx * d;
      const z = p.z + dz * d;
      if (!open(x, p.y + 0.1, z) || !open(x, p.y + 1.62, z)) break;
      room = d;
    }
    if (room < THROW_ROOM) continue;
    // 10g: where it lands, 2 and 3 out: the first block under the feet's level (10 down at most), or a liquid.
    let wet = false;
    let falls = true;
    for (const d of [2, 3]) {
      let depth = 10;
      for (let down = 1; down <= 10; down++) {
        const b = cell(p.x + dx * d, p.y + 0.1 - down, p.z + dz * d);
        if (!b) break;
        if (LIQUID.test(b.name ?? "")) {
          if (b.name !== "lava") wet = true;
          depth = down;
          break;
        }
        if (b.boundingBox !== "empty") {
          depth = down;
          break;
        }
      }
      if (depth < 2) falls = false;
    }
    // Water there carries them back (last, not left out: on a pier it is the only way, as before).
    const score = (wet ? -20 : falls ? 10 : 0) + room;
    if (!best || score > best.score) best = { yaw, score };
  }
  return best ? best.yaw : null;
}

/** The yaw and pitch towards lava within a throw (2 to 4 blocks off, at or below the eyes, in sight), or null (castKit.ts's, 10g: the junk's too). */
export function lavaThrow(bot: Bot): { yaw: number; pitch: number } | null {
  const lavaId = bot.registry?.blocksByName?.lava?.id;
  if (lavaId === undefined || typeof bot.findBlocks !== "function") return null;
  const eye = bot.entity.position.offset(0, 1.62, 0);
  const cells = bot
    .findBlocks({ matching: lavaId, maxDistance: 5, count: 64 })
    .map((p) => p.offset(0.5, 0.9, 0.5))
    .filter((c) => {
      const flat = Math.hypot(c.x - eye.x, c.z - eye.z);
      return flat >= 2 && flat <= 4 && c.y <= eye.y && blockInSight(bot, c.floored());
    })
    .sort((a, b) => a.distanceTo(eye) - b.distanceTo(eye));
  const c = cells[0];
  if (!c) return null;
  const dx = c.x - eye.x;
  const dz = c.z - eye.z;
  // mineflayer's yaw: 0 faces -z; a level throw flies about 2.5 blocks.
  return { yaw: Math.atan2(-dx, -dz), pitch: 0 };
}

// ---- 10g: the thrown stacks remembered -------------------------------------------------------------

/** A throw's items are remembered this long (an item lies five minutes). */
export const JUNK_KEEP_MS = 5 * 60_000;
/** A throw that came back counts against its way from within this of where it was thrown. */
export const THROW_BACK_NEAR = 3;
/** A throw that came back within its watch is thrown again at once at most this many times. */
export const THROW_AGAIN = 2;

interface JunkThrow {
  at: Vec3Like;
  yaw: number;
  t: number;
  ids: Set<number>;
  /** It came back (the bot picked one of its items up). */
  back: boolean;
}

interface JunkBook {
  throws: JunkThrow[];
  /** Stacks of a throw the bot picked up again, not thrown out since. */
  back: Array<{ name: string; count: number; t: number }>;
}

const junkBooks = new WeakMap<Bot, JunkBook>();

const stackOf = (entity: Entity): { name: string; count: number } | null => {
  try {
    const item = (entity as unknown as { getDroppedItem?: () => { name: string; count: number } | null }).getDroppedItem?.();
    return item ? { name: item.name, count: item.count } : null;
  } catch {
    return null;
  }
};

/** An item entity the bot picked up, noted when it is one of a remembered throw's. */
function noteCollected(book: JunkBook, id: number, stack: { name: string; count: number } | null, now: number): void {
  book.throws = book.throws.filter((t) => now - t.t < JUNK_KEEP_MS);
  const from = book.throws.find((t) => t.ids.has(id));
  if (!from) return;
  from.ids.delete(id);
  from.back = true;
  if (stack) book.back.push({ name: stack.name, count: stack.count, t: now });
}

function junkBookOf(bot: Bot): JunkBook {
  let book = junkBooks.get(bot);
  if (!book) {
    const made: JunkBook = { throws: [], back: [] };
    junkBooks.set(bot, made);
    book = made;
    if (typeof bot.on === "function") {
      bot.on("playerCollect", (collector: Entity, collected: Entity) => {
        if (!bot.entity || collector?.id !== bot.entity.id) return;
        noteCollected(made, collected.id, stackOf(collected), Date.now());
      });
    }
  }
  return book;
}

/** Pure: the ways not to throw along from `here`: those whose throw from within THROW_BACK_NEAR came back. */
export function throwsBackFrom(throws: ReadonlyArray<{ at: Vec3Like; yaw: number; back: boolean }>, here: Vec3Like): number[] {
  return throws.filter((t) => t.back && Math.hypot(t.at.x - here.x, t.at.y - here.y, t.at.z - here.z) <= THROW_BACK_NEAR).map((t) => t.yaw);
}

/** Pure: the spoil now of the kinds that came back (what junkWanted throws out again whatever the free slots). */
export function cameBack(back: ReadonlyArray<{ name: string }>, surplus: ReadonlyArray<{ name: string; count: number }>): Array<{ name: string; count: number }> {
  const kinds = new Set(back.map((b) => b.name));
  return surplus.filter((s) => kinds.has(s.name));
}

/**
 * throw2 (makeRoom.ts throwBack, makeRoomKnobs.atOnce): when a junk throw of this reflex last came back (the pickup's time, within
 * JUNK_KEEP_MS), 0 when none did: cheap, no surplus reckoned (the room looks at each step of a call whether to throw again).
 */
export function junkBackSince(bot: Bot): number {
  const book = junkBooks.get(bot);
  if (!book || book.back.length === 0) return 0;
  const now = Date.now();
  let newest = 0;
  for (const b of book.back) if (now - b.t < JUNK_KEEP_MS && b.t > newest) newest = b.t;
  return newest;
}

/**
 * throw2: the spoil now of the kinds a junk throw of this reflex came back with (cameBack of junkSurplusOf: what junkWanted would
 * throw out again between programs), each up to the count that came back (what the call mined since stays its own), for the room's
 * throw at once inside a call; empty when none came back within JUNK_KEEP_MS.
 */
export function junkCameBack(bot: Bot): Array<{ name: string; count: number }> {
  const book = junkBooks.get(bot);
  if (!book || book.back.length === 0) return [];
  book.back = book.back.filter((b) => Date.now() - b.t < JUNK_KEEP_MS);
  if (book.back.length === 0) return [];
  const came = new Map<string, number>();
  for (const b of book.back) came.set(b.name, (came.get(b.name) ?? 0) + b.count);
  return cameBack(book.back, junkSurplusOf(bot)).map((s) => ({ name: s.name, count: Math.min(s.count, came.get(s.name) ?? 0) }));
}

/** throw2: the kinds the room threw out again (or found no spoil of) are no longer back for this reflex. */
export function junkBackOut(bot: Bot, kinds: Iterable<string>): void {
  const book = junkBooks.get(bot);
  if (!book || book.back.length === 0) return;
  const out = new Set(kinds);
  book.back = book.back.filter((b) => !out.has(b.name));
}

/** For the tests: the junk's memory of a bot (the throws remembered, what came back), a throw to remember, a pickup to note. */
export function junkMemory(bot: Bot): {
  throws: () => number;
  back: () => Array<{ name: string; count: number }>;
  remember: (at: Vec3Like, yaw: number, ids: number[]) => void;
  collected: (id: number, stack: { name: string; count: number } | null) => void;
} {
  const book = junkBookOf(bot);
  return {
    throws: () => book.throws.length,
    back: () => book.back.map((b) => ({ name: b.name, count: b.count })),
    remember: (at, yaw, ids) => {
      book.throws.push({ at, yaw, t: Date.now(), ids: new Set(ids), back: false });
    },
    collected: (id, stack) => noteCollected(book, id, stack, Date.now())
  };
}

/** For the tests: forgets the junk's memory of a bot. */
export function forgetJunk(bot: Bot): void {
  junkBooks.delete(bot);
}

/**
 * Whether the spoil is to go now: the inventory at FULL_AT_FREE or fewer free slots and a whole slot or more of spoil to
 * throw out, with room to throw it into. 10g: or junk it threw out came back (picked up again) and is spoil still: out
 * again whatever the free slots.
 */
export function junkWanted(bot: Bot): string | null {
  if (!bot.entity || bot.health <= 0) return null;
  const free = freeSlots(bot);
  const book = junkBooks.get(bot);
  if (book && book.back.length > 0) {
    book.back = book.back.filter((b) => Date.now() - b.t < JUNK_KEEP_MS);
    const again = cameBack(book.back, junkSurplusOf(bot));
    if (again.length > 0 && (lavaThrow(bot) !== null || throwYaw(bot, throwsBackFrom(book.throws, bot.entity.position)) !== null)) {
      return `${again.map((s) => `${s.count} ${s.name}`).join(", ")} thrown out before came back (picked up again): out again`;
    }
  }
  if (free > FULL_AT_FREE) return null;
  if (throwYaw(bot) === null) return null;
  const surplus = junkSurplusOf(bot);
  const total = surplus.reduce((n, s) => n + s.count, 0);
  if (total < 64 && surplus.length < 2) return null;
  return `${free} free slot${free === 1 ? "" : "s"}, ${surplus.map((s) => `${s.count} ${s.name}`).join(", ")} of spoil`;
}

/**
 * Throws the spoil out (the hand held for it): into lava within a throw, else along throwYaw's way (10g: off the bot's
 * level first, not a way that came back from about here), the thrown items remembered. Watched 3 s (past the thrown
 * items' 2 s): what came back in that time is thrown again at once another way, THROW_AGAIN times at most. What it
 * threw, and the free slots after.
 */
export async function throwOutJunk(ctx: ActionContext): Promise<string> {
  const { bot } = ctx;
  const book = junkBookOf(bot);
  const before = freeSlots(bot);
  const thrown: string[] = [];
  let again = 0;
  let intoLava = false;
  let thrownNow = before;
  let after = before;
  let backAtOnce = false;
  for (let round = 0; round <= THROW_AGAIN; round++) {
    const surplus = junkSurplusOf(bot);
    if (surplus.length === 0) break;
    const here = bot.entity.position.clone();
    const lava = lavaThrow(bot);
    const yaw = lava?.yaw ?? throwYaw(bot, throwsBackFrom(book.throws, here)) ?? (round === 0 ? bot.entity.yaw + Math.PI : null);
    if (yaw === null) break;
    if (round > 0) again += 1;
    const ids: number[] = [];
    const onSpawn = (e: Entity): void => {
      if (e.name === "item" && e.position && bot.entity && e.position.distanceTo(bot.entity.position) < 3) ids.push(e.id);
    };
    bot.on("entitySpawn", onSpawn);
    const throwThis: JunkThrow = { at: { x: here.x, y: here.y, z: here.z }, yaw, t: Date.now(), ids: new Set(), back: false };
    book.throws.push(throwThis);
    if (book.throws.length > 40) book.throws.splice(0, book.throws.length - 40);
    try {
      await ctx.hand.run(async () => {
        if (bot.usingHeldItem) bot.deactivateItem();
        // Where there is room, level: the items land about 2.5 blocks off, out of the pickup's reach
        // (the body's box and a block). Thrown a little up in a tunnel two high they hit its ceiling and
        // fell within reach (the server test).
        await bot.look(yaw, lava?.pitch ?? 0, true);
        // The server learns the turn with the next movement packet (a physics tick): thrown before it,
        // the items go the way the bot faced (the probe: into the wall of a tunnel, picked up at once).
        await sleep(ctx, 150);
        for (const s of surplus) {
          const type = bot.registry.itemsByName[s.name]?.id;
          if (type === undefined) continue;
          await guarded(ctx, bot.toss(type, null, s.count), { timeoutMs: 5000, what: `throwing out ${s.name}` });
          thrown.push(`${s.count} ${s.name}`);
        }
      });
      await sleep(ctx, 300);
    } finally {
      bot.removeListener("entitySpawn", onSpawn);
      for (const id of ids) throwThis.ids.add(id);
      // 10l's record of what the body threw: no pickup goes for it (blocks.ts pickUpNewDrops: a kill's, a dig's).
      noteThrown(bot, ids);
    }
    if (lava) intoLava = true;
    // What came back before is out again now.
    book.back = [];
    // Still out 3 s later (past the thrown items' 2 s): not picked up again, nor taken back by the server.
    thrownNow = freeSlots(bot);
    await sleep(ctx, 2700);
    after = freeSlots(bot);
    backAtOnce = throwThis.back || after < thrownNow - 1;
    if (!backAtOnce) break;
    // Back at once: the next round throws it another way (throwsBackFrom leaves this one out).
    throwThis.back = true;
  }
  const back = backAtOnce ? `; back in the inventory (free slots ${thrownNow} at the throw, ${after} 3 s later)` : "";
  const rethrown = again > 0 ? `; came back at once, thrown again ${again === 1 ? "once" : `${again} times`} another way` : "";
  return `threw out ${thrown.join(", ") || "nothing"}${intoLava ? " into the lava" : ""} (spoil; ${keepBlocksOf(bot)} plain blocks kept); free slots ${before} to ${after}${rethrown}${back}`;
}
