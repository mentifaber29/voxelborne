import { Movements, goals, pathfinder } from "mineflayer-pathfinder";
import { countMatching } from "../../core/conditions";
import { countInventory } from "../../core/worldState";
import { NO_USAGE, type AgentAdapter, type AgentFinish } from "./agent";

const MAX_ATTEMPTS = 6;

/**
 * Scripted, no LLM: walks to the nearest log, digs it and picks it up.
 * Only solves t0-collect-log. It exists to prove the harness end to end
 * (connect, setup, success detection, trace) without spending tokens.
 */
export const smokeAgent: AgentAdapter = {
  name: "smoke",
  selfTest: true,
  description: "Scripted log collector without LLM. Harness self-test for the success path (t0 only).",
  async start({ bot, trace }) {
    let stopped = false;

    bot.loadPlugin(pathfinder);
    bot.pathfinder.setMovements(new Movements(bot));

    const logIds = bot.registry.blocksArray.filter((b) => b.name.endsWith("_log")).map((b) => b.id);
    const logCount = (): number => countMatching(countInventory(bot.inventory.slots), "*_log");

    const run = async (): Promise<AgentFinish> => {
      const skipped = new Set<string>();
      for (let attempt = 1; attempt <= MAX_ATTEMPTS && !stopped; attempt++) {
        const positions = bot.findBlocks({ matching: logIds, maxDistance: 64, count: 32 });
        const target = positions.find((p) => !skipped.has(p.toString()));
        if (!target) {
          return { claimedSuccess: false, note: "no log within 64 blocks" };
        }
        skipped.add(target.toString());
        trace("smoke_target", { attempt, x: target.x, y: target.y, z: target.z });

        try {
          await bot.pathfinder.goto(new goals.GoalGetToBlock(target.x, target.y, target.z));
          const block = bot.blockAt(target);
          if (!block || !block.name.endsWith("_log")) continue;
          await bot.dig(block);
          // Walk into the gap so the dropped item is picked up.
          await bot.pathfinder.goto(new goals.GoalNear(target.x, target.y, target.z, 1));
        } catch (error) {
          trace("smoke_attempt_failed", { attempt, error: String(error) });
          continue;
        }

        const deadline = Date.now() + 4000;
        while (Date.now() < deadline && !stopped) {
          if (logCount() > 0) {
            return { claimedSuccess: true };
          }
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
      }
      return { claimedSuccess: false, note: stopped ? "stopped" : "no log picked up" };
    };

    return {
      finished: run(),
      stop: async () => {
        stopped = true;
        // setGoal(null) cancels immediately; pathfinder.stop() would only take effect at the next path node.
        bot.pathfinder.setGoal(null);
      },
      usage: () => NO_USAGE
    };
  }
};
