// Obsidian from a lava pool with a water bucket (5k): what a player does at the pool, as one action.
// In r1's vanilla run (2026-11-17) the model did it by hand and it took 34 min from the first
// dig down to the surface with 10: the water bucket was lost after a pour (not taken back), a trip
// up for water and down again, and the mining one block at a time between programs. Here: pour the
// water on the shore beside still lava, take it back at once, mine what turned to obsidian
// (never one with lava beside it at its own level: that lava would run into the hole and on), again,
// until the bot carries the obsidian asked for or the lava in sight is used up.
//
// The pour as a player does it (5k: n1's vanilla run after mc.obsidian came in lost its water at
// the first pour: the bot stood a block and a half from the pour cell at a hillside's edge, useOn
// waits until the water stops spreading, and in those seconds the water ran under the bot and
// carried it 5 blocks down the hill, out of reach of the source; 0 obsidian in 900 s): from firm
// ground 2 or 3 off the pour cell at its level, not at an edge, sneak held (its edge guard holds
// against the current too), the water taken back after a count of ticks, before it reaches far.
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { itemEntityIds, mine, pickUpNewDrops } from "./blocks";
import { throwIfAborted, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { equipUnlocked } from "./items";
import { runGoal, stopNavigation } from "./nav";
import { pillar } from "./pillar";
import { freeSlots, junkSurplus, throwOutJunk } from "./junk";
import { isWorth } from "./loot";
import { blockInSight, eyePosition, viewDistance } from "./sight";
import { useOn } from "./use";

export interface ObsidianResult {
  /** Obsidian carried at the end. */
  obsidian: number;
  /** Mined this time. */
  mined: number;
  pours: number;
  /** The water bucket full again at the end. */
  waterKept: boolean;
  /** Why it stopped short of the count, if it did. */
  stopped?: string;
}

const SIDES = [new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1)];
const OBSIDIAN_PICKAXES = ["netherite_pickaxe", "diamond_pickaxe"];
/** The most rounds of pouring and mining in one call (10 obsidian took 4 to 6 in the tests). */
const MAX_ROUNDS = 30;
/** Ticks the water runs before it is taken back: about three blocks of spread over the lava (5 ticks a block). */
const POUR_TICKS = 15;
const REACH = 4.5;

const carried = (bot: Bot, name: string): number => bot.inventory.items().filter((i) => i.name === name).reduce((n, i) => n + i.count, 0);

function isSource(block: Block | null): boolean {
  if (!block || block.name !== "lava") return false;
  const level = (block.getProperties?.() as { level?: number | string } | undefined)?.level;
  return Number(level ?? 0) === 0;
}

type Lookup = (p: Vec3) => Block | null;
const solid = (b: Block | null): boolean => b?.boundingBox === "block";
const open = (b: Block | null): boolean => !!b && b.boundingBox === "empty" && b.name !== "lava" && b.name !== "water" && b.name !== "fire";

/**
 * Obsidian that can be mined safely: no lava beside it, above it or under it. Under it too (5k, r1's
 * vanilla run in batch 5: in a pool two deep the water turned the top layer, mc.obsidian mined one
 * over the lava left below, the bot stepped into the hole for the drop and died in the lava; and a
 * drop that falls into lava burns).
 */
export function safeToMine(blockAt: Lookup, p: Vec3): boolean {
  if (blockAt(p)?.name !== "obsidian") return false;
  return [...SIDES, new Vec3(0, 1, 0), new Vec3(0, -1, 0)].every((s) => blockAt(p.plus(s))?.name !== "lava");
}

/**
 * Where to pour, as a player does at a pool's edge: the open cell on the shore beside still lava,
 * a block above the lava (the shore's ground at the lava's level solid, the cell over the lava
 * open), so the water runs off the shore over the lava and turns it. The nearest `from` first.
 */
export function pourCells(blockAt: Lookup, sources: Vec3[], from: Vec3): Vec3[] {
  const seen = new Set<string>();
  const out: Vec3[] = [];
  for (const l of sources) {
    if (!open(blockAt(l.offset(0, 1, 0)))) continue;
    for (const s of SIDES) {
      const ground = l.plus(s);
      const w = ground.offset(0, 1, 0);
      const key = w.toString();
      if (seen.has(key)) continue;
      seen.add(key);
      if (solid(blockAt(ground)) && open(blockAt(w)) && open(blockAt(w.offset(0, 1, 0)))) out.push(w);
    }
  }
  return out.sort((a, b) => a.distanceTo(from) - b.distanceTo(from));
}

/**
 * Room for a block of obsidian: a free slot, or a stack of obsidian under 64 (5m2: the coordinator's
 * r1 R106 ran mc.obsidian(10) with no free slot; it mined 6 obsidian that fell to the floor, and
 * mine walked to each drop it could not take up until the program's 240 s were gone).
 */
export function roomFor(free: number, items: Array<{ name: string; count: number }>, name = "obsidian"): boolean {
  return free > 0 || items.some((i) => i.name === name && i.count < 64);
}

/**
 * Makes room for the obsidian before a dig: the spoil thrown out as the junk_out reflex does between
 * programs (it does not run during one). True when there is room then.
 */
async function makeRoom(ctx: ActionContext): Promise<boolean> {
  const { bot } = ctx;
  if (roomFor(freeSlots(bot), bot.inventory.items())) return true;
  const counts: Record<string, number> = {};
  for (const i of bot.inventory.items()) counts[i.name] = (counts[i.name] ?? 0) + i.count;
  if (junkSurplus(counts, (name) => isWorth(bot, name)).length === 0) return false;
  await throwOutJunk(ctx);
  return roomFor(freeSlots(bot), bot.inventory.items());
}

/** Waits `n` physics ticks, every one counted (mineflayer runs several at once to catch up after a stall). */
async function ticks(ctx: ActionContext, n: number, until: () => boolean = () => false): Promise<void> {
  const { bot } = ctx;
  let count = 0;
  await new Promise<void>((resolve) => {
    const onTick = (): void => {
      count++;
      if (count >= n || until() || ctx.signal?.aborted) {
        bot.removeListener("physicsTick", onTick);
        resolve();
      }
    };
    bot.on("physicsTick", onTick);
  });
  throwIfAborted(ctx);
}

/**
 * Where to stand to pour into `w`: at its level, 2 or 3 off (the water reaches a block in 5 ticks),
 * on firm ground with firm ground round it (no edge within a block for the current to push the bot
 * over) and no lava beside it; the nearest to the bot first.
 */
export function standCells(blockAt: Lookup, w: Vec3, from: Vec3): Vec3[] {
  const out: Vec3[] = [];
  for (let dx = -3; dx <= 3; dx++) {
    for (let dz = -3; dz <= 3; dz++) {
      const d = Math.max(Math.abs(dx), Math.abs(dz));
      if (d < 2) continue;
      const c = w.offset(dx, 0, dz);
      if (!open(blockAt(c)) || !open(blockAt(c.offset(0, 1, 0))) || !solid(blockAt(c.offset(0, -1, 0)))) continue;
      const round = [...SIDES, new Vec3(1, 0, 1), new Vec3(1, 0, -1), new Vec3(-1, 0, 1), new Vec3(-1, 0, -1)];
      if (!round.every((r) => solid(blockAt(c.plus(r).offset(0, -1, 0))) || solid(blockAt(c.plus(r))))) continue;
      if (round.some((r) => blockAt(c.plus(r))?.name === "lava" || blockAt(c.plus(r).offset(0, -1, 0))?.name === "lava")) continue;
      out.push(c);
    }
  }
  return out.sort((a, b) => a.distanceTo(from) - b.distanceTo(from));
}

/**
 * Pours the water bucket into `w` from where the bot stands, against the top face of the ground
 * under it (checked with the crosshair: the face the eyes look at is that one), sneak held; waits
 * POUR_TICKS while the water runs over the lava; takes it back. Returns the obsidian it made, or
 * null when the face is not in sight from here.
 */
async function pourAndTakeBack(ctx: ActionContext, w: Vec3): Promise<number | null> {
  const { bot } = ctx;
  const ground = w.offset(0, -1, 0);
  const point = new Vec3(w.x + 0.5, w.y, w.z + 0.5);
  if (eyePosition(bot).distanceTo(point) > REACH - 0.2) return null;
  const obsidianNear = (): number => bot.findBlocks({ matching: bot.registry.blocksByName.obsidian?.id, maxDistance: 8, count: 64, point: w }).length;
  const before = obsidianNear();
  bot.setControlState("sneak", true);
  try {
    let poured = false;
    await ctx.hand.run(async () => {
      await equipUnlocked(ctx, "water_bucket");
      stopNavigation(bot);
      await bot.lookAt(point, true);
      const cursor = bot.blockAtCursor(REACH) as (Block & { face?: number }) | null;
      if (!cursor || !cursor.position.equals(ground) || cursor.face !== 1) return;
      bot.activateItem();
      poured = true;
    });
    if (!poured) return null;
    // The source in w within a few ticks, then the run over the lava.
    await ticks(ctx, 10, () => bot.blockAt(w)?.name === "water");
    await ticks(ctx, POUR_TICKS);
    const source = [w, ...SIDES.map((s) => w.plus(s)), w.offset(0, -1, 0)].find((p) => {
      const b = bot.blockAt(p);
      return b?.name === "water" && Number((b.getProperties?.() as { level?: number | string } | undefined)?.level ?? 0) === 0;
    });
    if (source) await useOn(ctx, "bucket", source).catch(async () => useOn(ctx, "bucket", source));
    // 6d: the water the pour left runs on for a second or two after the source is taken back, and its
    // current pushes whoever stands in it towards a hole: the coordinator's p1 on 5m2 (R275, 12.3
    // min) walked onto the new obsidian among it and was carried into a lava cell of the lake's top
    // left open beside it, dead. Sneak held where the bot stands until it has run dry round the bot
    // and the pour cell.
    await waterRunDry(ctx, w);
  } finally {
    bot.setControlState("sneak", false);
  }
  return obsidianNear() - before;
}

/** Water within this of the bot or the pour cell, a block up or down, keeps the bot standing. */
const WET_WITHIN = 4;
const DRY_WAIT_MS = 4000;

/** Water near the cells (a pour's flow), at their level and a block up or down. */
export function waterNear(blockAt: Lookup, cells: Vec3[], within = WET_WITHIN): boolean {
  for (const c of cells) {
    for (let dx = -within; dx <= within; dx++) {
      for (let dz = -within; dz <= within; dz++) {
        for (let dy = -1; dy <= 1; dy++) if (blockAt(c.offset(dx, dy, dz))?.name === "water") return true;
      }
    }
  }
  return false;
}

/** Waits (sneaking, standing) until the pour's water has run dry round the bot and the pour cell, at most DRY_WAIT_MS. */
async function waterRunDry(ctx: ActionContext, w: Vec3): Promise<void> {
  const { bot } = ctx;
  const cells = (): Vec3[] => [w, bot.entity.position.floored()];
  const deadline = Date.now() + DRY_WAIT_MS;
  while (Date.now() < deadline && waterNear((p) => bot.blockAt(p), cells())) await ticks(ctx, 4);
}

/** The nearest pour cell beside still lava in sight up to the view distance (the shore to walk to), or null. */
function farPool(ctx: ActionContext, here: Vec3): Vec3 | null {
  const { bot } = ctx;
  const lava = bot.registry.blocksByName.lava?.id;
  const reach = Math.min(64, Math.round(viewDistance(bot)));
  const sources = bot.findBlocks({ matching: lava, maxDistance: reach, count: 512 }).filter((p) => isSource(bot.blockAt(p)) && blockInSight(bot, p));
  return pourCells((p) => bot.blockAt(p), sources, here)[0] ?? null;
}

/** What lava is in sight, for the model: the nearest few, still or flowing, with their distance. */
function lavaSeen(ctx: ActionContext, here: Vec3): string {
  const { bot } = ctx;
  const lava = bot.registry.blocksByName.lava?.id;
  const reach = Math.min(64, Math.round(viewDistance(bot)));
  const seen = bot
    .findBlocks({ matching: lava, maxDistance: reach, count: 256 })
    .filter((p) => blockInSight(bot, p))
    .sort((a, b) => a.distanceTo(here) - b.distanceTo(here));
  if (seen.length === 0) return "no lava in sight at all";
  const still = seen.filter((p) => isSource(bot.blockAt(p)));
  const show = (p: Vec3): string => `(${p.x}, ${p.y}, ${p.z}) ${Math.round(p.distanceTo(here))} off`;
  return `lava in sight: ${seen.length}, still ${still.length}${still.length ? `, nearest still ${show(still[0])}` : ""}, nearest ${show(seen[0])}${still.length ? "; still lava with no open cell on solid ground beside it a block above (dig one, or stand on the shore)" : "; flowing only"}`;
}

/** mc.obsidian(n): pours and mines at the lava in sight within `within` until `n` obsidian are carried. */
export async function makeObsidian(ctx: ActionContext, want: number, options: { within?: number } = {}): Promise<ObsidianResult> {
  const { bot } = ctx;
  if (!Number.isInteger(want) || want < 1 || want > 64) throw new ActionError("invalid_argument", `obsidian count must be a whole number from 1 to 64, got ${want}`);
  if (!OBSIDIAN_PICKAXES.some((p) => carried(bot, p) > 0)) throw new ActionError("missing_tool", "obsidian needs a diamond pickaxe (or netherite) to drop anything", { tools: OBSIDIAN_PICKAXES });
  if (carried(bot, "water_bucket") === 0) throw new ActionError("missing_item", "no water_bucket: fill a bucket at water first (mc.useOn(\"bucket\", a water source))", { item: "water_bucket" });
  const within = options.within ?? 12;
  const blockAt: Lookup = (p) => bot.blockAt(p);
  const lava = bot.registry.blocksByName.lava?.id;
  const obsidian = bot.registry.blocksByName.obsidian?.id;
  let mined = 0;
  let pours = 0;
  const walkedTo = new Set<string>();
  let overLavaTries = 0;
  let dry = 0;
  const result = (stopped?: string): ObsidianResult => ({ obsidian: carried(bot, "obsidian"), mined, pours, waterKept: carried(bot, "water_bucket") > 0, ...(stopped ? { stopped } : {}) });
  const full = (): string => `the inventory is full and nothing in it is spoil to throw out: no room for the obsidian (${carried(bot, "obsidian")} carried; put things in a chest or throw some out, then call it again)`;
  for (let round = 0; round < MAX_ROUNDS; round++) {
    throwIfAborted(ctx);
    if (carried(bot, "obsidian") >= want) return result();
    // Never a dig whose drop cannot be taken up (5m2): room first, else stop and say so.
    if (!(await makeRoom(ctx))) return result(full());
    const here = bot.entity.position;
    // First what has formed: the nearest obsidian in sight that is safe to mine.
    const formed = bot
      .findBlocks({ matching: obsidian, maxDistance: within, count: 64 })
      .filter((p) => safeToMine(blockAt, p) && blockInSight(bot, p))
      .sort((a, b) => a.distanceTo(here) - b.distanceTo(here));
    if (formed.length > 0) {
      try {
        // mine's own rule refuses a block with lava on any face; safeToMine has already said none.
        await mine(ctx, formed[0]);
        mined++;
        continue;
      } catch (error) {
        if (error instanceof ActionError && error.code === "aborted") throw error;
        // Out of reach or out of sight from every place: leave it, pour elsewhere.
      }
    }
    // Obsidian with lava under it (a pool two deep): dug from beside it at leg height, the drop
    // caught as it falls (5m, measured: 3 of 3 kept that way; with the water left running 0 of 5,
    // the drop falls into the lava before the water reaches it).
    if (formed.length === 0 && obsidianOverLava(bot, within).length > 0 && overLavaTries < 3) {
      overLavaTries++;
      const got = await mineOverLava(ctx, "beside", 1).catch((error: unknown) => {
        if (error instanceof ActionError && error.code === "aborted") throw error;
        return null;
      });
      if (got && got.dug > 0) {
        mined += got.dug;
        overLavaTries = 0;
        continue;
      }
    }
    if (carried(bot, "water_bucket") === 0) return result("the water bucket is empty: the last pour was not taken back");
    const sources = bot
      .findBlocks({ matching: lava, maxDistance: within, count: 256 })
      .filter((p) => isSource(bot.blockAt(p)) && blockInSight(bot, p));
    let cells = pourCells(blockAt, sources, here);
    if (cells.length === 0) {
      // None here (5k, batch 5's r1b: three calls beside a lava pocket in deepslate, "no still lava in
      // sight within 12"): still lava in sight up to the view distance with a shore to pour from,
      // walked to first; else what lava was seen, so the model can go to it.
      const far = farPool(ctx, here);
      if (far && walkedTo.has(far.toString())) return result(`walked to the still lava at (${far.x}, ${far.y - 1}, ${far.z}) and found no shore to pour from there (${lavaSeen(ctx, here)})`);
      if (far) walkedTo.add(far.toString());
      if (!far) return result(`no still lava with a shore to pour from in sight within ${Math.round(viewDistance(bot))} (${lavaSeen(ctx, here)})`);
      const stand = standCells(blockAt, far, here)[0];
      const reached = await runGoal(ctx, stand ? new goals.GoalBlock(stand.x, stand.y, stand.z) : new goals.GoalNear(far.x, far.y, far.z, 3), 90000, `to the lava at (${far.x}, ${far.y - 1}, ${far.z})`).then(
        () => true,
        (error: unknown) => {
          if (error instanceof ActionError && error.code === "aborted") throw error;
          return false;
        }
      );
      if (!reached) return result(`could not get to the still lava seen at (${far.x}, ${far.y - 1}, ${far.z}) (${lavaSeen(ctx, here)})`);
      continue;
    }
    const before = carried(bot, "obsidian");
    let poured = false;
    for (const w of cells.slice(0, 4)) {
      try {
        // From firm ground 2 or 3 off at its level (where the bot stands if it is one, else the
        // nearest that can be reached); from where it stands only when there is none.
        const stands = standCells(blockAt, w, bot.entity.position);
        const here = bot.entity.position.floored();
        let made: number | null = null;
        if (stands.some((c) => c.equals(here))) made = await pourAndTakeBack(ctx, w);
        for (const stand of made === null ? stands.slice(0, 3) : []) {
          const reached = await runGoal(ctx, new goals.GoalBlock(stand.x, stand.y, stand.z), 30000, `to the shore by (${w.x}, ${w.y}, ${w.z})`).then(
            () => true,
            (error: unknown) => {
              if (error instanceof ActionError && error.code === "aborted") throw error;
              return false;
            }
          );
          if (!reached) continue;
          made = await pourAndTakeBack(ctx, w);
          if (made !== null) break;
        }
        if (made === null && stands.length === 0) made = await pourAndTakeBack(ctx, w);
        if (made === null) continue;
        pours++;
        poured = true;
        if (made <= 0) dry++;
        break;
      } catch (error) {
        if (error instanceof ActionError && error.code === "aborted") throw error;
      }
    }
    if (!poured) return result("could not pour beside the lava: no firm ground 2 or 3 off a shore cell, or its ground's top face not in sight from there");
    if (carried(bot, "water_bucket") === 0) return result("the water could not be taken back");
    if (dry >= 3 && carried(bot, "obsidian") === before) return result("the water made no obsidian three times");
  }
  return result(carried(bot, "obsidian") >= want ? undefined : `stopped after ${MAX_ROUNDS} rounds`);
}

export interface OverLavaResult {
  method: "beside" | "water";
  /** Obsidian blocks with lava under them that were dug. */
  dug: number;
  /** Obsidian gained in the inventory (a drop into the lava burns). */
  kept: number;
  seconds: number;
}

/** Obsidian in sight within `within` with lava right under it (and none beside it at its level or above). */
export function obsidianOverLava(bot: Bot, within = 8): Vec3[] {
  const id = bot.registry.blocksByName.obsidian?.id;
  return bot
    .findBlocks({ matching: id, maxDistance: within, count: 64 })
    .filter((p) => bot.blockAt(p.offset(0, -1, 0))?.name === "lava" && [...SIDES, new Vec3(0, 1, 0)].every((s) => bot.blockAt(p.plus(s))?.name !== "lava"))
    .sort((a, b) => a.distanceTo(bot.entity.position) - b.distanceTo(bot.entity.position));
}

/** Digs `p` by the bot's own dig (the player-reach hook sees to sight and reach), without walking to its drop. */
async function digOnly(ctx: ActionContext, p: Vec3): Promise<boolean> {
  const { bot } = ctx;
  const block = bot.blockAt(p);
  if (!block || block.name !== "obsidian") return false;
  const pick = OBSIDIAN_PICKAXES.find((n) => carried(bot, n) > 0);
  let ok = false;
  await ctx.hand.run(async () => {
    if (pick) await equipUnlocked(ctx, pick);
    stopNavigation(bot);
    await bot.dig(block, true).then(
      () => {
        ok = true;
      },
      () => undefined
    );
  });
  return ok;
}

/**
 * 5m, the user's two ways to obsidian with lava under it (measured against each other):
 * - "beside": the bot stands beside the block at leg height (its feet in the cell next to it, on the
 *   same level, on firm ground; a shore block there dug out first if no lava touches it), digs it, and
 *   the drop is picked up as it falls, before the lava under it burns it;
 * - "water": the water poured beside the lava is left running; the obsidian it touches is dug, the
 *   water runs into the hole and turns the lava under it into obsidian at once, and the drop lands on
 *   that; the bot one block up on its own pillar first, so the current does not carry it; the water
 *   taken back at the end.
 */
export async function mineOverLava(ctx: ActionContext, method: "beside" | "water", want: number): Promise<OverLavaResult> {
  const { bot } = ctx;
  const started = Date.now();
  const before = carried(bot, "obsidian");
  let dug = 0;
  const blockAt: Lookup = (p) => bot.blockAt(p);
  if (method === "beside") {
    for (let round = 0; round < want * 3 && carried(bot, "obsidian") - before < want; round++) {
      throwIfAborted(ctx);
      const target = obsidianOverLava(bot)[0];
      if (!target) break;
      // A stand at leg height beside it: floor solid, no lava round the stand cell or its head.
      const stand = SIDES.map((s) => target.plus(s)).find((n) => {
        if (!solid(blockAt(n.offset(0, -1, 0)))) return false;
        const cells = [n, n.offset(0, 1, 0)];
        return cells.every((c) => [...SIDES, new Vec3(0, 1, 0)].every((s) => blockAt(c.plus(s))?.name !== "lava") && blockAt(c)?.name !== "lava" && blockAt(c)?.name !== "water");
      });
      if (!stand) break;
      for (const c of [stand.offset(0, 1, 0), stand]) {
        if (solid(blockAt(c))) await mine(ctx, c).catch(() => undefined);
      }
      const reached = await runGoal(ctx, new goals.GoalBlock(stand.x, stand.y, stand.z), 30000, "beside the obsidian at leg height").then(
        () => true,
        () => false
      );
      if (!reached) break;
      bot.setControlState("sneak", true);
      if (await digOnly(ctx, target)) dug++;
      await ticks(ctx, 30);
      bot.setControlState("sneak", false);
    }
  } else {
    if (carried(bot, "water_bucket") === 0) throw new ActionError("missing_item", "no water_bucket", { item: "water_bucket" });
    const lavaId = bot.registry.blocksByName.lava?.id;
    const sources = bot.findBlocks({ matching: lavaId, maxDistance: 12, count: 256 }).filter((p) => isSource(bot.blockAt(p)) && blockInSight(bot, p));
    const w = pourCells(blockAt, sources, bot.entity.position)[0];
    if (!w) throw new ActionError("not_found", "no still lava with a shore to pour from in sight within 12");
    const stand = standCells(blockAt, w, bot.entity.position)[0];
    if (stand) await runGoal(ctx, new goals.GoalBlock(stand.x, stand.y, stand.z), 30000, "to the shore by the pour cell").catch(() => undefined);
    // One up on its own pillar: out of the current.
    await pillar(ctx, 1).catch(() => undefined);
    bot.setControlState("sneak", true);
    try {
      await ctx.hand.run(async () => {
        await equipUnlocked(ctx, "water_bucket");
        stopNavigation(bot);
        await bot.lookAt(new Vec3(w.x + 0.5, w.y, w.z + 0.5), true);
        bot.activateItem();
      });
      await ticks(ctx, 40);
      for (let round = 0; round < want * 3 && carried(bot, "obsidian") - before < want; round++) {
        throwIfAborted(ctx);
        // The obsidian the water touches (water beside or above it), lava under it, in reach.
        const touched = obsidianOverLava(bot, 6).filter((p) => [...SIDES, new Vec3(0, 1, 0)].some((s) => bot.blockAt(p.plus(s))?.name === "water") && eyePosition(bot).distanceTo(p.offset(0.5, 0.5, 0.5)) <= REACH);
        if (!touched.length) break;
        const known = itemEntityIds(bot);
        const o = touched[0];
        if (await digOnly(ctx, o)) dug++;
        await ticks(ctx, 40);
        // The drop lies on the obsidian the water made under the hole (in the water): picked up there,
        // only when that obsidian is there (the lava rule keeps goTo off a column that ends in lava).
        if (bot.blockAt(o.offset(0, -1, 0))?.name === "obsidian") await pickUpNewDrops(ctx, o, known).catch(() => 0);
      }
    } finally {
      // The water back (the source where it was poured), then down off the pillar's block.
      if (bot.blockAt(w)?.name === "water") await useOn(ctx, "bucket", w).catch(() => undefined);
      bot.setControlState("sneak", false);
    }
  }
  return { method, dug, kept: carried(bot, "obsidian") - before, seconds: Math.round((Date.now() - started) / 100) / 10 };
}
