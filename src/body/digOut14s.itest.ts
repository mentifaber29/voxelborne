// Round 14s on the server (docs/phases/14s.md), part 2: the owner's emergency (digOut.ts, digOutKnobs.handUp). z14c-s3 (line
// d64ef2a1, server 3) at 218.8 min: below ground, the wooden pickaxe and the wooden sword broken, 1 plank and no stick,
// nothing to make a pickaxe of; for 40 minutes the walks went round the caves until it was shot dead at y -12.
//
// The place: a closed cave piece, a 3x3x3 pocket in a block of stone 17 across, its floor at y 150 and DEPTH blocks of stone
// over the pocket's ceiling (the block hangs in the sky away from the arena: its top is the surface, open to the sky).
// The bot in the pocket with z14c-s3's kit of 218.8 min (the iron set worn, a shield, no sword, no pickaxe, 1 birch plank,
// a crafting table, 3 cobbled deepslate, 2 cobblestone, 4 netherrack, its coal, raw iron, food, rods and pearls), the
// reflexes on, no program (the quiet between the model's programs).
//   line: digOutKnobs.handUp off, LINE_MS: where it is at the end (nothing climbs by itself);
//   fix:  the knob on, until out under the open sky or FIX_MS: the time, the height, the digs by hand.
// One MEASURE line a rep. DIGOUT14S_REPS (default 3) fix reps, DIGOUT14S_LINE (default 2) line reps, alternating from the line.
// Run with: npx tsx tools/coordinator/lockrun.ts 11 "14s dig out" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/digOut14s.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { digOutKnobs } from "./digOut";
import { undergroundAt } from "./gatherFood";
import { openArena, type Arena } from "./testing/arena";
import { fillIn, inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";

const FIX_REPS = Number(process.env.DIGOUT14S_REPS ?? 3);
const LINE_REPS = Number(process.env.DIGOUT14S_LINE ?? 2);
const LINE_MS = Number(process.env.DIGOUT14S_LINE_MS ?? 120_000);
const FIX_MS = Number(process.env.DIGOUT14S_FIX_MS ?? 900_000);
/** The stone over the pocket's ceiling. */
const DEPTH = Number(process.env.DIGOUT14S_DEPTH ?? 16);
const SITE = { x: 8600, z: 8600, floor: 150, half: 8 };
/** The pocket's cells: x and z -1..1, y floor+1..floor+3; the block's top. */
const TOP = SITE.floor + 3 + DEPTH;

let arena: Arena;
let deaths = 0;
const ow = (c: string): Promise<string> => inDim("overworld", c);

function measure(arm: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE digout14s ${arm} ${rep} ${JSON.stringify(data)}`);
}

async function buildPlace(): Promise<void> {
  const { x, z, floor, half } = SITE;
  await ow(`forceload add ${x - half - 2} ${z - half - 2} ${x + half + 2} ${z + half + 2}`);
  // Clear what a rep before left (its stair, its column) and lay the block again.
  await fillIn("overworld", { x: x - half - 2, y: floor - 1, z: z - half - 2 }, { x: x + half + 2, y: TOP + 6, z: z + half + 2 }, "minecraft:air");
  await fillIn("overworld", { x: x - half, y: floor, z: z - half }, { x: x + half, y: TOP, z: z + half }, "minecraft:stone");
  await fillIn("overworld", { x: x - 1, y: floor + 1, z: z - 1 }, { x: x + 1, y: floor + 3, z: z + 1 }, "minecraft:air");
  await ow(`kill @e[type=!minecraft:player,x=${x - half - 2},y=${floor - 1},z=${z - half - 2},dx=${2 * half + 4},dy=${TOP - floor + 8},dz=${2 * half + 4}]`);
}

/** z14c-s3's kit at 218.8 min. */
async function kit(): Promise<void> {
  await arena.cmd("clear {bot}");
  for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  for (const [item, n] of [["birch_planks", 1], ["crafting_table", 1], ["cobbled_deepslate", 3], ["cobblestone", 2], ["netherrack", 4], ["coal", 16], ["raw_iron", 15], ["cooked_porkchop", 28], ["blaze_rod", 7], ["ender_pearl", 8], ["shield", 2], ["golden_helmet", 1], ["water_bucket", 1]] as const) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => arena.bot.inventory.items().some((i) => i.name === "ender_pearl"), "the kit", 8000);
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
}

async function intoPocket(): Promise<void> {
  const bot = arena.bot;
  await ow(`tp ${bot.username} ${SITE.x + 0.5} ${SITE.floor + 1} ${SITE.z + 0.5} 0 0`);
  await eventually(() => Math.abs(bot.entity.position.x - (SITE.x + 0.5)) < 0.3 && Math.abs(bot.entity.position.y - (SITE.floor + 1)) < 0.3 && bot.entity.onGround, "in the pocket", 20000);
  await sleep(1500);
}

before(async () => {
  arena = await openArena("DigOut14s");
  useArena(arena);
  await arena.cmd("difficulty easy");
  arena.bot.on("death", () => {
    deaths += 1;
  });
});

after(async () => {
  digOutKnobs.handUp = true;
  arena?.body.reflexes.stop();
  await ow(`forceload remove ${SITE.x - SITE.half - 2} ${SITE.z - SITE.half - 2} ${SITE.x + SITE.half + 2} ${SITE.z + SITE.half + 2}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
});

const arms: string[] = [];
for (let i = 0; i < Math.max(FIX_REPS, LINE_REPS); i++) {
  if (i < LINE_REPS) arms.push("line");
  if (i < FIX_REPS) arms.push("fix");
}

let rep = 0;
for (const arm of arms) {
  rep += 1;
  const n = rep;
  test(`14s z14c-s3 at 218.8 min in a closed cave piece ${DEPTH} under the surface, no tool and nothing to make one: ${arm} (rep ${n})`, async () => {
    await buildPlace();
    await kit();
    await intoPocket();
    const bot = arena.bot;
    digOutKnobs.handUp = arm === "fix";
    const fromY = Math.floor(bot.entity.position.y);
    assert.ok(undergroundAt(bot), "below ground in the pocket");
    const deathsBefore = deaths;
    let lowest = bot.health;
    const onHealth = (): void => {
      lowest = Math.min(lowest, bot.health);
    };
    bot.on("health", onHealth);
    const cursor = arena.body.events.cursor();
    const t0 = Date.now();
    arena.body.reflexes.start();
    let outAt: number | null = null;
    try {
      const limit = arm === "fix" ? FIX_MS : LINE_MS;
      while (Date.now() - t0 < limit) {
        await sleep(1000);
        // Out: at the block's top layer or over it (the shaft's last step), nothing over the head.
        if (bot.entity && bot.entity.position.y >= TOP - 0.5 && !undergroundAt(bot)) {
          outAt = Date.now();
          break;
        }
      }
    } finally {
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      bot.removeListener("health", onHealth);
    }
    const events = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${String(e.detail).slice(0, 400)}`] : []));
    // The blocks dug (all by hand: no pickaxe): the stone of the block that is air now, the pocket's own cells not counted.
    let byHand = 0;
    for (let x = SITE.x - SITE.half; x <= SITE.x + SITE.half; x++)
      for (let z = SITE.z - SITE.half; z <= SITE.z + SITE.half; z++)
        for (let y = SITE.floor; y <= TOP; y++) {
          const pocket = Math.abs(x - SITE.x) <= 1 && Math.abs(z - SITE.z) <= 1 && y >= SITE.floor + 1 && y <= SITE.floor + 3;
          if (!pocket && /air$/.test(bot.blockAt(new Vec3(x, y, z))?.name ?? "")) byHand += 1;
        }
    const digOuts = events.filter((e) => e.startsWith("dig_out"));
    const data = {
      out: outAt !== null,
      seconds: Math.round(((outAt ?? Date.now()) - t0) / 1000),
      y: { from: fromY, to: Math.floor(bot.entity.position.y), top: TOP },
      byHand,
      digOut: digOuts.slice(-3).map((l) => l.slice(l.indexOf("slow as it is") + 15)),
      lowest: Math.round(lowest * 10) / 10,
      died: deaths - deathsBefore,
      other: [...new Set(events.filter((e) => !e.startsWith("pickaxe") && !e.startsWith("dig_out")).map((e) => e.split(":")[0]))]
    };
    measure(arm, n, data);
    if (arm === "line") assert.ok(outAt === null, "the line climbs nothing by itself");
    else assert.ok(outAt !== null, `out under the sky within ${FIX_MS / 1000} s: ${JSON.stringify(data)}`);
  });
}
