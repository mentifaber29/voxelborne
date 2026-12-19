// Round gf1 (docs/phases/gf1.md) on the server: mc.gatherFood's walks kept to the surface (gatherSurface.ts). The owner's word
// (2026-12-07): the bot in gatherFood goes down every cave mouth it comes upon and deep in; it should stay at the surface.
// The place (fixtures/sites/gf1-z21c-mouth): z21c's saved world (snap-4cf14b9f) about its leg south of 100.15 min, read offline
// from a copy of its region files (the bot's own digs of 86 to 137 min in it): the start on the grass at (981, 69, 986), a cave
// mouth 5 to 8 blocks east of it at y 64 to 67, the cave under the start and south under a mountain whose top over the leg's
// column (981, 1026) is 118; the run's leg went in at the mouth and down to (986, 50, 1031). Laid where it lies on this server's
// world (outside the box the test server's own world lies). The arms (GF1_ARMS, default "line,fix"): surfaceKnobs.on off (the
// line) and on (the fix). The cases (GF1, default "leg,prey"):
//   leg   the run's leg: from (981.5, 69, 986.5) one leg south as the call walks it (walkLegToward, heading 4, 45 s);
//   prey  from the open sky over the mouth at (986.5, 68, 985.5): a cow down in the cave at (990.5, 64, 990.5) (under 10 of
//         rock, 7.5 off, in sight), two on the open grass north at (980.5, 67, 978.5) and (984.5, 67, 977.5) (9.2 and 8.3 off),
//         all still (NoAI); mc.gatherFood({ meals: 30, maxSeconds: 60 }) as a model writes it. (A first start on the mouth's
//         rim at (988.5, 66, 986.5) was under an overhang: the call climbed 4 first and saw the cow no more.)
// Day, mobs off, the vanilla profile, the reflexes on; the kit a stone sword and pickaxe, cobblestone, a furnace and coal.
// Measured (one GF1 line a rep): the lowest feet, the seconds below the surface (gatherSurface.ts belowSurfaceTest: under three
// or more of rock, or under y 56) in the place and in all, where it ended, the call's leg and surface notes; in prey the
// call's kills and food got, and whether the cow in the cave was killed. Asserted on the fix: never below the surface.
// Needs a test server: npm run test:file -- --keep src/body/gatherSurfaceGf1.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { lookedOver, walkLegToward } from "./gatherFood";
import { belowSurfaceTest, feetCell, surfaceKnobs, surfaceLookupOf } from "./gatherSurface";
import { holdIdle } from "./holds";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { setReacting } from "./reacting";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite } from "./testing/siteFixture";

const CASES = (process.env.GF1 ?? "leg,prey").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.GF1_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.GF1_REPS ?? 3);

let arena: Arena;
let deaths = 0;
const SITE = readSite("gf1-z21c-mouth");
const K = SITE.kept;
const AREA = `x=${K.x0 - 8},y=${K.y0 - 16},z=${K.z0 - 8},dx=${K.x1 - K.x0 + 16},dy=${K.y1 - K.y0 + 32},dz=${K.z1 - K.z0 + 16}`;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const say = (data: Record<string, unknown>): void => console.log(`GF1 ${JSON.stringify(data)}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;
let laid = false;

const STARTS: Record<string, { x: number; y: number; z: number; yaw: number }> = {
  leg: { x: 981.5, y: 69, z: 986.5, yaw: 0 },
  prey: { x: 986.5, y: 68, z: 985.5, yaw: -30 }
};
const CAVE_COW = { x: 990.5, y: 64, z: 990.5 };
const TOP_COWS = [
  { x: 980.5, y: 67, z: 978.5 },
  { x: 984.5, y: 67, z: 977.5 }
];

const KIT: Array<[string, number]> = [
  ["stone_sword", 1], ["stone_pickaxe", 1], ["cobblestone", 64], ["furnace", 1], ["coal", 8], ["crafting_table", 1], ["oak_log", 4]
];

before(async () => {
  arena = await openArena("Gf1SurfaceBot");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  setPerception(arena.bot, VANILLA);
  arena.body.reflexes.start();
});

after(async () => {
  surfaceKnobs.on = true;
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

/** The place as the run left it (laid once whole, then put back cell by cell); no mob, no item. */
async function placeBack(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:slow_falling 60 0 true");
  await ow(`tp {bot} ${STARTS.leg.x} ${K.y1 + 6} ${STARTS.leg.z} 0 0`);
  await eventually(() => bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) !== null && bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) !== null, "the box seen", 120000);
  if (!laid) {
    await laySite(ow, SITE);
    laid = true;
    await sleep(2500);
  }
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  await patchSite(ow, SITE, (p) => bot.blockAt(p));
  await ow(`kill @e[type=minecraft:item,${AREA}]`);
  placedBlocks(bot).length = 0;
  lookedOver(bot, true);
}

async function kitUp(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [item, n] of KIT) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => bot.inventory.items().some((i) => i.name === "stone_sword") && bot.inventory.items().some((i) => i.name === "oak_log"), "the kit", 8000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "full health and food", 8000).catch(() => undefined);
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

/** Within the place laid (outside it the test server's own world lies, not z21c's). */
function inPlace(): boolean {
  const p = arena.bot.entity?.position;
  return !!p && p.x >= K.x0 && p.x < K.x1 + 1 && p.z >= K.z0 && p.z < K.z1 + 1;
}

async function cowsAt(tag: string): Promise<number> {
  const out = await ow(`execute if entity @e[type=minecraft:cow,tag=${tag},${AREA}]`).catch(() => "");
  const m = /count:\s*(\d+)/i.exec(out);
  return m ? Number(m[1]) : 0;
}

for (const name of CASES) {
  for (const arm of ARMS) {
    test(`gf1 ${name}: mc.gatherFood at z21c's cave mouth, ${arm} (${REPS} reps)`, { timeout: REPS * 400 * 1000 }, async () => {
      const bot = arena.bot;
      surfaceKnobs.on = arm !== "line";
      const failed: string[] = [];
      for (let rep = 1; rep <= REPS; rep++) {
        await quiet();
        await placeBack();
        await kitUp();
        await arena.cmd("time set 1800");
        await placeAt(STARTS[name]);
        if (name === "prey") {
          const cow = (p: { x: number; y: number; z: number }, tag: string): Promise<string> => ow(`summon minecraft:cow ${p.x} ${p.y} ${p.z} {NoAI:1b,PersistenceRequired:1b,Tags:["${tag}"]}`);
          await cow(CAVE_COW, "gf1cave");
          for (const p of TOP_COWS) await cow(p, "gf1top");
        }
        await arena.cmd("effect clear {bot} minecraft:slow_falling");
        await sleep(1500);
        arena.body.reflexes.start();
        const deathsBefore = deaths;
        const t0 = Date.now();
        const s = (): number => r1((Date.now() - t0) / 1000);
        const lines: Array<Record<string, unknown>> = [];
        const onNote = (data: Record<string, unknown>): void => {
          const key = Object.keys(data)[0];
          if (["leg", "surface", "left", "climb", "climbed", "avoid"].includes(key)) lines.push({ s: s(), ...data });
        };
        bot.on("gather_food" as never, onNote as never);
        let minY = Infinity;
        let belowMs = 0;
        let belowInPlaceMs = 0;
        let firstBelow: number | null = null;
        let deepest: { x: number; y: number; z: number } | null = null;
        let leftAt: number | null = null;
        let last = Date.now();
        const track: Array<[number, number, number, number]> = [];
        let nextTrack = 0;
        const sampler = setInterval(() => {
          const now = Date.now();
          const dt = now - last;
          last = now;
          if (!bot.entity) return;
          const p = bot.entity.position;
          if (now - t0 >= nextTrack) {
            nextTrack += 5000;
            track.push([Math.round((now - t0) / 1000), Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)]);
          }
          if (leftAt === null && !inPlace()) leftAt = s();
          const c = feetCell(p);
          if (p.y < minY) {
            minY = p.y;
            deepest = c;
          }
          if (belowSurfaceTest(surfaceLookupOf(bot), c.y + 64)(c.x, c.y, c.z)) {
            belowMs += dt;
            if (inPlace()) belowInPlaceMs += dt;
            if (firstBelow === null) firstBelow = s();
          }
        }, 100);
        let outcome: Record<string, unknown> = {};
        const cursor = arena.body.events.cursor();
        try {
          if (name === "leg") {
            // The leg as inside the call's program: the body's chores between programs held off (they took the walk over).
            holdIdle(bot, "gf1 leg", true);
            try {
              const why = await walkLegToward(arena.body.context(), 4, 45_000).catch((error: unknown) => `threw: ${error instanceof Error ? error.message : String(error)}`);
              outcome = { returned: why };
            } finally {
              holdIdle(bot, "gf1 leg", false);
            }
          } else {
            const r = await arena.body.runProgram(`return await mc.gatherFood({ meals: 30, maxSeconds: 60 });`, { timeoutMs: 120_000 });
            const v = (r.value ?? {}) as { killed?: Record<string, number>; got?: Record<string, number>; legs?: number; stoppedBecause?: string };
            outcome = {
              status: r.status,
              ...(r.error ? { error: String(r.error.message ?? r.error).slice(0, 160) } : {}),
              killed: v.killed,
              got: v.got,
              legs: v.legs,
              stoppedBecause: v.stoppedBecause,
              caveCowLeft: await cowsAt("gf1cave"),
              topCowsLeft: await cowsAt("gf1top")
            };
          }
        } finally {
          clearInterval(sampler);
          bot.removeListener("gather_food" as never, onNote as never);
        }
        say({
          case: name,
          arm,
          rep,
          seconds: s(),
          minY: r1(minY),
          deepest,
          belowSeconds: r1(belowMs / 1000),
          belowInPlace: r1(belowInPlaceMs / 1000),
          firstBelow,
          leftPlace: leftAt,
          died: deaths > deathsBefore,
          at: { x: r1(bot.entity.position.x), y: r1(bot.entity.position.y), z: r1(bot.entity.position.z) },
          ...outcome,
          reflexes: arena.body.events
            .since(cursor)
            .filter((e) => e.type === "reflex")
            .slice(0, 8)
            .map((e) => ({ s: r1((e.t - t0) / 1000), name: (e as { name: string }).name, detail: String((e as { detail: string }).detail).slice(0, 90) })),
          lines: lines.slice(0, 16),
          track
        });
        if (arm === "fix") {
          if (belowInPlaceMs > 0) failed.push(`rep ${rep}: ${r1(belowInPlaceMs / 1000)} s below the surface in the place (lowest ${r1(minY)})`);
          if (deaths !== deathsBefore) failed.push(`rep ${rep}: a death`);
        }
        await quiet();
      }
      assert.deepEqual(failed, []);
    });
  }
}
