// Round 18c on the server (docs/phases/18c.md): a cube's blow by the lava, on 17h's real places (docs/phases/17h.md), the deaths of
// the line f6d87da5 in full iron with a golden helmet, a shield in the off hand and an iron sword, in the Nether:
//   z17c-s3 (125.4 min): the bot on a basalt nook over a lava pool (the lava one below its floor's level west, north and south, a
//     basalt wall east), a medium cube out of the pool struck it 15 ms into fight_cubes and carried it 2.2 into the pool.
//   z17a-s1 (185.5 min): the bot on its one-wide netherrack bridge over the lava sea, a big cube up out of the sea struck it before
//     any reaction and carried it east into the sea.
// The owner, asked by 17h (2026-12-03): "against big cubes the bot should keep 2-3 blocks' distance from the lava, and yes, when
// he stands at an edge and a medium cube's blow would send him into lava, he should raise the shield when there is no way
// out". cubeFight.ts cubeLavaKnobs: `bigKeep` (a big cube's fight keeps 3 blocks of floor along its way where a step gets there)
// and `mediumShield` (the shield up toward a medium cube whose blow carries the bot into the lava with no step off that edge, down
// only for the strike). The line: both off (17h's forward stand on in both arms, as on the line b04da667).
// The fixtures (17h's, read offline from copies of the death worlds' region files): 17h-z17c-s3-rim and 17h-z17a-s1-ledge, laid
// where the worlds had them in the server's own Nether (patchSite).
//
// Cases (CUBELAVA18C names them, a comma list; CUBELAVA18C_REPS the reps of each, default 1; CUBELAVA18C_ARM "line" or "fix",
// default fix):
//   rim     17h's: z17c-s3's blow, the bot where the goTo stood it (54.3, 33, -2190.5), the medium cube summoned where it struck
//           from (55.2, 32.2, -2189.5): it strikes at once, before any fight (the run's death; nothing in the fight can act).
//   rimc    17h's: the rim, the medium cube coming out of the pool from 3.3 south-east (56.5, 31.5, -2188.1), the bot facing it.
//   rimc2   the rim, two medium cubes coming out of the pool (a big one's splits, a delta's pair): from 3.3 south-east and 3.3 south
//           (54.0, 31.5, -2187.2); the sword's wait after the first strike is the second one's time.
//   rims    the rim in a fight: the medium cube coming from 3.3 south-east as in rimc, and 0.8 s after it a second medium cube
//           where z17c-s3's struck from (55.2, 32.2, -2189.5: up out of the pool at the nook's edge, as a delta's pool gives a
//           second one while the fight is on); in rim that spot's cube strikes at once.
//   rimp    the rim, one medium cube coming from 3.3 south-east, the iron pickaxe in the hand (a program's dig): the fight puts the
//           sword in the hand and its charge begins there.
//   ledge   17h's: z17a-s1's blow, the bot at (-2087.5, 34, 138.4) facing the big cube summoned where it struck from (-2089.1,
//           32.2, 139.3).
//   ledgec  17h's: the bridge, the big cube coming out of the lava sea from 4.5 west-south-west (-2091.4, 31.5, 140.6).
//   ledgem  the bridge, a medium cube coming out of the lava sea from the same spot (the medium's rule on z17a-s1's place).
//   ledgem2 the bridge, two medium cubes out of the sea: from 4.5 west-south-west and 4 west-north-west (-2091.4, 31.5, 136.6).
//   ledgeb  the bridge, a big cube come up onto it 3 north of the bot (-2087.5, 34, 135.4), the bot facing it: struck to its death
//           on the one-wide bridge, its medium splits land about the bot at once (the sword's wait after the first is the others'
//           time), their blows from off the bridge's middle carry the bot across it into the sea.
//   shore   (drawn, for the big cube's keep: neither of 17h's places has a stand with more floor along a cube's way) a shore in the
//           sky arena: the floor lava from 2 west of the bot (5x's lava edge, cubeFight.itest: the lava at the floor's level, so
//           5x's cell risk sees it), the bot 1.5 from its edge facing east, a big cube 3.4 east (inland: its blows push toward the
//           lava); the run's Nether kit; 20 s.
// Measured (one MEASURE line a rep): died, whether the bot touched the lava (and the seconds in it), the lowest health, each hurt
// by its kind and the cubes' blows, the shield's blocks (the bot's entity status 29), each blow's push (where it found the bot,
// whether the shield was up, how far it carried it in the 1.5 s after), the reactions and the fight's trace lines (cube_stand,
// cube_shield).
// Needs a running server (MC_SERVER, under lockrun); the places are laid in the server's own Nether where the death worlds had
// them.
import { after, before, beforeEach, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { DAMAGE_TYPES } from "../eval/hits";
import { cubeLavaKnobs } from "./cubeFight";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { onFire } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { eventually, sleep } from "./testing/helpers";
import { patchSite, readSite, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.CUBELAVA18C ?? "rimc2").split(",").filter(Boolean);
const REPS = Number(process.env.CUBELAVA18C_REPS ?? 1);
const ARM = (process.env.CUBELAVA18C_ARM ?? "fix").trim().toLowerCase();
const CASE_MS = Number(process.env.CUBELAVA18C_MS ?? 20000);
const TAG = "cubelava18c";

/** The arm's knobs: "line" the round's switches off, "fix" on (the defaults); 17h's forward stand on in both (the line's). */
function applyArm(): void {
  const on = ARM !== "line";
  for (const k of Object.keys(cubeLavaKnobs) as Array<keyof typeof cubeLavaKnobs>) cubeLavaKnobs[k] = on;
}

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const r2 = (n: number): number => Math.round(n * 100) / 100;
let deaths = 0;
const damages: Array<{ t: number; type: string; cause: number }> = [];
/** The shield's blocks (the bot's entity status 29). */
let blocks = 0;

interface Place {
  site: SiteFixture;
  park: Vec3Like;
  /** Cells that tell the place is laid (the stand's floor, the lava beside, a wall). */
  laid: Array<[number, number, number, string]>;
  start: Vec3Like;
  yaw: number;
  cube: Vec3Like;
  /** Where the cube comes from in the "coming" case (in the lava, out of its touch), and the bot's look toward it. */
  coming: Vec3Like;
  comingYaw: number;
  /** The cube's NBT Size (0 small, 1 medium, 3 big). */
  size: number;
  /** A second cube's spot in the "two" cases (in the lava, out of its touch). */
  second: Vec3Like;
  kit: Array<[string, number]>;
}

/** z17c-s3's kit at the death (its last state): the worn shield in the off hand, two carried. */
const KIT_C3: Array<[string, number]> = [
  ["iron_sword[damage=40]", 1], ["iron_pickaxe[damage=60]", 1], ["netherrack", 64], ["netherrack", 46], ["basalt", 64], ["basalt", 27], ["gravel", 16], ["oak_planks", 16],
  ["feather", 10], ["coal", 9], ["gold_nugget", 8], ["acacia_planks", 7], ["cooked_porkchop", 6], ["bowl", 4], ["iron_ingot", 4], ["acacia_door", 3], ["flint", 3],
  ["shield", 1], ["shield", 1], ["acacia_boat", 2], ["crimson_stem", 2], ["blackstone", 1], ["flint_and_steel", 1], ["furnace", 1], ["golden_helmet", 1], ["iron_boots", 1],
  ["iron_chestplate", 1], ["iron_helmet", 1], ["iron_leggings", 1], ["light_gray_wool", 1], ["raw_iron", 1], ["stone_sword", 1], ["water_bucket", 1], ["white_wool", 1]
];
/** z17a-s1's kit at the death: no food at all, 12 pearls. */
const KIT_A1: Array<[string, number]> = [
  ["iron_sword[damage=20]", 1], ["iron_pickaxe[damage=30]", 1], ["netherrack", 22], ["basalt", 17], ["blackstone", 8], ["birch_log", 9], ["coal", 23], ["ender_pearl", 12],
  ["stone_sword", 1], ["oak_boat", 2], ["stick", 3], ["arrow", 4], ["feather", 1], ["crafting_table", 2], ["white_wool", 3], ["oak_door", 3], ["cobblestone", 3],
  ["magma_cream", 1], ["iron_helmet", 1], ["flint_and_steel", 1], ["flint", 5], ["water_bucket", 1], ["shield", 1], ["iron_ingot", 2], ["furnace", 1], ["raw_gold", 5],
  ["warped_stem", 1], ["magma_block", 1]
];

const RIM: Place = {
  site: readSite("17h-z17c-s3-rim"),
  park: { x: 55.5, y: 35, z: -2190.5 },
  laid: [[54, 32, -2191, "basalt"], [54, 31, -2192, "lava"], [53, 31, -2191, "lava"], [55, 33, -2191, "basalt"]],
  start: { x: 54.3, y: 33, z: -2190.5 },
  yaw: 90,
  cube: { x: 55.2, y: 32.2, z: -2189.5 },
  coming: { x: 56.5, y: 31.5, z: -2188.1 },
  comingYaw: -42.5,
  size: 1,
  second: { x: 54.0, y: 31.5, z: -2187.2 },
  kit: KIT_C3
};

const LEDGE: Place = {
  site: readSite("17h-z17a-s1-ledge"),
  park: { x: -2087.5, y: 34, z: 135.5 },
  laid: [[-2088, 33, 138, "netherrack"], [-2087, 31, 138, "lava"], [-2089, 31, 138, "lava"], [-2088, 34, 139, "netherrack"]],
  start: { x: -2087.5, y: 34, z: 138.4 },
  yaw: 90,
  cube: { x: -2089.1, y: 32.2, z: 139.3 },
  coming: { x: -2091.4, y: 31.5, z: 140.6 },
  comingYaw: 60.6,
  size: 3,
  second: { x: -2091.4, y: 31.5, z: 136.6 },
  kit: KIT_A1
};

function boxOf(site: SiteFixture): string {
  const K = site.kept;
  return `x=${K.x0 - 10},y=${K.y0},z=${K.z0 - 10},dx=${K.x1 - K.x0 + 20},dy=${K.y1 - K.y0 + 30},dz=${K.z1 - K.z0 + 20}`;
}

function result(name: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${ARM} ${name} ${rep} ${JSON.stringify(data)}`);
}

before(async () => {
  arena = await openArena("CubeLavaBot18c");
  useArena(arena);
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  const client = (arena.bot as unknown as { _client: { on(e: string, f: (p: Record<string, unknown>) => void): void } })._client;
  client.on("damage_event", (p) => {
    if (p.entityId !== arena.bot.entity?.id) return;
    damages.push({ t: Date.now(), type: DAMAGE_TYPES[p.sourceTypeId as number] ?? String(p.sourceTypeId), cause: Number(p.sourceCauseId ?? 0) - 1 });
  });
  client.on("entity_status", (p) => {
    if (p.entityId === arena.bot.entity?.id && Number(p.entityStatus) === 29) blocks += 1;
  });
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  for (const place of [RIM, LEDGE]) {
    await nether(`kill @e[type=!minecraft:player,${boxOf(place.site)}]`).catch(() => undefined);
    await unloadSite((c) => nether(c), place.site).catch(() => undefined);
  }
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  stopNavigation(arena.bot);
  arena.bot.clearControlStates();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  await arena.reset();
  applyArm();
});

async function kit(items: Array<[string, number]>): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [slot, item] of [["head", "golden_helmet[damage=30]"], ["chest", "iron_chestplate[damage=30]"], ["legs", "iron_leggings[damage=30]"], ["feet", "iron_boots[damage=30]"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  for (const [item, n] of items) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield[damage=60]");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.items().some((i) => i.name === "iron_sword"), "the kit on", 10000);
}

async function toPlace(p: Vec3Like, yaw: number, within = 0.05): Promise<void> {
  const bot = arena.bot;
  await nether(`tp ${bot.username} ${p.x} ${p.y} ${p.z} ${yaw} 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - p.x) < within && Math.abs(bot.entity.position.z - p.z) < within, "at the place", 30000);
}

/** The place as before the death: what a rep (or the death) changed put back from the fixture. */
async function patchThePlace(place: Place): Promise<void> {
  const bot = arena.bot;
  await toPlace(place.park, 0);
  const K = place.site.kept;
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z)) && !!bot.blockAt(new Vec3(x, K.y1, z))), "the place's chunks at the client", 30000);
  await sleep(1000);
  const set = await patchSite((c) => nether(c), place.site, (p) => bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: patched ${set.join("+")} cells`);
  await eventually(() => place.laid.every(([x, y, z, name]) => bot.blockAt(new Vec3(x, y, z))?.name === name), "the place laid", 8000);
}

/** Health and food full. */
async function vitals(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:fire_resistance 2 0 true");
  await eventually(() => !onFire(bot.entity), "the fire out", 15000).catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000);
  await arena.cmd("effect clear {bot}");
}

interface Blow {
  t: string;
  at: Vec3;
  /** Within its cell (x, z from the cell's west and north sides). */
  inCell: string;
  cube: string;
  far: number;
  end: Vec3 | null;
  lava: boolean;
  shield: boolean;
  keys: string;
}

interface Watch {
  t0: number;
  lines: string[];
  minHealth: number;
  died: boolean;
  lavaS: number;
  lavaAt: string | null;
  hurts: Record<string, number>;
  cubeBlows: number;
  blows: Blow[];
  /** The furthest across from where the case began, the shield's blocks, the nearest a cube came (across, middle to middle). */
  moved: number;
  blocked: number;
  nearest: number;
  /** The seconds the shield was up. */
  shieldS: number;
  stop(): void;
}

function watch(cubeIds: Set<number>): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const deaths0 = deaths;
  const damages0 = damages.length;
  const at = (t = Date.now()): string => `${((t - t0) / 1000).toFixed(2)}s`;
  const where = (): string => (bot.entity?.position ? `(${r2(bot.entity.position.x)},${r1(bot.entity.position.y)},${r2(bot.entity.position.z)})` : "?");
  let current: string | null = null;
  const w: Watch = { t0, lines: [], minHealth: bot.health, died: false, lavaS: 0, lavaAt: null, hurts: {}, cubeBlows: 0, blows: [], moved: 0, blocked: 0, nearest: Infinity, shieldS: 0, stop: () => undefined };
  const from = bot.entity.position.clone();
  const blocks0 = blocks;
  const on = <T>(event: string, f: (d: T) => void): (() => void) => {
    bot.on(event as never, f as never);
    return () => bot.removeListener(event as never, f as never);
  };
  let lastHealth = bot.health;
  /** The blows being followed: their ticks left. */
  const following: Array<{ blow: Blow; ticks: number }> = [];
  let seenDamages = damages0;
  const offs = [
    on<{ name: string; why: string }>("reaction_start", (d) => {
      current = d.name;
      w.lines.push(`${at()} start ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 200)}`);
    }),
    on<{ name: string; outcome: string }>("reaction_end", (d) => {
      current = null;
      w.lines.push(`${at()} end ${d.name} ${where()} h${r1(bot.health)}: ${String(d.outcome).slice(0, 300)}`);
    }),
    on<string>("lava_escape", (line) => void w.lines.push(`${at()} lava_escape: ${String(line).slice(0, 160)}`)),
    on<string>("cube_stand", (line) => void w.lines.push(`${at()} cube_stand: ${String(line).slice(0, 200)}`)),
    on<string>("cube_shield", (line) => void w.lines.push(`${at()} cube_shield: ${String(line).slice(0, 240)}`)),
    on<unknown>("health", () => {
      if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
      if (bot.health < lastHealth - 0.01) {
        const d = damages.length > damages0 ? damages[damages.length - 1] : null;
        w.lines.push(`${at()} hurt ${r1(lastHealth)} to ${r1(bot.health)}${d && Date.now() - d.t < 300 ? ` (${d.type})` : ""} at ${where()} held by ${current ?? (arena.body.busy ? "a program" : "nothing")}`);
      }
      lastHealth = bot.health;
    })
  ];
  const onTick = (): void => {
    const e = bot.entity as (typeof bot.entity & { isInLava?: boolean }) | undefined;
    if (e && bot.health > 0) w.moved = Math.max(w.moved, Math.hypot(e.position.x - from.x, e.position.z - from.z));
    if (e) {
      for (const id of cubeIds) {
        const c = bot.entities[id];
        if (c?.position) w.nearest = Math.min(w.nearest, Math.hypot(c.position.x - e.position.x, c.position.z - e.position.z));
      }
    }
    // The shield up: the hand in use with the shield in the off hand and no meal in the main hand.
    if (e && bot.health > 0 && bot.usingHeldItem && bot.inventory.slots[45]?.name === "shield" && !(bot.heldItem && bot.registry.foodsByName[bot.heldItem.name])) w.shieldS += 0.05;
    if (e && bot.health > 0 && e.isInLava) {
      w.lavaS += 0.05;
      w.lavaAt ??= `${at()} ${where()}`;
    }
    // A cube's blow: followed for 30 ticks (1.5 s), the furthest across from where it found the bot.
    while (seenDamages < damages.length) {
      const d = damages[seenDamages++];
      if (!cubeIds.has(d.cause) || !e) continue;
      const cube = bot.entities[d.cause];
      const p = e.position.clone();
      const keys = (["forward", "back", "left", "right", "jump", "sneak"] as const).filter((k) => bot.getControlState(k)).join("+") || "none";
      following.push({
        ticks: 30,
        blow: {
          t: at(d.t),
          at: p,
          inCell: `${r2(p.x - Math.floor(p.x))},${r2(p.z - Math.floor(p.z))}`,
          cube: cube?.position ? `(${r2(cube.position.x)},${r1(cube.position.y)},${r2(cube.position.z)}) size ${(cube.metadata?.[16] as unknown as number | undefined) ?? 1}` : "?",
          far: 0,
          end: null,
          lava: false,
          shield: !!bot.usingHeldItem,
          keys
        }
      });
    }
    for (const f of following) {
      if (f.ticks <= 0 || !e) continue;
      f.ticks -= 1;
      f.blow.far = Math.max(f.blow.far, Math.hypot(e.position.x - f.blow.at.x, e.position.z - f.blow.at.z));
      f.blow.end = e.position.clone();
      if (e.isInLava) f.blow.lava = true;
      if (f.ticks === 0) w.blows.push(f.blow);
    }
  };
  bot.on("physicsTick", onTick);
  w.stop = () => {
    for (const off of offs) off();
    bot.removeListener("physicsTick", onTick);
    for (const f of following) if (f.ticks > 0) w.blows.push(f.blow);
    w.died = deaths > deaths0;
    w.blocked = blocks - blocks0;
    for (const d of damages.slice(damages0)) {
      w.hurts[d.type] = (w.hurts[d.type] ?? 0) + 1;
      if (cubeIds.has(d.cause)) w.cubeBlows += 1;
    }
    w.lavaS = r1(w.lavaS);
    w.shieldS = r1(w.shieldS);
  };
  return w;
}

async function endCase(w: Watch, place: Place, shield = false): Promise<void> {
  if (shield) {
    // The measure ends with the shield still up: the cube killed first, then the shield down.
    w.stop();
    await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
    await nether(`kill @e[type=minecraft:magma_cube,${boxOf(place.site)}]`).catch(() => undefined);
    await sleep(300);
    arena.bot.deactivateItem();
  }
  arena.body.interrupt("the case's end");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  stopNavigation(arena.bot);
  arena.bot.clearControlStates();
  await sleep(1000);
  if (!shield) w.stop();
  await nether(`kill @e[type=!minecraft:player,${boxOf(place.site)}]`).catch(() => undefined);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  if (w.died) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
}

function summary(w: Watch): Record<string, unknown> {
  return {
    died: w.died,
    lava: w.lavaAt !== null,
    lavaAt: w.lavaAt,
    lavaS: w.lavaS,
    minHealth: r1(w.minHealth),
    hurts: w.hurts,
    cubeBlows: w.cubeBlows,
    blocked: w.blocked,
    shieldS: w.shieldS,
    moved: r2(w.moved),
    nearest: r2(w.nearest),
    blows: w.blows.map((b) => `${b.t} at (${r2(b.at.x)},${r1(b.at.y)},${r2(b.at.z)}) in its cell ${b.inCell}, cube ${b.cube}, shield ${b.shield ? "up" : "down"}, keys ${b.keys}: pushed ${r2(b.far)} to ${b.end ? `(${r2(b.end.x)},${r1(b.end.y)},${r2(b.end.z)})` : "?"}${b.lava ? " INTO THE LAVA" : ""}`),
    lines: w.lines,
    end: arena.bot.entity?.position ? `(${r1(arena.bot.entity.position.x)},${r1(arena.bot.entity.position.y)},${r1(arena.bot.entity.position.z)})` : "?"
  };
}

/** The cube summoned where it struck from, tagged; its splits are cubes too (counted by their ids at the client). */
async function summonCube(p: Vec3Like, size: number): Promise<Entity> {
  const bot = arena.bot;
  const before = new Set(Object.values(bot.entities).filter((e) => e.name === "magma_cube").map((e) => e.id));
  await nether(`summon minecraft:magma_cube ${p.x} ${p.y} ${p.z} {Size:${size},PersistenceRequired:1b,Tags:["${TAG}"]}`);
  let found: Entity | undefined;
  await eventually(() => !!(found = Object.values(bot.entities).find((e) => e.name === "magma_cube" && !before.has(e.id) && e.position && e.position.distanceTo(new Vec3(p.x, p.y, p.z)) < 3)), "the cube at the client", 10000);
  return found!;
}

interface CaseOptions {
  /** The cube from place.coming, the bot facing it. */
  coming?: boolean;
  /** The cube from here instead (with `coming`), the bot facing `yaw`. */
  from?: Vec3Like;
  /** A second cube from place.second at the same time (with `coming`). */
  two?: boolean;
  /** The cube's NBT Size instead of the place's. */
  size?: number;
  /** The iron pickaxe in the hand when the cube comes. */
  pickaxe?: boolean;
  /** A second cube summoned at place.cube this long after the first (the reflexes on meanwhile). */
  thenStruckFromMs?: number;
  /** The bot here instead of place.start, facing `yaw`. */
  start?: Vec3Like;
  yaw?: number;
  /** The reflexes off: only the blow (the measurement of its push). */
  still?: boolean;
  /** The shield up toward the cube's spot 0.6 s before it comes (with `still`). */
  shield?: boolean;
  ms?: number;
}

async function cubeCase(name: string, rep: number, place: Place, options: CaseOptions = {}): Promise<void> {
  const bot = arena.bot;
  const coming = !!options.coming;
  const box = boxOf(place.site);
  await kit(place.kit);
  await patchThePlace(place);
  await nether(`kill @e[type=!minecraft:player,${box}]`).catch(() => undefined);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  // Twice at most: right after a death's respawn the first teleport can leave the client off the ground (17h's harness).
  for (let tries = 1; ; tries++) {
    await toPlace(options.start ?? place.start, options.yaw ?? (coming ? place.comingYaw : place.yaw));
    await vitals();
    const grounded = await eventually(() => bot.entity.onGround, "on the ground", 5000).then(() => true, () => false);
    if (grounded) break;
    if (tries >= 2) throw new Error("not on the ground at the place after two teleports");
    await sleep(2000);
  }
  if (options.pickaxe) {
    const pick = bot.inventory.items().find((i) => i.name === "iron_pickaxe");
    if (pick) await bot.equip(pick, "hand");
    await eventually(() => bot.heldItem?.name === "iron_pickaxe", "the pickaxe in the hand", 4000);
    await sleep(1000);
  } else {
    const sword = bot.inventory.items().find((i) => i.name === "iron_sword");
    if (sword && bot.heldItem?.name !== "iron_sword") await bot.equip(sword, "hand");
    await eventually(() => bot.heldItem?.name === "iron_sword", "the sword in the hand", 4000);
    await sleep(1000);
  }
  if (options.shield) {
    const at = coming ? place.coming : place.cube;
    await bot.lookAt(new Vec3(at.x, at.y + 0.5, at.z), true);
    bot.activateItem(true);
    await sleep(600);
  }
  const size = options.size ?? place.size;
  const c = await summonCube(options.from ?? (coming ? place.coming : place.cube), size);
  const cubeIds = new Set<number>([c.id]);
  if (options.two) cubeIds.add((await summonCube(place.second, size)).id);
  const onSpawn = (e: Entity): void => {
    if (e.name === "magma_cube") cubeIds.add(e.id);
  };
  bot.on("entitySpawn", onSpawn);
  const w = watch(cubeIds);
  if (!options.still) arena.body.reflexes.start();
  if (options.thenStruckFromMs !== undefined) {
    await sleep(options.thenStruckFromMs);
    const second = await summonCube(place.cube, size);
    cubeIds.add(second.id);
    w.lines.push(`${((Date.now() - w.t0) / 1000).toFixed(2)}s the second cube where z17c-s3's struck from`);
  }
  const sweeping = setInterval(() => void nether(`kill @e[type=!minecraft:player,type=!minecraft:item,type=!minecraft:magma_cube,${box}]`).catch(() => undefined), 3000);
  try {
    while (Date.now() - w.t0 < (options.ms ?? CASE_MS) && bot.health > 0) await sleep(100);
  } finally {
    clearInterval(sweeping);
    bot.removeListener("entitySpawn", onSpawn);
  }
  await endCase(w, place, !!options.shield);
  result(name, rep, summary(w));
}

/** The arena's box (the overworld), for the cleanup. */
function arenaBox(): string {
  const lo = arena.at(-13, -2, -13);
  return `x=${lo.x},y=${lo.y},z=${lo.z},dx=26,dy=12,dz=26`;
}

/** The drawn shore (see the head): the bot `from` blocks east of the lava's edge, a cube of NBT `size` 3.4 east of it. */
async function shoreCase(name: string, rep: number, from = 1.5, size = 3): Promise<void> {
  const bot = arena.bot;
  const overworld = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
  await kit(KIT_C3);
  const lo = arena.at(-12, -1, -12);
  const hi = arena.at(-2, -1, 12);
  await overworld(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:lava`);
  await eventually(() => bot.blockAt(new Vec3(hi.x, hi.y, arena.origin.z))?.name === "lava" && bot.blockAt(new Vec3(lo.x, lo.y, arena.origin.z))?.name === "lava", "the lava at the client", 8000);
  // The edge is the west side of the cell east of the lava (x -1 from the centre's cell): the bot `from` east of it.
  const x = arena.origin.x - 1 + from;
  const z = arena.origin.z + 0.5;
  await overworld(`tp ${bot.username} ${x} ${arena.origin.y} ${z} 270 0`);
  await eventually(() => Math.abs(bot.entity.position.x - x) < 0.05 && Math.abs(bot.entity.position.z - z) < 0.05 && bot.entity.onGround, "at the place", 10000);
  await vitals();
  const sword = bot.inventory.items().find((i) => i.name === "iron_sword");
  if (sword && bot.heldItem?.name !== "iron_sword") await bot.equip(sword, "hand");
  await eventually(() => bot.heldItem?.name === "iron_sword", "the sword in the hand", 4000);
  await sleep(1000);
  const before = new Set(Object.values(bot.entities).filter((e) => e.name === "magma_cube").map((e) => e.id));
  const at = new Vec3(x + 3.4, arena.origin.y, z);
  await overworld(`summon minecraft:magma_cube ${at.x} ${at.y} ${at.z} {Size:${size},PersistenceRequired:1b,Tags:["${TAG}"]}`);
  let found: Entity | undefined;
  await eventually(() => !!(found = Object.values(bot.entities).find((e) => e.name === "magma_cube" && !before.has(e.id) && e.position && e.position.distanceTo(at) < 3)), "the cube at the client", 10000);
  const cubeIds = new Set<number>([found!.id]);
  const onSpawn = (e: Entity): void => {
    if (e.name === "magma_cube") cubeIds.add(e.id);
  };
  bot.on("entitySpawn", onSpawn);
  const w = watch(cubeIds);
  // The floor left between the bot and the lava's edge (across, from its middle), the least while the case ran.
  let leastFloor = from;
  const onTick = (): void => {
    if (bot.health > 0 && bot.entity?.position) leastFloor = Math.min(leastFloor, bot.entity.position.x - (arena.origin.x - 1));
  };
  bot.on("physicsTick", onTick);
  arena.body.reflexes.start();
  try {
    while (Date.now() - w.t0 < CASE_MS && bot.health > 0) await sleep(100);
  } finally {
    bot.removeListener("entitySpawn", onSpawn);
    bot.removeListener("physicsTick", onTick);
  }
  arena.body.interrupt("the case's end");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  stopNavigation(bot);
  bot.clearControlStates();
  await sleep(1000);
  w.stop();
  for (let i = 0; i < 3; i++) await overworld(`kill @e[type=!minecraft:player,${arenaBox()}]`).catch(() => undefined);
  if (w.died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
  result(name, rep, { ...summary(w), leastFloor: r2(leastFloor) });
}

const cases: Array<{ name: string; what: string; place: Place; options?: CaseOptions }> = [
  { name: "rim", what: "z17c-s3's blow: the medium cube where it struck from, the bot where the goTo stood it", place: RIM },
  { name: "rimc", what: "z17c-s3's nook, a medium cube coming out of the pool from 3.3 south-east", place: RIM, options: { coming: true } },
  { name: "rimc2", what: "z17c-s3's nook, two medium cubes coming out of the pool from 3.3 south-east and south", place: RIM, options: { coming: true, two: true } },
  { name: "rims", what: "z17c-s3's nook in a fight, a medium cube coming from 3.3 off and 0.8 s after it a second one where the run's struck from", place: RIM, options: { coming: true, thenStruckFromMs: 800 } },
  { name: "rimp", what: "z17c-s3's nook, a medium cube coming from 3.3 south-east, the pickaxe in the hand", place: RIM, options: { coming: true, pickaxe: true } },
  { name: "ledge", what: "z17a-s1's blow: the big cube where it struck from beside the bridge", place: LEDGE },
  { name: "ledgec", what: "z17a-s1's bridge, the big cube coming out of the lava sea from 4.5 off", place: LEDGE, options: { coming: true } },
  { name: "ledgem", what: "z17a-s1's bridge, a medium cube coming out of the lava sea from 4.5 off", place: LEDGE, options: { coming: true, size: 1 } },
  { name: "ledgeb", what: "z17a-s1's bridge, a big cube on it 3 north of the bot", place: LEDGE, options: { coming: true, from: { x: -2087.5, y: 34, z: 135.4 }, yaw: 180 } },
  { name: "ledgem2", what: "z17a-s1's bridge, two medium cubes coming out of the lava sea from 4.5 and 4 off", place: LEDGE, options: { coming: true, size: 1, two: true } }
];

for (const c of cases) {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`${c.name} ${ARM} ${rep}: ${c.what}: the fight keeps the bot out of the lava`, { skip: !ONLY.includes(c.name), timeout: 300_000 }, async () => {
      await cubeCase(c.name, rep, c.place, c.options);
    });
  }
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`shore ${ARM} ${rep}: a drawn shore, the lava 1.5 west of the bot, a big cube 3.4 east (inland): the fight keeps the bot out of the lava`, { skip: !ONLY.includes("shore"), timeout: 300_000 }, async () => {
    await shoreCase("shore", rep);
  });
}
