// Round 8o, the death of z4f-s6 (2026-11-23, the line 05dbfd9, 25.56 min, "slain by Silverfish" at (-14359, 16, -1485),
// docs/phases/8o.md): iron boots, a shield and a stone sword, no food, in a one-wide tunnel the model's goTo dug through a
// mountain's stone. The goTo's dig of an infested block let out a silverfish; the defend reflex at it was cut at health 19
// by the crowd rule (7z: four silverfish at hand counted as a crowd of zombies), the group flight found no way out and
// walled in (a block refused for a silverfish in the cell); at 11 the low-health break-off went up a pillar (7h:
// silverfish are of PILLAR_PROOF), whose step under the feet was refused five times in 9 s for the silverfish in the bot's
// own cell, and the bot stood there, no blow at them, 11.4 to 0.
//
// A silverfish is the weakest mob there is: 8 health, a blow of 1 (on easy and normal; 0.9 through iron boots), a stone
// sword kills it in two strikes (5 each, 1.25 s at the full cooldown). What none of the rules for zombies does against it:
// a flight on foot does not shake it (it runs as fast: loneFast.ts FAST_STRIKERS) and it comes out of the stone round any
// flight's end; walls do not keep it out (0.4 across and 0.3 high, it is in the cell before the block, and it comes out
// of the infested stone round the walls); a pillar's step is refused while one is in the bot's own cell (the run's five
// refusals). What a player does: kills them as they come. A crowd of them costs little by the 7z sums (plainCrowd.ts):
// four at hand, killed one at a time with a stone sword, 1.25 (4 + 3 + 2 + 1) = 12.5 of their blows of 1 at most, against
// the 7.5 blows of 2.5 (18.75) of the two zombies 7z fights.
//
// And the sword's sweep (a full-charge hit on the ground hurts every mob beside the one struck for 1) set the silverfish
// beside it calling: one hurt and alive a second later breaks the infested blocks round it (10 across, 5 up and down),
// each a new silverfish. In the mountain's stone the server test's line saw 17 to 66 come out in a minute.
//
// So (this round's server test, silverfish8o.itest.ts): silverfish are no part of a crowd (plainCrowd.ts CROWD_KINDS);
// they are spared the sweep (shield.ts sweepKnobs: the hit waits for the jump, as 5j's mobs to spare); and at the flee
// health with silverfish at hand and nothing else near that can hurt the bot, a bot with a weapon fights them on
// (silverfishToFight, fightSilverfish), where the low-health rules for plain mobs (6a's walls in a one-wide passage, 6x's
// shut-in walls, 7h's pillar, the flight) would stand it among them. Nothing else changes: any other mob within 8, a
// shooter in sight within 16, or no weapon, and the low-health rules are as before.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { chooseWeapon } from "./combat";
import { sleep, throwIfAborted, type ActionContext } from "./context";
import { enterFight } from "./fightEdge";
import { equipUnlocked } from "./items";
import { nearbyEntities, type EntityInfo } from "./observe";
import { letGoOfJump, strike } from "./shield";
import { deathOf, isDead } from "./threats";
import { entityInReach } from "./vanilla";

export const SILVERFISH = "silverfish";
/** The silverfish fought at low health are at hand this near (reflexes.ts DEFEND_RANGE), or the one that hit the bot. */
export const SILVERFISH_AT_HAND = 3.5;
/** Nothing else that can hurt the bot within this (reflexes.ts ATTACKER_RANGE: the low-health rules' own look). */
const OTHERS_WITHIN = 8;
/** A shooter in sight this near makes it no silverfish-only fight. */
const SHOOTER_SIGHT = 16;
/** 8o: a fight at the silverfish at most this long. */
export const SILVERFISH_FIGHT_MS = 20_000;

/**
 * The silverfish to fight at the flee health (pure, for the tests): `hostiles` nearest first; `weapon` the fights' weapon
 * (combat.ts chooseWeapon); `canHurt` whether one can reach the bot soon (in sight or in reach); `shooter` whether one is
 * a shooter that sees the bot; `hitBy` the id of the mob that hit the bot last (within 3 s), if any. A weapon, the nearest
 * silverfish at hand (within SILVERFISH_AT_HAND, or the one that hit the bot), and every other hostile within 8 that can
 * hurt the bot a silverfish too, none shooting within 16. Else null: the low-health rules as before.
 */
export function silverfishToFight(hostiles: ReadonlyArray<EntityInfo>, weapon: string | null, canHurt: (e: EntityInfo) => boolean, shooter: (e: EntityInfo) => boolean, hitBy: number | null = null): EntityInfo | null {
  if (!weapon) return null;
  const able = hostiles.filter((e) => e.name !== "ender_dragon" && (canHurt(e) || (shooter(e) && e.distance <= SHOOTER_SIGHT)));
  if (able.some((e) => e.name !== SILVERFISH && (e.distance <= OTHERS_WITHIN || shooter(e)))) return null;
  return able.find((e) => e.name === SILVERFISH && (e.distance <= SILVERFISH_AT_HAND || e.id === hitBy)) ?? null;
}

/** The silverfish within `within`, alive, nearest first. */
function silverfishWithin(bot: Bot, within: number): Entity[] {
  const out: Entity[] = [];
  for (const e of nearbyEntities(bot, { kind: "hostile", maxDistance: within })) {
    const entity = bot.entities[e.id];
    if (e.name === SILVERFISH && entity && entity.isValid !== false && !isDead(bot, entity)) out.push(entity);
  }
  return out;
}

/** The weapon's full cooldown: a sword's 0.625 s, an axe's (stone, iron: 1.25 s). */
function cooldownOf(weapon: string | null): number {
  return weapon?.endsWith("_axe") ? 1250 : 650;
}
/** None in reach and none coming into it this long: the fight is over (one in a pit below, one gone into the stone). */
const NONE_IN_REACH_MS = 3000;
/** The ones still about at the fight's end are counted this near. */
const LEFT_WITHIN = 8;

/**
 * 8o: the silverfish fought where they come, one strike at a time on the weapon's full cooldown, at the one struck last
 * until it dies (`first` first, else the nearest in reach), the next at once when one dies: no chase (they come to the bot, as fast as it walks), no
 * wait for a body to go (mc.attack's 1 s and the reflexes' half second between reactions: 2.8 s a silverfish in this
 * round's measure, 1.3 s with two strikes here). The strike is shield.ts's (a silverfish beside the one struck: the hit off
 * the ground, no sweep). Ends when none is in reach and none has come into it for NONE_IN_REACH_MS, or after `ms`.
 */
export async function fightSilverfish(ctx: ActionContext, first: number, ms = SILVERFISH_FIGHT_MS): Promise<string> {
  const { bot } = ctx;
  const t0 = Date.now();
  const health0 = bot.health;
  const weapon = chooseWeapon(bot);
  const pause = cooldownOf(weapon);
  const seen = new Set<number>();
  let hits = 0;
  let lastSwing = 0;
  let lastInReach = Date.now();
  let current: number | null = null;
  const leave = enterFight(bot);
  try {
    await ctx.hand.run(async () => {
      ctx.activity.fighting = true;
      try {
        if (weapon) await equipUnlocked(ctx, weapon);
        lastSwing = Date.now();
        while (Date.now() - t0 < ms) {
          throwIfAborted(ctx);
          const near = silverfishWithin(bot, SILVERFISH_AT_HAND + 1);
          for (const e of near) seen.add(e.id);
          const inReach = near.filter((e) => entityInReach(bot, e).ok);
          // The one struck last until it dies (alive a second after its first hurt it calls its kind out of the stone), else
          // `first`, else the nearest in reach.
          const target = inReach.find((e) => e.id === current) ?? inReach.find((e) => e.id === first) ?? inReach[0];
          if (target) lastInReach = Date.now();
          else if (Date.now() - lastInReach >= NONE_IN_REACH_MS) break;
          if (target && Date.now() - lastSwing >= pause) {
            if (weapon && bot.heldItem?.name !== weapon) {
              await equipUnlocked(ctx, weapon);
              lastSwing = Date.now();
            } else {
              const reach = entityInReach(bot, target);
              if (reach.ok) {
                await bot.lookAt(reach.point, true);
                let struck = false;
                try {
                  struck = strike(bot, target);
                } catch {
                  // Out of reach after the turn: none this time.
                }
                if (struck) {
                  lastSwing = Date.now();
                  hits += 1;
                  current = target.id;
                }
              }
            }
          } else if (!target && near.length > 0) {
            // One coming, not yet in reach: faced, no step toward it.
            await bot.lookAt(near[0].position.offset(0, 0.2, 0), true).catch(() => undefined);
          }
          await sleep(ctx, 50);
        }
      } finally {
        letGoOfJump(bot);
        ctx.activity.fighting = false;
      }
    });
  } finally {
    leave();
  }
  const killed = [...seen].filter((id) => !!deathOf(bot, id) || (!!bot.entities[id] && isDead(bot, bot.entities[id]))).length;
  const left = silverfishWithin(bot, LEFT_WITHIN).length;
  return `fought the silverfish at hand: ${killed} killed with ${hits} strikes in ${((Date.now() - t0) / 1000).toFixed(1)} s, health ${Math.round(health0)} to ${Math.round(bot.health)}${left ? `; ${left} still within ${LEFT_WITHIN}` : `; none within ${LEFT_WITHIN} now`}`;
}
