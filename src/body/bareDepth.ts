// 7w, z1y-s8 (2026-11-22): stone tools at 1.9 min, then the iron search by the stair and the tunnel (mc.digDown,
// mc.goTo legs) at y 20 and y 16 found no iron in sight for 10 minutes (in the vanilla profile a tunnel shows its
// walls only). At 12.58 min the model dug on with mc.digDown(-30) from y 16, with no iron at all and no armour;
// at y -17 the stair opened into a deepslate cave of 7,839 cells in sight, iron there on its walls, and its dark
// brought a spider, creepers, zombies and three skeletons; dead at y -31 four minutes later. Every descent of the
// run was the model's own mc.digDown (2.67, 5.18, 6.04, 9.23, 12.58 min).
//
// The iron band is round y 16 (iron's most common height in vanilla, the prompt's own line); below y 0 lies the
// deepslate, whose caves are the big ones (cheese and noodle caves) with mobs in their dark. While the bot carries
// no iron at all (no raw iron, no ingot, no iron tool or armour) and wears no armour to speak of (caution.ts, under
// part), mc.digDown stops at y 0 and says why (from below y 0 it is refused), so that the search stays at the band
// until the first iron makes the kit (the body makes the iron armour of the raw iron carried itself, 7p);
// { deep: true } digs on.
import type { Bot } from "mineflayer";
import { normalizeDimension } from "../core/worldState";
import { armourOf, gearOf } from "./caution";

/** The floor of a bare descent with no iron: the deepslate's top. */
export const BARE_FLOOR_Y = 0;

/** Items that count as iron for the rule: raw or smelted, a block of either, nuggets, any iron, diamond or netherite tool or armour. */
const IRON = /^(raw_iron|raw_iron_block|iron_ingot|iron_block|iron_nugget|iron_.+|diamond_.+|netherite_.+|chainmail_.+)$/;

/** Whether anything carried or worn is iron (or better). */
export function carriesIron(names: readonly string[]): boolean {
  return names.some((n) => IRON.test(n) && n !== "iron_ore" && n !== "iron_bars" && n !== "iron_door" && n !== "iron_trapdoor");
}

export interface BareDepth {
  /** The y the stair stops at, instead of the target. */
  floor: number;
  /** Refused at once: the bot stands at the floor or below it already. */
  refuse: boolean;
  text: string;
}

/**
 * The rule (pure, for the tests): null when the descent goes as asked (not the overworld, iron carried, armour
 * worn, `deep`, or a target at the floor or above it).
 */
export function bareDepthRule(s: { dimension: string; targetY: number; feetY: number; iron: boolean; bare: boolean; deep: boolean }): BareDepth | null {
  if (s.deep || s.dimension !== "overworld" || s.iron || !s.bare || s.targetY >= BARE_FLOOR_Y) return null;
  const why = `no iron carried and no armour: below y ${BARE_FLOOR_Y} lies the deepslate, whose big caves bring mobs in the dark (z1y-s8: dead at y -31 to three skeletons, bare, after its stair opened into one at y -17). Iron is most common round y 16: look along y 16 to ${BARE_FLOOR_Y + 4} with mc.stripMine({ want: { iron: 20 } }) (a tunnel with shafts left and right, the ore in sight with its vein) until the first iron (the body makes the armour of the raw iron itself); { deep: true } digs on below y ${BARE_FLOOR_Y}`;
  if (s.feetY <= BARE_FLOOR_Y) return { floor: s.feetY, refuse: true, text: `digDown to y ${s.targetY} refused: ${why}` };
  return { floor: BARE_FLOOR_Y, refuse: false, text: `kept at y ${BARE_FLOOR_Y}: ${why}` };
}

/** The rule for the bot now. */
export function bareDepthOf(bot: Bot, targetY: number, feetY: number, deep: boolean): BareDepth | null {
  const names = bot.inventory.slots.flatMap((item) => (item ? [item.name] : []));
  return bareDepthRule({
    dimension: normalizeDimension(bot.game?.dimension),
    targetY,
    feetY,
    iron: carriesIron(names),
    bare: armourOf(gearOf(bot)) === "none",
    deep
  });
}
