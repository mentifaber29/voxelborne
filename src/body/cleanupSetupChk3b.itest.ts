// Round chk3b (docs/phases/chk3b.md): blazeCrowd.itest's "the cleanup after a fight (5l)" up to its walls, as a drill with reps.
// That test went red in chk3b's second run of the file (j47, "timed out waiting for: walled in"): in the Nether on netherrack,
// three blazes 4 off, the bot to be at health 10 and alight as the reflexes start; the guard (a burst due from 4.1 blocks) began
// first, and by its end the health was 19: no walls. The setup's order: the tp into the Nether, the blazes, the damage of 10,
// the fire set at the feet, the wait until the bot burns, the fire taken away, the reflexes on. CHK3B_WALLS_SETUP "test": the
// damage dealt once, as the test did; "mended" (the default): dealt again every 0.5 s until the server applies it (at most 20).
// CHK3B_WALLS_REPS the reps (default 8). Measured a rep: each damage dealt (the health before it, the lowest within 0.7 s
// after, the server's reply), the health as the reflexes start, each reaction as it began (its time from their start, the
// health, alight or not), whether 6 of the carried cobblestone stood within 20 s and how soon.
//   CHK3B_WALLS_SETUP=test CHK3B_WALLS_REPS=12 npm run test:file -- --keep src/body/cleanupSetupChk3b.itest.ts
import { after, before, beforeEach, test } from "node:test";
import { readyShield } from "./shield";
import { onFire } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { NETHER, fillIn, inDim, prepareSite, releaseSites, useArena } from "./testing/falls";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

const ARM = (process.env.CHK3B_WALLS_SETUP ?? "mended").trim();
const MENDED = ARM !== "test";
const REPS = Number(process.env.CHK3B_WALLS_REPS ?? 8);
/** What the Nether brings near the shared site, killed before each rep (blazeCrowd.itest's NETHER_OWN). */
const NETHER_OWN = ["blaze", "magma_cube", "ghast", "skeleton", "wither_skeleton", "piglin", "piglin_brute", "zombified_piglin", "hoglin"];

let arena: Arena;
const h = arenaHelpers(() => arena);

before(async () => {
  arena = await openArena("WallsChk3b");
  useArena(arena);
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.reset().catch(() => undefined);
  await releaseSites().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
});

const walledAll: boolean[] = [];

for (let n = 1; n <= REPS; n++) {
  test(`chk3b walls ${ARM} ${n}: alight at health 10 among three blazes in the Nether: walled in`, { timeout: 120_000 }, async () => {
    const bot = arena.bot;
    const site = NETHER;
    await prepareSite(site);
    await fillIn(site.dim, { x: site.x - 5, y: site.top - 1, z: site.z - 5 }, { x: site.x + 5, y: site.top - 1, z: site.z + 5 }, "minecraft:netherrack");
    await h.wearIron();
    await h.give("iron_sword");
    await h.give("iron_pickaxe");
    await h.give("shield");
    await h.give("cobblestone", 40);
    await h.give("cooked_beef", 16);
    await readyShield(bot);
    await inDim(site.dim, `tp ${bot.username} ${site.x + 0.5} ${site.top} ${site.z + 0.5}`);
    await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - (site.x + 0.5)) < 0.5 && bot.entity.onGround, "at the Nether site", 20000);
    const killHostiles = async (): Promise<void> => {
      for (const type of NETHER_OWN) await inDim(site.dim, `kill @e[type=minecraft:${type},x=${site.x},y=${site.top},z=${site.z},distance=..40]`);
    };
    const starts: string[] = [];
    let t0 = 0;
    const onStart = (d: { name: string; why: string }): void => {
      starts.push(`${((Date.now() - t0) / 1000).toFixed(1)}s ${d.name} h${Math.round(bot.health * 10) / 10}${onFire(bot.entity) ? " alight" : ""}: ${d.why.slice(0, 110)}`);
    };
    let walledS: number | null = null;
    const dealt: string[] = [];
    const r1 = (v: number): number => Math.round(v * 10) / 10;
    /** The damage of 10 dealt once: the health before it, the lowest the client saw within 0.7 s (or once at 11 or under). */
    const deal = async (): Promise<boolean> => {
      const before = bot.health;
      const reply = String(await arena.cmd("damage {bot} 10 minecraft:generic")).trim();
      let low = bot.health;
      const end = Date.now() + 700;
      while (Date.now() < end && low > 11) {
        await sleep(50);
        low = Math.min(low, bot.health);
      }
      dealt.push(`h${r1(before)} to h${r1(low)} (${reply.slice(0, 50)})`);
      return /Applied/.test(reply);
    };
    let healthAtStart = 0;
    let most = 0;
    try {
      await killHostiles();
      for (const [dx, dz] of [[4, 1], [-4, 1], [0, -4]]) await inDim(site.dim, `summon minecraft:blaze ${site.x + dx + 0.5} ${site.top + 2} ${site.z + dz + 0.5} {PersistenceRequired:1b}`);
      const blazes = (): number => Object.values(bot.entities).filter((e) => e.name === "blaze" && e.position.distanceTo(bot.entity.position) < 12).length;
      await eventually(() => blazes() === 3, "the blazes", 10000);
      // Moments after the tp into the Nether the server may refuse it: "Target is invulnerable to the given damage type".
      if (!MENDED) await deal();
      else for (let i = 0; i < 20 && !(await deal()); i++) await sleep(500);
      await inDim(site.dim, `setblock ${site.x} ${site.top} ${site.z} minecraft:fire`);
      await eventually(() => onFire(bot.entity), "on fire", 5000);
      await inDim(site.dim, `setblock ${site.x} ${site.top} ${site.z} minecraft:air`);
      bot.on("reaction_start" as never, onStart as never);
      healthAtStart = Math.round(bot.health * 10) / 10;
      t0 = Date.now();
      arena.body.reflexes.start();
      const cobble = bot.registry.blocksByName.cobblestone.id;
      const placed = (): number => bot.findBlocks({ matching: cobble, maxDistance: 10, count: 50 }).length;
      while (Date.now() - t0 < 20000) {
        most = Math.max(most, placed());
        if (most >= 6) {
          walledS = Math.round((Date.now() - t0) / 100) / 10;
          break;
        }
        await sleep(100);
      }
    } finally {
      bot.removeListener("reaction_start" as never, onStart as never);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      await killHostiles().catch(() => undefined);
    }
    const walled = walledS !== null;
    walledAll.push(walled);
    console.log(`MEASURE chk3bwalls ${ARM} ${n} ${JSON.stringify({ walled, walledS, healthAtStart, dealt, most, starts })}`);
    if (n === REPS) console.log(`MEASURE chk3bwalls ${ARM} all: walled in ${walledAll.filter(Boolean).length} of ${walledAll.length}`);
  });
}
