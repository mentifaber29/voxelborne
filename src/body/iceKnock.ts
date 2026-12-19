// Round 17b (docs/phases/17b.md), the death of z17e-s6 (2026-12-02, the line f6d87da5, 13.1 min, "shot by Stray"): the first
// night, no armour, no food, on a frozen sea (ice one block thick over six and more of water). At 761.7 s the low-health flight
// (`flee: health 11/20 with zombie 2.5 blocks away`) began on the ice with the zombie at its back, already running at it. Its
// first leg to dry open ground made 13 blocks in 5.0 s ("timeout"; the run's other legs on the same ice 5.6 b/s) while the
// zombie hit it four times in 3.5 s, 10.5 to 0.5; 1.6 to 1.9 blocks between blows, under a zombie's own pace. No effect: the
// strays' last arrow (Slowness, 30 s) was 45 s old, the flight before ran at full pace, and the server test has none.
//
// The cause, seen tick by tick in the server test on the death's own ice (snow17b.itest.ts "flight", the line): each blow's
// knockback throws the bot 1.5 to 3 blocks off the plan's line (a hop, then a long slide: ice keeps 0.89 of the speed a tick
// where stone keeps 0.55), past the plan's next node; the plugin (mineflayer-pathfinder) then walks back to that node, which
// lies behind the bot, toward the zombie (its arrival is within 0.35 of the node, nothing else): the yaw swept from north
// round to south, the bot slid back 0.5 toward the zombie, and the second blow came 1.1 s after the first. On ice the turn
// itself is slow too (a quarter of the ground's grip to start and to stop). On stone the same blow throws it 0.9 and the
// flight went on (one blow, 15 blocks in 2.9 s).
//
// So (narrow: a flight's leg to dry open ground, the death's, on slippery ground): a knockback taken on ice is answered as the
// body's walks answer a plan gone wrong (nav.ts runGoal's watchdog, "set again, planned from here"): once the bot is on the
// ground again after the blow, the leg's goal set again, so the plugin plans from where the blow put it (its own
// pathFromPlayer drops the nodes behind) and runs on away, not back to a node it was thrown past. `replan` false: the line.
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { iceDriftKnobs } from "./iceDrift";

export const iceKnockKnobs = {
  /** A flight's leg planned again from where a knockback on ice put the bot, once it is on the ground again. */
  replan: true
};

/** The blocks the game makes slippery to walk on (friction 0.98, blue ice 0.989): the slime block's 0.8 not among them. */
export const SLIPPERY: ReadonlySet<string> = new Set(["ice", "packed_ice", "blue_ice", "frosted_ice"]);
/** A blow that throws the bot no hop (it was in the air, or a block over its head) is planned again after this many ticks. */
export const KNOCK_SETTLE_TICKS = 6;

type Lookup = (x: number, y: number, z: number) => string | null | undefined;

/** Whether the bot at `p` stands on slippery ground, or is in the air a block or two over it (pure). */
export function overIce(lookup: Lookup, p: { x: number; y: number; z: number }): boolean {
  const x = Math.floor(p.x);
  const z = Math.floor(p.z);
  for (const dy of [0.5, 1.5, 2.5]) {
    const name = lookup(x, Math.floor(p.y - dy), z);
    if (!name) return false;
    if (SLIPPERY.has(name)) return true;
    if (name !== "air" && name !== "cave_air" && name !== "snow") return false;
  }
  return false;
}

/** One knock's state: ticks since it, whether the bot left the ground after it. */
export interface Knock {
  ticks: number;
  leftGround: boolean;
}

/**
 * Whether the leg is planned again now (pure): a knock on ice under way, the bot on the ground again after the hop it threw
 * (or KNOCK_SETTLE_TICKS gone with none).
 */
export function replanDue(k: Knock | null, onGround: boolean): boolean {
  if (!k) return false;
  if (!onGround) return false;
  return k.leftGround || k.ticks >= KNOCK_SETTLE_TICKS;
}

/**
 * Watches one flight's leg (`fleeToRefuge`'s walk): a knockback the server sends (entity_velocity for the bot) while it is over
 * ice, then once it is on the ground again the plugin's goal set again (the same goal object: the walk's goto stands, as
 * runGoal's replans). `stop()` ends the watch and says how many times it planned again.
 */
export function watchIceKnocks(bot: Bot, what = "a flight's leg"): { stop: () => number } {
  // 17b2 (iceDrift.ts): every walk over ice is watched for drift (a knock's among it); this leg's own watch then not.
  if (!iceKnockKnobs.replan || iceDriftKnobs.mode !== "off") return { stop: () => 0 };
  let knock: Knock | null = null;
  let replans = 0;
  const lookup: Lookup = (x, y, z) => bot.blockAt(new Vec3(x, y, z))?.name;
  const onVelocity = (packet: { entityId?: number }): void => {
    try {
      if (!bot.entity || packet?.entityId !== bot.entity.id) return;
      if (!overIce(lookup, bot.entity.position)) return;
      knock = { ticks: 0, leftGround: false };
    } catch {
      // the watch's trouble only
    }
  };
  const onTick = (): void => {
    if (!knock) return;
    knock.ticks += 1;
    if (!bot.entity.onGround) knock.leftGround = true;
    if (!replanDue(knock, !!bot.entity.onGround)) return;
    knock = null;
    const goal = bot.pathfinder?.goal;
    if (!goal) return;
    replans += 1;
    const p = bot.entity.position;
    bot.emit("knock_replan" as never, `${what}: thrown by a blow on ice to ${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}: planned again from there` as never);
    bot.pathfinder.setGoal(goal);
  };
  bot._client.on("entity_velocity", onVelocity as never);
  bot.on("physicsTick", onTick);
  return {
    stop: () => {
      bot._client.removeListener("entity_velocity", onVelocity as never);
      bot.removeListener("physicsTick", onTick);
      return replans;
    }
  };
}
