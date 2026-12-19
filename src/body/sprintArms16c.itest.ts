// Round 16c (docs/phases/16c.md): any server test file of src/body run as it is with the sprint's arm set first (sprintPacket.ts
// sprintPacketKnobs), and what the sprint did in it:
//   SPRINT16C_ARM=line SPRINT16C_FILE=witherPair15f2.itest npx tsx tools/coordinator/lockrun.ts 1 "16c wither" -- npx tsx --test
//   --test-concurrency=1 --test-force-exit src/body/sprintArms16c.itest.ts
// SPRINT16C_ARM "line": the knob off (mineflayer's 3 and 4, the sprint at any food); "fix": on (the names and the food rule);
// "packet": the names without the food rule; "alt": line and fix in turn, the arm changed after each tagged line of the drill (a
// rep's end: with an odd number of cases, or each case's arm given twice, every case gets both). SPRINT16C_FILE: the file in
// src/body, its own env as it reads it.
// A SPRINT16C line follows each line the drill prints that begins with one of SPRINT16C_TAGS (default "MEASURE,SHUTIN15M") and each
// teleport of the bot (a rep's start: cutFlee9u's reps print only diagnostics), with what came since the last: the starts and stops
// told (entity_action), the bot's hits (bot.attack) and of them those made while the server had the bot sprinting, the attack sounds
// heard (knockback: a sprint hit; crit; sweep; strong; weak), the food points lost (the drops of food + saturation), the time the
// server had the bot sprinting.
import { test } from "node:test";
import { sprintPacketKnobs } from "./sprintPacket";
import { soundName } from "./hearing";
import type { Bot } from "mineflayer";

const given = (process.env.SPRINT16C_ARM ?? "fix").trim();
if (given !== "line" && given !== "fix" && given !== "packet" && given !== "alt") throw new Error(`SPRINT16C_ARM=${given}: line, fix, packet or alt`);
let arm = given === "alt" ? "line" : given;
const setArm = (a: string): void => {
  arm = a;
  Object.assign(sprintPacketKnobs, { on: a !== "line", food: a === "fix" });
};
setArm(arm);
console.log(`SPRINT16C_ARM ${given}: ${JSON.stringify(sprintPacketKnobs)}`);
const file = (process.env.SPRINT16C_FILE ?? "").trim().replace(/\.ts$/, "");
// old1 (docs/phases/old1.md): with no file named (a whole pass of the server tests, npm run test:shards or test:body) there is
// nothing to measure: a skipped test says so, and nothing is wrapped. The drills it wraps run as their own files in that pass,
// and its default arm is the knobs' own. A name that is no file of src/body is still an error.
const noFile = file === "";
if (!noFile && !/^[A-Za-z0-9]+\.itest$/.test(file)) throw new Error(`SPRINT16C_FILE=${file}: a server test file of src/body (name.itest)`);
const TAGS = (process.env.SPRINT16C_TAGS ?? "MEASURE,SHUTIN15M").split(",").map((s) => s.trim()).filter(Boolean);

const c = { starts: 0, stops: 0, hits: 0, sprintHits: 0, sounds: {} as Record<string, number>, foodLost: 0, sprintMs: 0 };
let serverSprint = false;
let sprintSince = 0;
function line(why: string): string {
  const now = Date.now();
  const ms = c.sprintMs + (serverSprint ? now - sprintSince : 0);
  const sounds = Object.entries(c.sounds)
    .map(([k, v]) => `${k} ${v}`)
    .join(", ");
  const out = `SPRINT16C ${arm} (${why}): told starts ${c.starts} stops ${c.stops}; hits ${c.hits} (server sprinting ${c.sprintHits}); sounds ${sounds || "none"}; food lost ${Math.round(c.foodLost * 10) / 10}; server sprinting ${(ms / 1000).toFixed(1)} s`;
  Object.assign(c, { starts: 0, stops: 0, hits: 0, sprintHits: 0, sounds: {}, foodLost: 0, sprintMs: 0 });
  sprintSince = now;
  return out;
}
const empty = (): boolean => c.starts + c.stops + c.hits === 0 && c.foodLost === 0 && Object.keys(c.sounds).length === 0 && !serverSprint && c.sprintMs === 0;

/* eslint-disable no-console */
const print = console.log.bind(console);
console.log = (...args: unknown[]): void => {
  print(...args);
  const text = typeof args[0] === "string" ? args[0] : "";
  if (!TAGS.some((t) => text.startsWith(t))) return;
  print(line(text.slice(0, 40).replace(/\s+/g, " ")));
  if (given === "alt") setArm(arm === "line" ? "fix" : "line");
};
/* eslint-enable no-console */

let watched: Bot | null = null;
function instrument(bot: Bot): void {
  if (watched) return;
  watched = bot;
  const client = bot._client as unknown as { write: (name: string, params: Record<string, unknown>) => void; on: (e: string, f: (p: never) => void) => void };
  const write = client.write.bind(client);
  client.write = (name, params) => {
    if (name === "entity_action") {
      const a = String(params.actionId);
      if (a === "start_sprinting" || a === "3") c.starts++;
      if (a === "stop_sprinting" || a === "4") c.stops++;
    }
    write(name, params);
  };
  client.on("entity_metadata", (p: { entityId: number; metadata: Array<{ key: number; value: unknown }> }) => {
    if (p.entityId !== bot.entity?.id) return;
    const m = p.metadata.find((x) => x.key === 0);
    if (!m) return;
    const on = ((Number(m.value) | 0) & 0x08) !== 0;
    if (on && !serverSprint) sprintSince = Date.now();
    if (!on && serverSprint) c.sprintMs += Date.now() - sprintSince;
    serverSprint = on;
  });
  client.on("sound_effect", (p: { sound?: never; soundId?: number }) => {
    const name = (soundName(bot, p.sound, p.soundId) ?? "").replace(/^minecraft:/, "");
    const m = /^entity\.player\.attack\.(\w+)/.exec(name);
    if (m) c.sounds[m[1]] = (c.sounds[m[1]] ?? 0) + 1;
  });
  let food = -1;
  bot.on("health", () => {
    const now = (bot.food ?? 0) + ((bot as unknown as { foodSaturation?: number }).foodSaturation ?? 0);
    if (food >= 0 && now < food) c.foodLost += food - now;
    food = now;
  });
  bot.on("forcedMove", () => {
    if (!empty()) print(line("teleport"));
  });
  // mineflayer's plugins (bot.attack among them) are on the bot by its spawn, before the body wraps anything.
  bot.once("spawn", () => {
    const attack = bot.attack.bind(bot);
    (bot as unknown as { attack: (...a: unknown[]) => unknown }).attack = (...a: unknown[]): unknown => {
      c.hits++;
      if (serverSprint) c.sprintHits++;
      return (attack as (...x: unknown[]) => unknown)(...a);
    };
  });
}

if (noFile) test("16c's arms wrapper", { skip: "no SPRINT16C_FILE named: an A/B wrapper, e.g. SPRINT16C_ARM=line SPRINT16C_FILE=witherPair15f2.itest npm run test:file -- src/body/sprintArms16c.itest.ts" }, () => undefined);
else {
  /* eslint-disable @typescript-eslint/no-require-imports */
  const mineflayer = require("mineflayer") as { createBot: (o: unknown) => Bot };
  const create = mineflayer.createBot;
  mineflayer.createBot = (o: unknown): Bot => {
    const bot = create(o);
    instrument(bot);
    return bot;
  };
  require(`./${file}`);
  /* eslint-enable @typescript-eslint/no-require-imports */
}
