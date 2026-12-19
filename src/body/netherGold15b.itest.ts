// Round 15b on the server (docs/phases/15b.md): z15c-s3 (the line 20e3637f, server 3, z1-dragon-from-nothing, vanilla
// perception) went into the Nether with no gold; 15a's watch (netherGold.ts mineGoldOre) mined 4 nether gold ores by itself
// at 105.92, 105.98, 112.67 and 117.43 min and got 0 nuggets from each; with no gold piece the piglins stayed hostile, and two
// of them and a hoglin killed it at 117.9 min.
//
// The places are laid from server 3's world saved at the death (save-all flush), read offline with regionSite.ts from
// world.z15c-s3-death/DIM-1, in place (the server's own Nether round them is the same seed's), the ores the run mined set back:
//  - ledge:  the tunnel at y 107 whose floor (y 106) is one block over a cavern 26 deep (the nether wart at y 79). The bot at
//            (1262.5, 107, -1454.5) on the floor's ore (1262, 106, -1455) (the watch refused it: "holds the bot up"); the
//            watch's ores (1262, 106, -1456) and (1263, 106, -1456) beside it in the floor. 3 gold nuggets carried.
//  - floor:  the tunnel at y 109 ending over the cavern down to the lava sea; the bot at (1226.5, 109, -1498.5), the watch's
//            ore (1224, 108, -1498) in the floor at the tunnel's end (open air under it). 7 nuggets carried.
//  - floor2: the same tunnel's end as the model's program met it at 110.0 to 112.5 (its candidates (1225, 108, -1498) and
//            (1225, 108, -1499), and (1224, 108, -1498) beside them, all in the floor over the cavern), the bot at the run's
//            (1226.5, 109, -1498.5), beside the first two; 3 nuggets carried (the run's 3 to 7 came in that program).
//  - canopy: the crimson canopy; the bot at (1233.5, 105, -1600.5) on the nether wart where the watch cut into findFortress,
//            the watch's ore (1246, 108, -1603) in the cave's roof over 4 open cells (a wart block at y 103 under it); the
//            cobblestone bridge the run's walk to it built (1240..1243, 105, -1601 and 1240, 104, -1601) taken out again.
// The kit: the run's (iron armour worn, a shield, an iron sword, an iron pickaxe and a worn one, a stone pickaxe, cobblestone,
// netherrack, gravel, food, a water bucket, a crafting table, a furnace) and the nuggets; health and food 20; natural spawning
// off; easy; vanilla perception.
//  - z15f (part 2, the owner's word of 2026-12-01: the golden helmet): z15f-s6 (the line 20e3637f, server 6) at 97.55 min,
//            where 15a's watch made golden boots of 1 gold ingot and 32 nuggets (4 ingots' worth) and put them on; it died at
//            120.84 in them (an iron helmet, 14 points) to two endermen. Laid from server 6's world at the death
//            (world.z15f-s6-death, DIM-1); the bot at (-2180.5, 67, 682.5) with the run's kit of 97.58 (iron armour, an iron
//            pickaxe and two stone ones, 11 iron ingots, the gold); 13 nether gold ores lie within 16 in the saved world. The
//            rep runs until a gold piece is worn or its limit.
//  - lavawall (15b2): a block of netherrack built on the Nether's roof (fixture 15b2-lava-wall, no run's file), the bot on its
//            top at (3002.5, 141, 3006.5) facing east, six lava sources enclosed in it by the strip's stair and tunnel east
//            (beside the stair's third step's head, beside the tunnel's feet, over its head, under its floor, two off it at the
//            shafts' height), a vein of 4 nether gold ore at the tunnel's far end; z15f-s6's kit. The strip arm (and 16a's rack).
//  16a's places (docs/phases/16a.md; the owner's word of 2026-12-01: the strip only through netherrack, from other rock on to it),
//  z15f-s6's kit, a rep until a gold piece is worn or the place's limit:
//  - z15fw:  z15f's place laid with the rock round it the strips reach (fixture 16a-z15f-s6-wide, x -2215..-2115, y 52..80,
//            z 640..730, read offline from world.z15f-s6-death): the old strips of 15b and 15b2 on server 6 laid over again, the
//            basalt delta's edge south of the place (z 701 on) inside it. 300 s.
//  - z15g:   z15g-s9's arrival in a basalt delta (fixture 16a-z15g-s9-basalt, read offline from server 9's world.z15g-s9-death,
//            x -1245..-1135, y 40..76, z -335..-215, its portal in it): the bot just out of the portal's east side at
//            (-1210.5, 58, -259.5) on basalt, a cave under it; netherrack from about 10 east. 180 s.
//  - z15gb:  the same, the bot on the basalt mound beside the portal at (-1206.5, 63, -260.5), where 15b2's way runs north into
//            the basalt. 180 s.
//  16j's places (docs/phases/16j.md; the owner's "Yes, walk on then too": on to netherrack also from a floor too thin for the
//  strip), z15c-s3's run's tunnels on netherrack one block thick over the open Nether, laid from the fixture 16j-z15c-s3-thin
//  (x 1188..1300, y 72..122, z -1535..-1418, read offline from world.z15c-s3-death) as the run left them (the ores its watch
//  and its model mined are air, the ore under the ledge's spot stays), z15f-s6's kit, a rep until a gold piece is worn or 180 s:
//  - tledge:  the ledge's spot (1262.5, 107, -1454.5), on the ore its watch left ("holds the bot up").
//  - tledgen: the same tunnel 6 north, (1262.5, 107, -1460.5).
//  - tfloor:  the floor's spot at the tunnel's end (1226.5, 109, -1498.5).
//  - tfloore: the same tunnel 4 east, (1230.5, 109, -1499.5).
// Arms (GOLD15B_ARMS, default "line,model"; the order turned every other rep; z15f and lavawall have their own, "nostrip,strip"
// and "strip", unless GOLD15B_ARMS is given):
//   line   the watch as it was at 20e3637f (netherGoldKnobs.piece on, helmet off: 15a's pieces): the reflexes on, no program:
//          the watch's reaction mines the ore in sight, or makes the piece;
//   fix    the same with part 2's helmet (netherGoldKnobs.helmet on);
//   model  the watch off, the model's own program: mc.mine of the same ores, one after the other, as the run's model did.
//   nostrip 15b2's line: the helmet (helmet on), no strip mine (netherGoldKnobs.strip off);
//   strip  15b2's fix: the helmet and the strip mine for the gold when no ore is in sight (strip on); 16a's line (netherrack off:
//          any rock dug).
//   rack   16a's fix: the strip on and netherGoldKnobs.netherrack on (only netherrack dug, from other rock on to it first);
//          16j's line (netherGoldKnobs.thin off).
//   thin   16j's fix: rack with netherGoldKnobs.thin on (on to netherrack also from a floor too thin for the strip).
// (line, fix and model run with the strip off.) Each line also says the bot's ticks in lava and on fire, the lowest health,
// a death, and the strip's own note (its way, length, what it sealed).
// (Part 1's gather, tried and not kept: the watch's reaction gathering a drop its dig left within 7w's short walk, loot.ts
// gatherLoot; canopyfix1.log, 0 of 3.)
// One GOLD15B line a rep: per ore the nuggets got, where the bot stood at the dig, what became of the drop (picked up, where it
// came to rest, gone), the reactions. Env: GOLD15B_PLACES (default all), GOLD15B_REPS (default 3), GOLD15B_MS (a rep's
// limit, default 75 s).
// Run: npx tsx tools/coordinator/lockrun.ts 7 "15b drill" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/netherGold15b.itest.ts
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { forgetCaution } from "./caution";
import { forgetNetherGold } from "./netherGold";
import * as goldModule from "./netherGold";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { stopNavigation } from "./nav";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite, unloadSite } from "./testing/siteFixture";

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

interface Place {
  name: string;
  site: string;
  bot: P;
  yaw: number;
  nuggets: number;
  /** The ores the watch mined in the run, set back before each rep. */
  ores: P[];
  /** Cells set after the lay: the place as it was when the watch began. */
  patches?: Array<[number, number, number, string]>;
  /** The run's kit: z15c-s3's (default) or z15f-s6's. */
  kit?: "z15c" | "z15f";
  /** The place's own arms (default GOLD15B_ARMS). */
  arms?: string[];
  /** The watch's rep runs until a gold piece is worn (or its limit), not only to its first reaction's end. */
  untilGold?: boolean;
  /** 16a: the rep's limit here (GOLD15B_MS, when given, for every place). */
  ms?: number;
}

const PLACES: Place[] = [
  { name: "z15f", site: "15b-z15f-s6-gold", bot: { x: -2180.5, y: 67, z: 682.5 }, yaw: 0, nuggets: 32, ores: [], kit: "z15f", arms: ["nostrip", "strip"], untilGold: true },
  { name: "lavawall", site: "15b2-lava-wall", bot: { x: 3002.5, y: 141, z: 3006.5 }, yaw: -90, nuggets: 32, ores: [], kit: "z15f", arms: ["strip", "rack"], untilGold: true, ms: 150_000 },
  { name: "z15fw", site: "16a-z15f-s6-wide", bot: { x: -2180.5, y: 67, z: 682.5 }, yaw: 0, nuggets: 32, ores: [], kit: "z15f", arms: ["strip", "rack"], untilGold: true, ms: 300_000 },
  { name: "z15g", site: "16a-z15g-s9-basalt", bot: { x: -1210.5, y: 58, z: -259.5 }, yaw: -90, nuggets: 32, ores: [], kit: "z15f", arms: ["strip", "rack"], untilGold: true, ms: 180_000 },
  { name: "z15gb", site: "16a-z15g-s9-basalt", bot: { x: -1206.5, y: 63, z: -260.5 }, yaw: -90, nuggets: 32, ores: [], kit: "z15f", arms: ["strip", "rack"], untilGold: true, ms: 180_000 },
  // 16j: z15c-s3's run's tunnels on a floor one block thick, as the run left them.
  { name: "tledge", site: "16j-z15c-s3-thin", bot: { x: 1262.5, y: 107, z: -1454.5 }, yaw: 0, nuggets: 32, ores: [], kit: "z15f", arms: ["rack", "thin"], untilGold: true, ms: 180_000 },
  { name: "tledgen", site: "16j-z15c-s3-thin", bot: { x: 1262.5, y: 107, z: -1460.5 }, yaw: 180, nuggets: 32, ores: [], kit: "z15f", arms: ["rack", "thin"], untilGold: true, ms: 180_000 },
  { name: "tfloor", site: "16j-z15c-s3-thin", bot: { x: 1226.5, y: 109, z: -1498.5 }, yaw: 90, nuggets: 32, ores: [], kit: "z15f", arms: ["rack", "thin"], untilGold: true, ms: 180_000 },
  { name: "tfloore", site: "16j-z15c-s3-thin", bot: { x: 1230.5, y: 109, z: -1499.5 }, yaw: -90, nuggets: 32, ores: [], kit: "z15f", arms: ["rack", "thin"], untilGold: true, ms: 180_000 },
  { name: "ledge", site: "15b-z15c-s3-ledge", bot: { x: 1262.5, y: 107, z: -1454.5 }, yaw: 0, nuggets: 3, ores: [{ x: 1262, y: 106, z: -1456 }, { x: 1263, y: 106, z: -1456 }] },
  { name: "floor", site: "15b-z15c-s3-floor", bot: { x: 1226.5, y: 109, z: -1498.5 }, yaw: 90, nuggets: 7, ores: [{ x: 1224, y: 108, z: -1498 }] },
  {
    name: "floor2",
    site: "15b-z15c-s3-floor",
    bot: { x: 1226.5, y: 109, z: -1498.5 },
    yaw: 90,
    nuggets: 3,
    ores: [
      { x: 1225, y: 108, z: -1498 },
      { x: 1225, y: 108, z: -1499 },
      { x: 1224, y: 108, z: -1498 }
    ]
  },
  {
    name: "canopy",
    site: "15b-z15c-s3-canopy",
    bot: { x: 1233.5, y: 105, z: -1600.5 },
    yaw: -90,
    nuggets: 7,
    ores: [{ x: 1246, y: 108, z: -1603 }],
    patches: [
      [1240, 104, -1601, "minecraft:air"],
      [1240, 105, -1601, "minecraft:air"],
      [1241, 105, -1601, "minecraft:air"],
      [1242, 105, -1601, "minecraft:air"],
      [1243, 105, -1601, "minecraft:air"]
    ]
  }
];

const ONLY = (process.env.GOLD15B_PLACES ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.GOLD15B_ARMS ?? "line,model").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.GOLD15B_REPS ?? 3));
const REP_MS = Number(process.env.GOLD15B_MS ?? 75_000);

/** The round's knobs: 15a's watch (piece) and part 2's helmet (helmet, where the tree has it). */
const knobs = (goldModule as unknown as { netherGoldKnobs: { piece: "on" | "off"; helmet?: "on" | "off"; strip?: "on" | "off"; netherrack?: "on" | "off"; thin?: "on" | "off" } }).netherGoldKnobs;
const knobsWere = { ...knobs };

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const laid = new Set<string>();

before(async () => {
  arena = await openArena("Gold15b");
  useArena(arena);
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  Object.assign(knobs, knobsWere);
  if (arena) setPerception(arena.bot, OPEN);
  for (const name of laid) {
    await clearBox(readSite(name)).catch(() => undefined);
    await unloadSite(nether, readSite(name)).catch(() => undefined);
  }
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** Every mob and item of the box and round it, the cavern under it too. */
async function clearBox(site: SiteFixture): Promise<void> {
  const K = site.kept;
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 24},y=${K.y0 - 80},z=${K.z0 - 24},dx=${K.x1 - K.x0 + 48},dy=${K.y1 - K.y0 + 100},dz=${K.z1 - K.z0 + 48}]`).catch(() => undefined);
}

function stateString(b: { name: string; getProperties?: () => Record<string, unknown> } | null): string | null {
  if (!b) return null;
  const props = Object.entries((b.getProperties?.() ?? {}) as Record<string, unknown>)
    .map(([k, v]) => `${k}=${String(v)}`)
    .sort();
  return `minecraft:${b.name}${props.length ? `[${props.join(",")}]` : ""}`;
}
const liquidOf = (s: string): string | null => (/^minecraft:(lava|water)/.test(s) ? s.replace(/\[.*$/, "") : null);
const vineOf = (s: string): string | null => (/^minecraft:(weeping|twisting)_vines/.test(s) ? s.replace(/_plant/, "").replace(/\[.*$/, "") : null);

/** The fixture's cells the client sees otherwise, set (solids first, liquids last), the patches over it (14u's layDiff). */
async function layDiff(site: SiteFixture, patches: Map<string, string>): Promise<number> {
  const bot = arena.bot;
  const K = site.kept;
  const solids: string[] = [];
  const liquids: string[] = [];
  let cells = 0;
  for (const [y, z, runs] of site.rows) {
    for (const [dx, length, i] of runs) {
      for (let k = 0; k < length; k++) {
        const x = K.x0 + dx + k;
        const want = patches.get(`${x},${y},${z}`) ?? site.palette[i];
        const have = stateString(bot.blockAt(new Vec3(x, y, z)) as never);
        if (have === null) throw new Error(`the site is not loaded at the client at ${x},${y},${z}`);
        const same = liquidOf(want) ? liquidOf(want) === liquidOf(have) : vineOf(want) ? vineOf(want) === vineOf(have) : want === have || (/^minecraft:(cave_)?air$/.test(want) && /^minecraft:(cave_)?air$/.test(have));
        if (same) continue;
        cells++;
        (liquidOf(want) ? liquids : solids).push(`setblock ${x} ${y} ${z} ${want}`);
      }
    }
  }
  let n = 0;
  for (const cmd of [...solids, ...liquids]) {
    await nether(cmd);
    if (++n % 400 === 0) await new Promise((r) => setImmediate(r));
  }
  return cells;
}

/** The place laid in place (the bot on the Nether's roof over it meanwhile, its chunks at the client), the ores set back. */
async function layPlace(place: Place): Promise<string> {
  const bot = arena.bot;
  const site = readSite(place.site);
  const K = site.kept;
  const cx = Math.floor((K.x0 + K.x1) / 2);
  const cz = Math.floor((K.z0 + K.z1) / 2);
  await arena.cmd("effect give {bot} minecraft:resistance 600 4 true");
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  laid.add(place.site);
  await nether(`tp {bot} ${cx + 0.5} 128 ${cz + 0.5}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.y > 127 && Math.abs(bot.entity.position.x - cx - 0.5) < 2, "the bot on the Nether's roof", 30000);
  await sleep(1000);
  await eventually(() => !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x0, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x1, K.y0, K.z0)), "the site at the client", 60000);
  const patches = new Map((place.patches ?? []).map(([x, y, z, state]) => [`${x},${y},${z}`, state] as const));
  for (const o of place.ores) patches.set(`${o.x},${o.y},${o.z}`, "minecraft:nether_gold_ore");
  const passes: number[] = [];
  for (let pass = 0; pass < 6; pass++) {
    const n = await layDiff(site, patches);
    passes.push(n);
    if (n === 0) break;
    await sleep(1500);
  }
  await clearBox(site);
  return passes.join(",");
}

/** The run's kit at the watch's mining (the trace's state), the nuggets of the place. */
async function kit(nuggets: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as Array<[string, string]>) await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  const ironMax = bot.registry.itemsByName.iron_pickaxe?.maxDurability ?? 250;
  const stoneMax = bot.registry.itemsByName.stone_pickaxe?.maxDurability ?? 131;
  const hotbar: string[] = ["minecraft:iron_sword", "minecraft:cobblestone 47", "minecraft:netherrack 64", "minecraft:iron_pickaxe", "minecraft:furnace", `minecraft:stone_pickaxe[minecraft:damage=${Math.round(stoneMax * 0.5)}]`, "minecraft:crafting_table", "minecraft:cooked_porkchop 12", `minecraft:iron_pickaxe[minecraft:damage=${Math.round(ironMax * 0.93)}]`];
  for (let i = 0; i < hotbar.length; i++) await arena.cmd(`item replace entity {bot} hotbar.${i} with ${hotbar[i]}`);
  const rest: string[] = ["minecraft:netherrack 64", "minecraft:gravel 16", "minecraft:water_bucket", "minecraft:acacia_boat 2", "minecraft:acacia_log 4", "minecraft:coal 24", "minecraft:iron_ingot 5", "minecraft:shield 2", "minecraft:bow", "minecraft:arrow 11", "minecraft:flint_and_steel", "minecraft:oak_door 3", `minecraft:gold_nugget ${nuggets}`];
  for (let i = 0; i < rest.length; i++) await arena.cmd(`item replace entity {bot} inventory.${i} with ${rest[i]}`);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.items().some((i) => i.name === "gold_nugget") && bot.inventory.items().some((i) => i.name === "oak_door"), "the kit", 10000);
  bot.setQuickBarSlot(0);
}

/** z15f-s6's kit at 97.58 min (the trace's state and equipment): iron armour, the gold (1 ingot, 32 nuggets), 11 iron ingots. */
async function kitZ15f(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as Array<[string, string]>) await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  const hotbar: string[] = ["minecraft:iron_sword", "minecraft:iron_pickaxe", "minecraft:cobblestone 64", "minecraft:netherrack 21", "minecraft:stone_pickaxe", "minecraft:stone_pickaxe", "minecraft:crafting_table 2", "minecraft:cooked_porkchop 21", "minecraft:water_bucket"];
  for (let i = 0; i < hotbar.length; i++) await arena.cmd(`item replace entity {bot} hotbar.${i} with ${hotbar[i]}`);
  const rest: string[] = ["minecraft:gold_nugget 32", "minecraft:gold_ingot 1", "minecraft:iron_ingot 11", "minecraft:coal 5", "minecraft:raw_iron 3", "minecraft:oak_planks 17", "minecraft:furnace", "minecraft:shield 2", "minecraft:cooked_mutton 14", "minecraft:cooked_chicken 7", "minecraft:birch_boat 2", "minecraft:flint_and_steel", "minecraft:jungle_door 3", "minecraft:cobblestone 8", "minecraft:jungle_log 7", "minecraft:andesite 36"];
  for (let i = 0; i < rest.length; i++) await arena.cmd(`item replace entity {bot} inventory.${i} with ${rest[i]}`);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.items().some((i) => i.name === "gold_ingot") && bot.inventory.items().some((i) => i.name === "andesite"), "z15f's kit", 10000);
  bot.setQuickBarSlot(0);
}

/** The armour points of the pieces worn here. */
const POINTS: Readonly<Record<string, number>> = { golden_helmet: 2, iron_helmet: 2, iron_chestplate: 6, iron_leggings: 5, iron_boots: 2, golden_boots: 1 };
const wornNow = (): string[] => [5, 6, 7, 8].map((i) => arena.bot.inventory.slots[i]?.name ?? "-");

const nuggetsNow = (): number =>
  arena.bot.inventory
    .items()
    .filter((i) => i.name === "gold_nugget")
    .reduce((n, i) => n + i.count, 0);

interface Drop {
  ore: string;
  id: number;
  spawned: P;
  at: number;
  picked: number | null;
  last: P;
  lowest: number;
  gone: boolean;
}

interface Rep {
  place: string;
  arm: string;
  got: number;
  perOre: string[];
  drops: Drop[];
  seconds: number;
  helmetAt?: number | null;
  bootsAt?: number | null;
  lavaTicks?: number;
  died?: boolean;
  /** 16a: the blocks dug, by name; the lowest health; the ticks on fire. */
  dugBy?: Record<string, number>;
  lowest?: number;
  fireTicks?: number;
  /** 16j: the walks on to netherrack (reached with a way, or why not), the strips (way, length, nuggets), the stand looks' ms. */
  walks?: string[];
  strips?: string[];
  looks?: number[];
}
const reps: Rep[] = [];

async function runRep(place: Place, arm: string, n: number): Promise<Rep> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  forgetCaution(bot);
  forgetNetherGold(bot);
  const passes = await layPlace(place);
  if (place.kit === "z15f") await kitZ15f();
  else await kit(place.nuggets);
  await nether(`tp {bot} ${place.bot.x} ${place.bot.y} ${place.bot.z} ${place.yaw} 30`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(place.bot.x, place.bot.y, place.bot.z)) < 0.8 && bot.entity.onGround, "the bot in its place", 20000);
  // The facing the place gives (mineflayer's yaw: pi south, -pi/2 east, stripPlan.ts facingDir; the tp's: 0 south, -90 east).
  await bot.look(Math.PI - (place.yaw * Math.PI) / 180, 0, true).catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and food", 8000);
  await clearBox(readSite(place.site));
  await sleep(1500);
  for (const o of place.ores) {
    const b = bot.blockAt(new Vec3(o.x, o.y, o.z));
    if (b?.name !== "nether_gold_ore") throw new Error(`${place.name}: ${fmt(o)} is ${b?.name ?? "unloaded"} at the rep's start`);
  }
  // The arm.
  Object.assign(knobs, knobsWere);
  knobs.piece = arm === "model" ? "off" : "on";
  if ("helmet" in knobs) knobs.helmet = arm === "fix" || arm === "nostrip" || arm === "strip" || arm === "rack" || arm === "thin" ? "on" : "off";
  if ("strip" in knobs) knobs.strip = arm === "strip" || arm === "rack" || arm === "thin" ? "on" : "off";
  // 16a: the strip only through netherrack (rack), or through any rock (15b2's strip).
  if ("netherrack" in knobs) knobs.netherrack = arm === "rack" || arm === "thin" ? "on" : "off";
  // 16j: on to netherrack also from a floor too thin for the strip (thin), or only from other rock (16a's rack).
  if ("thin" in knobs) knobs.thin = arm === "thin" ? "on" : "off";
  const repMs = process.env.GOLD15B_MS ? REP_MS : (place.ms ?? REP_MS);
  let helmetAt: number | null = null;
  let bootsAt: number | null = null;
  // 15b2: the lava's measure: ticks in lava and on fire, the lowest health, a death.
  let lavaTicks = 0;
  let fireTicks = 0;
  let lowest = bot.health;
  let died = false;
  const onDeath = (): void => {
    died = true;
  };
  bot.on("death", onDeath);
  const onTick = (): void => {
    if ((bot.entity as unknown as { isInLava?: boolean }).isInLava) lavaTicks += 1;
    if (((bot.entity as unknown as { metadata?: unknown[] }).metadata?.[0] as number | undefined) !== undefined && ((bot.entity as unknown as { metadata: number[] }).metadata[0] & 0x01) !== 0) fireTicks += 1;
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
    if (helmetAt === null && bot.inventory.slots[5]?.name === "golden_helmet") helmetAt = sec();
    if (bootsAt === null && bot.inventory.slots[8]?.name === "golden_boots") bootsAt = sec();
  };
  bot.on("physicsTick", onTick);

  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const nuggets0 = nuggetsNow();
  const drops: Drop[] = [];
  const oreKey = (p: P): string => `${p.x},${p.y},${p.z}`;
  const onSpawn = (e: Entity): void => {
    if (e.name !== "item" || !e.position) return;
    // The ore whose cell's middle is nearest (floor2's ores lie side by side), within 0.9 (blocks.ts spawnsIn's).
    const ore = place.ores
      .map((o) => ({ o, d: e.position.distanceTo(new Vec3(o.x + 0.5, o.y + 0.5, o.z + 0.5)) }))
      .filter((x) => x.d <= 0.9)
      .sort((a, b) => a.d - b.d)[0]?.o;
    if (!ore) return;
    drops.push({ ore: oreKey(ore), id: e.id, spawned: e.position.clone(), at: sec(), picked: null, last: e.position.clone(), lowest: e.position.y, gone: false });
  };
  const onCollect = (collector: Entity, collected: Entity): void => {
    if (collector !== bot.entity) return;
    const d = drops.find((x) => x.id === collected.id);
    if (d) d.picked = sec();
  };
  const onGone = (e: Entity): void => {
    const d = drops.find((x) => x.id === e.id);
    if (d) d.gone = true;
  };
  const onMove = (e: Entity): void => {
    const d = drops.find((x) => x.id === e.id);
    if (d && e.position) {
      d.last = e.position.clone();
      d.lowest = Math.min(d.lowest, e.position.y);
    }
  };
  const gold: string[] = [];
  // 16j: the walk's, the strip's and the stand look's notes.
  const walks: string[] = [];
  const strips: string[] = [];
  const looks: number[] = [];
  const onGold = (d: Record<string, unknown>): void => {
    gold.push(`${sec().toFixed(1)} ${JSON.stringify(d).slice(0, 1500)}`);
    const p = (v: unknown): string => (v && typeof v === "object" ? fmt(v as P) : String(v));
    if ("walk" in d) walks.push(`${sec().toFixed(1)} s to ${p(d.walk)}: ${"error" in d ? `failed (${String(d.error).slice(0, 120)})` : `at ${p(d.at)}, way ${String(d.way)}`}`);
    if ("strip" in d && "stopped" in d) strips.push(`${sec().toFixed(1)} s ${String(d.strip)} ${String(d.length)} long, ${String(d.dug)} dug, ${String(d.seen)} seen, ${String(d.nuggets)} nuggets (${String(d.stopped).slice(0, 80)})`);
    const look = d.standLook as { ms?: number } | undefined;
    if (look && typeof look.ms === "number") looks.push(look.ms);
  };
  // 15b2: the strip mine's own lines that name lava or a seal (every one, not only its result's last few).
  const stripLines: string[] = [];
  const onStrip = (line: string): void => {
    if (/lava|seal/i.test(line)) stripLines.push(`${sec().toFixed(1)} ${line.slice(0, 220)}`);
  };
  bot.on("strip_mine" as never, onStrip as never);
  const reactions: string[] = [];
  const onStart = (d: { name: string; why?: string }): void => void reactions.push(`${sec().toFixed(1)} ${d.name}`);
  const onEnd = (d: { name: string; outcome?: string }): void => void reactions.push(`${sec().toFixed(1)} ${d.name} -> ${String(d.outcome ?? "").slice(0, 400)} (now at ${fmt(bot.entity.position)})`);
  const digAt: string[] = [];
  const onDig = (): void => {
    const b = bot.targetDigBlock;
    if (b?.name === "nether_gold_ore") digAt.push(`${fmt(b.position)} from ${fmt(bot.entity.position)}`);
  };
  bot.on("entitySpawn", onSpawn);
  bot.on("playerCollect", onCollect);
  bot.on("entityGone", onGone);
  bot.on("entityMoved", onMove);
  bot.on("nether_gold" as never, onGold as never);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  const digTimer = setInterval(onDig, 100);
  // 16a: every block turned to air within 6 of the bot in the rep, by its name before (the bot's digs: the strip's, the stair's,
  // the walk's; diggingCompleted gives the air after).
  const dugBy = new Map<string, number>();
  const onDug = (was: { name: string; position: Vec3 } | null, now: { name: string } | null): void => {
    if (!was || !now || !/^(cave_)?air$/.test(now.name) || /^(cave_|void_)?air$|^(lava|water|fire|soul_fire)$/.test(was.name)) return;
    if (bot.entity.position.distanceTo(was.position.offset(0.5, 0.5, 0.5)) > 6) return;
    dugBy.set(was.name, (dugBy.get(was.name) ?? 0) + 1);
  };
  bot.on("blockUpdate", onDug as never);
  let program = "";
  try {
    arena.body.reflexes.start();
    if (arm === "model") {
      const list = JSON.stringify(place.ores);
      const out = await arena.body.runProgram(
        `const out = []; for (const p of ${list}) { const before = mc.inventory().gold_nugget ?? 0; try { const r = await mc.mine(p); out.push({ p, got: (mc.inventory().gold_nugget ?? 0) - before, collected: r.collected, missed: r.missedDrops ?? 0, left: r.dropsLeft ?? null, caught: r.caughtDrops ?? 0, vein: r.vein ? r.vein.mined : 0 }); } catch (e) { out.push({ p, error: e.code + ': ' + String(e.message).slice(0, 120) }); } } return out;`,
        { timeoutMs: repMs }
      );
      program = `${out.status}: ${JSON.stringify(out.value ?? out.error).slice(0, 900)}`;
      await sleep(3000);
    } else {
      // The watch: begun at its look (2 s), its reaction to its end.
      await eventually(() => reactions.some((r) => / nether_gold$/.test(r)), "the watch's reaction", 15000).catch(() => undefined);
      const until = Date.now() + repMs;
      const wearsAny = (): boolean => wornNow().some((w) => w.startsWith("golden_"));
      if (place.untilGold) while (Date.now() < until && !wearsAny()) await sleep(250);
      else while (Date.now() < until && !reactions.some((r) => / nether_gold -> /.test(r))) await sleep(250);
      await sleep(3000);
    }
  } finally {
    clearInterval(digTimer);
    bot.removeListener("physicsTick", onTick);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    if (arena.body.busy) arena.body.interrupt("15b rep end");
    bot.removeListener("entitySpawn", onSpawn);
    bot.removeListener("playerCollect", onCollect);
    bot.removeListener("entityGone", onGone);
    bot.removeListener("entityMoved", onMove);
    bot.removeListener("nether_gold" as never, onGold as never);
    bot.removeListener("strip_mine" as never, onStrip as never);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("death", onDeath);
    bot.removeListener("blockUpdate", onDug as never);
  }
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  const got = nuggetsNow() - nuggets0;
  const perOre = place.ores.map((o) => {
    const ds = drops.filter((d) => d.ore === oreKey(o));
    const mined = bot.blockAt(new Vec3(o.x, o.y, o.z))?.name !== "nether_gold_ore";
    const what = (d: Drop): string =>
      d.picked !== null ? `picked at ${d.picked.toFixed(1)} s (${(d.picked - d.at).toFixed(2)} s after its spawn at ${fmt(d.spawned)})` : d.gone ? `gone at ${fmt(d.last)} (lowest y ${r1(d.lowest)})` : `left at ${fmt(d.last)}`;
    return `${fmt(o)} ${mined ? "mined" : "NOT mined"}: ${ds.length ? ds.map(what).join("; ") : "no drop seen"}`;
  });
  const rep: Rep = { place: place.name, arm, got, perOre, drops, seconds: sec(), helmetAt, bootsAt, lavaTicks, died, dugBy: Object.fromEntries(dugBy), lowest, fireTicks, walks, strips, looks };
  const rackDug = [...dugBy].filter(([n]) => ["netherrack", "crimson_nylium", "warped_nylium", "nether_gold_ore", "nether_quartz_ore"].includes(n)).reduce((k, [, v]) => k + v, 0);
  const allDug = [...dugBy.values()].reduce((k, v) => k + v, 0);
  const endWorn = wornNow();
  const at = (t: number | null): string => (t === null ? "never" : `${t.toFixed(1)} s`);
  console.log(
    `GOLD15B ${arm} ${place.name} ${n}: golden_helmet ${at(helmetAt)}, golden_boots ${at(bootsAt)}; worn at the end ${endWorn.join(",")} (${endWorn.reduce((k, w) => k + (POINTS[w] ?? 0), 0)} points); lava ticks ${lavaTicks}, fire ticks ${fireTicks}, lowest health ${lowest.toFixed(1)}${died ? ", DIED" : ""}; dug ${allDug} (netherrack ${rackDug}: ${[...dugBy].sort((a, b) => b[1] - a[1]).map(([n, v]) => `${n} ${v}`).join(", ")}); nuggets ${got} (${nuggets0} -> ${nuggetsNow()}); ${perOre.join(" | ")}; digs ${[...new Set(digAt)].join(", ")}; bot now ${fmt(bot.entity.position)}; ${sec().toFixed(1)} s; laid ${passes}${program ? `; program ${program}` : ""}; walks ${walks.join(" | ") || "none"}; strips ${strips.join(" | ") || "none"}; stand looks ${looks.length}${looks.length ? ` (${looks.join(",")} ms)` : ""} || reactions: ${reactions.join(" | ").slice(0, 900)} || gold: ${gold.join(" | ").slice(0, 1200)}${stripLines.length ? ` || strip lava: ${stripLines.join(" | ")}` : ""}`
  );
  reps.push(rep);
  return rep;
}

test("15b: the watch's mining of nether gold ore on z15c-s3's and z15f-s6's places: line, fix, the model's mc.mine", { timeout: 6 * 3_600_000 }, async () => {
  const places = PLACES.filter((p) => ONLY.length === 0 || ONLY.includes(p.name));
  for (let i = 0; i < REPS; i++) {
    for (const place of places) {
      const own = process.env.GOLD15B_ARMS ? ARMS : (place.arms ?? ARMS);
      const arms = i % 2 === 0 ? own : [...own].reverse();
      for (const arm of arms) await runRep(place, arm, i + 1);
    }
  }
  for (const place of places) {
    for (const arm of process.env.GOLD15B_ARMS ? ARMS : (place.arms ?? ARMS)) {
      const rs = reps.filter((r) => r.place === place.name && r.arm === arm);
      const ores = rs.length * place.ores.length;
      const picked = rs.reduce((n, r) => n + r.drops.filter((d) => d.picked !== null).length, 0);
      const t = (v: number | null | undefined): string => (v === null || v === undefined ? "-" : v.toFixed(1));
      console.log(`GOLD15B SUM ${place.name} ${arm}: ${rs.length} reps, ${ores} ores; nuggets ${rs.map((r) => r.got).join(",")} (total ${rs.reduce((n, r) => n + r.got, 0)}); drops picked up ${picked} of ${rs.reduce((n, r) => n + r.drops.length, 0)}; golden_helmet at ${rs.map((r) => t(r.helmetAt)).join(",")}; golden_boots at ${rs.map((r) => t(r.bootsAt)).join(",")}; lava ticks ${rs.map((r) => r.lavaTicks ?? 0).join(",")}; fire ticks ${rs.map((r) => r.fireTicks ?? 0).join(",")}; lowest health ${rs.map((r) => (r.lowest ?? 20).toFixed(1)).join(",")}; dead ${rs.filter((r) => r.died).length}; dug ${rs.map((r) => { const d = r.dugBy ?? {}; const all = Object.values(d).reduce((k, v) => k + v, 0); const rack = Object.entries(d).filter(([n]) => ["netherrack", "crimson_nylium", "warped_nylium", "nether_gold_ore", "nether_quartz_ore"].includes(n)).reduce((k, [, v]) => k + v, 0); return `${all}/${rack} rack`; }).join(",")}; walked ${rs.map((r) => (r.walks ?? []).filter((w) => / way (north|east|south|west)$/.test(w)).length).join(",")}; strips ${rs.map((r) => (r.strips ?? []).length).join(",")}; stand looks max ms ${rs.map((r) => Math.max(0, ...(r.looks ?? []))).join(",")}`);
    }
  }
});
