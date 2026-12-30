// Round golem1 (docs/phases/golem1.md): what the reflexes have to know of the iron golems of a task of the mode `iron_golem`
// (src/core/taskModes.ts). To the body an iron golem that was struck is a mob that fights back (threats.ts FIGHT_BACK) and one
// that is always run from (reflexes.ts ALWAYS_FLEE): the first blow of the skill (golemFight.ts mc.fightGolem) at the golem the
// bot has just built sent the body away from it and cut the program. Two kinds of golem are let be, both only in the mode:
//  - the bot's own (golemBuild.ts notes the one its hands made): the game lets a golem a player built take no player for its
//    target, struck or not (the entity type's own rule, its flag PlayerCreated; measured in golemStandsGolem1.itest.ts);
//  - the one a call of the skill fights now, from a stand its blows do not reach.
// Such a golem is not provoked (threats.ts isProvoked), so no reaction begins at it; every other mob is answered as ever, and
// the moment the call is over a golem that is not the bot's own is run from again.
// Nothing here is set outside the mode, so nothing here changes any other task. A leaf on purpose: threats.ts reads it.
// Knob golemPhaseKnobs.letBe (GOLEM1_PHASE=off: the reflexes as ever, the line).
// golem1b (the first runs with a model, 2026-12-29), two more, each with its knob:
//  - `hole` (GOLEM1_HOLE=off): a snowy slope's run was cut in the hole at 13.5 health by heal_up, which saw no mob about (the
//    golem is let be), and the flight then took the bot out of the hole and into the golem's blows, down to 2.5. No heal_up
//    begins while a call of the skill fights (golemFight), and a call that ends with the bot in its hole leaves the golem let be
//    for as long as the bot stands there: nowhere is it safer. The next call goes on from the hole.
//  - `iron` (GOLEM1_IRON=off): the body's chores (early_gear, better_sword) made a shield, a bucket and a spare pickaxe of the 36
//    ingots carried for the golem. While no golem of the bot's own is there the chores do not see the iron its blocks are short of.
import { IRON_GOLEM } from "../core/taskModes";
import { inTaskMode } from "./taskMode";

const on = (name: string): boolean => (process.env[name] ?? "on").trim().toLowerCase() !== "off";
export const golemPhaseKnobs = { letBe: on("GOLEM1_PHASE"), hole: on("GOLEM1_HOLE"), iron: on("GOLEM1_IRON") };

interface Cell {
  x: number;
  y: number;
  z: number;
}

interface Golems {
  own: Set<number>;
  fought: number | null;
  /** The hole a call ended in with its golem alive. */
  held: { golem: number; bottom: Cell } | null;
}
const golems = new WeakMap<object, Golems>();

function of(bot: object): Golems {
  let g = golems.get(bot);
  if (!g) {
    g = { own: new Set(), fought: null, held: null };
    golems.set(bot, g);
  }
  return g;
}

/** The golem the bot's own hands made (golemBuild.ts), by its entity id: noted in every task, read in the mode alone. */
export function noteOwnGolem(bot: object, id: number): void {
  of(bot).own.add(id);
}

export function isOwnGolem(bot: object, id: number): boolean {
  return golems.get(bot)?.own.has(id) ?? false;
}

export function ownGolems(bot: object): number[] {
  return [...(golems.get(bot)?.own ?? [])];
}

/** The golem a call of the skill fights now; null: none. Returns nothing; the skill clears it at its end, whatever ended it. */
export function setFoughtGolem(bot: object, id: number | null): void {
  of(bot).fought = id;
}

/** The skill's call is over and the bot stands in the hole at `bottom` with `golem` alive (null: it does not). */
export function holdHole(bot: object, golem: number, bottom: Cell | null): void {
  of(bot).held = bottom && golemPhaseKnobs.hole ? { golem, bottom } : null;
}

/** The hole of the last call, while the bot still stands in it. */
export function heldHole(bot: object, golem?: number): Cell | null {
  const held = golems.get(bot)?.held;
  const p = (bot as { entity?: { position: Cell } }).entity?.position;
  if (!held || !p || (golem !== undefined && held.golem !== golem)) return null;
  const { bottom } = held;
  return Math.floor(p.x) === bottom.x && Math.floor(p.z) === bottom.z && Math.abs(p.y - bottom.y) < 0.6 ? bottom : null;
}

/** Whether a call of the skill fights a golem now (reflexes.ts: no heal_up begins then; the stand is the safest place there is). */
export function golemFight(bot: object): boolean {
  return golemPhaseKnobs.hole && inTaskMode(bot, IRON_GOLEM) && ((golems.get(bot)?.fought ?? null) !== null || heldHole(bot) !== null);
}

/** How many of the ingots carried the body's chores leave for the golem that is still to be built, in the mode. */
export function golemIronKept(bot: object, carried: Readonly<Record<string, number>>): number {
  if (!golemPhaseKnobs.iron || !inTaskMode(bot, IRON_GOLEM)) return 0;
  const entities = (bot as { entities?: Record<number, unknown> }).entities ?? {};
  if (ownGolems(bot).some((id) => entities[id])) return 0;
  return Math.min(carried.iron_ingot ?? 0, 9 * Math.max(0, 4 - (carried.iron_block ?? 0)));
}

/** Whether the reflexes let this mob be (threats.ts isProvoked): an iron golem of the bot's own or of the running skill, in the mode. */
export function golemLetBe(bot: object, entity: { id: number; name?: string }): boolean {
  if (!golemPhaseKnobs.letBe || entity.name !== "iron_golem") return false;
  const g = golems.get(bot);
  if (!g || !inTaskMode(bot, IRON_GOLEM)) return false;
  return g.fought === entity.id || g.own.has(entity.id) || heldHole(bot, entity.id) !== null;
}
