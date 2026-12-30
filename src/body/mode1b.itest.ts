// Round mode1b (docs/phases/mode1b.md): what the game does to a warden that is walled in, measured before any tactic is built
// on it. The owner's thought of 2026-12-20: the easiest kill may be to wall a warden in with solid blocks when it comes out
// of the ground, so that it is crushed and dies. Four probes in the test arena (easy), each one MEASURE line; they change
// nothing and assert only that their warden was there. Read the lines, not the green. (Six probes since the first reading.)
//  - "place": a survival player's block into a cell the warden's body fills (its feet, its head) and into one beside it.
//  - "walled": a warden with its brain on in a shaft one block wide, three high, lidded: its health over 30 s (no block in
//    its body: is it crushed?).
//  - "sand": the same shaft open at the top, three blocks of sand let fall into it (what a player sets at the shaft's mouth
//    does the same): where they end, and the warden's health over 40 s.
//  - "calm": the control of the next: the lidded shaft with no sand and a warden whose dig cooldown ends 20 s after its
//    start: is it gone into the ground after that? (A warden of the game's own goes back into the ground when nothing
//    disturbs it; the harness's and the probes' other wardens are kept from it for ten minutes.)
//  - "leaves": the sand on such a warden: is it gone while it suffocates?
//  - "boom": the sand on a warden that is angry at the bot, the bot 8 blocks off in survival mode: its sonic booms heard in
//    40 s, counted from the sound. The bot has the resistance effect, so that it lives to count; what a boom takes is 16f's.
// In "walled", "sand", "calm" and "leaves" the bot is in creative mode, which a warden does not notice: the warden has no
// target and the bot is not part of the measure. In "place" it is in survival mode and the warden has no brain (NoAI), which
// changes nothing about where a block can be set.
//  - "dead" (only when asked for: it takes five minutes): the sand until the warden is dead: after how long, and whether its
//    sculk catalyst lies there.
// Env: MODE1B (a comma list of the probes; default all but "dead").
// Run: npm run test:file -- src/body/mode1b.itest.ts        MODE1B=dead npm run test:file -- src/body/mode1b.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Vec3Like } from "../core/worldState";
import { soundName } from "./hearing";
import { openArena, type Arena } from "./testing/arena";
import { sleep } from "./testing/helpers";

const TAG = "mode1b";
const ASKED = (process.env.MODE1B ?? "place,walled,sand,calm,leaves,boom").split(",").map((p) => p.trim());
/** Whether a probe is left out of this run. */
const skip = (probe: string): { skip: boolean } => ({ skip: !ASKED.includes(probe) });
let arena: Arena;

before(async () => {
  arena = await openArena("Mode1bBot");
});
after(async () => {
  await arena?.cmd(`execute in minecraft:overworld run kill @e[type=minecraft:warden,tag=${TAG}]`).catch(() => undefined);
  await arena?.cmd("gamemode survival {bot}").catch(() => undefined);
  await arena?.close();
});

const world = (command: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${command}`);
const xyz = (p: Vec3Like): string => `${p.x} ${p.y} ${p.z}`;
const warden = `@e[type=minecraft:warden,tag=${TAG},limit=1]`;

/** A player's id as the game's data writes it. */
function uuidInts(uuid: string): number[] {
  const hex = uuid.replace(/-/g, "");
  return [0, 8, 16, 24].map((i) => parseInt(hex.slice(i, i + 8), 16) | 0);
}

async function summon(cell: Vec3Like, digCooldownTicks: number, extra = ""): Promise<void> {
  await world(`kill @e[type=minecraft:warden,tag=${TAG}]`);
  await world(`summon minecraft:warden ${cell.x + 0.5} ${cell.y} ${cell.z + 0.5} {PersistenceRequired:1b,Tags:["${TAG}"]${extra},Brain:{memories:{"minecraft:dig_cooldown":{value:{},ttl:${digCooldownTicks}L}}}}`);
  await sleep(500);
}

/** The warden's health, null when none answers. */
async function health(): Promise<number | null> {
  const m = /entity data: (-?\d+(?:\.\d+)?)/.exec(await world(`data get entity ${warden} Health`));
  return m ? Number(m[1]) : null;
}

async function place(): Promise<string> {
  const m = /entity data: \[(-?[\d.]+)d?, (-?[\d.]+)d?, (-?[\d.]+)d?\]/.exec(await world(`data get entity ${warden} Pos`));
  return m ? `(${Number(m[1]).toFixed(1)},${Number(m[2]).toFixed(1)},${Number(m[3]).toFixed(1)})` : "none";
}

const blockIs = async (cell: Vec3Like, block: string): Promise<boolean> => /Test passed/.test(await world(`execute if block ${xyz(cell)} minecraft:${block}`));

/** The shaft: stone three by three, three high, the middle column open; `column` is its lowest open cell. */
async function shaft(column: Vec3Like): Promise<void> {
  await world(`fill ${column.x - 1} ${column.y} ${column.z - 1} ${column.x + 1} ${column.y + 2} ${column.z + 1} minecraft:stone`);
  await world(`fill ${xyz(column)} ${column.x} ${column.y + 2} ${column.z} minecraft:air`);
}

/** Health every `stepMs` for `forMs`, with the seconds. */
async function watch(forMs: number, stepMs: number): Promise<Array<[number, number | null]>> {
  const series: Array<[number, number | null]> = [];
  const from = Date.now();
  for (;;) {
    series.push([Math.round((Date.now() - from) / 1000), await health()]);
    if (Date.now() - from >= forMs) return series;
    await sleep(stepMs);
  }
}

/** Three blocks of sand let fall into the shaft's mouth, 2 s apart; then what stands in the column, bottom to top, one cell above it too. */
async function sandIn(column: Vec3Like): Promise<string[]> {
  for (let i = 0; i < 3; i++) {
    await world(`setblock ${column.x} ${column.y + 6} ${column.z} minecraft:sand`);
    await sleep(2000);
  }
  const cells: string[] = [];
  for (let dy = 0; dy <= 3; dy++) cells.push((await blockIs({ x: column.x, y: column.y + dy, z: column.z }, "sand")) ? "sand" : (await blockIs({ x: column.x, y: column.y + dy, z: column.z }, "air")) ? "air" : "other");
  return cells;
}

test("mode1b place: a survival player's block into a warden's body and beside it", skip("place"), async () => {
  await arena.reset();
  await arena.cmd("gamemode survival {bot}");
  await arena.cmd("give {bot} minecraft:cobblestone 16");
  const feet = arena.at(2, 0, 0);
  const head = arena.at(2, 2, 0);
  const beside = arena.at(2, 0, -1);
  // A wall behind it, so that its head's cell has a block to be set against.
  await world(`fill ${xyz(arena.at(2, 0, 1))} ${xyz(arena.at(2, 2, 1))} minecraft:stone`);
  await summon(feet, 12000, ",NoAI:1b");
  assert.equal(await health(), 500, "the warden is there");
  const cells = { feet, head, beside };
  const result = (await arena.body
    .runProgram(`const out = {}; for (const [name, cell] of Object.entries(${JSON.stringify(cells)})) { try { await mc.place("cobblestone", cell); out[name] = "placed"; } catch (e) { out[name] = (e.code || "error") + ": " + String(e.message).slice(0, 160); } } return out;`, { timeoutMs: 60_000 })
    .catch((error: unknown) => ({ status: "error", error: { message: String(error) } }))) as { status?: string; value?: unknown; error?: unknown };
  await sleep(1000);
  const stands = { feet: await blockIs(feet, "cobblestone"), head: await blockIs(head, "cobblestone"), beside: await blockIs(beside, "cobblestone") };
  console.log(`MEASURE mode1b place ${JSON.stringify({ gameMode: arena.bot.game.gameMode, program: result.status, said: result.value ?? result.error, standsOnServer: stands, wardenHealth: await health() })}`);
});

test("mode1b walled: a warden in a shaft one wide, lidded, nothing in its body: its health over 30 s", skip("walled"), async () => {
  await arena.reset();
  await arena.cmd("gamemode creative {bot}");
  const column = arena.at(5, 0, 0);
  await shaft(column);
  await summon(column, 12000);
  await world(`setblock ${column.x} ${column.y + 3} ${column.z} minecraft:stone`);
  assert.equal(await health(), 500, "the warden is there");
  const series = await watch(30_000, 10_000);
  console.log(`MEASURE mode1b walled ${JSON.stringify({ gameMode: arena.bot.game.gameMode, health: series, at: await place(), column, cramming: [await world("gamerule max_entity_cramming").catch((e: unknown) => String(e)), await world("gamerule maxEntityCramming").catch((e: unknown) => String(e))].map((t) => t.slice(0, 80)) })}`);
});

test("mode1b sand: three blocks of sand let fall into the shaft: where they end, and its health over 40 s", skip("sand"), async () => {
  await arena.reset();
  await arena.cmd("gamemode creative {bot}");
  const column = arena.at(5, 0, 0);
  await shaft(column);
  await summon(column, 12000);
  assert.equal(await health(), 500, "the warden is there");
  const cells = await sandIn(column);
  const series = await watch(40_000, 5000);
  const items = await world(`execute positioned ${xyz(column)} if entity @e[type=minecraft:item,distance=..6]`);
  console.log(`MEASURE mode1b sand ${JSON.stringify({ gameMode: arena.bot.game.gameMode, column: cells, health: series, at: await place(), itemsNear: items })}`);
});

test("mode1b calm: the lidded shaft, no sand, a warden whose dig cooldown ends after 20 s: is it gone into the ground", skip("calm"), async () => {
  await arena.reset();
  await arena.cmd("gamemode creative {bot}");
  const column = arena.at(5, 0, 0);
  await shaft(column);
  await summon(column, 400);
  await world(`setblock ${column.x} ${column.y + 3} ${column.z} minecraft:stone`);
  assert.equal(await health(), 500, "the warden is there");
  const series = await watch(50_000, 5000);
  console.log(`MEASURE mode1b calm ${JSON.stringify({ gameMode: arena.bot.game.gameMode, health: series, at: await place() })}`);
});

test("mode1b leaves: the sand on a warden whose dig cooldown ends after 20 s: is it gone while it suffocates", skip("leaves"), async () => {
  await arena.reset();
  await arena.cmd("gamemode creative {bot}");
  const column = arena.at(5, 0, 0);
  await shaft(column);
  await summon(column, 400);
  assert.equal(await health(), 500, "the warden is there");
  const cells = await sandIn(column);
  const series = await watch(50_000, 5000);
  console.log(`MEASURE mode1b leaves ${JSON.stringify({ gameMode: arena.bot.game.gameMode, column: cells, health: series, at: await place() })}`);
  await arena.cmd("gamemode survival {bot}");
});

test("mode1b boom: the sand on a warden angry at the bot 8 blocks off: its sonic booms in 40 s", skip("boom"), async () => {
  await arena.reset();
  await arena.cmd("gamemode survival {bot}");
  await arena.cmd("effect give {bot} minecraft:resistance 120 4 true");
  const bot = arena.bot;
  const column = arena.at(8, 0, 0);
  await shaft(column);
  const booms: number[] = [];
  const from = Date.now();
  const onSound = (packet: { sound?: unknown; soundId?: number }): void => {
    if ((soundName(bot, packet.sound as never, packet.soundId) ?? "") === "entity.warden.sonic_boom") booms.push(Math.round((Date.now() - from) / 100) / 10);
  };
  bot._client.on("sound_effect", onSound);
  try {
    await summon(column, 12000, `,anger:{suspects:[{uuid:[I;${uuidInts(bot.player.uuid).join(",")}],anger:150}]}`);
    assert.equal(await health(), 500, "the warden is there");
    const cells = await sandIn(column);
    const sandAt = Math.round((Date.now() - from) / 100) / 10;
    let lowest = bot.health;
    const low = setInterval(() => (lowest = Math.min(lowest, bot.health)), 250);
    const series = await watch(40_000, 10_000);
    clearInterval(low);
    console.log(`MEASURE mode1b boom ${JSON.stringify({ gameMode: bot.game.gameMode, column: cells, sandInAtS: sandAt, boomsAtS: booms, boomsAfterSand: booms.filter((t) => t > sandAt).length, wardenHealth: series, at: await place(), botLowestHealth: lowest, botAlive: bot.health > 0 })}`);
  } finally {
    bot._client.removeListener("sound_effect", onSound);
    await arena.cmd("effect clear {bot}").catch(() => undefined);
  }
});

test("mode1b dead: the sand until the warden is dead: after how long, and whether its sculk catalyst lies there", skip("dead"), async () => {
  await arena.reset();
  await arena.cmd("gamemode creative {bot}");
  const column = arena.at(5, 0, 0);
  await shaft(column);
  await summon(column, 12000);
  assert.equal(await health(), 500, "the warden is there");
  const cells = await sandIn(column);
  const from = Date.now();
  let last: number | null = await health();
  const series: Array<[number, number | null]> = [[0, last]];
  // Read every 5 s, kept every 30 s and at its death.
  for (let reads = 1; last !== null && Date.now() - from < 330_000; reads++) {
    await sleep(5000);
    last = await health();
    if (last === null || reads % 6 === 0) series.push([Math.round((Date.now() - from) / 1000), last]);
  }
  await sleep(1500);
  const catalyst = await world(`execute positioned ${xyz(column)} if entity @e[type=minecraft:item,nbt={Item:{id:"minecraft:sculk_catalyst"}},distance=..8]`);
  console.log(`MEASURE mode1b dead ${JSON.stringify({ gameMode: arena.bot.game.gameMode, column: cells, health: series, deadAfterS: last === null ? Math.round((Date.now() - from) / 1000) - 2 : null, catalystNear: catalyst })}`);
  await arena.cmd("gamemode survival {bot}");
});
