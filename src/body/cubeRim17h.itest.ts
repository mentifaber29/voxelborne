// Round 17h on the server (docs/phases/17h.md): the magma cube fight's stand by the lava, on the real places of two deaths of
// the line f6d87da5, both in full iron with a golden helmet, a shield in the off hand and an iron sword, in the Nether:
//   z17c-s3 (125.4 min, "tried to swim in lava"): the model's goTo (54,33,-2191) stood the bot at (54.3, 33, -2190.5), on a
//     basalt nook over a lava pool (the lava at y 31 west, north and south of its floor, a basalt wall east), 0.3 from the
//     floor's west edge: its box flush with the edge. fight_cubes took a medium cube 2 off (it had come out of the pool, at
//     (55.2, 32.2, -2189.5) when it struck): two blows (20 to 17), the cube killed, "kept out of their touch (0 steps)", and
//     the bot in the lava at (53, 32, -2192) right after; out too slowly (round 17g's part), dead.
//   z17a-s1 (185.5 min, "burned to death"): the model's mc.collect('netherrack') on a 1-wide netherrack bridge over the lava
//     sea (y 33, the lava at 31 both sides); at (-2087.5, 34, 138.4) a big cube at (-2089.1, 32.2, 139.3) struck it (20 to
//     18.1) before any reaction, fight_cubes began after the blow ("it hit the bot") with the bot in the air, and 0.7 s later
//     "stopped: in lava"; escape_lava's pearl out (health 9.4), burned to death with no food (another point).
// The fixtures (read offline from copies of the death worlds' region files): 17h-z17c-s3-rim (server-data-3) and
// 17h-z17a-s1-ledge (server-data), laid where the worlds had them in the server's own Nether (patchSite).
//
// Cases (CUBERIM17H names them, a comma list; CUBERIM17H_REPS the reps of each, default 1; CUBERIM17H_ARM "line" or "fix",
// default fix: the round's knobs, cubeFight.ts cubeStandKnobs):
//   rim    z17c-s3: the bot where the goTo stood it (54.3, 33, -2190.5) facing west, health 20, food 20, the medium cube where
//          it struck from (55.2, 32.2, -2189.5); between programs; 20 s.
//   ledge  z17a-s1: the bot where the blow found it (-2087.5, 34, 138.4) facing the cube (west; CUBERIM17H_FACE=east: away, as
//          its dig may have had it), the big cube where it struck from (-2089.1, 32.2, 139.3); between programs; 20 s.
//   rimc   the rim with the medium cube coming: out of the pool 3.2 south-east (56.5, 31.5, -2188.1, along the way its blow came
//          from), the bot facing it; the fight begins before its first blow (in both deaths the first blow came before it, or 15 ms
//          after: the cube summoned where it struck from strikes at once, so rim and ledge measure the push alone).
//   ledgec the ledge with the big cube coming: out of the lava sea 4.5 west-south-west (-2091.4, 31.5, 140.6), the bot facing it.
// Measured (one MEASURE line a rep): died, whether the bot touched the lava (and the seconds in it), the lowest health, each
// hurt by its kind and the cube's blows, each blow's push (where it found the bot, within its cell, and where the push ended:
// the furthest across in the 1.5 s after), the reactions.
// Needs a running server (MC_SERVER, under lockrun); the places are laid in the server's own Nether where the death worlds had
// them.
import { after, before, beforeEach, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { DAMAGE_TYPES } from "../eval/hits";
import { cubeStandKnobs } from "./cubeFight";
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

const ONLY = (process.env.CUBERIM17H ?? "rim").split(",").filter(Boolean);
const REPS = Number(process.env.CUBERIM17H_REPS ?? 1);
const ARM = (process.env.CUBERIM17H_ARM ?? "fix").trim().toLowerCase();
const FACE = (process.env.CUBERIM17H_FACE ?? "cube").trim().toLowerCase();
const CASE_MS = Number(process.env.CUBERIM17H_MS ?? 20000);
const TAG = "cuberim17h";

/** The arm's knobs: "line" the round's switches off, "fix" on (the defaults). */
function applyArm(): void {
  const on = ARM !== "line";
  for (const k of Object.keys(cubeStandKnobs) as Array<keyof typeof cubeStandKnobs>) cubeStandKnobs[k] = on;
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
  kit: KIT_C3
};

const LEDGE: Place = {
  site: readSite("17h-z17a-s1-ledge"),
  park: { x: -2087.5, y: 34, z: 135.5 },
  laid: [[-2088, 33, 138, "netherrack"], [-2087, 31, 138, "lava"], [-2089, 31, 138, "lava"], [-2088, 34, 139, "netherrack"]],
  start: { x: -2087.5, y: 34, z: 138.4 },
  yaw: FACE === "east" ? 270 : 90,
  cube: { x: -2089.1, y: 32.2, z: 139.3 },
  coming: { x: -2091.4, y: 31.5, z: 140.6 },
  comingYaw: 60.6,
  size: 3,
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
  arena = await openArena("CubeRimBot17h");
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
  const w: Watch = { t0, lines: [], minHealth: bot.health, died: false, lavaS: 0, lavaAt: null, hurts: {}, cubeBlows: 0, blows: [], moved: 0, blocked: 0, nearest: Infinity, stop: () => undefined };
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
  await toPlace(options.start ?? place.start, options.yaw ?? (coming ? place.comingYaw : place.yaw));
  await vitals();
  await eventually(() => bot.entity.onGround, "on the ground", 5000);
  if (options.shield) {
    const at = coming ? place.coming : place.cube;
    await bot.lookAt(new Vec3(at.x, at.y + 0.5, at.z), true);
    bot.activateItem(true);
    await sleep(600);
  }
  const c = await summonCube(coming ? place.coming : place.cube, place.size);
  const cubeIds = new Set<number>([c.id]);
  const onSpawn = (e: Entity): void => {
    if (e.name === "magma_cube") cubeIds.add(e.id);
  };
  bot.on("entitySpawn", onSpawn);
  const w = watch(cubeIds);
  if (!options.still) arena.body.reflexes.start();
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

for (let rep = 1; rep <= REPS; rep++) {
  test(`rim ${ARM} ${rep}: z17c-s3's nook over the lava pool, a medium magma cube out of the pool: the fight keeps the bot out of the lava`, { skip: !ONLY.includes("rim"), timeout: 300_000 }, async () => {
    await cubeCase("rim", rep, RIM);
  });
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`rimc ${ARM} ${rep}: z17c-s3's nook, the medium cube coming out of the pool from 3.2 off: the fight keeps the bot out of the lava`, { skip: !ONLY.includes("rimc"), timeout: 300_000 }, async () => {
    await cubeCase("rimc", rep, RIM, { coming: true });
  });
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`ledgec ${ARM} ${rep}: z17a-s1's bridge, the big cube coming out of the lava sea from 4.5 off: the fight keeps the bot out of the lava`, { skip: !ONLY.includes("ledgec"), timeout: 300_000 }, async () => {
    await cubeCase("ledgec", rep, LEDGE, { coming: true });
  });
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`ledge ${ARM} ${rep}: z17a-s1's bridge over the lava sea, a big magma cube beside it: the fight keeps the bot out of the lava`, { skip: !ONLY.includes("ledge"), timeout: 300_000 }, async () => {
    await cubeCase(`ledge${FACE === "east" ? "-east" : ""}`, rep, LEDGE);
  });
}

// The measurements the round chose by (the reflexes off where named): the run's blow on the stand forward on the block (the fix's
// stand, the reflexes on), and on a raised shield.
for (let rep = 1; rep <= REPS; rep++) {
  test(`rimf ${ARM} ${rep}: z17c-s3's nook, the bot on the fix's stand (54.7, the block's east side) when the cube strikes from where it did`, { skip: !ONLY.includes("rimf"), timeout: 300_000 }, async () => {
    await cubeCase("rimf", rep, RIM, { start: { x: 54.7, y: 33, z: -2190.5 }, yaw: -26.6 });
  });
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`rimshield ${rep}: z17c-s3's nook, the run's stand, the reflexes off, the shield up toward the cube's spot before it strikes`, { skip: !ONLY.includes("rimshield"), timeout: 300_000 }, async () => {
    await cubeCase("rimshield", rep, RIM, { still: true, shield: true, yaw: -42, ms: 6000 });
  });
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`ledgeshield ${rep}: z17a-s1's bridge, the run's stand, the reflexes off, the shield up toward the big cube's spot before it strikes`, { skip: !ONLY.includes("ledgeshield"), timeout: 300_000 }, async () => {
    await cubeCase("ledgeshield", rep, LEDGE, { still: true, shield: true, ms: 6000 });
  });
}
