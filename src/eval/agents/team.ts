import type { Bot } from "mineflayer";
import type { Vec3Like } from "../../core/worldState";
import type { RconClient } from "../../server/rcon";
import { noteSpawnPointSet } from "../../body/spawnCell";

/**
 * The other agents of a team scenario: more bots on the same server in the same run (one job, one
 * lock). The first bot is set up as in every run (src/eval/setup.ts: a fresh spot, the time and the
 * weather); its teammates join next to it. Their setup touches only themselves: every command
 * names the bot, none hits every player (`time set`, `weather`, `effect @a`), so it cannot undo
 * what the first bot's setup did or reach the scripted player.
 */
export interface TeammateSpec {
  /** Where it starts, from the first bot's origin. Default 3 blocks south of it, then 3 more for each further one. */
  at?: { dx: number; dz: number };
  give?: Array<{ item: string; count: number }>;
}

/** The name of the n-th teammate (1 for the first): the first bot's name and its number, at most 16 letters. */
export function mateName(base: string, n: number): string {
  const suffix = `_${n + 1}`;
  return `${base.slice(0, 16 - suffix.length)}${suffix}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Waits until the client's own position is near (x, z) after a teleport, at most `timeoutMs`. */
async function arrived(bot: Bot, x: number, z: number, timeoutMs: number): Promise<boolean> {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const p = bot.entity?.position;
    if (p && Math.hypot(p.x - x, p.z - z) < 3) return true;
    await sleep(200);
  }
  return false;
}

/** Puts a teammate next to the first bot: survival, empty inventory, full health, its own spawn point there, its items. */
export async function prepareMate(bot: Bot, rcon: RconClient, origin: Vec3Like, spec: TeammateSpec, index: number, trace: (type: string, data: Record<string, unknown>) => void): Promise<Vec3Like> {
  const name = bot.username;
  const cmd = async (command: string): Promise<string> => {
    const out = await rcon.send(command);
    trace("mate_rcon", { bot: name, command, out });
    return out;
  };
  if (bot.health <= 0) {
    bot.respawn();
    await sleep(2000);
  }
  const at = spec.at ?? { dx: 0, dz: 3 * index };
  const x = origin.x + at.dx;
  const z = origin.z + at.dz;
  await cmd(`gamemode survival ${name}`);
  await cmd(`clear ${name}`);
  await cmd(`effect clear ${name}`);
  // Over the ground there (not a tree top), in the overworld, wherever it was when it joined. The
  // position is the block's centre already: one more ~0.5 put the bot on a corner of four columns,
  // its head in a neighbouring trunk (w19: it suffocated there).
  await cmd(`execute in minecraft:overworld positioned ${x} ${origin.y + 8} ${z} positioned over motion_blocking_no_leaves run tp ${name} ~ ~ ~`);
  if (!(await arrived(bot, x + 0.5, z + 0.5, 15000))) throw new Error(`teammate ${name} did not arrive near ${x}, ${z}`);
  await cmd(`effect give ${name} minecraft:instant_health 1 10 true`);
  await cmd(`effect give ${name} minecraft:saturation 1 10 true`);
  await cmd(`execute as ${name} at @s run fill ~ ~ ~ ~ ~1 ~ minecraft:air replace #minecraft:leaves`);
  noteSpawnPointSet(bot, await cmd(`execute as ${name} at @s run spawnpoint @s ~ ~ ~`), "the start");
  for (const { item, count } of spec.give ?? []) await cmd(`give ${name} ${item} ${count}`);
  await sleep(1500);
  const p = bot.entity.position.floored();
  return { x: p.x, y: p.y, z: p.z };
}
