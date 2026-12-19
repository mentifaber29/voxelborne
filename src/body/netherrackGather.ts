// Round 20b2 (docs/phases/20b2.md), the owner's word of 2026-12-04 on 20b's question whether the way into the Nether
// should ask for a least count of fire-proof blocks: "no, no gate for solid blocks, in the nether he gets netherrack anyway,
// or if not he should gather some there". Where the Nether's walks run short of them is the walk in legs (walkLegs.ts builtLegOnce): a leg's lava bridge, or the
// crossing 20b counts it into, wants more blocks than are carried, and the walk ends on the shore ("the blocks to bridge with
// are out ...: mine more ..."). The traces of the z18 to z20 batches have it seven times in the Nether, every one with
// netherrack about but one: z20c-s3 at 129.3 min (a bridge of 5 north, 0 carried), z19b-s2 at 165.3 (a bridge of 25 south, 7
// carried: the model's two mc.collect("netherrack", 24) then brought 38 in 46 s, its next goTo took a bridge of 2 west and was
// cut by off_magma, the same goTo again reached the portal at 169.1), z18g-s8 at 164.1 (18 west, 21 carried), z20a-s1 at 284.7
// (32 west, 13 carried, inside a fortress: no netherrack in sight). Each cost the model a turn or more to gather what a player
// takes from the rock beside the lava.
// So there, in the Nether, with a pickaxe, the walk gathers the netherrack the leg wants itself, near and safe, and goes on:
//   - only when the gather makes the leg go: what the bridge and its crossing want (the lava bridge's verdict: the bridge and
//     its reserve of 8, 16 at least; 20b's crossing to its far side and the reserve) is within GATHER_MAX more netherrack. A sea
//     wider than that (z20b-s2's spit: the far side more than 168 off with 138 carried) gathers nothing: the walk ends on the
//     shore as 20b has it, its words naming both ways on (netherrackKnobs.wayRound, the owner's third answer);
//   - only where the bridge could go but for the blocks: the walk calm, the leg's bridges allowed, the verdict's other rules
//     (health, a bridge given up a minute ago, a shot or a mob) holding;
//   - near: mc.collect's own search within GATHER_WITHIN of where the bot stands (the model took 16 to 32), for GATHER_MS at
//     most; safe: mc.collect's rules (no block lava touches, none whose drop falls into the lava, the nearest dry block first,
//     the floor never dug from under the feet over a drop) and in the vanilla profile only blocks in sight, as the model's;
//   - the gather is a leg of the walk (walkLegs.ts walkInLegs: its "walk_leg" line says what was gathered): the walk then weighs
//     its way again from where the gather left the bot, its plan and the plan with lava bridges first (z19b-s2's next goTo
//     after the model's gather took a bridge of 2 west, not the 25 south), the straight legs last. One gather a leg, none in
//     the leg right after one, so a gather that brought too little ends the walk on the shore with the words of both ways on.
// netherrackKnobs.gather off: the walk ends on the shore as before (the server test's line).
import type { Bot } from "mineflayer";
import { normalizeDimension } from "../core/worldState";
import { collect } from "./blocks";
import type { ActionContext } from "./context";
import { inSightOnly, perceptionOf, seenNow } from "./perception";

export const netherrackKnobs = {
  /** 20b2: the walk's leg short of blocks in the Nether gathers netherrack near and goes on. */
  gather: true,
  /** 20b2, the owner's third answer: the walk's words when the blocks are out name both ways on: mine more, or a way round. */
  wayRound: true
};

/** A leg's gather looks this far from where the bot stands (mc.collect's maxDistance). */
export const GATHER_WITHIN = 24;
/** At most this many more netherrack than carried make a leg go; a sea wider than that is no gather's. */
export const GATHER_MAX = 64;
/** And a few more than the leg wants, for the drops a dig loses. */
export const GATHER_MARGIN = 4;
/** A gather takes this long at most (ms), and no longer than the walk has left. */
export const GATHER_MS = 90_000;

/** 20b2: what the walk says when the blocks to bridge with are out (the line's words with netherrackKnobs.wayRound off). */
export function blocksOutWords(): string {
  return netherrackKnobs.wayRound
    ? "mine more netherrack or cobblestone (a pickaxe digs them anywhere) and walk on, the bridges built so far stay; or look for a way round the lava"
    : "mine more (netherrack, cobblestone: a pickaxe digs them anywhere), then walk on: the bridges built so far stay";
}

type Items = ReadonlyArray<{ name: string; count: number }>;

/** Netherrack carried. Pure. */
export function netherrackIn(items: Items): number {
  return items.reduce((n, i) => n + (i.name === "netherrack" ? i.count : 0), 0);
}

/**
 * 20b2: how many netherrack a leg gathers before its bridge (0: none): in the Nether, a pickaxe carried, the leg wanting `want`
 * blocks of one kind (the bridge's: lavaBridge.ts bridgeBlocks) with `carried` of that kind, `netherrack` of it netherrack. None
 * when nothing is short, when `want` is null (the crossing out of a gather's reach), or when more than GATHER_MAX netherrack are
 * short; else the netherrack short and GATHER_MARGIN, GATHER_MAX at most. Pure.
 */
export function netherrackToGather(view: { dimension: string; pickaxe: boolean; want: number | null; carried: number; netherrack: number }): number {
  if (!netherrackKnobs.gather || normalizeDimension(view.dimension) !== "the_nether" || !view.pickaxe || view.want === null) return 0;
  if (view.carried >= view.want) return 0;
  const short = view.want - view.netherrack;
  if (short <= 0 || short > GATHER_MAX) return 0;
  return Math.min(GATHER_MAX, short + GATHER_MARGIN);
}

/** A pickaxe carried (the gather digs no netherrack by hand: the owner's rule, and a hand's dig drops nothing). */
export function pickaxeCarried(bot: Bot): boolean {
  return bot.inventory.items().some((i) => i.name.endsWith("_pickaxe"));
}

export interface Gathered {
  /** Netherrack more carried after the gather. */
  got: number;
  /** Why it stopped short, if it did (mc.collect's words, or its time). */
  why: string;
}

/**
 * 20b2: the gather's reason as the walk says it: whole clauses ("; " apart) up to `max` characters, mc.collect's asides in
 * brackets left out (the first clause always, cut if longer). strand12z's walk (z11x-s2's place) cut the reason at 120
 * characters inside "33 skipped because their drops ...", the clause that said why nothing came.
 */
export function gatherWhyWords(why: string, max = 200): string {
  const parts = why.replace(/ \([^()]*\)/g, "").split("; ").filter(Boolean);
  let out = (parts[0] ?? "").slice(0, max);
  for (const part of parts.slice(1)) {
    if (out.length + 2 + part.length > max) break;
    out += `; ${part}`;
  }
  return out;
}

/**
 * 20b2: `count` netherrack gathered within GATHER_WITHIN of the bot by mc.collect (its rules: dry, no lava touching, no drop
 * into the lava, the nearest first; in the vanilla profile only blocks in sight), `ms` at most (GATHER_MS). What came of it; an
 * abort of the walk's own is thrown.
 */
export async function gatherNetherrack(ctx: ActionContext, count: number, ms = GATHER_MS): Promise<Gathered> {
  const { bot } = ctx;
  const before = netherrackIn(bot.inventory.items());
  const stop = new AbortController();
  const follow = (): void => stop.abort(ctx.signal.reason);
  ctx.signal.addEventListener("abort", follow, { once: true });
  const timer = setTimeout(() => stop.abort("the gather's time"), ms);
  let why = "";
  try {
    await collect({ ...ctx, signal: stop.signal }, "netherrack", count, {
      maxDistance: GATHER_WITHIN,
      vein: false,
      ...(inSightOnly(perceptionOf(bot)) ? { seenBy: seenNow(bot) } : {})
    });
  } catch (error) {
    if (ctx.signal.aborted) throw error;
    why = stop.signal.aborted ? `out of its ${Math.round(ms / 1000)} s` : (error instanceof Error ? error.message : String(error)).slice(0, 200);
  } finally {
    clearTimeout(timer);
    ctx.signal.removeEventListener("abort", follow);
  }
  const got = Math.max(0, netherrackIn(bot.inventory.items()) - before);
  (bot as unknown as { emit(event: string, what: string): void }).emit("netherrack_gather", `${got} of ${count} netherrack gathered within ${GATHER_WITHIN}${why ? ` (${why})` : ""}`);
  return { got, why };
}

/** The gather the walk calls (a unit test puts its own in). */
export const gatherHooks = { gather: gatherNetherrack };
