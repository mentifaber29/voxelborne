// Round 24a on the server (docs/phases/24a.md): z24f's death (main 0fa94fb2, 2026-12-08, 986.6 s, the first night at the
// surface, "slain by Zombie" at (396, 61, 105)) set up as it happened, at its own place: the fixture 24a-z24f-shore (read offline
// from a copy of the death world's region file r.0.0.mca) laid at its own coordinates, the shaft the run dug at (395, 60..62, 104)
// filled again (the run's ground before its third go_below). Hard (the run's), night, vanilla perception, spawning off; the
// reflexes on, no program; three flights at night noted (the run's go_below counts them).
// The run's kit (its state at 959.4 s): a leather helmet worn (51/55), the stone sword at 77/131 in the inventory, two stone
// pickaxes (123 and 110 left) and a wooden one, dirt 1, wool 2 white, 1 brown, 1 light gray, logs, 7 meals; the hotbar as the
// run's; no shield, no bed.
// Cases (NIGHT24A_CASES "beach,shaftrun"):
//   beach     go_below's second start (958.7 s): the bot on the beach at (424.2, 64, 83.7), health 8.6, food 18; the zombie 4833
//             at (435.7, 64, 86.6), the skeleton 4832 (its bow) at (436.7, 64, 82.4), the creeper 4764 at (409.9, 63, 97.6); sand
//             under the bot: no shaft within 2, 17b2's walk to ground. The run: walked 6 east toward the two, "one at hand still",
//             the zombie's blow in the quiet half second (5.6 to 1.4). Onsets: the walk (goBelowKnobs.away) and the end at hand
//             (goBelowKnobs.handOver).
//   beachz    beach with the skeleton left out and the health the run had at go_below's end (5.6, after its arrow): the drill's
//             arrows on hard struck 6 (the run's 3), and on the line's walk the bot died of the arrow and the zombie before the
//             end at hand. The walk (goBelowKnobs.away) without the arrows: on the line the zombie is 3.4 off at the walk's end
//             (not at hand, AT_HAND 3) and strikes in the shaft's first dig beside it.
//   hand      beachz with the zombie at (433.5, 64, 85): 9.4 off at the start (out of LEAD_NARROW: no flight first), 3.35 off
//             the line's walk's end (430, 64, 83): at hand when that walk ends, the run's "one at hand still" at 960.3 s; the end
//             at hand (goBelowKnobs.handOver) measured here, the line's quiet half second against the hand-over. (At (434.5, 64,
//             86.3), 1.2 nearer than the run's, it was 3.3 off at the walk's end, as on beachz: the drill's zombie is slow for
//             its first second.)
//   shaftrun  go_below's third start (979.1 s): the bot at (395.4, 63, 104.1), health 6.4, food 18; the zombie at (396.5, 63, 89.8),
//             the creeper at (392.7, 63, 92.6). The run: the shaft 3 down under it, the creeper fusing at its rim 3.2 off before
//             the roof, the dash's jumps in the hole, the zombie's blow from the rim at the top of a jump. Onset: the creeper's
//             meeting at the pit's bottom (creeperKnobs.pit).
//   pitrun    shaftrun with the run's moment made sure: no creeper at the start; when the bot's feet go below 61.5 (the shaft's
//             third dig) a creeper is summoned at the rim 2 west (393.5, 63, 104.5), where the run's fused (3.2 off the bot
//             dropping to the bottom), its AI on: it sees the bot in the shaft and swells as the run's did.
//   pit       the shaft's moment itself, made sure: the bot at the bottom of the open shaft (395.5, 60, 104.5), health 7.4, the
//             zombie at its rim (396.5, 63, 103.5), the creeper ignited at the rim 2 west (393.5, 63, 104.5); its fuse lit by the
//             drill (`ignited`: it goes off whatever it sees).
// Round 24a2 (docs/phases/24a2.md; fightOn.ts nightBareRead, fightOnKnobs.nightBare), z24f's defend at 896.5 s:
//   defend    the bot at (428.5, 64, 87.4) facing south, 20/20, food 20, the run's kit at 896.5 s (the leather helmet whole, the
//             stone sword at 85/131 in hand, no dirt, no shield); zombie 4833 let go 4.2 off north at (429.0, 64, 83.2) (a clear
//             line to the bot's eyes under the oak's leaves) and the reflexes on once it has come to 2.2 (the run's zombie came at
//             the bot so, heard from 10, 5, then 1 off; one let go at 2.2 is slow for its first second), zombie 4834 about 5 east
//             at (433.4, 64, 86.6) (the run heard it so, behind the leaves); the run's two flights of the last 3 min noted (138.6
//             and 27.5 s before), so a third makes go_below's count. The run: the defend, three blows in 2.75 s (20 to 10.9), the
//             cut at 11 with the zombie alive, the group's flight with a blow on its first step, the zombie after the bot for 90 s.
//             Each rep 60 s (NIGHT24A_DEFEND_MS).
//   defendsh  defend with a shield in the off hand: the rule's guard, the defend in both arms (the line kept).
// Arms (NIGHT24A_ARMS "line,fix", rep by rep): `line` the round's knobs off (nightBelow.ts goBelowKnobs.away and handOver,
// creeper.ts creeperKnobs.pit), `handover` only goBelowKnobs.handOver on (the line's walk, the end handed over at once), `fix` all
// on (the round's defaults). NIGHT24A_REPS the reps of each arm and case (8), NIGHT24A_MS each rep's time (45 s).
// 24a2: `main` is main cf162ada, this round's line: 24a's three knobs on, fightOnKnobs.nightBare off; `fix` has it on too; `line`
// and `handover` have it off (24a's arms as they were).
// One MEASURE line a rep: died, the hits (by their damage and cause), the lowest health, the swings and those at low health (12,
// fleeAt at night with no armour), whether and when the bot got below with the roof over it, the reactions with their outcomes.
//   NIGHT24A_REPS=8 npm run test:file -- --keep src/body/night24a.itest.ts
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { stopHits, watchHits } from "../eval/hits";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { forgetCave, forgetCaveCues } from "./caves";
import { forgetCooking } from "./cook";
import { creeperKnobs } from "./creeper";
import { fightOnKnobs } from "./fightOn";
import { stopNavigation } from "./nav";
import { goBelowKnobs, noteNightFlights } from "./nightBelow";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { setReacting } from "./reacting";
import { forgetSpawners } from "./spawners";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite } from "./testing/siteFixture";
import { armed, summonArmed } from "./testing/spawnHand";

const ARMS = (process.env.NIGHT24A_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const CASES = (process.env.NIGHT24A_CASES ?? "beach,shaftrun").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.NIGHT24A_REPS ?? 8);
const CASE_MS = Number(process.env.NIGHT24A_MS ?? 45000);
const TAG = "night24a";
/** fleeAt at night with no armour (reflexes.ts FLEE_AT_HEALTH 8, +4 at night out of armour): a swing at or under it is melee at low health. */
const LOW = 12;
/** Sealed below this long, unhurt: the case is over. */
const SEALED_MS = 5000;

const SITE = readSite("24a-z24f-shore");
const K = SITE.kept;
const AREA = `x=${K.x0 - 16},y=${K.y0 - 8},z=${K.z0 - 16},dx=${K.x1 - K.x0 + 32},dy=${K.y1 - K.y0 + 32},dz=${K.z1 - K.z0 + 32}`;
/** Where the bot waits while the place is laid (on a glass block). */
const HOLD = { x: 424, y: K.y1 + 28, z: 83 };
/** The run's shaft (dug from 979.1 s on): filled again for every case, as the ground was before it. */
const SHAFT: Array<[number, number, number, string]> = [
  [395, 62, 104, "minecraft:grass_block[snowy=false]"],
  [395, 61, 104, "minecraft:dirt"],
  [395, 60, 104, "minecraft:dirt"]
];

interface Mob {
  kind: string;
  at: { x: number; y: number; z: number };
  nbt?: string;
}
interface Setup {
  start: { x: number; y: number; z: number };
  yaw: number;
  health: number;
  food: number;
  mobs: Mob[];
  /** The shaft left open (the pit case). */
  open?: boolean;
  /** The hotbar's slot 6 (the run's: the furnace at 958 s, none at 979 s). */
  furnace: boolean;
  /** Mobs summoned (AI on) once the bot's feet are below `y`. */
  later?: { y: number; mobs: Mob[] };
  /** 24a2: the run's kit at 896.5 s (kit896), with a shield in the off hand or not. */
  kit896?: { shield: boolean };
  /**
   * 24a2: the reflexes started only once a zombie has come within `within` of the bot (at most `maxMs` after the mobs are let go):
   * the run's zombie came at the bot already after it (heard from 10, 5, then 1 off) and struck 0.6 s into the defend; the
   * drill's, let go at 2.2, is slow for its first second (24a's record) and the line's first sanity rep chased it unhurt.
   */
  arrive?: { within: number; maxMs: number };
  /** 24a2: the flights at night noted, ms before the start (default: three, 60, 35 and 12 s before). */
  flightsAgo?: number[];
  /** 24a2: this rep's time (default NIGHT24A_MS). */
  ms?: number;
}
/** 24a2: the defend case's time (the run's zombie followed the bot for 90 s). */
const DEFEND_MS = Number(process.env.NIGHT24A_DEFEND_MS ?? 60000);
/** 24a2: a zombie this near the bot is after it (the follow's measure). */
const FOLLOW_NEAR = 6;
/** 24a2: z24f at 896.5 s, the defend's start (the trace's observation at 896.51 s, the heard zombies' directions). */
const DEFEND_SETUP: Setup = {
  start: { x: 428.5, y: 64, z: 87.4 },
  yaw: 0,
  health: 20,
  food: 20,
  furnace: true,
  mobs: [
    { kind: "zombie", at: { x: 433.4, y: 64, z: 86.6 }, nbt: "IsBaby:0b" },
    // 4833 comes in from 4.2 north (heard north-east ~1 at the start, its blow from (429.2, 64, 85.6)): the reflexes on once it is
    // at 2.2 (the run's start). The bot stands in a gap of the oak's leaves at head height (the fixture: leaves at (429..432, 65,
    // 87), (429, 65, 86)): from the north-east a zombie does not see it and does not come (the second sanity job: two reps, the
    // zombie still 4.3 to 5 off for 8 s); from the north the line is clear.
    { kind: "zombie", at: { x: 429.0, y: 64, z: 83.2 }, nbt: "IsBaby:0b" }
  ],
  arrive: { within: 2.2, maxMs: 8000 },
  kit896: { shield: false },
  // The run's flee at 757.9 s and at 869.0 s (creepers): two of go_below's three within 3 min; the third is the next flight.
  flightsAgo: [138600, 27500],
  ms: DEFEND_MS
};
const SETUPS: Record<string, Setup> = {
  beach: {
    start: { x: 424.2, y: 64, z: 83.7 },
    yaw: -90,
    health: 8.6,
    food: 18,
    furnace: true,
    mobs: [
      { kind: "creeper", at: { x: 409.9, y: 63, z: 97.6 } },
      { kind: "zombie", at: { x: 435.7, y: 64, z: 86.6 }, nbt: "IsBaby:0b" },
      { kind: "skeleton", at: { x: 436.7, y: 64, z: 82.4 } }
    ]
  },
  shaftrun: {
    start: { x: 395.4, y: 63, z: 104.1 },
    yaw: 180,
    health: 6.4,
    food: 18,
    furnace: false,
    mobs: [
      { kind: "creeper", at: { x: 392.7, y: 63, z: 92.6 } },
      { kind: "zombie", at: { x: 396.5, y: 63, z: 89.8 }, nbt: "IsBaby:0b" }
    ]
  },
  beachz: {
    start: { x: 424.2, y: 64, z: 83.7 },
    yaw: -90,
    health: 5.6,
    food: 18,
    furnace: true,
    mobs: [
      { kind: "creeper", at: { x: 409.9, y: 63, z: 97.6 } },
      { kind: "zombie", at: { x: 435.7, y: 64, z: 86.6 }, nbt: "IsBaby:0b" }
    ]
  },
  hand: {
    start: { x: 424.2, y: 64, z: 83.7 },
    yaw: -90,
    health: 5.6,
    food: 18,
    furnace: true,
    mobs: [
      { kind: "creeper", at: { x: 409.9, y: 63, z: 97.6 } },
      { kind: "zombie", at: { x: 433.5, y: 64, z: 85 }, nbt: "IsBaby:0b" }
    ]
  },
  pitrun: {
    start: { x: 395.4, y: 63, z: 104.1 },
    yaw: 180,
    health: 6.4,
    food: 18,
    furnace: false,
    mobs: [{ kind: "zombie", at: { x: 396.5, y: 63, z: 89.8 }, nbt: "IsBaby:0b" }],
    later: { y: 61.5, mobs: [{ kind: "creeper", at: { x: 393.5, y: 63, z: 104.5 } }] }
  },
  pit: {
    start: { x: 395.5, y: 60, z: 104.5 },
    yaw: 90,
    health: 7.4,
    food: 17,
    furnace: false,
    open: true,
    mobs: [
      { kind: "zombie", at: { x: 396.5, y: 63, z: 103.5 }, nbt: "IsBaby:0b" },
      { kind: "creeper", at: { x: 393.5, y: 63, z: 104.5 }, nbt: "Fuse:30s" }
    ]
  },
  defend: DEFEND_SETUP,
  defendsh: { ...DEFEND_SETUP, kit896: { shield: true } }
};

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
let laid = false;
const r1 = (n: number): number => Math.round(n * 10) / 10;

function applyArm(arm: string): void {
  const fix = arm === "fix";
  // 24a2: `main` (main cf162ada) has 24a's knobs on.
  const on24a = fix || arm === "main";
  goBelowKnobs.away = on24a;
  goBelowKnobs.handOver = on24a || arm === "handover";
  creeperKnobs.pit = on24a;
  fightOnKnobs.nightBare = fix;
}

before(async () => {
  arena = await openArena("Night24a");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  await arena.cmd("gamerule spawn_mobs false");
  await arena.cmd("difficulty hard");
  console.log(`NIGHT24A difficulty: ${await arena.cmd("difficulty")}`);
});

after(async () => {
  applyArm("fix");
  arena?.body.reflexes.stop();
  if (arena) {
    stopHits(arena.bot);
    setPerception(arena.bot, OPEN);
  }
  await arena?.cmd("difficulty easy").catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("time set 1000").catch(() => undefined);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  await ow(`setblock ${HOLD.x} ${HOLD.y - 1} ${HOLD.z} minecraft:air`).catch(() => undefined);
  await ow(`forceload remove ${K.x0} ${K.z0} ${K.x1} ${K.z1}`).catch(() => undefined);
  await sleep(1000);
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

/** The place as the death left it, laid once whole, then put back cell by cell; the run's shaft filled (or left open); no mob or item in it. */
async function placeBack(open: boolean): Promise<number[]> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:resistance 120 255 true");
  // A glass step over the place (above the air cleared over the box) to wait on while it is laid.
  await ow(`setblock ${HOLD.x} ${HOLD.y - 1} ${HOLD.z} minecraft:glass`);
  await ow(`tp {bot} ${HOLD.x + 0.5} ${HOLD.y} ${HOLD.z + 0.5} 0 0`);
  await eventually(() => bot.game?.dimension?.includes("overworld") === true && bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) !== null && bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) !== null, "the box seen", 120000);
  if (!laid) {
    // The test world's own ground over the box (a hill, a tree) cleared: the run's place had open air there.
    for (let x = K.x0; x <= K.x1; x += 8) await ow(`fill ${x} ${K.y1 + 1} ${K.z0} ${Math.min(K.x1, x + 7)} ${K.y1 + 24} ${K.z1} minecraft:air`);
    await laySite(ow, SITE);
    laid = true;
    await sleep(2500);
  }
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  const patched = await patchSite(ow, SITE, (p) => bot.blockAt(p));
  if (!open) for (const [x, y, z, state] of SHAFT) await ow(`setblock ${x} ${y} ${z} ${state}`);
  await eventually(() => SHAFT.every(([x, y, z]) => (bot.blockAt(new Vec3(x, y, z))?.name === "air") === open), "the shaft as the case wants it", 8000);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  return patched;
}

function worn(item: string, left: number, max: number): string {
  return `minecraft:${item}[minecraft:damage=${max - left}]`;
}

/** The run's kit (its state at 959.4 s; the hotbar as at 958.1 s), food `food`. */
async function kit(food: number, furnace: boolean): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  await arena.cmd("item replace entity {bot} hotbar.0 with minecraft:oak_planks 1");
  await arena.cmd(`item replace entity {bot} hotbar.1 with ${worn("stone_pickaxe", 123, 131)}`);
  await arena.cmd("item replace entity {bot} hotbar.2 with minecraft:birch_log 6");
  await arena.cmd("item replace entity {bot} hotbar.3 with minecraft:cooked_mutton 3");
  await arena.cmd("item replace entity {bot} hotbar.4 with minecraft:beef 4");
  await arena.cmd("item replace entity {bot} hotbar.5 with minecraft:cooked_beef 4");
  if (furnace) await arena.cmd("item replace entity {bot} hotbar.6 with minecraft:furnace 1");
  await arena.cmd(`item replace entity {bot} hotbar.7 with ${worn("stone_pickaxe", 110, 131)}`);
  await arena.cmd("item replace entity {bot} hotbar.8 with minecraft:white_wool 2");
  await eventually(() => bot.inventory.slots[44]?.name === "white_wool", "the hotbar", 8000);
  await arena.cmd(`give {bot} ${worn("stone_sword", 77, 131)}`);
  const rest: Array<[string, number]> = [
    ["wooden_pickaxe", 1], ["leaf_litter", 3], ["stick", 5], ["oak_log", 7], ["oak_sapling", 2], ["brown_wool", 1], ["light_gray_wool", 1],
    ["crafting_table", 1], ["dirt", 1]
  ];
  if (furnace) rest.push(["oak_boat", 1]);
  for (const [item, n] of rest) await h.give(item, n);
  await arena.cmd(`item replace entity {bot} armor.head with ${worn("leather_helmet", 51, 55)}`);
  await eventually(() => bot.inventory.slots[5]?.name === "leather_helmet" && bot.inventory.items().some((i) => i.name === "stone_sword"), "the helmet and the sword", 8000);
  if (bot.quickBarSlot === 1) bot.setQuickBarSlot(0);
  bot.setQuickBarSlot(1);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000).catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:hunger 20 255 true");
  await eventually(() => bot.food <= food, `food ${food}`, 30000).catch(() => undefined);
  await arena.cmd("effect clear {bot} minecraft:hunger");
}

/**
 * 24a2: the run's kit at 896.5 s (its observation then: the helmet 55/55, the stone sword 85/131 held, the hotbar as at 896.45 s,
 * no dirt), food 20 with its saturation (the run healed between the blows); a shield in the off hand with `shield`.
 */
async function kit896(shield: boolean): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  await arena.cmd("item replace entity {bot} hotbar.0 with minecraft:oak_planks 1");
  await arena.cmd(`item replace entity {bot} hotbar.1 with ${worn("stone_pickaxe", 123, 131)}`);
  await arena.cmd("item replace entity {bot} hotbar.2 with minecraft:birch_log 6");
  await arena.cmd("item replace entity {bot} hotbar.3 with minecraft:cooked_mutton 3");
  await arena.cmd(`item replace entity {bot} hotbar.4 with ${worn("stone_sword", 85, 131)}`);
  await arena.cmd("item replace entity {bot} hotbar.5 with minecraft:oak_boat 1");
  await arena.cmd("item replace entity {bot} hotbar.6 with minecraft:furnace 1");
  await arena.cmd(`item replace entity {bot} hotbar.7 with ${worn("stone_pickaxe", 110, 131)}`);
  await arena.cmd("item replace entity {bot} hotbar.8 with minecraft:white_wool 2");
  await eventually(() => bot.inventory.slots[44]?.name === "white_wool", "the hotbar", 8000);
  const rest: Array<[string, number]> = [
    ["beef", 7], ["oak_log", 7], ["stick", 5], ["cooked_beef", 4], ["brown_wool", 1], ["crafting_table", 1], ["leaf_litter", 1],
    ["light_gray_wool", 1], ["oak_sapling", 1], ["wooden_pickaxe", 1]
  ];
  for (const [item, n] of rest) await h.give(item, n);
  await arena.cmd("item replace entity {bot} armor.head with minecraft:leather_helmet");
  if (shield) await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await eventually(() => bot.inventory.slots[5]?.name === "leather_helmet" && bot.inventory.items().some((i) => i.name === "wooden_pickaxe") && (!shield || bot.inventory.slots[45]?.name === "shield"), "the helmet and the rest", 8000);
  if (bot.quickBarSlot === 4) bot.setQuickBarSlot(0);
  bot.setQuickBarSlot(4);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000).catch(() => undefined);
  await arena.cmd("effect clear {bot}");
}

/** Health brought down to `health` by magic. */
async function healthTo(health: number): Promise<void> {
  const bot = arena.bot;
  for (let attempt = 0; attempt < 3 && bot.health > health + 0.3; attempt++) {
    await arena.cmd(`damage {bot} ${Math.max(0.5, bot.health - health)} minecraft:magic`);
    await eventually(() => bot.health <= health + 0.3, `health ${health}`, 3000).catch(() => undefined);
    if (bot.health > health + 0.5) await sleep(600);
  }
  if (bot.health > health + 0.5) throw new Error(`the health ${bot.health} not brought to ${health}`);
}

async function summon(m: Mob, hold: boolean): Promise<void> {
  // bows1: the skeleton with its bow (spawnHand.ts summonArmed). Held still (NoAI) until the reflexes start: the run's places.
  const nbt = `{PersistenceRequired:1b,CanPickUpLoot:0b,${hold ? "NoAI:1b," : ""}Tags:["${TAG}"]${m.nbt ? `,${m.nbt}` : ""}}`;
  const out = await summonArmed(ow, `summon minecraft:${m.kind} ${m.at.x} ${m.at.y} ${m.at.z} ${armed(m.kind, nbt)}`);
  if (!/Summoned/.test(out)) throw new Error(out);
}

interface Watch {
  t0: number;
  lines: string[];
  minHealth: number;
  hits: string[];
  swings: number;
  lowSwings: string[];
  /** Seconds to the first roof over the head below (go_below's or the pit's), else null. */
  belowAt: number | null;
  /** The creeper's meeting began with the bot in the shaft (feet 61.5 or lower). */
  pitMeet: boolean;
  died: boolean;
  /** 24a2: the reactions begun, by name, and the first of them (its name and the health then). */
  started: Record<string, number>;
  first: string | null;
  stop(): void;
}

function watch(): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const deaths0 = deaths;
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}s`;
  const where = (): string => (bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?");
  const w: Watch = { t0, lines: [], minHealth: bot.health, hits: [], swings: 0, lowSwings: [], belowAt: null, pitMeet: false, died: false, started: {}, first: null, stop: () => undefined };
  const on = <T>(event: string, f: (d: T) => void): (() => void) => {
    bot.on(event as never, f as never);
    return () => bot.removeListener(event as never, f as never);
  };
  const body = arena.body as unknown as { addEvent(name: string, detail: string): void };
  const addEvent = body.addEvent;
  body.addEvent = function (name: string, detail: string): void {
    w.lines.push(`${at()} event ${name}: ${detail.slice(0, 1200)}`);
    // The reaction's whole words (its reaction_end carries 200 characters only).
    if (w.belowAt === null && / over the head: out of their reach/.test(detail)) w.belowAt = r1((Date.now() - t0) / 1000);
    addEvent.call(this, name, detail);
  };
  const attack = bot.attack.bind(bot);
  bot.attack = ((target: Parameters<typeof bot.attack>[0], ...rest: unknown[]) => {
    w.swings += 1;
    if (bot.health <= LOW) {
      const d = target?.position && bot.entity ? r1(target.position.distanceTo(bot.entity.position)) : "?";
      w.lowSwings.push(`${at()} ${target?.name ?? "?"} ${d} h${r1(bot.health)}`);
    }
    return (attack as (...a: unknown[]) => unknown)(target, ...rest);
  }) as typeof bot.attack;
  watchHits(bot, (type, data) => {
    if (type !== "hurt" || !data) return;
    const d = data as { damage?: unknown; cause?: { name?: string } | null; health?: number[]; at?: number[] };
    const line = `${at()} ${String(d.damage)}${d.cause?.name ? ` ${d.cause.name}` : ""} ${d.health?.join(" to ") ?? ""} at y ${d.at?.[1] ?? "?"}`;
    // A hit takes health; the respawn's rise after a death is none.
    if (deaths === deaths0 && !(d.health && d.health.length === 2 && d.health[1] > d.health[0])) w.hits.push(line);
    w.lines.push(`${at()} hurt ${line}`);
  });
  const offs = [
    () => {
      body.addEvent = addEvent;
      bot.attack = attack;
      stopHits(bot);
    },
    on<{ name: string; why: string }>("reaction_start", (d) => {
      w.lines.push(`${at()} start ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 400)}`);
      w.started[d.name] = (w.started[d.name] ?? 0) + 1;
      w.first ??= `${d.name} at ${at()} h${r1(bot.health)}`;
      if (d.name === "creeper_blast" && bot.entity && bot.entity.position.y <= 61.5) w.pitMeet = true;
    }),
    on<{ name: string; outcome: string }>("reaction_end", (d) => void w.lines.push(`${at()} end ${d.name} ${where()} h${r1(bot.health)}: ${String(d.outcome).slice(0, 900)}`)),
    on<Record<string, unknown>>("creeper_watch", (d) => void w.lines.push(`${at()} creeper_watch ${JSON.stringify(d).slice(0, 300)} at ${where()}`)),
    on<string>("walls", (line) => void w.lines.push(`${at()} walls: ${String(line).slice(0, 400)}`)),
    on<string>("pillar", (line) => void w.lines.push(`${at()} pillar: ${String(line).slice(0, 160)}`)),
    on<unknown>("health", () => {
      if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
    })
  ];
  w.stop = () => {
    for (const off of offs) off();
    w.died = deaths > deaths0;
  };
  return w;
}

function result(name: string, arm: string, rep: number, w: Watch, extra: Record<string, unknown>): void {
  const bot = arena.bot;
  if (bot.entity) {
    const near = Object.values(bot.entities).filter((e) => e !== bot.entity && e.position && e.position.distanceTo(bot.entity.position) < 8).map((e) => `${e.name} (${e.position.x.toFixed(1)},${e.position.y.toFixed(1)},${e.position.z.toFixed(1)})`);
    w.lines.push(`end: the bot at (${bot.entity.position.x.toFixed(2)},${bot.entity.position.y.toFixed(2)},${bot.entity.position.z.toFixed(2)}), near: ${near.join(", ")}`);
  }
  const below = w.lines.find((l) => / event go_below: /.test(l)) ?? w.lines.find((l) => / end go_below /.test(l)) ?? "";
  const goBelow = /fought first|the reflexes first/.test(below) ? "at hand" : /not walked/.test(below) ? "not walked" : / over the head: out of their reach/.test(below) ? "sealed" : /stopped: creeper_blast/.test(below) ? "cut by the creeper" : below ? "other" : "none";
  const data = {
    died: w.died,
    // A death's own blow is not among the server's damage events: counted from the death.
    hits: w.hits.length + (w.died && !w.hits.some((l) => / to 0 at y /.test(l)) ? 1 : 0),
    minHealth: w.died ? 0 : r1(w.minHealth),
    health: w.died ? 0 : r1(bot.health),
    swings: w.swings,
    lowSwings: w.lowSwings.length,
    belowAt: w.belowAt,
    goBelow,
    pitMeet: w.pitMeet,
    first: w.first,
    started: w.started,
    end: bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?",
    ...extra,
    hurts: w.hits,
    low: w.lowSwings,
    lines: w.lines
  };
  console.log(`MEASURE ${TAG} ${arm} ${name} ${rep} ${JSON.stringify(data)}`);
}

async function nightCase(name: string, arm: string, rep: number): Promise<void> {
  const bot = arena.bot;
  const setup = SETUPS[name];
  if (!setup) throw new Error(`no case ${name}`);
  await quiet();
  applyArm(arm);
  // The run's night (about 19000 at 960 s).
  await arena.cmd("time set 18500");
  await placeBack(setup.open === true);
  forgetCaution(bot);
  forgetCave(bot);
  forgetCaveCues(bot);
  forgetSpawners(bot);
  forgetCooking(bot);
  (arena.body.reflexes as unknown as { trail: unknown[] }).trail = [];
  await ow(`tp {bot} ${setup.start.x} ${setup.start.y} ${setup.start.z} ${setup.yaw} 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - setup.start.x) < 0.1 && Math.abs(bot.entity.position.z - setup.start.z) < 0.1, "at the start", 10000);
  if (setup.kit896) await kit896(setup.kit896.shield);
  else await kit(setup.food, setup.furnace);
  await healthTo(setup.health);
  await arena.cmd("effect clear {bot}");
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  // The mobs where the run had them, held; each looked at once (the run knew them: seen, heard, hit), the last the case's facing.
  for (const m of setup.mobs) await summon(m, true);
  await eventually(() => setup.mobs.every((m) => Object.values(bot.entities).some((e) => e.name === m.kind && e.position && e.position.distanceTo(new Vec3(m.at.x, m.at.y, m.at.z)) < 1)), "the mobs seen by the client", 8000);
  for (const m of setup.mobs) {
    await bot.lookAt(new Vec3(m.at.x, m.at.y + 1.2, m.at.z), true);
    await sleep(350);
  }
  // The case's facing (the server's yaw turned into mineflayer's: 0 faces -z there).
  await bot.look(Math.PI - (setup.yaw * Math.PI) / 180, 0, true).catch(() => undefined);
  const w = watch();
  const now = Date.now();
  noteNightFlights(bot, (setup.flightsAgo ?? [60000, 35000, 12000]).map((ago) => now - ago));
  await ow(`execute as @e[tag=${TAG}] run data merge entity @s {NoAI:0b}`);
  if (setup.open) await ow(`execute as @e[tag=${TAG},type=minecraft:creeper] run data merge entity @s {ignited:1b}`);
  if (setup.arrive) {
    // 24a2: the zombie comes at the bot first; the reflexes on once it is at `within`.
    const until = Date.now() + setup.arrive.maxMs;
    const zombieAt = (): number => Math.min(Infinity, ...Object.values(bot.entities).filter((e) => e !== bot.entity && e.name === "zombie" && e.position && bot.entity).map((e) => e.position.distanceTo(bot.entity.position)));
    while (Date.now() < until && zombieAt() > setup.arrive.within) await sleep(25);
    w.lines.push(`${((Date.now() - w.t0) / 1000).toFixed(2)}s the reflexes on, the nearest zombie ${r1(zombieAt())} off`);
  }
  arena.body.reflexes.start();
  let sealedSince: number | null = null;
  let later = setup.later ?? null;
  let lastNote = 0;
  // 24a2: how long a zombie was after the bot: the last moment one was within FOLLOW_NEAR, and the time with one so near.
  let followLast: number | null = null;
  let followMs = 0;
  let lastSample = Date.now();
  const caseMs = setup.ms ?? CASE_MS;
  try {
    while (Date.now() - w.t0 < caseMs && bot.health > 0) {
      await sleep(later ? 50 : 250);
      if (bot.entity) {
        const t = Date.now();
        const zombieNear = Object.values(bot.entities).some((e) => e !== bot.entity && e.name === "zombie" && e.position && e.position.distanceTo(bot.entity.position) <= FOLLOW_NEAR);
        if (zombieNear) {
          followLast = r1((t - w.t0) / 1000);
          followMs += t - lastSample;
        }
        lastSample = t;
      }
      if (later && bot.entity && bot.entity.position.y < later.y) {
        const y = r1(bot.entity.position.y);
        for (const m of later.mobs) await summon(m, false);
        w.lines.push(`${((Date.now() - w.t0) / 1000).toFixed(2)}s summoned ${later.mobs.map((m) => m.kind).join(", ")} (the bot's feet at ${y})`);
        later = null;
      }
      if (Date.now() - lastNote >= 1000 && bot.entity) {
        lastNote = Date.now();
        const near = Object.values(bot.entities).filter((e) => e !== bot.entity && e.position && (e.name === "zombie" || e.name === "creeper" || e.name === "skeleton")).map((e) => `${(e.name ?? "?")[0]}${r1(e.position.distanceTo(bot.entity.position))}`);
        w.lines.push(`${((Date.now() - w.t0) / 1000).toFixed(2)}s at (${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)}) h${r1(bot.health)} ${near.join(" ")}`);
      }
      if (w.belowAt !== null && sealedSince === null) sealedSince = Date.now();
      // Below with the roof over it, a while, nothing hurting: the case is over.
      if (sealedSince !== null && Date.now() - sealedSince >= SEALED_MS) break;
    }
  } finally {
    arena.body.interrupt("the case's end");
    await quiet();
    await sleep(800);
    w.stop();
    result(name, arm, rep, w, { seconds: r1((Date.now() - w.t0) / 1000), followLast, followS: r1(followMs / 1000) });
    await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
    if (w.died) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  }
}

for (let rep = 1; rep <= REPS; rep++) {
  for (const name of CASES) {
    for (const arm of ARMS) {
      test(`${name} ${arm} ${rep}: z24f's night, health ${SETUPS[name]?.health}, a leather helmet, ${SETUPS[name]?.kit896?.shield ? "a shield" : "no shield"}`, { timeout: 300_000 }, async () => {
        await nightCase(name, arm, rep);
      });
    }
  }
}
