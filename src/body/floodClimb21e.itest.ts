// Round 21e (docs/phases/21e.md) on the server: z21d's climb into a flooded cave (snap-4cf14b9f, 21.2 to 21.7 min). From its strip
// mine at y 16 the model's mc.gatherFood({ meals: 40, maxSeconds: 500 }) climbed toward the dry top at (-205, 64, -183): the
// pathfinder towered a shaft one wide at (-203, 17..31, -183), went on at (-203, ·, -182), dug (-203, 36, -182) under a waterlogged
// glow lichen on the floor of a flooded cave (its water all sources, y 37 to 39, stone over it) and the water came down the shaft;
// the walk held jump in the water and rose into the cave, the air reflex cut it at 8 of 20 at (-202.7, 38.2, -180.3), and the bot
// never got out (the run was stopped at 113 min). The owner's word (2026-12-06): at a flooded cave met on the way up, not up
// through it; close it again over the head where it came from, dig sideways first, go up again there; never up through the water.
// The arms (FLOOD21E_ARMS, default "line,fix"): floodClimb.ts floodClimbKnobs { on, waterlogged } both off (the line), `react` (the
// rule on, the climb's digs blind to waterlogged blocks as the line: the rule's own way at the real opening), `fix` (both on).
// The place (fixtures/sites/21e-z21d-shaft: z21d's seed generated on a test server, the run's strip mine at y 16 and 17 carried
// over from the saved world; laid where it lies on this server's world). The cases (FLOOD21E, default "shaft"):
//   shaft  the climb's shaft as at 21.5 min (dirt at (-203, 16, -183), cobblestone 17 to 31, the bot on its top at feet 32);
//   run    the run's start: the bot in the strip mine at (-204.5, 16, -182.5), no shaft.
// The run's kit at 21.2 min (cobblestone, two stone pickaxes, 3 jungle doors, ...), health 20, food 6, day, mobs off, the vanilla
// profile, the reflexes on. A rep: mc.gatherFood({ meals: 40, maxSeconds: 500 }) as the model wrote it, called again after a
// reflex cut it (the model's "run the remaining part again"), until the bot stands under the open sky at y 63 or more (the
// surface) or FLOOD21E_SECONDS (420) are up.
// Measured (one FLOOD21E line a rep): reached the surface and when, the seconds with the eyes in water, the least air, the highest
// feet under water, the reflexes, the climb's own lines (gather_food climb and flood notes), deaths, where it ended, the place
// every 10 s. Asserted on the fix, after all its reps: the surface reached, the least air above 8 (never as deep as the run's
// cut), no death.
// 2026-12-06 (test server 6, the shaft, 4 reps an arm, 420 s): line 2 of 4 at the surface, 27 to 52 s with the eyes in water,
// the least air 2 to 8; react 4 of 4, about 1 s in water, air 19; fix 4 of 4, never in water (docs/phases/21e.md).
// 21e2 (docs/phases/21e2.md): the line arm, which still rises into the cave's water, with underwater.ts doorSupportKnobs.sturdy
// off and on (DOOR_SUPPORT21E2=off|on in the shell); each line counts the doors the air reaction set, those refused and those
// refused on a door (`doors`), and when the eyes were last in water (`lastWet`).
// 2026-12-06 (test server 3, the line arm, 4 reps with the knob off and 4 on): no door refused on a door either way (the
// reactions' doors at the cave's edge, where none stood); 1 of 4 at the surface each, no death (docs/phases/21e2.md).
// Needs a test server: npm run test:file -- --keep src/body/floodClimb21e.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { eyesInWater } from "./breathing";
import { floodClimbKnobs } from "./floodClimb";
import { coveredAt, lookedOver } from "./gatherFood";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { setReacting } from "./reacting";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite } from "./testing/siteFixture";
import { doorSupportKnobs } from "./underwater";

const CASES = (process.env.FLOOD21E ?? "shaft").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.FLOOD21E_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.FLOOD21E_REPS ?? 4);
const SECONDS = Number(process.env.FLOOD21E_SECONDS ?? 420);

let arena: Arena;
let deaths = 0;
const SITE = readSite("21e-z21d-shaft");
const K = SITE.kept;
const AREA = `x=${K.x0 - 8},y=${K.y0 - 16},z=${K.z0 - 8},dx=${K.x1 - K.x0 + 16},dy=${K.y1 - K.y0 + 32},dz=${K.z1 - K.z0 + 16}`;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const say = (data: Record<string, unknown>): void => console.log(`FLOOD21E ${JSON.stringify(data)}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;
let laid = false;

/** The climb's shaft at (-203, ·, -183): dirt at 16, cobblestone 17 to 31 (the walk's tower), open at 32 and 33. */
const SHAFT = { x: -203, z: -183, dirt: 16, top: 31 };
const STARTS: Record<string, { x: number; y: number; z: number; yaw: number }> = {
  shaft: { x: -202.5, y: 32, z: -182.5, yaw: 0 },
  run: { x: -204.5, y: 16, z: -182.5, yaw: 0 }
};

/** z21d's inventory at 21.2 min (its 299 cobblestone as 5 stacks; 7 slots free). */
const KIT: Array<[string, number]> = [
  ["stone_pickaxe", 1], ["stone_pickaxe", 1], ["stone_sword", 1], ["cobblestone", 64], ["cobblestone", 64], ["cobblestone", 64], ["cobblestone", 64], ["cobblestone", 43],
  ["bamboo", 48], ["granite", 45], ["gravel", 21], ["sand", 18], ["diorite", 15], ["lapis_lazuli", 13], ["raw_iron", 13], ["andesite", 11], ["raw_copper", 11], ["sandstone", 9],
  ["jungle_log", 6], ["clay_ball", 4], ["flint", 4], ["jungle_door", 3], ["oak_log", 3], ["oak_sapling", 2], ["crafting_table", 1], ["jungle_boat", 1], ["poppy", 1],
  ["wooden_pickaxe", 1], ["wooden_sword", 1]
];

before(async () => {
  arena = await openArena("Flood21eBot");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  setPerception(arena.bot, VANILLA);
  arena.body.reflexes.start();
});

after(async () => {
  floodClimbKnobs.on = true;
  floodClimbKnobs.waterlogged = true;
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  await ow(`forceload remove ${K.x0} ${K.z0} ${K.x1} ${K.z1}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

/** The place as generated (laid once whole, then put back cell by cell), the case's shaft; no mob, no item. */
async function placeBack(name: string): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:slow_falling 60 0 true");
  await ow(`tp {bot} ${STARTS.shaft.x} ${K.y1 + 6} ${STARTS.shaft.z} 0 0`);
  await eventually(() => bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) !== null && bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) !== null, "the box seen", 120000);
  if (!laid) {
    await laySite(ow, SITE);
    laid = true;
    await sleep(2500);
  }
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  await patchSite(ow, SITE, (p) => bot.blockAt(p));
  if (name === "shaft") {
    await ow(`setblock ${SHAFT.x} ${SHAFT.dirt} ${SHAFT.z} minecraft:dirt`);
    await ow(`fill ${SHAFT.x} ${SHAFT.dirt + 1} ${SHAFT.z} ${SHAFT.x} ${SHAFT.top} ${SHAFT.z} minecraft:cobblestone`);
    await ow(`fill ${SHAFT.x} ${SHAFT.top + 1} ${SHAFT.z} ${SHAFT.x} ${SHAFT.top + 2} ${SHAFT.z} minecraft:air`);
  }
  await ow(`kill @e[type=minecraft:item,${AREA}]`);
  placedBlocks(bot).length = 0;
  lookedOver(bot, true);
}

async function kitUp(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [item, n] of KIT) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => bot.inventory.items().filter((i) => i.name === "stone_pickaxe").length === 2 && bot.inventory.items().some((i) => i.name === "wooden_sword"), "the kit", 8000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 19.9, "full health", 8000).catch(() => undefined);
  // The run's hunger bar: 6 (no food carried).
  await arena.cmd("effect give {bot} minecraft:hunger 30 255 true");
  await eventually(() => bot.food <= 6, "food 6", 20000).catch(() => undefined);
  await arena.cmd("effect clear {bot} minecraft:hunger");
}

async function placeAt(at: { x: number; y: number; z: number; yaw: number }): Promise<void> {
  const bot = arena.bot;
  for (let attempt = 0; ; attempt++) {
    await ow(`tp {bot} ${at.x.toFixed(2)} ${at.y.toFixed(2)} ${at.z.toFixed(2)} ${at.yaw} 0`);
    const there = await eventually(() => Math.abs(bot.entity.position.x - at.x) < 0.5 && Math.abs(bot.entity.position.z - at.z) < 0.5 && Math.abs(bot.entity.position.y - at.y) < 0.6, "at the start", 5000).then(() => true, () => false);
    if (there) return;
    if (attempt >= 3) throw new Error(`not at the start: at ${bot.entity.position}`);
    await sleep(500);
  }
}

/** Within the place laid (outside it the test server's own world lies, not z21d's). */
function inPlace(): boolean {
  const p = arena.bot.entity?.position;
  return !!p && p.x >= K.x0 && p.x < K.x1 + 1 && p.z >= K.z0 && p.z < K.z1 + 1;
}

/** At the surface: under the open sky at y 63 or more (the dry top is at 64), out of the water, within the place. */
function atSurface(): boolean {
  const bot = arena.bot;
  return !!bot.entity && inPlace() && bot.entity.position.y >= 63 && !coveredAt(bot) && !eyesInWater(bot);
}

for (const name of CASES) {
  for (const arm of ARMS) {
    test(`21e ${name}: mc.gatherFood's climb at z21d's flooded cave, ${arm} (${REPS} reps)`, { timeout: REPS * (SECONDS + 300) * 1000 }, async () => {
      const bot = arena.bot;
      floodClimbKnobs.on = arm !== "line";
      floodClimbKnobs.waterlogged = arm === "fix";
      const failed: string[] = [];
      for (let rep = 1; rep <= REPS; rep++) {
        await quiet();
        await placeBack(name);
        await kitUp();
        await arena.cmd("time set 1800");
        await placeAt(STARTS[name]);
        await arena.cmd("effect clear {bot} minecraft:slow_falling");
        await sleep(800);
        arena.body.reflexes.start();
        const deathsBefore = deaths;
        const t0 = Date.now();
        const s = (): number => r1((Date.now() - t0) / 1000);
        const lines: Array<Record<string, unknown>> = [];
        const onNote = (data: Record<string, unknown>): void => {
          const key = Object.keys(data)[0];
          if (["climb", "climbed", "flood", "start", "end"].includes(key)) lines.push({ s: s(), ...(key === "end" ? { end: { stoppedBecause: (data.end as { stoppedBecause?: string }).stoppedBecause } } : data) });
        };
        bot.on("gather_food" as never, onNote as never);
        let minAir = 20;
        let wetMs = 0;
        let wetTop: number | null = null;
        let lastWet: number | null = null;
        let surfaceAt: number | null = null;
        let leftAt: number | null = null;
        let last = Date.now();
        const track: Array<[number, number, number, number]> = [];
        let nextTrack = 0;
        const sampler = setInterval(() => {
          const now = Date.now();
          const dt = now - last;
          last = now;
          if (!bot.entity) return;
          if (now - t0 >= nextTrack) {
            nextTrack += 10000;
            const p = bot.entity.position;
            track.push([Math.round((now - t0) / 1000), Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)]);
          }
          minAir = Math.min(minAir, bot.oxygenLevel ?? 20);
          if (leftAt === null && !inPlace()) leftAt = s();
          if (eyesInWater(bot)) {
            wetMs += dt;
            lastWet = s();
            wetTop = Math.max(wetTop ?? -999, r1(bot.entity.position.y));
          }
          if (surfaceAt === null && atSurface()) {
            surfaceAt = s();
            arena.body.interrupt("21e: at the surface");
          }
        }, 100);
        const programs: Array<{ status: string; s: number; error?: string }> = [];
        const cursor = arena.body.events.cursor();
        try {
          while (surfaceAt === null && Date.now() - t0 < SECONDS * 1000 && deaths === deathsBefore) {
            const left = SECONDS - (Date.now() - t0) / 1000;
            const r = await arena.body.runProgram(`const r = await mc.gatherFood({ meals: 40, maxSeconds: 500 }); return r;`, { timeoutMs: Math.max(10, left) * 1000 });
            programs.push({ status: r.status, s: s(), ...(r.error ? { error: String(r.error.message ?? r.error).slice(0, 140) } : {}) });
            if (surfaceAt !== null || r.status === "timeout") break;
            // The model's turn: a few seconds, then the call again (it was cut by a reflex, or it stopped with a reason).
            await arena.body.reflexes.settled();
            await sleep(3000);
            if (r.status === "ok" || r.status === "error") {
              // A stop with a reason the call gives: one more try, as a model would, and then the rep ends.
              if (programs.filter((p) => p.status !== "interrupted").length >= 2) break;
            }
          }
        } finally {
          clearInterval(sampler);
          bot.removeListener("gather_food" as never, onNote as never);
        }
        // 21e2: the air reaction's doors in the rep, from the reflexes' words.
        const airWords = arena.body.events
          .since(cursor)
          .filter((e) => e.type === "reflex" && (e as { name: string }).name === "surface")
          .map((e) => String((e as { detail: string }).detail))
          .join(" | ");
        say({
          case: name,
          arm,
          doorSturdy: doorSupportKnobs.sturdy,
          rep,
          surface: surfaceAt,
          seconds: s(),
          wetSeconds: r1(wetMs / 1000),
          minAir,
          wetTop,
          lastWet,
          doors: {
            set: (airWords.match(/air from a door at|a door placed at/g) ?? []).length,
            refused: (airWords.match(/no door placed at \(/g) ?? []).length,
            onDoor: (airWords.match(/no door placed at \([^)]*\) on \w+_door/g) ?? []).length
          },
          leftPlace: leftAt,
          // Every reflex of the rep, between the programs too (a reaction that holds the next program back).
          reflexes: arena.body.events
            .since(cursor)
            .filter((e) => e.type === "reflex")
            .slice(0, 12)
            .map((e) => ({ s: r1((e.t - t0) / 1000), name: (e as { name: string }).name, detail: String((e as { detail: string }).detail).slice(0, 90) })),
          programs: programs.slice(0, 8),
          died: deaths > deathsBefore,
          at: { x: r1(bot.entity.position.x), y: r1(bot.entity.position.y), z: r1(bot.entity.position.z) },
          lines: lines.slice(0, 24),
          track
        });
        if (arm === "fix") {
          if (surfaceAt === null) failed.push(`rep ${rep}: the surface not reached within ${SECONDS} s`);
          if (minAir <= 8) failed.push(`rep ${rep}: as deep in the water as the run's cut: the least air ${minAir}`);
          if (deaths !== deathsBefore) failed.push(`rep ${rep}: a death`);
        }
        await quiet();
      }
      assert.deepEqual(failed, []);
    });
  }
}
