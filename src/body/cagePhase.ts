// The blaze cage's phase (5w), read by the reflexes: while the cage's skill (blazeCage.ts) builds its
// room round a spawner and farms in it, the reflexes that would take the bot out of it or hold it
// still stand back (the owner's exception for this phase: no flight from a group, no climb or pillar,
// no break-off walls, no defend, fight, cover or guard of their own, no meal, no cleanup or gathering:
// the skill fights, eats, walls in at a real emergency and picks up the rods itself). Kept: what saves
// the bot's life whatever it does (lava, its head in a wall, air, a fall). One clear switch, set and
// cleared by the skill only.
// 21a (blazeCage.ts cageThroughKnobs.through, docs/phases/21a.md, the owner's word of 2026-12-06): `through` on the build's
// phase while the bot is armoured: the build goes straight through, the reflexes' flight from a group and their shield beside
// stand back too (the skill walls in under its mark itself).
// chk3c (docs/phases/chk3c.md; cageFireKnobs.own): the owner's word of 2026-12-03 (18j/18k): while the cage is built the reflexes
// do not act, not all of them and not sensitively; the one exception is low health (the skill's walls and heal). A fire in the
// bot's cells under the build's phase but outside the room (the thinning's spot, the way in, the walls' cells) cut the call
// with out_of_fire all the same (2 of chk3c's 41 line reps of the drill, at the thinning's spot; chk3b's fix 2 at the room's
// edge, whose next call began in the room and did not thin). Under the build's phase such a fire is the skill's too now: its fend punches it out
// first and its shots, meals and walks are cut for it (blazeCage.ts cutForFire); the reflex stands back for `ms` from the
// fire's first tick and comes as before when it is still there (the skill held elsewhere). CAGE_FIRE=off: the line (only the
// room's cells are the skill's, 5w).
// 27a (blazeCage.ts cageTowardBlazeKnobs.salvo, docs/phases/27a.md, the owner's word of 2026-12-12: the build stops for being shot
// at only where the bot stands to build): `salvo` on the build's phase while the build's own passes run; the reflexes' shield
// beside the program then stays down while the bot walks (salvoWalk): raised beside a walk it slows the walk to a fifth (15l),
// and under the blazes' salvos it was up the walk through (z27d's build; the drill's line: 3 s and more at the spawner's foot, the
// way up onto it not taken with the shield up). At the stand it comes up beside the skill's own shield to a shot as before.
import type { Bot } from "mineflayer";
import type { Box } from "./cagePlan";

export type CagePhaseName = "build" | "farm";

export interface CagePhase {
  phase: CagePhaseName;
  /** The room's air: inside it the skill puts out fires itself. */
  interior: Box;
  since: number;
  /** 21a: the build goes through (set by the skill armoured, cageThroughKnobs.through): no flight from a group, no shield beside. */
  through?: boolean;
  /** 27a: the build's own passes (blazeCage.ts cageTowardBlazeKnobs.salvo): no shield beside its walks (salvoWalk). */
  salvo?: boolean;
}

const phases = new WeakMap<Bot, CagePhase>();

/** chk3c: `own` on, a fire in the bot's cells under the build's phase is the skill's anywhere for `ms` (see the header). */
export const cageFireKnobs = { own: (process.env.CAGE_FIRE ?? "on").trim().toLowerCase() !== "off", ms: 1500 };

/**
 * chk3c (pure): whether a fire in the bot's cells is the cage's skill's now: in the room (5w), or (cageFireKnobs.own) under the
 * build's phase anywhere for `ms` from the fire's first tick (`inFireMs`); else the reflexes' out_of_fire.
 */
export function fireIsTheCages(cage: CagePhase | null, inside: boolean, inFireMs: number, knobs: { own: boolean; ms: number } = cageFireKnobs): boolean {
  if (!cage) return false;
  if (inside) return true;
  return knobs.own && cage.phase === "build" && inFireMs < knobs.ms;
}

export function setCagePhase(bot: Bot, phase: CagePhaseName | null, interior?: Box, through = false, salvo = false): void {
  if (!phase || !interior) {
    phases.delete(bot);
    return;
  }
  const was = phases.get(bot);
  phases.set(bot, { phase, interior, since: was?.phase === phase ? was.since : Date.now(), ...(through ? { through: true } : {}), ...(salvo ? { salvo: true } : {}) });
}

/** 27a (pure): whether the reflexes' shield beside the program stays down now: the build's own passes (`salvo`, not through), a walk under way. */
export function salvoWalk(cage: CagePhase | null, walking: boolean): boolean {
  return !!cage && cage.phase === "build" && !!cage.salvo && !cage.through && walking;
}

export function cagePhase(bot: Bot): CagePhase | null {
  return phases.get(bot) ?? null;
}

/** The bot's feet within the room (its box's middle over a cell of it, at its height). */
export function insideCage(bot: Bot, cage: CagePhase): boolean {
  const p = bot.entity?.position;
  if (!p) return false;
  const b = cage.interior;
  const x = Math.floor(p.x);
  const y = Math.floor(p.y + 0.2);
  const z = Math.floor(p.z);
  return x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && y >= b.y0 && y <= b.y1;
}
