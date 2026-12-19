// Round 14m (docs/phases/14m.md), the owner's word: in the End run, the dragon dead, the bot goes home through the exit
// portal in the middle (endExit.ts). On the server, the harness's RCON only for the scene (the bot never uses a command):
// an End with a dragon and no crystals (the eval's reset), the bot on the island's ground with its reflexes on, the
// dragon brought to its death by the harness (its flight to the portal, the 10 s, the portal lit). Then:
// - the first exit of a fresh name: the reflexes' end_exit walks it to the fountain and in; the server's win_game (its
//   value as sent), the body's answer, back in the overworld;
// - a task naming an End city (setEndStay), a second dragon brought down: it stays; END_EXIT=off: it stays (the line); the
//   stay taken off: home, the second exit of the same name (no credits: a plain change of world);
// - back in the End with no dragon in it (a visit for something else): it stays; mc.enterPortal() at the fountain takes it
//   home (the model's way), no End kit made before it;
// - WIN_RESPAWN=off on a second fresh name, mc.enterPortal() at the fountain: the first exit stays between the worlds (the
//   line), until the respawn is asked for (the fix's one packet, sent by the test here).
// Every line the record reads is printed as ENDEXIT14M {...}.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { normalizeDimension } from "../core/worldState";
import { loadEvalConfig } from "../eval/config";
import { connectBot, disconnect } from "../eval/runner";
import { watchEndExit } from "../eval/endExit";
import { prepareBot } from "../eval/setup";
import { RconClient } from "../server/rcon";
import { Body } from "./body";
import { setEndRun } from "./bowLock";
import { dragonNow, exitPortal, setEndStay } from "./endExit";
import { PILLAR_BLOCKS } from "./pillar";
import type { BodyEvent } from "./events";

let rcon: RconClient;
const bots: Bot[] = [];
const bodies: Body[] = [];
const trace = (): void => undefined;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const say = (what: string, data: Record<string, unknown>): void => console.log(`ENDEXIT14M ${JSON.stringify({ what, ...data })}`);
const inEnd = (c: string): Promise<string> => rcon.send(`execute in minecraft:the_end run ${c}`);
const dimension = (bot: Bot): string => normalizeDimension(bot.game?.dimension);
/** A name the server has never seen (its player data fresh: the credits not seen). */
const freshName = (tag: string): string => `${tag}${String(Date.now() % 100000).padStart(5, "0")}`;

interface Watch {
  wins: Array<{ t: number; reason: unknown; value: unknown }>;
  respawns: Array<{ t: number; dimension: string }>;
  said: string[];
  /** The eval runner's end_exit records (src/eval/endExit.ts watchEndExit). */
  exits: Array<{ from: string; to: string }>;
}
const watches = new Map<Bot, Watch>();

async function join(name: string): Promise<Bot> {
  const config = loadEvalConfig();
  const bot = await connectBot({ ...config, botUsername: name });
  bot.on("error", () => undefined);
  const w: Watch = { wins: [], respawns: [], said: [], exits: [] };
  const client = (bot as unknown as { _client: { on(e: string, f: (p: Record<string, unknown>) => void): void } })._client;
  client.on("game_state_change", (p) => {
    if (p.reason === 4 || p.reason === "win_game") w.wins.push({ t: Date.now(), reason: p.reason, value: p.gameMode });
  });
  client.on("respawn", (p) => {
    const raw = (p.worldState as { dimension?: unknown } | undefined)?.dimension ?? p.dimension;
    w.respawns.push({ t: Date.now(), dimension: String(raw) });
  });
  bot.on("win_game" as never, ((line: string) => w.said.push(line)) as never);
  // The eval runner's own reading of the ways home (src/eval/endExit.ts), as the runner wires it.
  watchEndExit(bot, (data) => w.exits.push(data));
  watches.set(bot, w);
  bots.push(bot);
  return bot;
}

before(async () => {
  const config = loadEvalConfig();
  rcon = await RconClient.connect({ host: config.rconHost, port: config.rconPort, password: config.rconPassword, timeoutMs: 60000 });
});

after(async () => {
  for (const body of bodies) body.reflexes.stop();
  for (const bot of bots) {
    setEndRun(bot, false);
    setEndStay(bot, null);
    await prepareBot(bot, rcon, undefined, { x: 512, z: 512 }, trace).catch(() => undefined);
    await disconnect(bot);
  }
  delete process.env.WIN_RESPAWN;
  delete process.env.END_EXIT;
  rcon?.close();
});

/** The feet's height on the island's ground at (x, z), from the client: the highest solid block below 80 with room over it. */
function groundFeet(bot: Bot, x: number, z: number): number {
  for (let y = 80; y > 40; y--) {
    const below = bot.blockAt(new Vec3(x, y - 1, z));
    const feet = bot.blockAt(new Vec3(x, y, z));
    const head = bot.blockAt(new Vec3(x, y + 1, z));
    if (below?.boundingBox === "block" && feet?.boundingBox === "empty" && head?.boundingBox === "empty") return y;
  }
  return 0;
}

/** Puts the bot on the End island's ground at (x, z) (from wherever it is, the harness's teleport) and waits until it stands there. */
async function onIsland(bot: Bot, x: number, z: number): Promise<void> {
  // The harness's: no hurt from the dragon's blows nor the drop onto the ground.
  for (const e of ["resistance 900 4", "fire_resistance 900 0", "slow_falling 30 0"]) await rcon.send(`effect give ${bot.username} minecraft:${e} true`);
  // First anywhere up high in the End, the chunks loaded, then on the ground the client sees.
  await inEnd(`tp ${bot.username} ${x + 0.5} 90 ${z + 0.5}`);
  const into = Date.now() + 15000;
  while (Date.now() < into && dimension(bot) !== "the_end") await sleep(100);
  assert.equal(dimension(bot), "the_end", "teleported into the End");
  let feet = 0;
  for (const until = Date.now() + 15000; Date.now() < until && feet === 0; ) {
    feet = groundFeet(bot, x, z);
    if (feet === 0) await sleep(250);
  }
  assert.ok(feet > 0, `the island's ground at (${x}, ${z}) loaded`);
  await inEnd(`tp ${bot.username} ${x + 0.5} ${feet} ${z + 0.5}`);
  for (const until = Date.now() + 8000; Date.now() < until && !(bot.entity.onGround && Math.abs(bot.entity.position.y - feet) < 0.6); ) await sleep(100);
}

/** Waits until the bot is in `want` (or the time is up); the seconds it took, or null. */
async function until(bot: Bot, want: string, ms: number): Promise<number | null> {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (dimension(bot) === want && bot.entity?.position) return Math.round((Date.now() - t0) / 100) / 10;
    await sleep(200);
  }
  return null;
}

function reflexLines(body: Body, cursor: number): string[] {
  return body.events
    .since(cursor)
    .filter((e: BodyEvent) => e.type === "reflex")
    .map((e) => `${(e as { name: string }).name}: ${String((e as { detail?: string }).detail ?? "").slice(0, 220)}`);
}


let first: Bot;
let firstBody: Body;
/** The first exit went home: the cases after it build on it (else skipped, the server freed sooner). */
let firstHome = false;

const KIT = [
  { item: "minecraft:iron_sword", count: 1 },
  { item: "minecraft:cooked_beef", count: 16 }
];

/** The dragon brought to its death by the harness while the bot looks on; when the portal lit (null: it did not). */
async function bringDown(bot: Bot): Promise<{ litAfter: number | null; dyingSeen: boolean }> {
  for (const end = Date.now() + 15000; Date.now() < end && dragonNow(bot) !== "alive"; ) await sleep(200);
  say("before", { name: bot.username, dragon: dragonNow(bot), portal: exitPortal(bot) });
  assert.equal(dragonNow(bot), "alive", "the reset's dragon in view");
  assert.equal(exitPortal(bot), null, "the portal unlit while it lives");
  // A death as a kill brings it (its flight to the portal, the 10 s), not /kill's removal: an explosion's damage (the dragon takes
  // none of the generic kind, only a player's and the tag always_hurts_ender_dragons'), /kill when that brings it no death.
  const t0 = Date.now();
  say("damage", { out: await inEnd("damage @e[type=minecraft:ender_dragon,limit=1] 1000 minecraft:explosion") });
  let litAt: number | null = null;
  let dyingSeen = false;
  for (const end = Date.now() + 90000; Date.now() < end && litAt === null && dimension(bot) === "the_end"; ) {
    if (dragonNow(bot) === "dying") dyingSeen = true;
    if (exitPortal(bot)) litAt = Date.now();
    else await sleep(100);
  }
  if (litAt === null && dimension(bot) === "the_end") {
    say("fallback_kill", { out: await inEnd("kill @e[type=minecraft:ender_dragon]") });
    for (const end = Date.now() + 20000; Date.now() < end && !exitPortal(bot); ) await sleep(100);
    if (exitPortal(bot)) litAt = Date.now();
  }
  return { litAfter: litAt === null ? null : Math.round((litAt - t0) / 100) / 10, dyingSeen };
}

/** The fountain as the client has it, for a way home that failed: each level's rows from z -5 to 5, x -5 to 5 (P portal, B bedrock, . air, # other). */
function fountainDump(bot: Bot): Record<string, string[]> {
  const y0 = exitPortal(bot)?.y ?? 65;
  const out: Record<string, string[]> = {};
  for (let y = y0 - 1; y <= y0 + 2; y++) {
    const rows: string[] = [];
    for (let z = -5; z <= 5; z++) {
      let row = "";
      for (let x = -5; x <= 5; x++) {
        const n = bot.blockAt(new Vec3(x, y, z))?.name ?? "?";
        row += n === "end_portal" ? "P" : n === "bedrock" ? "B" : n === "air" ? "." : n === "end_stone" ? "e" : "#";
      }
      rows.push(row);
    }
    out[String(y)] = rows;
  }
  return out;
}

function carried(bot: Bot): Record<string, number> {
  const out: Record<string, number> = {};
  for (const i of bot.inventory.items()) out[i.name] = (out[i.name] ?? 0) + i.count;
  return out;
}

/** The stronghold's stone bricks: the End kit's towers' blocks mined about the portal (endKit.ts). */
const STONE_BRICKS = ["stone_bricks", "cracked_stone_bricks", "mossy_stone_bricks"];

/**
 * 21g2 (docs/phases/21g2.md; 21g's question 2): what an End kit makes (endKit.ts endKitAtPortal), out of the counts: the
 * pickaxes, the arrows and the bow, the stone bricks it mines for the towers, the towers' blocks in all, the food it eats.
 * Not the rest: the walk up onto the fountain's rim places a block or two and may pick up a torch, which 21g read as a kit made
 * (cobblestone 10 to 8, a torch 4 to 5, on the line as on 21g's fix).
 */
function kitCounts(bot: Bot, counts: Record<string, number>): { pickaxes: number; arrows: number; bows: number; stoneBricks: number; towerBlocks: number; food: number } {
  const sum = (pick: (name: string) => boolean): number => Object.entries(counts).filter(([name]) => pick(name)).reduce((n, [, c]) => n + c, 0);
  return {
    pickaxes: sum((n) => n.endsWith("_pickaxe")),
    arrows: sum((n) => n === "arrow" || n === "spectral_arrow" || n === "tipped_arrow"),
    bows: sum((n) => n === "bow"),
    stoneBricks: sum((n) => STONE_BRICKS.includes(n)),
    towerBlocks: sum((n) => PILLAR_BLOCKS.includes(n)),
    food: sum((n) => Boolean(bot.registry.foodsByName[n]))
  };
}

test("14m the first exit of a fresh name: the dragon brought down, the portal lit, the reflexes take the bot home; the credits answered", async () => {
  first = await join(freshName("Exit14m"));
  await prepareBot(first, rcon, { end: { crystals: false }, give: KIT }, undefined, trace);
  firstBody = new Body(first);
  bodies.push(firstBody);
  firstBody.reflexes.start();
  setEndRun(first, true);
  setEndStay(first, null);
  await onIsland(first, 30, 0);
  const w = watches.get(first) as Watch;
  const cursor = firstBody.events.cursor();
  const t0 = Date.now();
  const down = await bringDown(first);
  const home = await until(first, "overworld", 150000);
  // The reaction's line comes at its end, a moment after the arrival (the ground loaded, the step out).
  for (const end = Date.now() + 20000; home !== null && Date.now() < end && !reflexLines(firstBody, cursor).some((l) => /^end_exit: /.test(l)); ) await sleep(250);
  const p = first.entity.position;
  say("first_exit", { name: first.username, ...down, homeAfter: home === null ? null : Math.round((Date.now() - t0) / 100) / 10, dimension: dimension(first), at: [Math.round(p.x), Math.round(p.y), Math.round(p.z)], wins: w.wins.map((x) => ({ reason: x.reason, value: x.value, after: Math.round((x.t - t0) / 100) / 10 })), said: w.said, respawns: w.respawns.map((r) => r.dimension), reflexes: reflexLines(firstBody, cursor) });
  if (home === null) say("fountain", { at: first.entity.position, rows: fountainDump(first) });
  assert.notEqual(down.litAfter, null, "the portal lit");
  assert.notEqual(home, null, "home in the overworld");
  assert.equal(w.wins.length, 1, "one win_game: the credits of a first exit");
  assert.equal(w.wins[0].value, 0, "1.21.11 sends the value 0 at a first exit");
  assert.match(w.said.join(" | "), /the respawn asked for by the body/);
  assert.ok(reflexLines(firstBody, cursor).some((l) => /^end_exit: /.test(l)), "the reflexes' end_exit took it");
  assert.equal(w.exits.length, 1, "the runner's end_exit: one way home");
  firstHome = true;
});

test("14m a task naming an End city stays after the kill; END_EXIT=off stays (the line); the stay taken off, home: the second exit, no credits", async (t) => {
  if (!firstHome) return t.skip("the first exit did not go home");
  const w = watches.get(first) as Watch;
  const wins = w.wins.length;
  // The stay first: the reflexes look every second.
  setEndStay(first, "end_city");
  firstBody.reflexes.stop();
  await prepareBot(first, rcon, { end: { crystals: false }, give: KIT }, undefined, trace);
  firstBody.reflexes.start();
  setEndRun(first, true);
  await onIsland(first, 25, -10);
  const cursor = firstBody.events.cursor();
  const down = await bringDown(first);
  assert.notEqual(down.litAfter, null, "the portal lit");
  const stayed = await until(first, "overworld", 25000);
  say("stay_end_city", { ...down, left: stayed, dimension: dimension(first), reflexes: reflexLines(firstBody, cursor) });
  assert.equal(stayed, null, "stays in the End for its End city");
  setEndStay(first, null);
  process.env.END_EXIT = "off";
  const line = await until(first, "overworld", 15000);
  say("end_exit_off", { left: line, dimension: dimension(first) });
  assert.equal(line, null, "the line: no way home by itself");
  delete process.env.END_EXIT;
  const t0 = Date.now();
  const home = await until(first, "overworld", 120000);
  for (const end = Date.now() + 20000; home !== null && Date.now() < end && !reflexLines(firstBody, cursor).some((l) => /^end_exit: /.test(l)); ) await sleep(250);
  say("second_exit", { name: first.username, homeAfter: home, dimension: dimension(first), newWins: w.wins.slice(wins).map((x) => x.value), respawns: w.respawns.map((r) => r.dimension), reflexes: reflexLines(firstBody, cursor), seconds: Math.round((Date.now() - t0) / 100) / 10 });
  assert.notEqual(home, null, "home once nothing more is named");
  assert.equal(w.wins.length, wins, "no win_game at the second exit of the name: the credits seen (seenCredits)");
  assert.equal(w.exits.length, 2, "the runner's end_exit: the second way home (the reset's teleport into the End none)");
});

test("14m back in the End with no dragon in it: it stays; mc.enterPortal() at the fountain takes it home, no End kit made before", async (t) => {
  if (!firstHome) return t.skip("the first exit did not go home");
  await rcon.send(`give ${first.username} minecraft:oak_log 8`);
  await rcon.send(`give ${first.username} minecraft:cobblestone 16`);
  await onIsland(first, 7, 3);
  const cursor = firstBody.events.cursor();
  const stayed = await until(first, "overworld", 15000);
  say("no_dragon_visit", { left: stayed, dimension: dimension(first), dragon: dragonNow(first), portal: exitPortal(first)?.cells.length ?? 0, reflexes: reflexLines(firstBody, cursor) });
  assert.equal(stayed, null, "no dragon seen in this visit: no way home by itself");
  // The reflexes' own chores (early_gear's spare of the logs and the stone) out of the count: the call alone.
  firstBody.reflexes.stop();
  await firstBody.reflexes.settled();
  const before = carried(first);
  const t0 = Date.now();
  const trip = await firstBody.api().enterPortal().then(
    (r) => r,
    (e: unknown) => {
      say("enter_portal_error", { error: e instanceof Error ? e.message : String(e), at: first.entity.position, rows: fountainDump(first) });
      throw e;
    }
  );
  const after = carried(first);
  firstBody.reflexes.start();
  say("enter_portal", { trip, seconds: Math.round((Date.now() - t0) / 100) / 10, dimension: dimension(first), before, after });
  assert.equal(dimension(first), "overworld");
  assert.equal(trip.from.dimension, "the_end");
  // 21g2: what an End kit makes, not the walk's own blocks (kitCounts).
  const kitBefore = kitCounts(first, before);
  const kitAfter = kitCounts(first, after);
  say("kit_counts", { before: kitBefore, after: kitAfter });
  assert.equal(kitAfter.pickaxes, kitBefore.pickaxes, "no pickaxe made at the exit portal (14d's kit is the way in's)");
  assert.equal(kitAfter.arrows, kitBefore.arrows, "no arrow made at the exit portal");
  assert.equal(kitAfter.bows, kitBefore.bows, "no bow made at the exit portal");
  assert.equal(kitAfter.stoneBricks, kitBefore.stoneBricks, "no stone bricks mined for the towers at the exit portal");
  assert.ok(Math.abs(kitAfter.towerBlocks - kitBefore.towerBlocks) < 64, `the towers' blocks: no stack gathered or spent at the exit portal (${kitBefore.towerBlocks} to ${kitAfter.towerBlocks})`);
  assert.equal(kitAfter.food, kitBefore.food, "no meal eaten at the exit portal");
  assert.equal((watches.get(first) as Watch).exits.length, 3, "the runner's end_exit: the third way home");
});

test("14m WIN_RESPAWN=off on a fresh name: the first exit stays between the worlds (the line) until the respawn is asked for", async () => {
  const bot = await join(freshName("Line14m"));
  await prepareBot(bot, rcon, { give: [{ item: "minecraft:iron_sword", count: 1 }] }, { x: 512, z: 512 }, trace);
  const body = new Body(bot);
  bodies.push(body);
  body.reflexes.start();
  process.env.WIN_RESPAWN = "off";
  try {
    await onIsland(bot, 7, -3);
    const w = watches.get(bot) as Watch;
    const t0 = Date.now();
    const trip = body.api().enterPortal();
    trip.catch(() => undefined);
    for (const end = Date.now() + 60000; Date.now() < end && w.wins.length === 0; ) await sleep(200);
    assert.equal(w.wins.length, 1, "the exit's win_game came");
    const stuck = await until(bot, "overworld", 20000);
    say("line_limbo", { name: bot.username, winValue: w.wins[0].value, winAfter: Math.round((w.wins[0].t - t0) / 100) / 10, leftWithin20: stuck, dimension: dimension(bot), said: w.said });
    assert.equal(stuck, null, "the line: 20 s after the win_game still in the End's client world, out of the server's");
    assert.match(w.said.join(" | "), /left unanswered/);
    // The fix's one packet (endExit.ts watchWinGame), sent here by hand.
    (bot as unknown as { _client: { write(n: string, p: unknown): void } })._client.write("client_command", { actionId: 0 });
    const out = await until(bot, "overworld", 15000);
    const ended = await trip.then(
      (r) => `home: ${JSON.stringify(r)}`,
      (e: unknown) => `threw: ${e instanceof Error ? e.message : String(e)}`
    );
    say("line_respawn_asked", { homeAfter: out, dimension: dimension(bot), enterPortal: ended });
    assert.notEqual(out, null, "the respawn asked for: home");
    assert.equal(w.exits.length, 1, "the runner's end_exit: its way home");
  } finally {
    delete process.env.WIN_RESPAWN;
  }
});

test("14m a death in the End wakes the bot in the overworld: no way home for the runner's end_exit", async () => {
  const bot = bots[bots.length - 1];
  assert.ok(bot && bot !== first, "the line's bot");
  const w = watches.get(bot) as Watch;
  const exits = w.exits.length;
  await onIsland(bot, 30, -8);
  await rcon.send(`effect clear ${bot.username}`);
  await rcon.send(`kill ${bot.username}`);
  const back = await until(bot, "overworld", 30000);
  for (const end = Date.now() + 5000; Date.now() < end && !(bot.health > 0); ) await sleep(200);
  say("death_in_end", { name: bot.username, back, dimension: dimension(bot), exits: w.exits.slice(exits) });
  assert.notEqual(back, null, "respawned in the overworld");
  assert.equal(w.exits.length, exits, "a death is no way home");
});

test("14m the walk onto the rim from beside the fountain (0.5, 4.5): the fountain's step cost kept (HOME_WALK=off, the line) and lifted", async (t) => {
  if (!firstHome) return t.skip("the first exit did not go home");
  for (const mode of ["off", "on"]) {
    process.env.HOME_WALK = mode;
    try {
      await onIsland(first, 0, 4);
      const t0 = Date.now();
      const out = await firstBody.api().enterPortal().then(
        (r) => `home at ${JSON.stringify(r.position)}`,
        (e: unknown) => `threw: ${e instanceof Error ? e.message.slice(0, 200) : String(e)}`
      );
      say("rim_walk", { homeWalk: mode, from: [0.5, 4.5], out, seconds: Math.round((Date.now() - t0) / 100) / 10, dimension: dimension(first) });
      if (mode === "on") assert.equal(dimension(first), "overworld", out);
    } finally {
      delete process.env.HOME_WALK;
    }
  }
});
