import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import type { Block } from "prismarine-block";
import { matchesName } from "../core/conditions";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import { guarded, throwIfAborted, waitFor, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { requirePos, runGoal } from "./nav";
import { nearbyEntities } from "./observe";
import { setSpawnPoint } from "./spawnCell";
import { waitingOnPurpose } from "./standstill";

/** Beds work in this part of the day cycle (or in a thunderstorm). */
export const NIGHT_FROM = 12542;
export const NIGHT_TO = 23459;
const BED_SEARCH = 16;
/** Vanilla refuses sleep with a monster this close to the bed (horizontally; 5 up or down). */
export const MONSTER_RANGE = 8;
export const MONSTER_RANGE_Y = 5;
/** With everyone asleep the server skips the night after 100 ticks; leave room for a slow server. */
const NIGHT_SKIP_TIMEOUT_MS = 30000;

export interface SleepResult {
  bed: Vec3Like;
  /** The bed is now the respawn point. */
  spawnSet: true;
  /** False when the bot woke without the night being skipped (another player stayed awake). */
  nightSkipped: boolean;
  /** Time of day after waking, 0..24000. */
  time: number;
}

const fmt = (p: Vec3Like): string => `(${p.x}, ${p.y}, ${p.z})`;
const isBed = (name: string): boolean => matchesName("*_bed", name);

function findBed(bot: Bot, position: Vec3Like | undefined): Block {
  if (position !== undefined) {
    const pos = requirePos(position, "bed position").floored();
    const block = bot.blockAt(pos);
    if (!block) throw new ActionError("not_found", `the block at ${fmt(pos)} is not loaded; go closer first`);
    if (!isBed(block.name)) throw new ActionError("not_found", `no bed at ${fmt(pos)}: it is ${block.name}`);
    return block;
  }
  const ids = bot.registry.blocksArray.filter((b) => isBed(b.name)).map((b) => b.id);
  const block = bot.findBlock({ matching: ids, maxDistance: BED_SEARCH });
  if (!block) {
    throw new ActionError("not_found", `no bed within ${BED_SEARCH} blocks; craft one from 3 wool of one colour and 3 planks, and place it`);
  }
  return block;
}

/**
 * Sleeps in a bed until morning. Sleeping sets the respawn point to the bed, so after a death
 * the bot comes back here instead of the world spawn.
 */
export async function sleep(ctx: ActionContext, position?: Vec3Like): Promise<SleepResult> {
  const { bot } = ctx;
  // 6p: a bed used in the Nether or the End explodes (as a player's does): never there.
  const dimension = normalizeDimension(bot.game?.dimension);
  if (dimension !== "overworld") {
    throw new ActionError("cannot_sleep", `a bed explodes in ${dimension === "the_nether" ? "the Nether" : "the End"} when used: sleep only in the overworld; carry the bed back there`, { dimension });
  }
  const bed = findBed(bot, position);
  const where = { x: bed.position.x, y: bed.position.y, z: bed.position.z };
  const thunder = bot.isRaining && (bot as Bot & { thunderState?: number }).thunderState! > 0;
  const time = bot.time.timeOfDay;
  if (!thunder && (time < NIGHT_FROM || time >= NIGHT_TO)) {
    const wait = time < NIGHT_FROM ? `night starts in about ${Math.round((NIGHT_FROM - time) / 20)} s` : "it is nearly morning";
    throw new ActionError("cannot_sleep", `a bed only works at night or in a thunderstorm; it is time ${time} (${wait})`, { time });
  }
  const monsters = nearbyEntities(bot, { kind: "hostile", maxDistance: MONSTER_RANGE + 6 }).filter(
    (e) => Math.hypot(e.position.x - where.x, e.position.z - where.z) <= MONSTER_RANGE && Math.abs(e.position.y - where.y) <= MONSTER_RANGE_Y
  );
  if (monsters.length > 0) {
    throw new ActionError("cannot_sleep", `monsters are near the bed: ${monsters.map((m) => `${m.name} ${m.distance} blocks away`).join(", ")}`, { monsters: monsters.map((m) => m.name) });
  }

  // mineflayer only clicks a bed from within about two blocks of its head.
  if (bot.entity.position.distanceTo(bed.position) > 2.5) {
    await runGoal(ctx, new goals.GoalNear(where.x, where.y, where.z, 2), 30000, `walk to the bed at ${fmt(where)}`);
  }

  let nightSkipped = false;
  await ctx.hand.run(async () => {
    throwIfAborted(ctx);
    const current = bot.blockAt(bed.position);
    if (!current || !isBed(current.name)) throw new ActionError("failed", `the bed at ${fmt(where)} is gone`);
    let refusal = "";
    const onMessage = (message: string, source: string): void => {
      if (source !== "chat") refusal = message;
    };
    bot.on("messagestr", onMessage);
    try {
      await guarded(ctx, bot.sleep(current), { timeoutMs: 8000, what: "lying down in the bed" });
    } catch (error) {
      if (error instanceof ActionError && error.code === "aborted") throw error;
      const why = error instanceof Error ? error.message : String(error);
      throw new ActionError("cannot_sleep", `could not sleep in the bed at ${fmt(where)}: ${refusal || why}`);
    } finally {
      bot.removeListener("messagestr", onMessage);
    }
    try {
      // 10k: asleep, the night waited out: a wait of its own (standstill.ts).
      const woke = await waitingOnPurpose(bot, "asleep in the bed", () => waitFor(ctx, () => !bot.isSleeping, NIGHT_SKIP_TIMEOUT_MS, 250));
      if (woke) {
        // The wake-up arrives at once, the new time only with the server's next time sync (once a second).
        nightSkipped = Boolean(await waitFor(ctx, () => bot.time.timeOfDay < NIGHT_FROM || bot.time.timeOfDay >= NIGHT_TO, 2500, 100));
      } else {
        await bot.wake().catch(() => undefined);
      }
    } catch (error) {
      if (bot.isSleeping) await bot.wake().catch(() => undefined);
      throw error;
    }
  });
  // 6e: the bed is the spawn point now; the cell the start set is no longer kept (spawnCell.ts).
  setSpawnPoint(bot, { cell: where, dimension: normalizeDimension(bot.game?.dimension), kind: "bed", from: "the bed slept in" });
  return { bed: where, spawnSet: true, nightSkipped, time: bot.time.timeOfDay };
}
