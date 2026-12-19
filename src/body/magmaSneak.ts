import type { Bot } from "mineflayer";
import { magmaHoldsBody, standsOnMagmaFloor } from "./magmaWayOff";

// ---- 12y (z11w-s6, 90.7 min, "discovered the floor was lava") -----------------------------------------------------------
// In a basalt delta three magma cubes made a dangerous group; flee_group found no way out through the terrain (lava on
// every side), walled the bot in where it stood (6 blocks, "can close") and held it in the walls while the cubes stood
// round them. The cell's floor was a magma block: a hurt of 0.4 every half second for 21 s, 13 to 0, one meal, no other
// line. off_magma does not cut a flight (5r), and nothing in the walls' hold looked at the floor. Vanilla: a sneaking
// player takes no harm from a magma block. So while the walls go up and the bot is held in them, it sneaks whenever it
// stands on magma, as a player in that cell would; the walls and the hold are as before.

interface Hold {
  n: number;
  ours: boolean;
  said: boolean;
  tell?: (text: string) => void;
  tick: () => void;
}

const holds = new WeakMap<Bot, Hold>();

/** Whether the body stands on a magma block by the game's rule (on the ground; the block holding it up). */
export function onMagmaNow(bot: Bot): boolean {
  if (!bot.entity?.onGround) return false;
  const lookup = (p: Parameters<Bot["blockAt"]>[0]) => bot.blockAt(p) as { name: string; boundingBox: string } | null;
  return standsOnMagmaFloor(lookup, bot.entity.position) ?? magmaHoldsBody(lookup, bot.entity.position);
}

/**
 * Holds the sneak whenever the body stands on a magma block (checked each physics tick), lets it go when it stands on
 * anything else, until the returned release is called (then let go if this set it). Nested holds share one. `tell` is
 * told once a hold, the first time the sneak goes on.
 */
export function holdSneakOnMagma(bot: Bot, tell?: (text: string) => void): () => void {
  let hold = holds.get(bot);
  if (!hold) {
    const h: Hold = {
      n: 0,
      ours: false,
      said: false,
      tell,
      tick: () => {
        if (!bot.entity) return;
        if (onMagmaNow(bot)) {
          if (!bot.getControlState("sneak")) {
            bot.setControlState("sneak", true);
            h.ours = true;
            if (!h.said) {
              h.said = true;
              h.tell?.("on a magma block: sneaking while it stands there (magma does not burn a sneaking player)");
            }
          }
        } else if (h.ours && bot.entity.onGround) {
          bot.setControlState("sneak", false);
          h.ours = false;
        }
      }
    };
    hold = h;
    holds.set(bot, hold);
    bot.on("physicsTick", hold.tick);
  }
  const held = hold;
  held.n += 1;
  held.tick();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    held.n -= 1;
    if (held.n <= 0) {
      bot.removeListener("physicsTick", held.tick);
      if (holds.get(bot) === held) holds.delete(bot);
      if (held.ours) bot.setControlState("sneak", false);
    }
  };
}

/** Runs `run` under a hold (holdSneakOnMagma). */
export async function sneakingOnMagma<T>(bot: Bot, run: () => Promise<T>, tell?: (text: string) => void): Promise<T> {
  const release = holdSneakOnMagma(bot, tell);
  try {
    return await run();
  } finally {
    release();
  }
}
