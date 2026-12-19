// Round 7o: the reflexes' answer to polar bears (bears.ts has the death and the game's rules). Never a fight on the
// ground: a bear has 30 health and hits 4 to 9 once a second, and in z1v-s6b the defend reflex's chase after the first
// one took the bot to a second family (20 to 8 in 3.4 s). Before one comes (an adult about its cub within KEEP_CLEAR,
// none at hand): walked off, out of its 10, the flight's way (away from them all). One coming (within BEAR_AT_HAND, an
// angry one within KEEP_CLEAR, or one that just hit the bot): a flight does not outrun it (the death's ran 29 blocks in
// 12 s and was caught), so up a pillar 2 over their floor where one can go up (pillarUp.ts, polar bears pillar-proof),
// their heads struck from the top (the sweep spares the cubs: shield.ts strike); away where no pillar can go up.
//
// Round 15g (z15a-s1, line 20e3637f, 214.8 min, "slain by Polar Bear" at (19489, 63, 15489); docs/phases/15g.md): at night
// on a frozen ocean, the ice broken into floes, the bot swam between them (the stronghold search's walk, "no way on land in
// the walk's own plan"). Each answer to the bears found it in the water: "no pillar here (the feet are in water ...): away
// from it", and the flight was a swim, about 1.2 blocks a second (14 in 12 s) where a polar bear swims nearly as it runs
// (its water slow-down 0.98, a player's 0.8): caught after 10 s, then 13 blows of two bears in 40 s, the ice 1 to 6 blocks
// off the whole time (mc.nearestLand: 4). What a player does there: out of the water onto the ice, then 7o's pillar. So, a
// bear coming and the bot in the water (waterThreats.ts inWater): onto the nearest land first, as the flight from drowned
// gets there (6d's landNear within BEAR_LAND_WITHIN, past the bears where that is the way; the swim at the surface, then
// swim.ts outOfWater), then 7o's answer there: the pillar, else the flight on land (`bearKnobs.land`; off: the line).
// The owner's word on the round (2026-12-01): "where possible onto land and flee there or build himself up, not stay in the
// water; if both are impossible, not simply crawl away with the shield lowered, but fight". So in the water with no land
// within BEAR_LAND_WITHIN, or not out of it after the swim: the fight, 7l's stand (loneFast.ts standAgainst: the shield up
// facing it until it is in reach, then shield.ts's melee rule with the sword), the nearest first (`bearKnobs.fight`; off:
// the line's flight). Without a weapon carried, the flight as before.
//
// Round 15g2 (docs/phases/15g2.md), the owner's word on 15g's measure (2026-12-01): "Yes, then let him fight against 2 polar
// bears instead of fleeing." On land and on ice (a block like any other here: ice, packed and blue ice hold the feet, the
// pillar and the stand), up to BEAR_FIGHT_UP_TO adults coming, in the full kit (caution.ts wellGeared: an iron sword or better,
// a shield, the armour read full): 7o's pillar first where it goes up (0 blows on top in 15g's every rep), where it does not
// (or did not), the fight, 7l's stand, instead of the flight (`bearKnobs.landFight`). Three or more, or less gear: the
// flight as before; the keep-clear walk before one comes as before. And in the water the stand afloat, jump held as a player
// treads water (8f's cornered fight, waterThreats.ts fightCornered; `bearKnobs.tread`): 15g's stand let the bot sink.
import type { Bot } from "mineflayer";
import type { ActionContext } from "./context";
import type { EntityInfo } from "./observe";
import { BEAR_AT_HAND, BEAR_CLEAR, KEEP_CLEAR, isPolarCub } from "./bears";
import { careGearOf, wellGeared } from "./caution";
import { chooseWeapon } from "./combat";
import { standAgainst } from "./loneFast";
import { goTo } from "./nav";
import { pillarOutOfReach, pillarPlanOf } from "./pillarUp";
import { isProvoked } from "./threats";
import { inWater, landNear, surfaceY } from "./waterThreats";

/**
 * 15g's switches (docs/phases/15g.md; the server test's arms, line against fix), on by the owner's word of 2026-12-01:
 * `land`, in the water onto the land first, then the pillar (else the flight on land); `fight`, in the water with no land
 * near (or not out of it, or back in it from the pillar), the fight with the shield and the sword instead of the swim away;
 * `waterFloor`, the pillar's floor read takes the open water beside it for a floor at its top (pillarUp.ts planPillar: a
 * bear swims there), so on a single block of ice it goes 2 up and does not stand "out of their reach already".
 * 15g2's (docs/phases/15g2.md), on by the owner's word of 2026-12-01: `landFight`, on land or ice where the pillar does not go
 * up, up to BEAR_FIGHT_UP_TO coming, in the full kit: the fight instead of the flight; `tread`, the stand in the water afloat.
 */
export const bearKnobs = { land: true, fight: true, waterFloor: true, landFight: true, tread: true };

/** 15g2: at most this many adults coming are fought on land (the owner's "against 2 polar bears"); more: the flight. */
export const BEAR_FIGHT_UP_TO = 2;

/** 15g: land at most this far across from the bot in the water is gone to for the pillar (z15a-s1's was 1 to 6 off). */
export const BEAR_LAND_WITHIN = 8;
/** 15g: the swim to it at most this long. */
const BEAR_LAND_MS = 8000;
/** 15g: the swim's time to land `distance` off (the drowned flight's: 3 s and half a second a block). */
const swimMs = (distance: number): number => Math.min(BEAR_LAND_MS, Math.round(3000 + distance * 500));
/** 15g: the stand against one bear at most this long (an iron sword's five blows and the shield between; 7l's 20 s and more). */
const BEAR_FIGHT_MS = 30000;

/** On top: held at most this long (they die to the sword from up there, two in 20 to 40 s with a stone one). */
const BEAR_HOLD_MS = 60000;

/**
 * 7l's stand against `id`; 15g2 (`bearKnobs.tread`): while the bot is in the water, jump held as a player treads water (8f's
 * cornered fight), let go once it is out (a floe climbed): 15g's stand let the bot sink until the air reflex took it up.
 */
async function standBear(ctx: ActionContext, id: number, ms: number): Promise<string> {
  if (!bearKnobs.tread) return standAgainst(ctx, id, ms);
  const { bot } = ctx;
  let held = false;
  const tick = (): void => {
    const wet = !!bot.entity && inWater(bot);
    if (wet === held) return;
    bot.setControlState("jump", wet);
    held = wet;
  };
  tick();
  bot.on("physicsTick", tick);
  try {
    return await standAgainst(ctx, id, ms);
  } finally {
    bot.removeListener("physicsTick", tick);
    if (held) bot.setControlState("jump", false);
  }
}

export interface BearAnswer {
  /** The bear it is about (the nearest). */
  id: number;
  name: "bear_pillar" | "flee" | "fight_close";
  why: string;
  timeoutMs: number;
  react: (ctx: ActionContext) => Promise<string>;
}

/**
 * The answer to the polar bears among `hostiles` (the tick's: an adult about its cub, an angry one), or null: none
 * within KEEP_CLEAR. `hitBy` the last hit's maker, when within the last 3 s; `flee` the reflexes' flight.
 */
export function bearAnswer(bot: Bot, hostiles: ReadonlyArray<EntityInfo>, hitBy: { id: number; name: string; t: number } | null, flee: (ctx: ActionContext) => Promise<string>): BearAnswer | null {
  const bears = hostiles.filter((e) => e.name === "polar_bear" && !isPolarCub(bot.entities[e.id] ?? { name: e.name }) && e.distance <= KEEP_CLEAR);
  if (bears.length === 0) return null;
  const struck = !!hitBy && hitBy.name === "polar_bear" && Date.now() - hitBy.t < 3000;
  const angry = (e: EntityInfo): boolean => {
    const entity = bot.entities[e.id];
    return !!entity && isProvoked(bot, entity);
  };
  const nearest = bears[0];
  const words = `${bears.length === 1 ? "a polar_bear" : `${bears.length} polar_bears`} within ${KEEP_CLEAR}, nearest ${nearest.distance} blocks away${struck ? ", one hit the bot" : bears.some(angry) ? ", angry" : ", about its cub"}`;
  const coming = struck || bears.some((e) => e.distance <= BEAR_AT_HAND || angry(e));
  if (coming) {
    // 15g, the owner's word: no land, no pillar: the fight with the shield and the sword, not the swim away with the shield down.
    const fights = (): boolean => bearKnobs.fight && chooseWeapon(bot) !== null;
    const fight = (ctx: ActionContext): Promise<string> => standBear(ctx, nearest.id, BEAR_FIGHT_MS - 2000);
    // 15g2, the owner's word: on land or ice, up to two coming, in the full kit: the fight where the pillar does not go up.
    const standsOnLand = (): boolean => bearKnobs.landFight && bears.length <= BEAR_FIGHT_UP_TO && wellGeared(careGearOf(bot));
    const plan = pillarPlanOf(bot, BEAR_CLEAR, { waterFloor: bearKnobs.waterFloor });
    if (plan.ok) {
      return {
        id: nearest.id,
        name: "bear_pillar",
        why: `${words}: up a pillar out of its reach, a flight does not outrun it (${plan.why})`,
        timeoutMs: BEAR_HOLD_MS + 20000,
        react: async (ctx) => {
          const up = await pillarOutOfReach(ctx, { near: BEAR_CLEAR, holdMs: BEAR_HOLD_MS, waterFloor: bearKnobs.waterFloor });
          if (up.up) return up.text;
          // 15g2: the pillar did not go up: on land in the full kit the fight, else the flight.
          return !inWater(ctx.bot) && standsOnLand() ? `${up.text}; the fight: ${await fight(ctx)}` : `${up.text}; ${await flee(ctx)}`;
        }
      };
    }
    // 15g: in the water, onto the land first and the pillar there. In it: the feet or the eyes in a water cell (waterThreats.ts),
    // so a bob at the surface (z15a-s1 at 214.31: "nothing under the feet to build on", the feet 0.2 over the water) is in it too.
    const wet = inWater(bot);
    const here = bot.entity.position;
    const top = wet ? (surfaceY(bot, here.x, here.z, here.y) ?? Math.floor(here.y)) : 0;
    const land = bearKnobs.land && wet ? landNear((q) => bot.blockAt(q), here, top, bears.map((e) => e.position), BEAR_LAND_WITHIN) : null;
    if (land) {
      const at = land.at;
      const cell = `(${Math.floor(at.x)}, ${at.y}, ${Math.floor(at.z)})`;
      return {
        id: nearest.id,
        name: "bear_pillar",
        why: `${words}; in the water no pillar (${plan.why}): onto the land at ${cell}, ${land.distance} off${land.past ? `, past ${land.past} of them` : ""}, then up a pillar out of its reach`,
        timeoutMs: 2 * BEAR_LAND_MS + BEAR_HOLD_MS + 20000,
        react: async (ctx) => {
          // As the flight from drowned gets out (waterThreats.ts fleeDrownedLegs): the swim at the surface to the land (to the
          // water at its foot for a bank over the water's level), the way out onto it as a player climbs out, the last step.
          const { goUnderWater, outOfWater } = await import("./swim");
          const quiet = (error: unknown): null => {
            if (ctx.signal.aborted) throw error;
            return null;
          };
          await goUnderWater(ctx, land.water ?? at, { range: 1, way: "swim", preferSurface: true, timeoutMs: swimMs(land.distance) }).catch(quiet);
          if (inWater(ctx.bot)) await outOfWater(ctx, at).catch(quiet);
          if (inWater(ctx.bot)) await goTo(ctx, at, { range: 1, timeoutMs: Math.round(3000 + land.distance * 300) }).catch(quiet);
          if (inWater(ctx.bot)) return `the swim to the land at ${cell} did not get out; ${fights() ? `the fight: ${await fight(ctx)}` : await flee(ctx)}`;
          const up = await pillarOutOfReach(ctx, { near: BEAR_CLEAR, holdMs: BEAR_HOLD_MS, waterFloor: bearKnobs.waterFloor });
          if (up.up) return `onto the land, ${up.text}`;
          // The owner's rule: the flight on land; knocked back into the water off the land (the pair's small floe), the fight.
          if (inWater(ctx.bot) && fights()) return `onto the land; ${up.text}; back in the water: the fight: ${await fight(ctx)}`;
          // 15g2: on the land in the full kit, the fight there instead of the flight.
          if (!inWater(ctx.bot) && standsOnLand()) return `onto the land; ${up.text}; the fight: ${await fight(ctx)}`;
          return `onto the land; ${up.text}; ${await flee(ctx)}`;
        }
      };
    }
    if (wet && fights()) return { id: nearest.id, name: "fight_close", why: `${words}; in the water no pillar (${plan.why}) and no land within ${BEAR_LAND_WITHIN}: the fight, the shield up between blows`, timeoutMs: BEAR_FIGHT_MS, react: fight };
    // 15g2, the owner's word: on land or ice, no pillar here, up to two in the full kit: the fight instead of the flight.
    if (!wet && standsOnLand()) return { id: nearest.id, name: "fight_close", why: `${words}; no pillar here (${plan.why}): ${bears.length === 1 ? "one" : bears.length} in the full kit, the fight, the shield up between blows`, timeoutMs: BEAR_FIGHT_MS, react: fight };
    return { id: nearest.id, name: "flee", why: `${words}; no pillar here (${plan.why}): away from it`, timeoutMs: 20000, react: flee };
  }
  return { id: nearest.id, name: "flee", why: `${words}: kept clear (an adult about its cub takes a player within 10 as its target)`, timeoutMs: 20000, react: flee };
}
