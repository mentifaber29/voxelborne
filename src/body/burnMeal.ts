// Round 16v (docs/phases/16v.md): z16a-s1r's death (the line e63e63b8, 66.8 min after its resume, "burned to a crisp while
// fighting Ghast" in a basalt delta of the Nether, the kit full, 7 cooked porkchops carried, food 15).
//
// The run: a ghast's ball threw the bot from a stand by a lava pool into the pool; escape_lava's pearl landed by a medium magma
// cube, its blow threw the bot back in; out at 13 health, burning, food 15. The game's fire: lava lights a body for 15 s (each
// tick in it), a fire block for 8 s (when not burning yet); a burning body takes 1 a second, no armour takes it. Under a bar of
// 18 the body heals none; at 20 with saturation 1 a half second (12b's meal that heals). So out of the lava at 13 at food 15 the
// fire alone takes 15: dead without a meal. The bot ate nothing in its last 11 s: the meal held for 3 s after the cube's blow
// (6a), then ghast_away, then break_off's walls first (the walls before its meal, 5l) cut by a fire at its feet, out_of_fire,
// the model's goTo, break_off's walls again at the rim of the drop to the lava sea: 5.5 to 0 in 4.5 s, burning.
//
// Here, behind burnMealKnobs:
// - `meal`: burning where the fire's hurt still to come (fireHurtToCome: the burn left after the last lava or fire block touch,
//   1 a second) reaches the health within BURN_MARGIN, the bar under 20 and food carried: the meal that heals first (12b's
//   choice, the most saturation): between programs (5x's eat_burning, there too), before the low-health answers (break_off's
//   walls, the flight), and in the walls before the blocks (bunker). Not with a mob in the sword's reach (6a: it is fought
//   first). Beside a program 5x's rule as it was (at 8 or under, a program holding the hand); the plain meal as it was.
// - `quiet`: a ghast's ball on its way to the bot is answered without the quiet after a reaction (500 ms) or a meal (1 s): the
//   run's fight_cubes ended 0.7 s before the ball that threw it into the pool and the quiet took 0.5 s of it; the drill's balls
//   that hit "held by nothing" all came in a meal's quiet.
//
// Round 17j (docs/phases/17j.md): z17a-s1's death (the line f6d87da5, server 1, 185.5 min, "burned to death" in a basalt delta
// of the Nether, no food carried). A big magma cube's blow put the bot into the lava sea; escape_lava's pearl out after 1.4 s at
// (-2080.5, 38.1, 109.4), 9.4 health, burning, food 20 with no saturation (no meal fits a full bar; the body heals 1 in 4 s
// there, each such heal costs the bar 1.5); the model's goTo; 12 s of the fire at 1 a second, dead. 17g's measure: out of the
// lava at a full bar with no saturation the fire kills under about 12 health. The owner's word (2026-12-02): after the lava the
// bar kept full with the most saturating food, so the hearts come back fast (at a full bar with saturation the body heals up
// to 1 a half second, twice the fire's hurt), no golden apple; with dangerous mobs about walled in while it still burns and is
// low. Here, behind lavaBurnKnobs:
// - `full`: burning after the lava (its last touch within the lava's burn), hurt, the bar under 20, food carried: the meal with
//   the most saturation (12b's choice), whatever the fire's hurt to come (16v's rule needs it within BURN_MARGIN of the health),
//   between programs and beside one (cut for it; 5x's rule beside a program waits for 8 or under). Not with a mob in the
//   sword's reach (fought or walled first, 6a), not standing in fire (out_of_fire first). The other meals while it burns after
//   the lava (the eat reflex's, the walls', a flight's rest) the most saturating too (12b's only while the health falls).
// - `walls`: burning after the lava at the low-health branch's own trigger (the health at fleeAt: 12 alight, more with a
//   second mob near or rods carried; a hostile the reflexes count within 8, or a shooter's hit from afar): break_off's walls
//   where it stands (bunker: the walls first, its meal and the wait in them until the fire is out and the health back to 16 or 8
//   s with no hurt), before the low-health answers (the flight, the fight at hand, cover), where the walls can close.
// - `first` (the owner's word on 17j's questions: "wall in when burning before the other reflexes ... first heal there safely,
//   then fight or flee"): those walls before the other reflexes' answers too (the group's flight 5r, the skeletons' 8v, the
//   fight after a cut 9m, the nook, the dig-in, the guard, the defend: reflexes.ts names them), not over a ghast's ball on its
//   way nor the warden, the water, a bear or a creeper. Off: the walls where `walls` first put them (before the burn meal).
//   In those walls the meal first (bunker `healFirst`): while it burns after the lava with the bar under 20, before the next
//   block and before the fight at hand, not held back nor cut for a mob within reach.
// The meals' food while it burns: the most saturation (chooseFood "saturation"): in 1.21.11's data its saturationRatio is twice
// the food's whole saturation (a cooked porkchop 25.6 for 12.8, a golden apple 19.2 for 9.6), so the order is the whole
// saturation's, the owner's word (burnMeal17j.test.ts pins it).
import type { Bot } from "mineflayer";
import { IN_FIRE_TYPE_ID, LAVA_TYPE_ID } from "./ghastPin";
import { onFire } from "./threats";

/** 16v: the switches for measuring (all on: the fix; all off: the line). */
export const burnMealKnobs = { meal: true, quiet: true };

/** The game's fire: a touch of lava lights a body for 15 s, a fire block for 8 s (a body not burning yet). */
export const LAVA_FIRE_MS = 15000;
export const FIRE_BLOCK_MS = 8000;
/** Burning with no touch known (a ghast's ball, a blaze's): a fire block's. */
export const FIRE_UNKNOWN_MS = FIRE_BLOCK_MS;
/**
 * The other hurts a burning body may take while it burns down (a ghast's ball 3, a magma cube's blow 1.4 in the run's kit): the
 * meal comes once the health is within this of the fire's hurt to come (the run out of the lava at 13.6 with 15 to come).
 */
export const BURN_MARGIN = 4;

/** A touch counts this long past its burn (the flag comes a moment late, and goes so). */
const TOUCH_SLACK_MS = 1000;

/**
 * The fire's hurt still to come: 1 a second of the burn left, from the last touch of lava (LAVA_FIRE_MS) or of a fire block
 * (FIRE_BLOCK_MS) within its burn, whichever lasts longer (at least 1 while burning); burning with neither within its burn,
 * FIRE_UNKNOWN_MS's; 0 when not burning. Pure.
 */
export function fireHurtToCome(burning: boolean, sinceLavaMs: number | null, sinceFireMs: number | null): number {
  if (!burning) return 0;
  const left = (since: number | null, burn: number): number | null => (since !== null && since >= 0 && since <= burn + TOUCH_SLACK_MS ? burn - since : null);
  const known = [left(sinceLavaMs, LAVA_FIRE_MS), left(sinceFireMs, FIRE_BLOCK_MS)].filter((x): x is number => x !== null);
  if (known.length === 0) return Math.ceil(FIRE_UNKNOWN_MS / 1000);
  return Math.max(1, Math.ceil(Math.max(...known) / 1000));
}

/**
 * 16v: why the meal comes first, or null: burning, the fire's hurt to come (`toCome`) within BURN_MARGIN of the health or over
 * it, the bar under 20 (no healing at a full one without saturation; under 18 none), food carried, the knob on. Pure.
 */
export function burnMealWhy(o: { burning: boolean; health: number; food: number; toCome: number; hasFood: boolean }, on = burnMealKnobs.meal): string | null {
  if (!on || !o.burning || !o.hasFood || o.food >= 20) return null;
  if (o.health - o.toCome > BURN_MARGIN) return null;
  const r1 = (n: number): number => Math.round(n * 10) / 10;
  return `burning at health ${r1(o.health)}/20 with about ${o.toCome} of the fire's hurt to come, food ${o.food}/20 (no healing under a full bar): the meal that heals first`;
}

const touches = new WeakMap<Bot, { lava: number | null; fire: number | null }>();

/** The bot's last touches of lava and of a fire block from now on, by their hurts and the physics (once per bot; the reflexes start it). */
export function watchFireTouches(bot: Bot): void {
  const marked = bot as Bot & { __burnMeal16v?: boolean };
  if (marked.__burnMeal16v || typeof bot.on !== "function" || !bot._client) return;
  marked.__burnMeal16v = true;
  const t = { lava: null as number | null, fire: null as number | null };
  touches.set(bot, t);
  bot._client.on("damage_event", (p: { entityId: number; sourceTypeId: number }) => {
    if (!bot.entity || p.entityId !== bot.entity.id) return;
    if (p.sourceTypeId === LAVA_TYPE_ID) t.lava = Date.now();
    else if (p.sourceTypeId === IN_FIRE_TYPE_ID) t.fire = Date.now();
  });
  bot.on("physicsTick", () => {
    if ((bot.entity as (Bot["entity"] & { isInLava?: boolean }) | undefined)?.isInLava) t.lava = Date.now();
  });
  bot.on("death", () => {
    t.lava = null;
    t.fire = null;
  });
}

/** fireHurtToCome for the bot now (watchFireTouches's touches). */
export function fireHurtToComeNow(bot: Bot, burning: boolean, now = Date.now()): number {
  const t = touches.get(bot);
  return fireHurtToCome(burning, t?.lava != null ? now - t.lava : null, t?.fire != null ? now - t.fire : null);
}

/** 17j: the switches for measuring (all on: the fix; all off: the line). */
export const lavaBurnKnobs = { full: true, walls: true, first: true };

/**
 * 17j: the fire is the lava's: burning, the last touch of lava within the lava's burn (LAVA_FIRE_MS and the slack), the touch
 * known. Pure.
 */
export function burningAfterLava(burning: boolean, sinceLavaMs: number | null): boolean {
  return burning && sinceLavaMs !== null && sinceLavaMs >= 0 && sinceLavaMs <= LAVA_FIRE_MS + TOUCH_SLACK_MS;
}

/**
 * 17j (the owner's word): why the bar is topped up now, or null: burning after the lava, hurt, the bar under 20 (a full one
 * takes no meal), food carried, the knob on. The meal is the most saturating one carried. Pure.
 */
export function lavaMealWhy(o: { burning: boolean; sinceLavaMs: number | null; health: number; food: number; hasFood: boolean }, on = lavaBurnKnobs.full): string | null {
  if (!on || !burningAfterLava(o.burning, o.sinceLavaMs) || !o.hasFood || o.food >= 20 || o.health >= 20) return null;
  const r1 = (n: number): number => Math.round(n * 10) / 10;
  return `burning after the lava at health ${r1(o.health)}/20, food ${o.food}/20: the bar kept full with the most saturating food (at a full bar with saturation the body heals 1 a half second)`;
}

/**
 * 17j (the owner's word): why walled in now, or null: burning after the lava, the health at the flight's (`fleeAt`), a hostile
 * the low-health answers count (`mob`: within 8, or a shooter's hit from afar), the walls able to close with carried blocks
 * (`canWall`), the knob on. Pure.
 */
export function lavaWallsWhy(o: { burning: boolean; sinceLavaMs: number | null; health: number; fleeAt: number; mob: { name: string; distance: number } | null; canWall: boolean }, on = lavaBurnKnobs.walls): string | null {
  if (!on || !o.mob || !o.canWall || !burningAfterLava(o.burning, o.sinceLavaMs) || o.health > o.fleeAt) return null;
  return `burning after the lava at health ${Math.round(o.health)}/20 with ${o.mob.name} ${o.mob.distance} blocks away: walled in while it burns (the meal and the wait in the walls)`;
}

/** 17j: lavaMealWhy for the bot now (`hasFood`: the food carried, as the caller reads it). */
export function lavaMealWanted(bot: Bot, hasFood: boolean, now = Date.now()): string | null {
  return bot.entity ? lavaMealWhy({ burning: onFire(bot.entity), sinceLavaMs: sinceLavaNow(bot, now), health: bot.health, food: bot.food, hasFood }) : null;
}

/** 17j: ms since the bot's last touch of lava (watchFireTouches's), or null. */
export function sinceLavaNow(bot: Bot, now = Date.now()): number | null {
  const t = touches.get(bot);
  return t?.lava != null ? now - t.lava : null;
}
