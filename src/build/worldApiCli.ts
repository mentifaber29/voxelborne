// The build planner's world API for a vanilla server: npm run world-api
// An observer bot (WORLD_API_BOT, default PlannerEye) joins the server of MC_SERVER and the API is
// served on 127.0.0.1:WORLD_API_PORT (default 8767, where the planner looks for the mod's). The
// planner reads the ground and the boxes round its plots through it; with
// PIPELINE_PLANNER_PLACEMENT=agents it places nothing and hands each result to agents as a work
// package. The bot reads what it has loaded: an operator puts it over the settlement (as a player
// would stand there), for example /gamemode spectator PlannerEye and /tp PlannerEye <x> <y> <z>.
import mineflayer from "mineflayer";
import { loadEvalConfig } from "../eval/config";
import { blockDataFor } from "./blockData";
import { botWorldReader, startWorldApi } from "./worldApi";

async function main(): Promise<number> {
  const config = loadEvalConfig();
  const username = (process.env.WORLD_API_BOT ?? "PlannerEye").trim() || "PlannerEye";
  const port = Number(process.env.WORLD_API_PORT ?? 8767);
  const token = (process.env.PIPELINE_PLANNER_WORLD_API_TOKEN ?? "").trim();
  const bot = mineflayer.createBot({ host: config.mcHost, port: config.mcPort, username, auth: "offline", ...(config.mcVersion !== "auto" ? { version: config.mcVersion } : {}) });
  bot.on("error", (e) => console.error(`observer: ${e.message}`));
  await new Promise<void>((resolve, reject) => {
    bot.once("spawn", () => resolve());
    bot.once("kicked", (reason) => reject(new Error(`the observer was kicked: ${JSON.stringify(reason)}`)));
  });
  const data = blockDataFor();
  const api = await startWorldApi({ reader: botWorldReader(bot, data), data, port, ...(token ? { token } : {}), log: (e) => console.log(JSON.stringify(e)) });
  const p = bot.entity.position;
  console.log(`World API ${api.url} for the planner (PIPELINE_PLANNER_WORLD_API_URL), read by ${username} at (${Math.floor(p.x)}, ${Math.floor(p.y)}, ${Math.floor(p.z)}) on ${config.mcHost}:${config.mcPort}. Ctrl-C ends it.`);
  await new Promise<void>((resolve) => {
    process.once("SIGINT", () => resolve());
    bot.once("end", () => resolve());
  });
  await api.close();
  bot.quit();
  return 0;
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
);
