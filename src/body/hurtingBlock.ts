// Round 16n (docs/phases/16n.md), the death of z16e-s6 (2026-12-02, 6.4 min, line ad423e5a, "EvalBot froze to death" at
// (-4073.5, 107, -19303.5)): mc.gatherFood hunted rabbits (a mob that walks on powder snow) across a snowy slope covered
// in powder snow one deep over dirt, its legs walked down into it, the gather's step off a hurting block went 2.5 "the
// other way from its middle" from the middle of its own cell (to = at), 366 times in 5 s until its steps ran out, and the
// model's next program, mc.wait(70000), stood in it 60 s: freeze damage every 2 s, no reflex (the eat reflex ate the
// rabbits meanwhile), dead.
//
// The owner's word (2026-12-02): the reflex that gets the bot out at once, and the gather's step off a real way out (not
// the walks: they may still step into powder snow); and "the new reflex should also apply to other blocks that do damage
// and are not covered yet, so cactus, berry bush, wither rose, dripstone tip". Lava, fire, soul
// fire and magma have their own reflexes (escape_lava, out_of_fire, off_magma); these five had none.
//
// The game (1.21.11; a block's "inside" is the body's box, a hair smaller, in its cell, the default
// inside shape of all four, and powder snow's while it gives no collision):
// - powder snow: no collision for a player without leather boots (it sinks to the block under it); inside, the frozen ticks
//   go up 1 a tick to 140 (7 s), out of it down 2 a tick; at 140, 1 freeze damage every 40 ticks (2 s). Any worn leather
//   piece (freeze_immune_wearables) stops it. It breaks by hand in 0.4 s and drops nothing. The client gets the frozen
//   ticks (entity data ticks_frozen; a player sees the frost).
// - cactus: inside its cell (its collision box is 1/16 in from the sides, so a body pressed against it is 1/16 in its
//   cell): 1 cactus damage a hurt (every 10 ticks, the hurt's grace).
// - sweet berry bush, grown past age 0: inside it the body is slowed (0.8 across) and hurt 1 (sweet_berry_bush) whenever it
//   moves 0.003 or more across in a tick; standing still in it does not hurt. It breaks at once (hardness 0).
// - wither rose: inside it (not on peaceful) Wither I for 40 ticks, given again every tick (the wither damage). It breaks at once.
// - pointed dripstone: no harm inside or against it. A fall onto an upward tip hurts as a fall 2.5 longer, doubled
//   (stalagmite); a falling stalactite hurts by its fall. Nothing to get out of but the tip the body stands on after such a
//   fall (its next jump or step down lands on it again).
//
// So, as a player does: out of the block at once, before anything else (the eat reflex's meal, a program's wait): powder
// snow round the body dug, a bush or a rose in the body's cells broken (each a moment by hand); away from a cactus and off
// a dripstone tip by a step onto ground clear of all of them. When: powder snow by the frost (20 frozen ticks standing,
// 100 walking: a walk that crosses a patch goes on); the others by their hurt (once standing; walking, twice in 2 s with the
// body stuck within a block: a walk that brushes past or goes through a patch goes on), the tip by a fall onto it.
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { guarded, waitFor, type ActionContext } from "./context";
import { walkToCell } from "./fireWayOut";
import { equipUnlocked } from "./items";

/**
 * 16n: off (HURTING_BLOCK_16N=off) for the line's arm on the same tree: no reflex, the gather's old step.
 * 17d, the owner's word (2026-12-02, docs/phases/17d.md: "the cactus reflex triggers at the very first prick"): `cactusFirst`
 * (HURTING_BLOCK_CACTUS_FIRST=off: 16n's walk rule) a cactus is got out of at its first prick while a walk moves the body too, as
 * standing (16n waited, walking, for two pricks within 2 s with the walk stuck within a block). The round's day drill on
 * z17d-s5's desert, at health 3 with nothing to eat: 4 of 8 reps pricked to death on mc.gatherFood's legs, each prick a walk
 * pressed against a cactus. Only the cactus (the bush and the rose keep 16n's rule); no pathing change (16n's word).
 */
export const hurtingBlockKnobs = {
  on: (process.env.HURTING_BLOCK_16N ?? "on").trim().toLowerCase() !== "off",
  cactusFirst: (process.env.HURTING_BLOCK_CACTUS_FIRST ?? "on").trim().toLowerCase() !== "off"
};

export type HurtBlock = "powder_snow" | "cactus" | "sweet_berry_bush" | "wither_rose" | "pointed_dripstone";

/** The 1.21.11 server's damage type ids read here (its registry in alphabetical order, as src/eval/hits.ts DAMAGE_TYPES). */
export const DAMAGE_TYPE_IDS: Readonly<Record<string, number>> = { cactus: 2, falling_stalactite: 13, freeze: 17, stalagmite: 39, sweet_berry_bush: 42, wither: 48 };
/** The hurt each block gives. */
const HURT_OF: Readonly<Record<HurtBlock, string>> = { powder_snow: "freeze", cactus: "cactus", sweet_berry_bush: "sweet_berry_bush", wither_rose: "wither", pointed_dripstone: "stalagmite" };

/** The game's ticks to freeze: at this many the freeze damage begins. */
export const TICKS_TO_FREEZE = 140;
/** 16n: in powder snow at this many frozen ticks the reflex takes over, standing (1 s in it; the damage at 7 s). */
export const FREEZE_AT_TICKS = 20;
/** 16n: and at this many while a walk moves the body (2 s before the damage): a walk that crosses a patch goes on. */
export const FREEZE_WALKING_TICKS = 100;
/** 16n: or this long in it by the reflexes' own watch (no frozen ticks read), standing and walking. */
export const FREEZE_AT_MS = 1000;
export const FREEZE_WALKING_MS = 5000;
/** 16n: a hurt by the block this recent, standing, takes the reflex. */
export const HURT_RECENT_MS = 1500;
/** 16n: walking, this many hurts by the block within HURT_WINDOW_MS (one is a brush past it)... */
export const HURTS_WALKING = 2;
export const HURT_WINDOW_MS = 2000;
/** 16n: ...and the body no farther than this from where it was in that window (a walk stuck at it; one through a patch goes on). */
export const STUCK_MOVE = 1;
/** 16n: the dig or break round the box this many times at most (the body sank a cell meanwhile: the next round's cells). */
export const BREAK_ROUNDS = 4;
/** 16n: a clear stand is looked for this far round the body (cells). */
export const STAND_RING = 2;

/** The game's freeze_immune_wearables a player wears (1.21.11's tag, less the horse's armour). */
const FREEZE_IMMUNE = new Set(["leather_helmet", "leather_chestplate", "leather_leggings", "leather_boots"]);

/** What the rules read of a cell: its name, its collision ("block" or "empty") and its state's properties. */
export interface CellRead {
  name: string;
  boundingBox?: string;
  props?: Record<string, unknown>;
}
export type Reader = (x: number, y: number, z: number) => CellRead | null;

/** 16n (pure): the block hurts inside its cell (powder snow, a cactus, a bush grown past age 0, a wither rose), else null. */
export function hurtsInside(c: CellRead | null): Exclude<HurtBlock, "pointed_dripstone"> | null {
  if (!c) return null;
  if (c.name === "powder_snow" || c.name === "cactus" || c.name === "wither_rose") return c.name;
  if (c.name === "sweet_berry_bush") return Number(c.props?.age ?? 1) > 0 ? "sweet_berry_bush" : null;
  return null;
}

/** 16n (pure): an upward pointed dripstone's tip (vertical_direction up, thickness tip). */
export function isUpwardTip(c: CellRead | null): boolean {
  return !!c && c.name === "pointed_dripstone" && c.props?.vertical_direction === "up" && c.props?.thickness === "tip";
}

/**
 * 16n (pure): the cells of the body's box (`width` across, `height` up from the feet at `pos`, a hair smaller as the game's
 * inside test) that hold a block that hurts inside it; the highest first (a player clears what is before the eyes first),
 * then nearest the body's middle.
 */
export function hurtingCellsOfBox(read: Reader, pos: Vec3Like, width = 0.6, height = 1.8): Array<Vec3Like & { name: Exclude<HurtBlock, "pointed_dripstone"> }> {
  const h = width / 2;
  const e = 1e-3;
  const out: Array<Vec3Like & { name: Exclude<HurtBlock, "pointed_dripstone"> }> = [];
  for (let x = Math.floor(pos.x - h + e); x <= Math.floor(pos.x + h - e); x++) {
    for (let y = Math.floor(pos.y + e); y <= Math.floor(pos.y + height - e); y++) {
      for (let z = Math.floor(pos.z - h + e); z <= Math.floor(pos.z + h - e); z++) {
        const name = hurtsInside(read(x, y, z));
        if (name) out.push({ x, y, z, name });
      }
    }
  }
  const off = (c: Vec3Like): number => Math.hypot(c.x + 0.5 - pos.x, c.z + 0.5 - pos.z);
  return out.sort((a, b) => b.y - a.y || off(a) - off(b));
}

/** 16n (pure): the upward dripstone tip the body stands on (a part of its box over the tip's cell, the feet on its top), or null. */
export function tipUnderFeet(read: Reader, pos: Vec3Like, width = 0.6): Vec3Like | null {
  const h = width / 2 - 1e-3;
  const y = Math.floor(pos.y - 0.05);
  for (const [dx, dz] of [[0, 0], [-h, -h], [h, -h], [-h, h], [h, h]]) {
    const x = Math.floor(pos.x + dx);
    const z = Math.floor(pos.z + dz);
    if (isUpwardTip(read(x, y, z))) return { x, y, z };
  }
  return null;
}

/** 16n (pure): a worn piece of leather armour (the game's freeze_immune_wearables): no freezing in powder snow. */
export function freezeImmune(worn: ReadonlyArray<string | null | undefined>): boolean {
  return worn.some((name) => !!name && FREEZE_IMMUNE.has(name));
}

export interface HurtRead {
  now: number;
  /** The hurting blocks of the box's cells (hurtingCellsOfBox). */
  cells: ReadonlyArray<{ name: HurtBlock }>;
  /** An upward dripstone tip under the feet. */
  tipUnder: boolean;
  /** A leather piece worn (powder snow only). */
  immune: boolean;
  /** The body's frozen ticks as the server sent them (null: not read). */
  ticksFrozen: number | null;
  /** How long the box has been in powder snow by the reflexes' watch. */
  insideMs: number;
  /** A walk moves the body (the pathfinder, or the keys held). */
  walking: boolean;
  /** The farthest the body was from where it is now within HURT_WINDOW_MS (the reflexes' samples). */
  moved: number;
  /** The body's recent hurts by their damage type. */
  hurts: ReadonlyArray<{ t: number; type: string }>;
}

/**
 * 16n (pure): the block to get out of now and the reflex's words, or null. Powder snow by the frost (FREEZE_AT_TICKS
 * standing, FREEZE_WALKING_TICKS walking; the watch's time when no ticks are read); a cactus, a bush or a rose by its hurt
 * (one within HURT_RECENT_MS standing; walking, HURTS_WALKING within HURT_WINDOW_MS with the body stuck within STUCK_MOVE; 17d,
 * hurtingBlockKnobs.cactusFirst: a cactus by its one prick walking too); a dripstone tip under the feet by a
 * fall onto it (a stalagmite hurt within HURT_RECENT_MS).
 */
export function hurtingBlockCut(r: HurtRead): { block: HurtBlock; why: string } | null {
  const has = (name: HurtBlock): boolean => r.cells.some((c) => c.name === name);
  if (has("powder_snow") && !r.immune) {
    const at = r.walking ? FREEZE_WALKING_TICKS : FREEZE_AT_TICKS;
    const ms = r.walking ? FREEZE_WALKING_MS : FREEZE_AT_MS;
    if (r.ticksFrozen !== null && r.ticksFrozen >= at) return { block: "powder_snow", why: `freezing in powder snow (frozen ${Math.min(r.ticksFrozen, TICKS_TO_FREEZE)} of ${TICKS_TO_FREEZE} ticks${r.ticksFrozen >= TICKS_TO_FREEZE ? ": freeze damage every 2 s" : ""}${r.walking ? ", walking" : ""})` };
    if (r.ticksFrozen === null && r.insideMs >= ms) return { block: "powder_snow", why: `in powder snow ${(r.insideMs / 1000).toFixed(1)} s: freezing` };
  }
  for (const block of ["cactus", "sweet_berry_bush", "wither_rose"] as const) {
    if (!has(block)) continue;
    const type = HURT_OF[block];
    const recent = r.hurts.filter((h) => h.type === type && r.now - h.t <= HURT_RECENT_MS).length;
    const window = r.hurts.filter((h) => h.type === type && r.now - h.t <= HURT_WINDOW_MS).length;
    // 17d (hurtingBlockKnobs.cactusFirst): the cactus at its first prick, walking as standing.
    const first = block === "cactus" && hurtingBlockKnobs.cactusFirst;
    if (r.walking && first && recent >= 1) return { block, why: `hurt by the cactus it is in (${window} in ${HURT_WINDOW_MS / 1000} s, walking: out at the first prick)` };
    if (r.walking ? window >= HURTS_WALKING && r.moved < STUCK_MOVE : recent >= 1) return { block, why: `hurt by the ${block.replaceAll("_", " ")} it is in (${window} in ${HURT_WINDOW_MS / 1000} s${r.walking ? `, a walk stuck within ${r.moved.toFixed(1)}` : ""})` };
  }
  if (r.tipUnder && r.hurts.some((h) => h.type === "stalagmite" && r.now - h.t <= HURT_RECENT_MS)) return { block: "pointed_dripstone", why: "fell onto a pointed dripstone's tip and stands on it" };
  return null;
}

/**
 * 16n (pure): the nearest stand within STAND_RING of the feet (on the feet's level, or a step up or down) where the body is
 * clear of every hurting block and of fire and lava (its box at the cell's middle, a little wider), on a full floor that is
 * no hurting block (nor magma, a campfire or a dripstone), with room for the body; or null.
 */
export function clearStandNear(read: Reader, pos: Vec3Like): Vec3 | null {
  const fx = Math.floor(pos.x);
  const fy = Math.floor(pos.y + 0.2);
  const fz = Math.floor(pos.z);
  const BAD = /^(lava|fire|soul_fire|water|magma_block|campfire|soul_campfire|pointed_dripstone|cactus|sweet_berry_bush|wither_rose|powder_snow|cobweb)$/;
  const passable = (c: CellRead | null): boolean => !!c && (c.boundingBox ?? "empty") === "empty" && !BAD.test(c.name);
  const clearBox = (cx: number, cy: number, cz: number): boolean => {
    const h = 0.3 + 0.1;
    for (let x = Math.floor(cx + 0.5 - h); x <= Math.floor(cx + 0.5 + h); x++) {
      for (let z = Math.floor(cz + 0.5 - h); z <= Math.floor(cz + 0.5 + h); z++) {
        for (let y = cy; y <= cy + 1; y++) {
          const c = read(x, y, z);
          if (c && BAD.test(c.name) && c.name !== "water") return false;
        }
      }
    }
    return true;
  };
  let best: { cell: Vec3; d: number } | null = null;
  for (let dx = -STAND_RING; dx <= STAND_RING; dx++) {
    for (let dz = -STAND_RING; dz <= STAND_RING; dz++) {
      for (const dy of [0, 1, -1]) {
        const x = fx + dx;
        const y = fy + dy;
        const z = fz + dz;
        const floor = read(x, y - 1, z);
        if (!floor || floor.boundingBox !== "block" || BAD.test(floor.name)) continue;
        if (!passable(read(x, y, z)) || !passable(read(x, y + 1, z))) continue;
        if (dy === 1 && !passable(read(fx, fy + 2, fz))) continue;
        if (!clearBox(x, y, z)) continue;
        const d = Math.hypot(x + 0.5 - pos.x, z + 0.5 - pos.z) + Math.abs(dy) * 0.5;
        if (!best || d < best.d) best = { cell: new Vec3(x, y, z), d };
      }
    }
  }
  return best?.cell ?? null;
}

// ---- the body ------------------------------------------------------------------------------------------------------

/** The body's reader of cells (name, collision, properties). */
export function readerOf(bot: Pick<Bot, "blockAt">): Reader {
  return (x, y, z) => {
    const b = bot.blockAt(new Vec3(x, y, z)) as (Block & { getProperties?: () => Record<string, unknown> }) | null;
    return b ? { name: b.name, boundingBox: b.boundingBox, props: b.getProperties?.() ?? {} } : null;
  };
}

/** The body's hurting cells now (hurtingCellsOfBox). */
export function hurtingCellsNow(bot: Pick<Bot, "entity" | "blockAt">): Array<Vec3Like & { name: HurtBlock }> {
  if (!bot.entity) return [];
  return hurtingCellsOfBox(readerOf(bot), bot.entity.position, bot.entity.width || 0.6, bot.entity.height || 1.8);
}

/** The body's frozen ticks as the server sent them (entity data ticks_frozen), or null. */
export function ticksFrozenOf(bot: Bot): number | null {
  const keys = (bot.registry?.entitiesByName as Record<string, { metadataKeys?: string[] } | undefined> | undefined)?.player?.metadataKeys;
  const i = keys ? keys.indexOf("ticks_frozen") : 7;
  const v = (bot.entity as unknown as { metadata?: unknown[] } | undefined)?.metadata?.[i < 0 ? 7 : i];
  return typeof v === "number" ? v : null;
}

/** A leather piece worn now (the armour slots 5 to 8). */
export function freezeImmuneNow(bot: Bot): boolean {
  const slots = bot.inventory?.slots ?? [];
  return freezeImmune([5, 6, 7, 8].map((i) => slots[i]?.name));
}

const TYPE_NAMES = new Map(Object.entries(DAMAGE_TYPE_IDS).map(([name, id]) => [id, name]));
const hurtsOf = new WeakMap<Bot, Array<{ t: number; type: string }>>();

/** The body's hurts of the blocks' damage types from the server's damage_event, from the first call on (once per bot). */
export function hurtTypesOf(bot: Bot): Array<{ t: number; type: string }> {
  if (!hurtsOf.has(bot)) {
    hurtsOf.set(bot, []);
    (bot._client as unknown as { on?: (e: string, f: (p: { entityId: number; sourceTypeId: number }) => void) => void } | undefined)?.on?.("damage_event", (p) => {
      if (!bot.entity || p.entityId !== bot.entity.id) return;
      const type = TYPE_NAMES.get(p.sourceTypeId);
      if (!type) return;
      const now = Date.now();
      const list = (hurtsOf.get(bot) ?? []).filter((h) => now - h.t <= 10_000);
      list.push({ t: now, type });
      hurtsOf.set(bot, list);
    });
  }
  return hurtsOf.get(bot) ?? [];
}

const insideSince = new WeakMap<Bot, number>();
const samplesOf = new WeakMap<Bot, Array<{ t: number; p: Vec3 }>>();

/** A walk moves the body: the pathfinder's, or the movement keys held (ghastDodge.ts walkingNow's reading; 20e2: webCut.ts too). */
export function walkingOf(bot: Bot): boolean {
  const c = (bot as unknown as { controlState?: Record<string, boolean> }).controlState;
  return !!bot.pathfinder?.isMoving?.() || !!(c && (c.forward || c.back || c.left || c.right));
}

/**
 * 16n: the reflexes' read each tick (hurtingBlockCut on the body), the watch of the time in powder snow kept here; null with
 * the knob off.
 */
export function hurtingBlockNow(bot: Bot): { block: HurtBlock; why: string } | null {
  let cut: { block: HurtBlock; why: string } | null = null;
  if (hurtingBlockKnobs.on && bot.entity) {
    const cells = hurtingCellsNow(bot);
    const now = Date.now();
    const powder = cells.some((c) => c.name === "powder_snow");
    if (!powder) insideSince.delete(bot);
    else if (!insideSince.has(bot)) insideSince.set(bot, now);
    const tipUnder = !!bot.entity.onGround && tipUnderFeet(readerOf(bot), bot.entity.position, bot.entity.width || 0.6) !== null;
    const here = bot.entity.position.clone();
    const samples = (samplesOf.get(bot) ?? []).filter((s) => now - s.t <= HURT_WINDOW_MS);
    samples.push({ t: now, p: here });
    samplesOf.set(bot, samples);
    const hurts = hurtTypesOf(bot);
    if (cells.length > 0 || tipUnder) cut = hurtingBlockCut({
      now,
      cells,
      tipUnder,
      immune: freezeImmuneNow(bot),
      ticksFrozen: ticksFrozenOf(bot),
      insideMs: powder ? now - (insideSince.get(bot) ?? now) : 0,
      walking: walkingOf(bot),
      moved: Math.max(0, ...samples.map((s) => s.p.distanceTo(here))),
      hurts
    });
  }
  return cut;
}

/** The carried tool that digs `block` faster than the hand (a shovel for powder snow), or null. */
function fasterTool(bot: Bot, block: Block): string | null {
  const effects = bot.entity.effects;
  let best: { name: string; ms: number } | null = null;
  const hand = block.digTime(null, false, false, false, [], effects);
  for (const item of bot.inventory.items()) {
    if (!/_(shovel|pickaxe|axe|hoe)$/.test(item.name)) continue;
    const ms = block.digTime(item.type, false, false, false, [], effects);
    if (ms < hand && (!best || ms < best.ms)) best = { name: item.name, ms };
  }
  return best?.name ?? null;
}

const at = (c: Vec3Like): string => `(${c.x}, ${c.y}, ${c.z})`;

/** Broken by hand in a moment (a player clears it): powder snow (0.4 s), a bush and a rose (at once). */
const BROKEN = new Set<HurtBlock>(["powder_snow", "sweet_berry_bush", "wither_rose"]);

/**
 * 16n: out of the hurting block where the body is, as a player gets out: powder snow, a bush or a rose in the box's cells
 * broken, the body still (down to its floor first: it sinks through powder snow), again if it sank into more
 * (BREAK_ROUNDS); from a cactus and off a dripstone tip a step onto the nearest clear stand (clearStandNear). Its words:
 * "out of the ..." or "still ...".
 */
export async function outOfHurtingBlock(ctx: ActionContext, block: HurtBlock): Promise<string> {
  const { bot } = ctx;
  const t0 = Date.now();
  const what = block.replaceAll("_", " ");
  const s = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  bot.clearControlStates();
  if (BROKEN.has(block)) {
    await waitFor(ctx, () => bot.entity.onGround, 1500, 25);
    const dug: string[] = [];
    const failed: string[] = [];
    for (let round = 0; round < BREAK_ROUNDS && !ctx.signal.aborted; round++) {
      const cells = hurtingCellsNow(bot).filter((c) => BROKEN.has(c.name));
      if (cells.length === 0) break;
      for (const c of cells) {
        const b = bot.blockAt(new Vec3(c.x, c.y, c.z));
        if (!b || b.name !== c.name) continue;
        try {
          await ctx.hand.run(async () => {
            const tool = fasterTool(bot, b);
            if (tool) await equipUnlocked(ctx, tool);
            bot.clearControlStates();
            await guarded(ctx, bot.dig(b, true), { timeoutMs: bot.digTime(b) + 4000, cancel: () => bot.stopDigging(), what: `breaking the ${c.name.replaceAll("_", " ")} at ${at(c)}` });
          });
          dug.push(`${c.name.replaceAll("_", " ")} at ${at(c)}`);
        } catch (error) {
          if (ctx.signal.aborted) throw error;
          failed.push(`${at(c)}: ${error instanceof Error ? error.message : String(error)}`.slice(0, 160));
        }
      }
      await waitFor(ctx, () => bot.entity.onGround, 1000, 25);
    }
    const left = hurtingCellsNow(bot).filter((c) => BROKEN.has(c.name));
    if (left.length === 0) return `out of the ${what}: broke ${dug.length} round the body (${dug.join(", ") || "none: it was out"}) in ${s()} s, standing at ${at(bot.entity.position.floored())}`;
    return `still in ${what} at ${left.map(at).join(", ")} after ${s()} s (broke ${dug.length}${failed.length ? `; not broken: ${failed.join("; ")}` : ""})`;
  }
  const read = readerOf(bot);
  const stand = clearStandNear(read, bot.entity.position);
  if (!stand) return `still at the ${what}: no stand clear of it within ${STAND_RING} on foot, ${s()} s`;
  const clearNow = (): boolean => hurtingCellsNow(bot).length === 0 && tipUnderFeet(read, bot.entity.position, bot.entity.width || 0.6) === null;
  const walked = await walkToCell(ctx, stand, { ms: 4000, sprint: false, precise: true, done: (atCell) => atCell && clearNow() });
  if (clearNow()) return `away from the ${what}: a step to ${at(stand)} (${walked}) in ${s()} s`;
  return `still at the ${what} after the step to ${at(stand)} (${walked}), ${s()} s`;
}
