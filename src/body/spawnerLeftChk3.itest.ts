// Round chk3 (docs/phases/chk3.md): whether spawnerFacts.itest's nearby cap measure can leave a blaze for the next run on a
// kept server. Its six blazes (NoAI, PersistenceRequired) stand at (X + 7.5, Y, Z + 0.5) at its end; the cleanup kills them and
// lets the site's chunks go; main's next run of the file on the same server counted a blaze at exactly that cell. A rep here:
// the six summoned at a site of their own in the Nether, seen by the bot, killed; then the bot away to the overworld and the
// chunks let go ("line": at once, as a slow server's cleanup may; "fix": DEATH_MS after the kill, as chk3's cleanup waits);
// after 3 s the chunks forceloaded again and the bot back: what blazes come into its view, with their NoAI flag and health,
// and how many the server counts.
//   CHK3_LEFT=line CHK3_LEFT_REPS=6 npm run test:file -- --keep src/body/spawnerLeftChk3.itest.ts
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const ARM = (process.env.CHK3_LEFT ?? "fix").trim().toLowerCase() === "line" ? "line" : "fix";
const REPS = Number(process.env.CHK3_LEFT_REPS ?? 6);
/** spawnerFacts.itest's DEATH_MS. */
const DEATH_MS = 3000;
/** A site of its own, away from every other test's place. */
const X = 1400;
const Y = 60;
const Z = 1400;
const TAG = "chk3held";

let arena: Arena;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const forceload = (on: boolean): Promise<string> => nether(`forceload ${on ? "add" : "remove"} ${X - 16} ${Z - 16} ${X + 16} ${Z + 16}`);
const r2 = (n: number): number => Math.round(n * 100) / 100;

function count(out: string): number {
  const m = /count:\s*(\d+)/i.exec(out);
  if (m) return Number(m[1]);
  const t = /Test passed, count: (\d+)/i.exec(out);
  return t ? Number(t[1]) : 0;
}

async function toStand(): Promise<void> {
  const bot = arena.bot;
  await nether(`tp ${bot.username} ${X + 0.5} ${Y} ${Z - 5.5} 0 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.z - (Z - 5.5)) < 0.1, "at the stand", 30000);
}

before(async () => {
  arena = await openArena("SpawnerLeftChk3");
  await forceload(true);
  await nether(`fill ${X - 10} ${Y - 1} ${Z - 10} ${X + 10} ${Y + 4} ${Z + 10} minecraft:air`);
  await nether(`fill ${X - 10} ${Y - 1} ${Z - 10} ${X + 10} ${Y - 1} ${Z + 10} minecraft:netherrack`);
  await nether(`kill @e[type=minecraft:blaze,x=${X},y=${Y},z=${Z},distance=..24]`);
  await arena.cmd("gamemode creative {bot}");
});

after(async () => {
  await nether(`kill @e[type=minecraft:blaze,x=${X},y=${Y},z=${Z},distance=..24]`).catch(() => undefined);
  await sleep(DEATH_MS);
  await arena?.cmd("gamemode survival {bot}").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await forceload(false).catch(() => undefined);
  await arena?.close();
});

const left: number[] = [];

for (let n = 1; n <= REPS; n++) {
  test(`chk3 spawner leftover ${ARM} ${n}: six held blazes killed and their chunks let go; loaded again, what comes back`, { timeout: 90_000 }, async () => {
    const bot = arena.bot;
    await forceload(true);
    await toStand();
    await nether(`kill @e[type=minecraft:blaze,x=${X},y=${Y},z=${Z},distance=..24]`);
    await sleep(DEATH_MS);
    for (let i = 0; i < 6; i++) await nether(`summon minecraft:blaze ${X + 7.5} ${Y} ${Z + 0.5} {NoAI:1b,PersistenceRequired:1b,Tags:["${TAG}"]}`);
    await eventually(() => Object.values(bot.entities).filter((e) => e.name === "blaze").length >= 6, "the six seen", 8000);
    await nether(`kill @e[type=minecraft:blaze,tag=${TAG}]`);
    if (ARM === "fix") await sleep(DEATH_MS);
    // The bot away and the chunks let go, as spawnerFacts' cleanup does (its reset takes the bot to the overworld).
    await arena.cmd(`execute in minecraft:overworld run tp {bot} ${arena.origin.x + 0.5} ${arena.origin.y} ${arena.origin.z + 0.5}`);
    await forceload(false);
    await sleep(3000);
    // Back: the chunks loaded again, the bot at its stand, every blaze that comes into its view.
    const seen: Entity[] = [];
    const onSpawn = (e: Entity): void => {
      if (e.name === "blaze") seen.push(e);
    };
    bot.on("entitySpawn", onSpawn);
    let onServer = 0;
    try {
      await forceload(true);
      await toStand();
      const t0 = Date.now();
      while (Date.now() - t0 < 5000) {
        onServer = Math.max(onServer, count(await nether(`execute if entity @e[type=minecraft:blaze,tag=${TAG}]`)));
        await sleep(250);
      }
    } finally {
      bot.removeListener("entitySpawn", onSpawn);
    }
    const blazes = seen.map((e) => {
      const meta = (e as unknown as { metadata?: unknown[] }).metadata ?? [];
      return { at: `${r2(e.position.x - (X + 0.5))}, ${r2(e.position.y - Y)}, ${r2(e.position.z - (Z + 0.5))}`, noAI: typeof meta[15] === "number" ? ((meta[15] as number) & 1) === 1 : null, health: meta[9] ?? null };
    });
    // The six killed are the ones with NoAI; the others are the world's own (a fortress's, beyond the site).
    const held = blazes.filter((b) => b.noAI === true).length;
    left.push(held);
    console.log(`MEASURE chk3left ${ARM} ${n} ${JSON.stringify({ seen: blazes.length, held, onServer, blazes })}`);
    if (n === REPS) console.log(`MEASURE chk3left ${ARM} all: the killed ones back in ${left.filter((k) => k > 0).length} of ${left.length} reps, ${left.reduce((a, b) => a + b, 0)} of ${6 * left.length} blazes`);
  });
}
