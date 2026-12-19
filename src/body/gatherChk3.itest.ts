// Round chk3 (docs/phases/chk3.md): blazeCrowd.itest's "gathering what a fight left (5l)" as a drill with reps, crowdFirst.ts's
// knob off ("line") and on ("fix"). That test went red on chk3's fix twice ("timed out waiting for: the blaze killed", at the
// first blaze) and once on f86069d7, a line before; its health stays over 16 throughout (1 of damage a blaze), so crowdFirst's
// break-off never holds there. Measured a rep: for each of the three blazes summoned at hand, the reaction under way and the
// bot's distance from the blaze when it was summoned, whether it was killed within 20 s and how soon, the reactions of the rep.
// Measured (j30, j31): all three killed in 6 of 8 reps with the knob on, in 4 of 8 with it off. Each miss alike: the defend
// reflex's walk to a rod after a kill took the bot 2 to 4 blocks from where the next blaze came, that blaze's hit was read as a
// shot from 4 blocks (take_cover, "found no cover nearby"), and nothing fought the blaze, which does not move (NoAI).
// chk3b (docs/phases/chk3b.md, blazeBlow.ts): CHK3B_ARM "line" sets blazeBlowKnobs.blow off (every blaze's hit read as a shot, as
// before), "fix" (the default) on; the arm stands in each MEASURE line.
//   CHK3B_ARM=line CHK3_GATHER_REPS=12 npm run test:file -- --keep src/body/gatherChk3.itest.ts
import { after, before, beforeEach, test } from "node:test";
import { blazeBlowKnobs } from "./blazeBlow";
import { crowdFirstKnobs } from "./crowdFirst";
import { blowsOn } from "./chaseStriker";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { useArena } from "./testing/falls";
import { arenaHelpers, sleep } from "./testing/helpers";

const CROWD_ARM = (process.env.CHK3_ARM ?? "fix").trim();
crowdFirstKnobs.overGuard = !CROWD_ARM.startsWith("line");
const BLOW_ARM = (process.env.CHK3B_ARM ?? "fix").trim();
blazeBlowKnobs.blow = !BLOW_ARM.startsWith("line");
/** The arms in the MEASURE lines: chk3b's, and chk3's crowd knob where it is not the default. */
const ARM = `${BLOW_ARM}${CROWD_ARM === "fix" ? "" : `-crowd-${CROWD_ARM}`}`;
const REPS = Number(process.env.CHK3_GATHER_REPS ?? 6);

let arena: Arena;
const h = arenaHelpers(() => arena);

before(async () => {
  arena = await openArena("GatherChk3");
  useArena(arena);
});

after(async () => {
  arena?.body.reflexes.stop();
  crowdFirstKnobs.overGuard = true;
  blazeBlowKnobs.blow = true;
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
});

const killedAll: boolean[] = [];

for (let n = 1; n <= REPS; n++) {
  test(`chk3 gather ${ARM} ${n}: three blazes at hand, one at a time, rods lying round: each killed by the reflexes`, { timeout: 120_000 }, async () => {
    const bot = arena.bot;
    await h.wearIron();
    await h.give("iron_sword");
    await h.give("shield");
    await h.give("cooked_beef", 8);
    await readyShield(bot);
    const cursor = arena.body.events.cursor();
    // chk3b: whether the server named the hit the blaze's own blow (chaseStriker.ts blowOf), and how far off it was 0.5 s after.
    const blazes: Array<{ reacting: string | null; distance: number | null; blow: boolean; after: number | null; killedS: number | null }> = [];
    try {
      for (const [dx, dz] of [[6, 2], [-5, 4], [2, -9]]) {
        const p = arena.at(dx, 0, dz);
        await h.run(`summon minecraft:item ${p.x + 0.5} ${p.y} ${p.z + 0.5} {Item:{id:"minecraft:blaze_rod",count:1}}`);
      }
      arena.body.reflexes.start();
      for (const [dx, dz] of [[2, 1], [-2, -1], [1, -2]]) {
        const p = arena.at(dx, 1, dz);
        const reacting = arena.body.reflexes.reacting;
        await h.run(`summon minecraft:blaze ${p.x + 0.5} ${p.y} ${p.z + 0.5} {NoAI:1b,Health:1f,PersistenceRequired:1b,Tags:["gather"]}`);
        const seenBy = Date.now() + 5000;
        while (!Object.values(bot.entities).some((e) => e.name === "blaze") && Date.now() < seenBy) await sleep(50);
        const blaze = Object.values(bot.entities).find((e) => e.name === "blaze");
        const distance = blaze ? Math.round(blaze.position.distanceTo(bot.entity.position) * 10) / 10 : null;
        await arena.cmd(`execute in minecraft:overworld positioned ${p.x} ${p.y} ${p.z} run damage {bot} 1 minecraft:mob_attack by @e[type=minecraft:blaze,limit=1,sort=nearest,distance=..3]`);
        const t0 = Date.now();
        await sleep(500);
        const still = blaze ? bot.entities[blaze.id] : undefined;
        const after = still?.position ? Math.round(still.position.distanceTo(bot.entity.position) * 10) / 10 : null;
        const blow = !!blaze && blowsOn(bot).some((b) => b.id === blaze.id && b.t >= t0 - 1000);
        while (Object.values(bot.entities).some((e) => e.name === "blaze") && Date.now() - t0 < 20000) await sleep(50);
        const killed = !Object.values(bot.entities).some((e) => e.name === "blaze");
        blazes.push({ reacting, distance, blow, after, killedS: killed ? Math.round((Date.now() - t0) / 100) / 10 : null });
        if (!killed) {
          await h.run(`kill @e[type=minecraft:blaze,tag=gather]`);
          break;
        }
      }
    } finally {
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
    }
    const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${String(e.detail).slice(0, 140)}`] : []));
    const all = blazes.length === 3 && blazes.every((b) => b.killedS !== null);
    killedAll.push(all);
    console.log(`MEASURE chk3gather ${ARM} ${n} ${JSON.stringify({ all, blazes, lines })}`);
    if (n === REPS) console.log(`MEASURE chk3gather ${ARM} all: the three killed in ${killedAll.filter(Boolean).length} of ${killedAll.length}`);
  });
}
