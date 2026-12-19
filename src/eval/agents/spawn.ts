import type { Bot } from "mineflayer";
import type { EvalConfig } from "../config";
import { connectBot } from "../runner";
import type { RconClient } from "../../server/rcon";
import { noteSpawnPointSet } from "../../body/spawnCell";
import { normalizeDimension, type Vec3Like } from "../../core/worldState";
import { recordOverlay } from "../../overlay/recorder";

/** What the harness lends a run for its sub-agents (phase 5h): its server, its RCON, its trace. */
export interface SubAgentJoin {
  config: EvalConfig;
  rcon: RconClient;
  trace(type: string, data: Record<string, unknown>): void;
  /** A sub-agent died: the run counts its deaths as a teammate's. */
  onDeath(): void;
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * A sub-agent's bot joins the run's server and is made a new player, as the vanilla rule says one
 * is: survival, nothing in its inventory, no effects, no experience, full health and food, on the
 * ground at the world spawn (the compass target the server sends every client), its spawn point
 * there. The harness does this by commands because run names are reused: a name that played in an
 * earlier run would come back where it left with what it had. Every command names this bot only.
 * With `near` (w6, BRAIN_JOIN=parent): a new player all the same, but where its parent stands, its
 * spawn point there, for tests whose site is far from the world spawn.
 */
export async function joinSubAgent(deps: SubAgentJoin, name: string, near?: { position: Vec3Like; dimension: string }): Promise<Bot> {
  const { rcon } = deps;
  const trace = (type: string, data: Record<string, unknown>): void => deps.trace(type, { bot: name, ...data });
  const bot = await connectBot({ ...deps.config, botUsername: name });
  // ov1: its HUD and doings for the overlay, as the root's (src/overlay/recorder.ts), each record with its name.
  recordOverlay(bot, trace);
  bot.on("error", (error) => trace("bot_error", { error: String(error) }));
  bot.on("kicked", (reason) => trace("kicked", { reason: JSON.stringify(reason) }));
  bot.on("death", () => {
    deps.onDeath();
    const p = bot.entity.position;
    trace("death", { x: Math.round(p.x), y: Math.round(p.y), z: Math.round(p.z) });
  });
  const cmd = async (command: string): Promise<string> => {
    const out = await rcon.send(command);
    trace("subagent_rcon", { command, out });
    return out;
  };
  if (bot.health <= 0) {
    bot.respawn();
    await sleep(2000);
  }
  const spawn = bot.spawnPoint;
  const x = Math.floor(spawn.x);
  const z = Math.floor(spawn.z);
  await cmd(`gamemode survival ${name}`);
  await cmd(`clear ${name}`);
  await cmd(`effect clear ${name}`);
  await cmd(`experience set ${name} 0 levels`);
  await cmd(`experience set ${name} 0 points`);
  if (near) {
    // w6, BRAIN_JOIN=parent: where the parent stands (its chunks are loaded, its spot is one to stand on).
    const dim = normalizeDimension(near.dimension);
    const at = { x: Math.floor(near.position.x) + 0.5, y: Math.floor(near.position.y), z: Math.floor(near.position.z) + 0.5 };
    const out = await cmd(`execute in minecraft:${dim} run tp ${name} ${at.x} ${at.y} ${at.z}`);
    if (!/^Teleported/i.test(out)) throw new Error(`sub-agent ${name} could not be put beside its parent: "${out.slice(0, 120)}"`);
    let there = false;
    for (let wait = 0; wait < 75 && !there; wait++) {
      const p = bot.entity?.position;
      there = !!p && normalizeDimension(bot.game?.dimension) === dim && Math.hypot(p.x - at.x, p.z - at.z) <= 2;
      if (!there) await sleep(200);
    }
    if (!there) throw new Error(`sub-agent ${name} did not arrive beside its parent at (${at.x}, ${at.y}, ${at.z})`);
    await cmd(`effect give ${name} minecraft:instant_health 1 10 true`);
    await cmd(`effect give ${name} minecraft:saturation 1 10 true`);
    await cmd(`execute as ${name} at @s run spawnpoint @s ~ ~ ~`);
    await sleep(1500);
    trace("subagent_ready", { at: { x: Math.floor(at.x), y: at.y, z: Math.floor(at.z) }, besideParent: true, dimension: dim });
    return bot;
  }
  // At the world spawn, in the overworld, wherever the name left off: spreadplayers loads the chunks
  // there itself (nobody may be near) and refuses water, as the game puts a new player within the
  // spawn radius on dry ground; then down from a tree top to the ground below the leaves.
  let arrived = false;
  for (const range of [4, 10, 24]) {
    const out = await cmd(`execute in minecraft:overworld run spreadplayers ${x} ${z} 0 ${range} false ${name}`);
    if (!out.startsWith("Spread ")) continue;
    for (let wait = 0; wait < 75 && !arrived; wait++) {
      const p = bot.entity?.position;
      arrived = !!p && normalizeDimension(bot.game?.dimension) === "overworld" && Math.hypot(p.x - x, p.z - z) <= range + 2;
      if (!arrived) await sleep(200);
    }
    if (arrived) break;
  }
  if (!arrived) throw new Error(`sub-agent ${name} could not be put at the world spawn (${x}, ${z})`);
  await cmd(`execute as ${name} at @s positioned over motion_blocking_no_leaves run tp @s ~ ~ ~`);
  await sleep(500);
  await cmd(`effect give ${name} minecraft:instant_health 1 10 true`);
  await cmd(`effect give ${name} minecraft:saturation 1 10 true`);
  await cmd(`execute as ${name} at @s run fill ~ ~ ~ ~ ~1 ~ minecraft:air replace #minecraft:leaves`);
  noteSpawnPointSet(bot, await cmd(`execute as ${name} at @s run spawnpoint @s ~ ~ ~`), "the start");
  await sleep(1500);
  const p = bot.entity.position.floored();
  trace("subagent_ready", { at: { x: p.x, y: p.y, z: p.z }, worldSpawn: { x, y: Math.floor(spawn.y), z } });
  return bot;
}
