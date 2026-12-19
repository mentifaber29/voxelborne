// Round chk3 (docs/phases/chk3.md): blazeCrowd.itest.ts's "burning at low health among blazes (5l)" as a drill with reps: three
// blazes summoned round the bot at health 12, alight, the n3 kit, the reflexes on; measured: the first reaction and when it
// began after the reflexes' start, whether break_off came within CHK3_MS (default 12 s), and the state at the start (health,
// the loss within 5 s, a blaze's burst due).
// CHK3_ARM line or fix (crowdFirst.ts's knob), CHK3_HOG "busy,period" (the load), CHK3_REPS, CHK3_MS:
//   CHK3_ARM=line CHK3_HOG=150,250 CHK3_REPS=16 npm run test:file -- --keep src/body/burnCrowdChk3.itest.ts
import { after, before, beforeEach, test } from "node:test";
import { healthLost } from "./breakOff";
import { crowdFirstKnobs } from "./crowdFirst";
import { readyShield, burstDue } from "./shield";
import { onFire } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { useArena } from "./testing/falls";
import { arenaHelpers, eventually } from "./testing/helpers";

const REPS = Number(process.env.CHK3_REPS ?? 4);
const MS = Number(process.env.CHK3_MS ?? 12000);
const ARM = (process.env.CHK3_ARM ?? "fix").trim();
/** The arms: "line" (crowdFirstKnobs.overGuard off: the guard first, as before chk3) or "fix" (on). */
crowdFirstKnobs.overGuard = !ARM.startsWith("line");
/** "busy,period" (ms): the process's thread held busy that long in each period while the reflexes run, as a loaded machine holds it. */
const HOG = (process.env.CHK3_HOG ?? "").split(",").map(Number);

function hog(): () => void {
  const [busy, period] = HOG;
  if (!(busy > 0 && period > busy)) return () => undefined;
  const timer = setInterval(() => {
    const end = Date.now() + busy;
    while (Date.now() < end) {
      // held, as a loaded machine holds the thread
    }
  }, period);
  return () => clearInterval(timer);
}

let arena: Arena;
const h = arenaHelpers(() => arena);

before(async () => {
  arena = await openArena("BurnCrowdChk3");
  useArena(arena);
});
after(async () => {
  arena?.body.reflexes.stop();
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});
beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
});

for (let n = 1; n <= REPS; n++) {
  test(`chk3 burning ${ARM} ${n}: three blazes round, health 12, alight, the n3 kit: the first reaction`, { timeout: 120_000 }, async () => {
    const bot = arena.bot;
    await h.wearIron();
    await h.give("iron_sword");
    await h.give("shield");
    await h.give("cobblestone", 40);
    await h.give("cooked_beef", 16);
    await readyShield(bot);
    // The first rep of a process: the health watch is the reflexes' (breakOff.ts watchHealthLoss), installed at their first start.
    arena.body.reflexes.start();
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    const tDamage = Date.now();
    await arena.cmd("damage {bot} 8 minecraft:generic");
    await eventually(() => bot.health <= 12.5, "health 12");
    const tSummon = Date.now();
    for (const [dx, dz] of [[6, 2], [-6, 2], [0, -7]]) {
      const p = arena.at(dx, 2, dz);
      await h.run(`summon minecraft:blaze ${p.x + 0.5} ${p.y} ${p.z + 0.5} {PersistenceRequired:1b}`);
    }
    await eventually(() => Object.values(bot.entities).filter((e) => e.name === "blaze").length === 3, "the blazes");
    const feet = arena.at(0, 0, 0);
    await h.run(`setblock ${feet.x} ${feet.y} ${feet.z} minecraft:fire`);
    await eventually(() => onFire(bot.entity), "on fire", 5000);
    await h.run(`setblock ${feet.x} ${feet.y} ${feet.z} minecraft:air`);
    const starts: string[] = [];
    let t0 = 0;
    const onStart = (r: { name: string; why: string }): void => {
      starts.push(`${((Date.now() - t0) / 1000).toFixed(2)} ${r.name}: ${String(r.why).slice(0, 120)}`);
    };
    bot.on("reaction_start" as never, onStart as never);
    const startState = { health: Math.round(bot.health * 10) / 10, lost: healthLost(bot), burst: burstDue(bot)?.name ?? null, sinceDamage: 0, sinceSummon: 0 };
    t0 = Date.now();
    startState.sinceDamage = Math.round((t0 - tDamage) / 100) / 10;
    startState.sinceSummon = Math.round((t0 - tSummon) / 100) / 10;
    const unhog = hog();
    arena.body.reflexes.start();
    await new Promise((r) => setTimeout(r, MS));
    unhog();
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.removeListener("reaction_start" as never, onStart as never);
    const breakOff = starts.some((s) => / break_off:/.test(s));
    console.log(`MEASURE chk3burn ${ARM} ${n} ${JSON.stringify({ t0, breakOff, first: starts[0] ?? null, start: startState, starts: starts.slice(0, 6), health: Math.round(bot.health) })}`);
  });
}
