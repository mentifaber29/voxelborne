import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";

/**
 * Whether what the bot carried is gone at its death (phase 5i, the user's rule). Dead in the lava
 * itself, its things fall into the lava and burn at once: not to be fetched. Dead of burning
 * outside it (on fire: "burned to death", "burned to a crisp", or in a fire block: "went up in
 * flames", "walked into fire"), they lie where it died like after any other death and are worth
 * fetching; those that land in a fire block may burn, which the look at the spot finds out. Known
 * from the vanilla death line and from the block at the death position (the feet in lava), so a
 * fall or a hit that ends in lava counts as in it.
 */
export type DeathLoss = "burned" | "void" | null;

export function deathLoss(message: string | undefined, inLava: boolean | undefined): DeathLoss {
  if (message && /fell out of the world|didn't want to live in the same world|left the confines of this world/i.test(message)) return "void";
  if (inLava) return "burned";
  if (message && /tried to swim in lava/i.test(message)) return "burned";
  return null;
}

/**
 * At the death: the feet or the body in lava, lava next to the death cell (where some of what is
 * dropped may land), and fire there (5i: n3 went back for its things into the soul fire that had
 * killed it; on soul sand or soil it does not go out).
 */
export function lavaAtDeath(bot: Bot): { inLava: boolean; lavaBeside: boolean; fireBeside: boolean } {
  const entity = bot.entity as Bot["entity"] & { isInLava?: boolean };
  const feet = entity.position.floored();
  const lava = (p: Vec3): boolean => bot.blockAt(p)?.name === "lava";
  const inLava = entity.isInLava === true || lava(feet) || lava(feet.offset(0, 1, 0));
  let lavaBeside = false;
  let fireBeside = false;
  const fire = (p: Vec3): boolean => ["fire", "soul_fire"].includes(bot.blockAt(p)?.name ?? "");
  for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    for (const dy of [-1, 0, 1]) {
      const p = new Vec3(feet.x + dx, feet.y + dy, feet.z + dz);
      if (dy <= 0 && (dx !== 0 || dz !== 0) && lava(p)) lavaBeside = true;
      if (fire(p)) fireBeside = true;
    }
  }
  return { inLava, lavaBeside, fireBeside };
}
