// Round 11r (docs/phases/11r.md), the owner's word (2026-11-27): the walks between the pillars and the portal are made
// when the dragon is not about to land. A dragon sitting on the portal charges, at its scan's end, whoever it has seen
// beyond its 20 (dragonCharge.ts): standing at the pillars that is the hole's (charge_hole); half way across the island
// (g3few8-2: the portal fight's walk in from 39 began 2.1 s into the scan and was charged at 27, thrown 120 blocks) or up
// a tower it is no place to be met.
//
// Imports nothing of dragonSight.ts or dragonCharge.ts: dragonFight.ts uses it, and dragonSight.ts reads dragonFight.ts's
// constants as it loads.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import { sleep, throwIfAborted, type ActionContext } from "./context";
import { dragonPhase, isDragon } from "./dragon";
import { stopNavigation } from "./nav";
import { beginWait } from "./standstill";

export const walkKnobs = {
  /** The body's own walks and climbs (smashCrystal, the portal fight) timed by the landings; off: the line's (DRAGON_WALK_TIMING=off). */
  timing: (process.env.DRAGON_WALK_TIMING ?? "on").trim().toLowerCase() !== "off"
};

/** Flying in to land (2), landing (3) and sitting (5, 6, 7). */
export const LANDING_OR_SITTING: ReadonlySet<number> = new Set([2, 3, 5, 6, 7]);
const SCANNING = 6;
/** The scan's 100 ticks, and its reach: within 20 of the dragon, 10 up or down, 16 for a sneaking player (the game's; dragonSight.ts). */
export const SCAN_MS = 5000;
const SCAN_REACH = 20;
const SCAN_DY = 10;
const SNEAK_VISIBILITY = 0.8;
/** A way within this of the portal's middle across runs between the pillars (42 out) and the portal: the scan's 20 and a margin. */
export const PORTAL_WAYS = 25;
/** A walk in during a scan reaches its 20 at this speed (blocks a second, walking; the pathfinder sprints at 5.6). */
export const WALK_SPEED = 4.3;
/** Inside the scan's 20 by this much (it sits up to a block off the perch). */
const SCAN_MARGIN = 1.5;

function dragonIn(bot: Bot): Entity | null {
  if (normalizeDimension(bot.game?.dimension) !== "the_end") return null;
  return Object.values(bot.entities).find((e) => isDragon(e) && !!e.position) ?? null;
}

/** Whether the straight way from `from` to `to` comes within `radius` of the portal's middle across (pure). */
export function wayNearPortal(from: Vec3Like, to: Vec3Like, radius = PORTAL_WAYS): boolean {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const len2 = dx * dx + dz * dz;
  const t = len2 > 0 ? Math.max(0, Math.min(1, -(from.x * dx + from.z * dz) / len2)) : 0;
  return Math.hypot(from.x + dx * t, from.z + dz * t) <= radius;
}

/** The dragon flying in to land, landing or sitting on the portal: its phase, null when it is not (or not known). */
export function landingPhase(bot: Bot): number | null {
  const dragon = dragonIn(bot);
  const phase = dragon ? dragonPhase(bot, dragon) : null;
  return phase !== null && LANDING_OR_SITTING.has(phase) ? phase : null;
}

const PHASE_WORDS: Record<number, string> = { 2: "flying in to land", 3: "landing", 5: "sitting and breathing", 6: "sitting and looking about", 7: "sitting and roaring" };

/**
 * mc.smashCrystal's walk to a tower's foot when it runs between the pillars and the portal (`to` given), or its climb
 * from the ground (no `to`), while the dragon lands or sits: why it waits, null to go. The climbs during landings were
 * g3few8-2's at 382 s and 440 s (both down again before the charge that came).
 */
export function walkHeld(bot: Bot, to?: Vec3Like): string | null {
  if (!walkKnobs.timing || !bot.entity) return null;
  const phase = landingPhase(bot);
  if (phase === null) return null;
  if (to && !wayNearPortal(bot.entity.position, to)) return null;
  return `the dragon is ${PHASE_WORDS[phase] ?? `in phase ${phase}`} on the exit portal: ${to ? "the walk between the pillars and the portal" : "the climb up the tower"} waits until it flies again (a sitting dragon charges whoever it has seen beyond 20 at its scan's end)`;
}

/** Waits while `held` says why (a real wait: the standstill watch lets it be), at most `limitMs`; the time waited and why. */
export async function waitOutLanding(ctx: ActionContext, held: () => string | null, limitMs = 90000): Promise<{ ms: number; why: string | null }> {
  const { bot } = ctx;
  const first = held();
  if (!first) return { ms: 0, why: null };
  const t0 = Date.now();
  stopNavigation(bot);
  const end = beginWait(bot, first, () => held() !== null);
  try {
    while (held() && Date.now() - t0 < limitMs) {
      throwIfAborted(ctx);
      await sleep(ctx, 250);
    }
  } finally {
    end();
  }
  return { ms: Date.now() - t0, why: first };
}

/**
 * The portal fight's walk in under the sitting dragon's head (dragonFight.ts), pure: while it scans (6, begun at
 * `scanSince`) with the feet beyond its 20, the walk goes only when it reaches the 20 before the scan's end; else the bot
 * holds where it stands, the charge at the scan's end the hole's. True: walk in.
 */
export function walkInInTime(feet: Vec3Like, dragon: Vec3Like, phase: number | null, scanSince: number | null, now = Date.now(), sneak = false): boolean {
  if (!walkKnobs.timing || phase !== SCANNING || scanSince === null) return true;
  const distance = Math.hypot(feet.x - dragon.x, feet.y - dragon.y, feet.z - dragon.z);
  const reach = SCAN_REACH * (sneak ? SNEAK_VISIBILITY : 1);
  if (distance <= reach && Math.abs(feet.y - dragon.y) <= SCAN_DY) return true;
  const left = (scanSince + SCAN_MS - now) / 1000;
  return (distance - (reach - SCAN_MARGIN)) / WALK_SPEED <= left;
}
