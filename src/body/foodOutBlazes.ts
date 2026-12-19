// Round 19e2 (docs/phases/19e2.md): on the FOOD OUT walk the defend keeps off blazes, the shield only. A follow-up of 19e
// (bastion.ts fortressFoodKnobs, docs/phases/19e.md). z19g-s8 (snap-e8efd24d, server 8, 243.6 min, "fireballed by Blaze" at
// (-803, 58, 562), full iron, 1 rod, 16 pearls, no food): the blaze cage at the spawner (-818, 58, 516) stopped for food at
// 233.9 ("7 meals left, 8 kept for the way out and back to the portal"); the walk to the portal (-682, 71, 598) ran past the
// fortress's second spawner (-805, 58, 560) and stayed there: from the FOOD OUT to the death 23 programs cut, 11 of them by
// the defend at a blaze within its 3.5 ("blaze 3.3 blocks away" ... "the blaze went out of reach after 1 hits", again and
// again: a blaze hovers off after a blow), each cut the walk's end and the model's next walk off from beside the spawner again;
// the fights and the fire ate the 7 meals (the last at 240.9), and with none left the break-off's walls healed nothing.
// 19e locks the fortress at FOOD OUT and refuses the model's walks deeper in; its open point 2 was this round: the reflexes
// still met every blaze at hand on the way out.
//
// The owner's word on FOOD OUT (2026-12-03, translated): "he leaves the fortress as fast as possible, as when he has
// all the blaze rods, without seeking fights". On 19e's question (2026-12-04): yes, on a FOOD OUT walk the defend
// stands back from blazes and keeps only the guard's shield.
//
// So, narrowly (blazes and FOOD OUT only; foodOutBlazeKnobs.standBack): in the Nether at FOOD OUT (netherOut.ts outLatched: this
// visit's meals under the mark of the way back, latched; 19e's lock reads the same), while the program's mc.goTo is under way
// (calls.ts callsInFlight: the walk the FOOD OUT line asks for, its plans and legs included; the keys alone, ghastDodge.ts
// walkingNow, let go between a walk's legs, and the server drill's first try cut the walk there twice in 20 s), a blaze at hand
// is not the defend reflex's: no stand at it, no cut of the walk. The guard's shield beside the program stays as it was (reflexes.ts
// shieldBeside: up toward a fireball coming or a burst due, down between); a mob of another kind at hand is the defend's as
// before. Everything else stays: between programs or beside a program that does not walk, the defend as before (the shield
// rule of the owner for a shooter at hand: the shield up while a shot comes, the sword between); the low-health rules (the
// break-off's walls, fight_close at hand, the flight: the owner's "only when critical, wall in and heal"); the cage's own
// rules (its farm and its build return before the defend); off_blaze_rim at a deadly edge.
// A blaze striking at hand with no way on (the owner's shield rule again): one that struck the bot within STRUCK_MS while the
// walk got no block on for WALK_ON_MS of its being at hand (a walk wedged, a plan standing) is the defend's as before.
//
// Round 19e3 (docs/phases/19e3.md), the owner's word of 2026-12-04 on 19e2's question 3: the rods' walk out (14l, all
// the rods in hand) gets the same rule. The traces: with all 7 rods carried the walk out of the fortress was cut by the defend at
// a blaze at hand again and again (z20b-s2 at 79.4 min: the hunt's walk out of the fortress first back past the spawner, "blaze
// 2.4 blocks away" and "attacked by blaze", 20 to 15.4; z16c-s3, z16d-s5, z16h-s9, z16a-s1r, z15d-s4: 3 to 5 cuts each at
// 93 to 330 min, "the blaze went out of reach after 1 hits"). So (foodOutBlazeKnobs.rods): in the Nether with all the rods
// carried (FORTRESS_ZONE_RODS by runItems.ts rodsOf, 14l's lock: powder and eyes count back), while the program's mc.goTo is
// under way or the hunt's walk out of the fortress first (pearlHunt.ts leaveFortress, noteWalkOut here), a blaze at hand is
// not the defend's, the guard's shield beside the walk, the fallback as above. A program's other moving calls (gatherFood,
// collect, the hunt's search and its walks after the walk out) as before.
import type { Bot } from "mineflayer";
import { rodsOf } from "../core/runItems";
import { countInventory, normalizeDimension } from "../core/worldState";
import { FORTRESS_ZONE_RODS } from "./bastion";
import { outLatched } from "./netherOut";
import { recentHits } from "./threats";

/**
 * 19e2: the round's switch (FOODOUT19E2=off: the line, every blaze at hand the defend's as before). 19e3: `rods`, the rods' walk
 * out the same (RODSOUT19E3=off: the line, as 19e2 left it).
 */
export const foodOutBlazeKnobs = { standBack: process.env.FOODOUT19E2 !== "off", rods: process.env.RODSOUT19E3 !== "off" };

/** 19e3: the hunt's walk out of the fortress first under way (pearlHunt.ts leaveFortress), per bot: how many. */
const walkingOut = new WeakMap<Bot, number>();

/** 19e3: the hunt's walk out of the fortress first begins (true) or ends (false) (pearlHunt.ts leaveFortress). */
export function noteWalkOut(bot: Bot, on: boolean): void {
  const n = (walkingOut.get(bot) ?? 0) + (on ? 1 : -1);
  if (n > 0) walkingOut.set(bot, n);
  else walkingOut.delete(bot);
}

/** 19e3: whether the hunt's walk out of the fortress first is under way. */
export function walkingOutNow(bot: Bot): boolean {
  return (walkingOut.get(bot) ?? 0) > 0;
}

/** A blaze that struck the bot (its punch or its fireball) this recently counts as striking. */
export const STRUCK_MS = 3000;
/** The walk goes on while it got a block on within this long (with the shield up a walk goes at a fifth: a block in some 1.2 s). */
export const WALK_ON_MS = 2500;

/** 19e2 (pure): what the defend does with a blaze at hand: stands back from it (the walk on, the shield beside it), or as before. */
export interface StandBackRead {
  on: boolean;
  /** The mob's kind. */
  name: string;
  /** In the Nether at FOOD OUT (outLatched). */
  foodOut: boolean;
  /** A program's mc.goTo is under way (callsInFlight). */
  walking: boolean;
  /** 19e3: all the rods carried in the Nether, the knob `rods` on (unset: no). */
  rods?: boolean;
  /** 19e3: the hunt's walk out of the fortress first under way (unset: no). */
  walkingOut?: boolean;
  /** The mob struck the bot within STRUCK_MS. */
  struck: boolean;
  /** Since when the walk got no block on (the last block walked, or the start of this blaze's being stood back from), ms. */
  stillMs: number;
}

/** 19e2 (pure): true when the defend stands back from this mob now. */
export function standsBackFrom(r: StandBackRead): boolean {
  if (!r.on || r.name !== "blaze") return false;
  // FOOD OUT on the program's mc.goTo; 19e3: all the rods on it or on the hunt's walk out.
  if (!((r.foodOut && r.walking) || (r.rods === true && (r.walking || r.walkingOut === true)))) return false;
  // Striking at hand with no way on: the shield rule's fight, as before.
  return !(r.struck && r.stillMs > WALK_ON_MS);
}

/** Per bot: since when the defend stands back (the stretch of ticks it did, a gap of more than GAP_MS ends it), and the last trace line. */
const stretches = new WeakMap<Bot, { since: number; at: number; told: Map<number, number> }>();
const GAP_MS = 600;
/** The trace's line (the "food_out_blaze" event) for one blaze at most this often. */
const TELL_EVERY_MS = 5000;

/**
 * 19e2: the defend's reading for this tick, read lazily (FOOD OUT only once a blaze is the candidate): true for a blaze at hand
 * it stands back from. `walking`: a program's mc.goTo under way; `walkedAt`: when the bot last got a block on (the reflexes' trail).
 * 19e3: `out`, the hunt's walk out of the fortress first under way (walkingOutNow); with all the rods carried that walk too.
 */
export function standBackOf(bot: Bot, walking: boolean, walkedAt: number | null, now = Date.now(), out = false): (e: { id: number; name: string; distance?: number }) => boolean {
  let foodOut: boolean | null = null;
  let rods: boolean | null = null;
  return (e) => {
    if (!foodOutBlazeKnobs.standBack || e.name !== "blaze" || !(walking || out)) return false;
    const nether = normalizeDimension(bot.game?.dimension) === "the_nether";
    foodOut ??= nether && walking && outLatched(bot) !== null;
    rods ??= foodOutBlazeKnobs.rods && nether && rodsOf(countInventory(bot.inventory?.slots ?? [])) >= FORTRESS_ZONE_RODS;
    if (!foodOut && !rods) return false;
    let s = stretches.get(bot);
    if (!s || now - s.at > GAP_MS) {
      s = { since: now, at: now, told: s?.told ?? new Map() };
      stretches.set(bot, s);
    }
    s.at = now;
    const struck = recentHits(bot, STRUCK_MS, now).some((h) => h.id === e.id);
    const stillMs = now - Math.max(walkedAt ?? 0, s.since);
    const back = standsBackFrom({ on: true, name: e.name, foodOut, walking, rods, walkingOut: out, struck, stillMs });
    // The trace's line: each blaze left to the walk once in TELL_EVERY_MS; one fought for striking with no way on, each time.
    if (!back || now - (s.told.get(e.id) ?? 0) >= TELL_EVERY_MS) {
      s.told.set(e.id, now);
      if (s.told.size > 32) s.told.delete(s.told.keys().next().value as number);
      const p = bot.entity?.position;
      const where = p ? ` at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})` : "";
      const blaze = `a blaze #${e.id}${e.distance !== undefined ? ` ${e.distance} blocks away` : ""}`;
      // 19e3: the lock named: FOOD OUT, or all the rods (the rods' walk out).
      const lock = foodOut ? "FOOD OUT" : `all the rods (${walking ? "mc.goTo" : "the hunt's walk out"})`;
      (bot as unknown as { emit(event: string, data: unknown): void }).emit("food_out_blaze", back ? `${lock}: ${blaze} left to the walk${where} (no defend, the shield beside it)${struck ? ", it struck the bot" : ""}` : `${lock}: ${blaze} struck the bot${where} with the walk getting no block on for ${(stillMs / 1000).toFixed(1)} s: the defend's (the shield rule)`);
    }
    return back;
  };
}

/**
 * 19e3 (spawnerWalk.ts): the walk out's lock in the Nether, or null: "FOOD OUT" (netherOut.ts outLatched, 19e's), or "all the
 * rods" (FORTRESS_ZONE_RODS carried by runItems.ts rodsOf, 14l's).
 */
export function walkOutLockOf(bot: Bot): "FOOD OUT" | "all the rods" | null {
  if (normalizeDimension(bot.game?.dimension) !== "the_nether") return null;
  if (outLatched(bot) !== null) return "FOOD OUT";
  return rodsOf(countInventory(bot.inventory?.slots ?? [])) >= FORTRESS_ZONE_RODS ? "all the rods" : null;
}

/** For the tests: forgets the stretch and the trace's lines. */
export function forgetStandBack(bot: Bot): void {
  stretches.delete(bot);
}
