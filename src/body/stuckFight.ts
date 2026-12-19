// Round 8y, the death of z6c-s3 (2026-11-23, 94.89 min, y -10, "slain by Zombie", docs/phases/8y.md): full iron (15
// points), a shield, a diamond sword, food. In a mineshaft the defend against a zombie, a spider and a skeleton took the
// bot up a step into a broken cave spider spawner's cobwebs and stopped at health 11. The low-health flight stood in the
// webs (in a cobweb, in the air, a bot gets about 0.1 a second): "the way back: 0.1 in 1.0 s", "to dry open ground: 0.1
// in 1.0 s"; no pillar (a spider at hand, which a pillar does not keep off), no walls (the webs round it take no block).
// So the flight ended with the bot standing in the webs, the shield down, hit 7 times; the next flight at 6 the same;
// dead 10 s after the first.
//
// So a flight that stood still STALLS_OUT times with a mob that strikes still at hand (flightStall.ts), where neither a
// pillar nor the walls went up (reflexes.ts outOfReachAfterStalls), a weapon carried: the mobs at hand are fought where
// the bot stands, by the shield rule (shield.ts fightMeleeWithShield, as 8f's cornered fight with a drowned: the shield
// up while it winds up, the sword after its blow), the one in reach first, a slice at a time, until none is at hand or
// STUCK_FIGHT_MS is up. Never where the flight moves (fewer stalls), nor before the pillar and the walls; without a
// weapon as before.
import { sleep, type ActionContext } from "./context";
import { chooseWeapon } from "./combat";
import { STALLS_OUT, mobsAtHand } from "./flightStall";
import { standingOnPurpose } from "./hurtStanding";
import type { EntityInfo } from "./observe";
import { carriesShield, fightMeleeWithShield } from "./shield";
import { deathOf, isDead, neverFought } from "./threats";
import { entityInReach } from "./vanilla";

/** 8y: the fight where the flight stood lasts at most this long; then the flight's end (the reflexes go on). */
export const STUCK_FIGHT_MS = 20_000;
/** 8y: one shield fight with the target this long at most before the mobs at hand are read again. */
const SLICE_MS = 2500;

/**
 * 8y (pure): whether the flight that stood still turns to the fight at hand: it stood still STALLS_OUT times, a mob
 * that strikes is still at hand, a weapon is carried. The caller asks only once no pillar and no walls went up.
 */
export function stuckFightWanted(s: { stalls: number; atHand: number; weapon: string | null }): boolean {
  return s.stalls >= STALLS_OUT && s.atHand > 0 && !!s.weapon;
}

/** 8y (pure): of the mobs at hand (nearest first), the one fought: the nearest the sword reaches, else the nearest. */
export function stuckTarget<T>(atHand: ReadonlyArray<T>, inReach: (e: T) => boolean): T | null {
  return atHand.find(inReach) ?? atHand[0] ?? null;
}

/**
 * 8y: the mobs at hand fought where the flight stood (see above). What it did, for the flight's words ("" with no weapon
 * or none at hand). 20a (z20e-s6): `tried`, what was tried before it, in its words ("no pillar and no walls there" after
 * outOfReachAfterStalls; reflexes.ts 9m's chain names its own).
 */
export async function fightWhereStuck(ctx: ActionContext, tried = "no pillar and no walls there"): Promise<string> {
  // 9m: the fight where it stands is a deliberate stand (hurtStanding.ts): no reaction is cut for it.
  return standingOnPurpose(ctx.bot, "the fight at hand", () => fightAtHand(ctx, tried));
}

async function fightAtHand(ctx: ActionContext, tried: string): Promise<string> {
  const { bot } = ctx;
  const weapon = chooseWeapon(bot);
  // 15i: never a warden (threats.ts neverFought): no fight where it stands wins against one.
  const alive = (e: EntityInfo): boolean => {
    const entity = bot.entities[e.id];
    return !!entity && !deathOf(bot, e.id) && !isDead(bot, entity) && !neverFought(e.name);
  };
  const first = mobsAtHand(bot).filter(alive);
  if (!weapon || first.length === 0) return "";
  const t0 = Date.now();
  const health0 = bot.health;
  const killed: string[] = [];
  let rounds = 0;
  let end = `none at hand any more`;
  for (;;) {
    if (Date.now() - t0 >= STUCK_FIGHT_MS) {
      end = `${Math.round(STUCK_FIGHT_MS / 1000)} s up`;
      break;
    }
    const target = stuckTarget(mobsAtHand(bot).filter(alive), (e) => {
      const entity = bot.entities[e.id];
      return !!entity && entityInReach(bot, entity).ok;
    });
    if (!target) break;
    const at = Date.now();
    const r = await fightMeleeWithShield(ctx, target.id, weapon, Math.max(500, Math.min(SLICE_MS, STUCK_FIGHT_MS - (Date.now() - t0))));
    rounds += 1;
    if (r.killed) killed.push(target.name);
    // A slice that ended at once (the mob gone between the read and the fight) waits a tick before the next read.
    if (Date.now() - at < 100) await sleep(ctx, 100);
  }
  const what = first.map((e) => `${e.name} ${e.distance}`).join(", ");
  return `fought where it stood (the flight stood still with ${what} at hand, ${tried}) with ${weapon}${carriesShield(bot) ? " and the shield" : ""}, ${rounds} round${rounds === 1 ? "" : "s"}: ${killed.length ? `killed ${killed.join(" and ")}` : "killed none"}; ${end}; health ${Math.round(health0)} to ${Math.round(bot.health)}`;
}
