// Round mode1 (docs/phases/mode1.md): the start of the deep dark's scenarios (ac1, ac2: src/eval/scenarios/deepDark.ts), at a
// real ancient city of the run's world: the nearest one the server's own locate finds from the start's origin, so the
// scenarios run in any world, each run by another city. The bot stands at the city's depth a walk from its middle, in the
// cave the city lies in where one is open there (else in a room of its own size cut into the rock: the walk digs on from it);
// for a fight a warden is out of the ground on a floor with its height free, toward the city's middle.
//
// mode4 (docs/phases/mode4.md): the start can be the surface over that stand (`surface`: a task that comes down on a city
// from above), and every start marks that surface (`top`), for a task that only has to get out.
//
// mode7 (docs/phases/mode7.md): a stand at the city's depth first, at any of the four sides, and only then a floor higher in
// the range. The nearest column with any floor won before, and at two of mode4's five cities of the tests' seed that was a
// cave of its own over the city (C's west side at -22, E's at -21): a body walks from neither below -30 without digging,
// nor to within 20 blocks of a shrieker, and in mode6's runs at E the model found no way down from it twice in three. The
// same sides have a floor at the city's depth (C's at -39, E's at -48); the other three cities' stands are the same as
// before (deepDarkStartMode7.itest.ts, "stands"). C's at -39 was a pocket all the same: 170 cells walked to without
// digging, 24 of them beside a shrieker, and the script's line found no way from it toward the middle. So a floor at
// the depth counts first where its cave is the city's: from it a body walks to CITY_CAVE_CELLS cells beside a shrieker.
//
// What it rests on is 15k's and 16f's server tests (src/body/ancientCity15k.itest.ts scoutCity, deepDark16f.itest.ts): the
// stand looked for from the city's depth up, and a warden summoned with its dig cooldown set, without which a summoned one
// goes back into the ground at once (16f's record, section 2).
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { reachableCells } from "../body/reflexes";
import { noteSpawnPointSet } from "../body/spawnCell";
import type { Vec3Like } from "../core/worldState";
import { WARNING_RECORD } from "./scenarios/deepDark";

export interface DeepDarkStart {
  /** How far from the city's middle (the structure's start, where its centre stands) the bot begins, at the city's depth. */
  from: number;
  /**
   * A warden out of the ground when the agent starts, this far from the bot toward the city's middle: calm (it has no anger
   * at anyone), with the dig cooldown the game gives one that came out by itself.
   */
  warden?: { distance: number };
  /**
   * mode1b: a place beyond the city for a task that only has to get past it: the column this far from the city's middle on
   * the side away from the bot (the mark `beyond`), so that the straight line to it crosses the city.
   */
  beyond?: number;
  /**
   * mode1b: a chest of the city to be emptied: the city's own chest nearest the bot, where the city set it (among its
   * sensors and shriekers), holding only `count` of `item` (the mark `chest`): what the run's success can ask for, where
   * the chest's own loot is the game's chance.
   */
  chest?: { item: string; count: number; chests?: number };
  /**
   * mode4: the bot begins on the surface over its stand, not at the city's depth: a task that comes down on a city from
   * above (a shaft dug for ore). The mark `stand` is then the surface's cell.
   */
  surface?: boolean;
}

/** The column `far` blocks from the city's middle on the side away from `stand`. Pure. */
export function beyondOf(city: { x: number; z: number }, stand: { x: number; z: number }, far: number): { x: number; z: number } {
  const off = Math.max(1, Math.hypot(city.x - stand.x, city.z - stand.z));
  return { x: Math.round(city.x + ((city.x - stand.x) / off) * far), z: Math.round(city.z + ((city.z - stand.z) / off) * far) };
}

/** How far from the stand a chest lies at the least: the way to it leads into the city, past its sensors and shriekers. */
export const CHEST_FAR = 40;
/** Two chests of a run lie this far apart at the least (a double chest's halves are one). */
export const CHEST_APART = 8;

/**
 * Of the chests the client holds, up to `n` at a city's depth, nearest `stand` first, each CHEST_FAR from it or more (the
 * first run's lay 11 blocks from the stand, at the city's edge: no way through the city at all) and CHEST_APART from the
 * ones before it; with fewer that far, filled up with the farthest of the nearer ones. Pure.
 */
export function cityChests(chests: readonly Vec3Like[], stand: Vec3Like, n = 1, far = CHEST_FAR): Vec3Like[] {
  const off = (c: Vec3Like, from: Vec3Like = stand): number => Math.hypot(c.x - from.x, c.y - from.y, c.z - from.z);
  const at = chests.filter((c) => c.y >= STAND_FROM && c.y <= STAND_TO);
  const inside = at.filter((c) => off(c) >= far).sort((a, b) => off(a) - off(b));
  const near = at.filter((c) => off(c) < far).sort((a, b) => off(b) - off(a));
  const picked: Vec3Like[] = [];
  for (const c of [...inside, ...near]) {
    if (picked.length >= n) break;
    if (picked.every((p) => off(c, p) >= CHEST_APART)) picked.push(c);
  }
  return picked;
}

/** A chest this near a spawner is a dungeon's (its room is 7 by 7 inside at the most, the spawner in its middle). */
export const DUNGEON_ROOM = 8;
/** The blocks that spawn mobs in a dungeon or a trial chamber; an ancient city has none. */
const SPAWNERS = ["spawner", "trial_spawner"] as const;

/**
 * mode12 (docs/phases/mode12.md): the chests without those of a dungeon, DUNGEON_ROOM or nearer to a spawner. At the fourth
 * city the nearest chest at a city's depth was a dungeon's in rock 150 blocks from the city's middle: four runs were asked
 * for it as for one of the city's. Pure.
 */
export function withoutDungeons(chests: readonly Vec3Like[], spawners: readonly Vec3Like[]): Vec3Like[] {
  return chests.filter((c) => !spawners.some((s) => Math.hypot(c.x - s.x, c.y - s.y, c.z - s.z) <= DUNGEON_ROOM));
}

/** `count` items over `chests` chests: one more in the first ones when it does not divide. Pure. */
export function lootSplit(count: number, chests: number): number[] {
  if (chests <= 0) return [];
  const each = Math.floor(count / chests);
  return Array.from({ length: chests }, (_, i) => each + (i < count % chests ? 1 : 0)).filter((k) => k > 0);
}

/** The chest set anew where it stands, facing as it did, with the scenario's items alone in its middle slot. Pure. */
export function chestSet(at: Vec3Like, facing: string, item: string, count: number): string {
  return `execute in minecraft:overworld run setblock ${at.x} ${at.y} ${at.z} minecraft:chest[facing=${facing}]{Items:[{Slot:13b,id:"minecraft:${item}",count:${count}}]} replace`;
}

/** The depth the stand is looked for from: a city's floors lie between about -52 and -22. */
export const CITY_DEPTH = -45;
const STAND_FROM = -54;
const STAND_TO = -20;
/**
 * mode7: the top of the city's depth, where a stand is looked for first. The stands the start found at mode4's five cities
 * lay at -53 to -42 where the city's cave reached them; a floor higher than this one was a cave of its own over the city.
 */
export const CITY_FLOOR_TOP = -36;
/**
 * mode7: a stand in the city's own cave walks, without digging, to this many cells within 4 blocks of a sculk shrieker at
 * the city's depth (the shriekers the client holds where the start looks). At the five cities' stands it was 262 to 857
 * counted so, and from a place nearer the city 522 to 1386; the pockets and the caves over the city 0 to 24.
 */
export const CITY_CAVE_CELLS = 100;
const CAVE_NODES = 80_000;
const CAVE_RADIUS = 140;

/** The cells a body walks to from `stand` without digging (drops of 3 at most) within 4 of one of the shriekers. Pure. */
export function cityCaveCells(read: Reader, stand: Vec3Like, shriekers: readonly Vec3Like[]): number {
  if (shriekers.length === 0) return 0;
  const cells = reachableCells((x, y, z) => read({ x, y, z }), stand, CAVE_NODES, CAVE_RADIUS, { dry: true });
  let near = 0;
  for (const c of cells) if (shriekers.some((s) => Math.abs(c.x - s.x) <= 4 && Math.abs(c.y - s.y) <= 4 && Math.abs(c.z - s.z) <= 4 && Math.hypot(c.x - s.x, c.y - s.y, c.z - s.z) <= 4)) near++;
  return near;
}

/** mode7's knob: `MODE7=off` is the line, the nearest floor anywhere in the range at the first side that has one. */
export const startKnobs = { depthFirst: (process.env.MODE7 ?? "on") !== "off" };
/** The rings round the wanted column a stand is looked for in. */
const STAND_RINGS = 24;
/** A warden is 2.9 high: its floor needs three cells free. */
const WARDEN_HEIGHT = 3;
/** The dig cooldown of a warden the scenario brings: ten minutes without a disturbance before it goes back into the ground (a disturbance sets the game's own minute again). */
const DIG_COOLDOWN_TICKS = 12_000;

type Block = { name: string; boundingBox: string } | null;
type Reader = (cell: Vec3Like) => Block;

/** The lowest floor in a column with `height` free cells over a full block, no liquid at it: where a body of that height stands. Pure. */
export function floorIn(read: Reader, x: number, z: number, height: number, y0 = STAND_FROM, y1 = STAND_TO): Vec3Like | null {
  for (let y = y0; y <= y1; y++) {
    const ground = read({ x, y: y - 1, z });
    if (!ground || ground.boundingBox !== "block" || /lava|water/.test(ground.name)) continue;
    let free = true;
    for (let dy = 0; dy < height && free; dy++) {
      const cell = read({ x, y: y + dy, z });
      free = !!cell && cell.boundingBox === "empty" && !/lava|water/.test(cell.name);
    }
    if (free) return { x, y, z };
  }
  return null;
}

/** The floor nearest a column, ring by ring out to `rings`, its height from `y0` to `y1`. Pure. */
export function floorNear(read: Reader, x: number, z: number, height: number, rings = STAND_RINGS, y0 = STAND_FROM, y1 = STAND_TO): Vec3Like | null {
  for (let d = 0; d <= rings; d++) {
    for (const [dx, dz] of d === 0 ? [[0, 0]] : [[0, d], [0, -d], [-d, 0], [d, 0], [d, d], [-d, -d], [d, -d], [-d, d]]) {
      const at = floorIn(read, x + dx, z + dz, height, y0, y1);
      if (at) return at;
    }
  }
  return null;
}

/** The server's answer to a locate, with or without a height: "[x, ~, z]" or "[x, y, z]". */
export function parseCity(out: string): { x: number; z: number } | null {
  const m = /\[(-?\d+), (?:~|-?\d+), (-?\d+)\]/.exec(out);
  return m ? { x: Number(m[1]), z: Number(m[2]) } : null;
}

/** The column `from` blocks from the middle in a direction (0 west, 1 east, 2 north, 3 south). */
export function sideOf(city: { x: number; z: number }, from: number, side: number): { x: number; z: number } {
  const [dx, dz] = [[-1, 0], [1, 0], [0, -1], [0, 1]][side % 4];
  return { x: city.x + dx * from, z: city.z + dz * from };
}

/** The scenario's warden, as the harness finds it again among the ones the shriekers call. */
export const WARDEN_TAG = "mode1_warden";
/** How often the harness reads its health. */
export const WARDEN_WATCH_MS = 5000;

/** The summon of the scenario's warden (16f's, without anger at anyone). */
export function wardenSummon(at: Vec3Like): string {
  return `execute in minecraft:overworld run summon minecraft:warden ${at.x + 0.5} ${at.y} ${at.z + 0.5} {PersistenceRequired:1b,Tags:["${WARDEN_TAG}"],Brain:{memories:{"minecraft:dig_cooldown":{value:{},ttl:${DIG_COOLDOWN_TICKS}L}}}}`;
}

/** The number in the server's answer to a `data get` of one value ("... has the following entity data: 500.0f"); null when no entity answered. */
export function parseEntityNumber(out: string): number | null {
  const m = /entity data: (-?\d+(?:\.\d+)?)[a-zA-Z]?\s*$/.exec(out.trim());
  return m ? Number(m[1]) : null;
}

/** A place out of a `data get entity ... Pos` answer ("... entity data: [-13676.5d, -51.0d, -2560.5d]"), null when no entity answered. Pure. */
export function parseEntityPos(out: string): Vec3Like | null {
  const m = /entity data: \[(-?\d+(?:\.\d+)?)d?, (-?\d+(?:\.\d+)?)d?, (-?\d+(?:\.\d+)?)d?\]\s*$/.exec(out.trim());
  return m ? { x: Number(m[1]), y: Number(m[2]), z: Number(m[3]) } : null;
}

/**
 * Where the bot stands from the warden, as the warden's sonic boom asks: blocks across the ground and blocks up (the bot
 * above it: positive), each to one decimal. Pure.
 */
export function fromWarden(warden: Vec3Like, bot: Vec3Like): { across: number; up: number } {
  const round = (n: number): number => Math.round(n * 10) / 10;
  return { across: round(Math.hypot(bot.x - warden.x, bot.z - warden.z)), up: round(bot.y - warden.y) };
}

const wardenWatchers = new WeakMap<object, () => void>();
const warningWatchers = new WeakMap<object, () => void>();

/** How often the harness reads the bot's warning level (no second warning counts within 10 s, so none is missed). */
export const WARNING_WATCH_MS = 2000;

/** The steps from one reading of the warning level to the next: each level gone up is a warning; a fall (the ten minutes' decay) is none. Pure. */
export function warningsBetween(before: number | null, now: number | null): number[] {
  if (before === null || now === null || now <= before) return [];
  return Array.from({ length: now - before }, (_, i) => before + i + 1);
}

/**
 * The bot's warnings as the server counts them (its player data's warning level, 0 to 4; the fourth calls a warden), in the
 * trace: a `shrieker_warning` record for each one from now on, with the level it made. This is the measure of a walk in an
 * ancient city (how often the bot was heard where it counts), the same for every agent and whatever the body noticed; ac2's
 * success reads it. The harness's own look, over its connection; the agent is told nothing.
 */
export function watchWarnings(bot: Bot, ask: (command: string) => Promise<string>, trace: (type: string, data?: Record<string, unknown>) => void, from: number | null, everyMs = WARNING_WATCH_MS): () => void {
  warningWatchers.get(bot)?.();
  let last = from;
  let busy = false;
  const startedAt = Date.now();
  const look = (): void => {
    if (busy) return;
    busy = true;
    void ask(`data get entity ${bot.username} warden_spawn_tracker.warning_level`)
      .then((out) => {
        const level = parseEntityNumber(out);
        if (level === null) return;
        const p = bot.entity?.position;
        for (const made of warningsBetween(last, level)) trace(WARNING_RECORD, { level: made, seconds: Math.round((Date.now() - startedAt) / 100) / 10, ...(p ? { at: { x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) } } : {}) });
        last = level;
      })
      .catch(() => undefined)
      .finally(() => {
        busy = false;
      });
  };
  const timer = setInterval(look, everyMs);
  timer.unref?.();
  const stop = (): void => {
    clearInterval(timer);
    bot.removeListener("end", stop);
    if (warningWatchers.get(bot) === stop) warningWatchers.delete(bot);
  };
  bot.once("end", stop);
  warningWatchers.set(bot, stop);
  return stop;
}

/**
 * The scenario's warden in the trace, whenever its health changed or it walked two blocks (`warden_health`: its health,
 * its cell, and where the bot stands from it across the ground and up; or `gone` when no such warden answers: dead, back in
 * the ground, or out of the loaded chunks): what a test round reads a fight's progress off, where the success condition
 * says only killed or not. The first run's warden lost its 500 health to 72 arrows without one blow or boom at the bot, and
 * only its place tells why. The harness's own look, over its connection; the agent is told nothing.
 */
export function watchWarden(bot: Bot, at: Vec3Like, ask: (command: string) => Promise<string>, trace: (type: string, data?: Record<string, unknown>) => void, everyMs = WARDEN_WATCH_MS): () => void {
  wardenWatchers.get(bot)?.();
  let last: number | null | undefined;
  let lastAt: Vec3Like | null = null;
  let busy = false;
  const startedAt = Date.now();
  const warden = `execute in minecraft:overworld positioned ${at.x} ${at.y} ${at.z} run data get entity @e[type=minecraft:warden,tag=${WARDEN_TAG},limit=1,sort=nearest]`;
  const look = (): void => {
    if (busy) return;
    busy = true;
    void (async () => {
      const health = parseEntityNumber(await ask(`${warden} Health`));
      const place = health === null ? null : parseEntityPos(await ask(`${warden} Pos`));
      const walked = place !== null && (lastAt === null || Math.hypot(place.x - lastAt.x, place.y - lastAt.y, place.z - lastAt.z) >= 2);
      if (health === last && !walked) return;
      last = health;
      if (place) lastAt = place;
      const p = bot.entity?.position;
      trace("warden_health", {
        ...(health === null ? { gone: true } : { health }),
        seconds: Math.round((Date.now() - startedAt) / 100) / 10,
        ...(place ? { at: { x: Math.floor(place.x), y: Math.floor(place.y), z: Math.floor(place.z) } } : {}),
        ...(place && p ? { bot: { x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) }, ...fromWarden(place, p) } : {})
      });
    })()
      .catch(() => undefined)
      .finally(() => {
        busy = false;
      });
  };
  const timer = setInterval(look, everyMs);
  timer.unref?.();
  const stop = (): void => {
    clearInterval(timer);
    bot.removeListener("end", stop);
    if (wardenWatchers.get(bot) === stop) wardenWatchers.delete(bot);
  };
  bot.once("end", stop);
  wardenWatchers.set(bot, stop);
  look();
  return stop;
}

export interface DeepDarkHelp {
  /** Resolves on the next teleport the client is sent, false when none comes. */
  moved: (ms: number) => Promise<boolean>;
  /** The chunks round the bot at the client. */
  loaded: () => Promise<void>;
  sleep: (ms: number) => Promise<void>;
  /** A command sent with no record in the trace (the warden's health, read every few seconds). */
  ask: (command: string) => Promise<string>;
}

/**
 * Puts the bot at its stand by the nearest ancient city and, when asked, a warden beside it. Returns the places for the
 * scenario's goal: the city's middle, the stand, the warden's.
 */
export async function startInDeepDark(
  bot: Bot,
  cmd: (command: string) => Promise<string>,
  spec: DeepDarkStart,
  origin: { x: number; z: number },
  trace: (type: string, data?: Record<string, unknown>) => void,
  help: DeepDarkHelp
): Promise<Record<string, Vec3Like>> {
  const name = bot.username;
  wardenWatchers.get(bot)?.();
  warningWatchers.get(bot)?.();
  const out = await cmd(`execute in minecraft:overworld positioned ${origin.x} ${CITY_DEPTH} ${origin.z} run locate structure minecraft:ancient_city`);
  const city = parseCity(out);
  if (!city) throw new Error(`could not locate an ancient city near ${origin.x},${origin.z}: ${out}`);
  // The look for a stand puts the bot into rock and beside whatever is there: nothing hurts it while it looks.
  await cmd(`effect give ${name} minecraft:resistance 120 4 true`);
  const read: Reader = (cell) => bot.blockAt(new Vec3(cell.x, cell.y, cell.z)) as Block;
  let stand: Vec3Like | null = null;
  let cut = false;
  // mode7: the first side with a floor at the city's depth in the city's own cave; else the first side's floor at the
  // depth; else the first side's floor anywhere in the range (the line's).
  let higher: Vec3Like | null = null;
  let pocket: Vec3Like | null = null;
  let cave: number | null = null;
  const shriekerId = bot.registry.blocksByName.sculk_shrieker?.id;
  const tried: Array<{ x: number; z: number }> = [];
  for (let side = 0; side < 4 && !stand; side++) {
    const at = sideOf(city, spec.from, side);
    tried.push(at);
    const moved = help.moved(20_000);
    await cmd(`execute in minecraft:overworld run tp ${name} ${at.x + 0.5} ${CITY_DEPTH} ${at.z + 0.5}`);
    if (!(await moved)) throw new Error(`the deep dark start: no teleport arrived at ${at.x},${CITY_DEPTH},${at.z}`);
    await help.loaded();
    await help.sleep(2000);
    const any = floorNear(read, at.x, at.z, 2);
    if (!startKnobs.depthFirst) {
      stand = any;
      continue;
    }
    higher ??= any;
    const deepAt = any && any.y <= CITY_FLOOR_TOP ? any : floorNear(read, at.x, at.z, 2, STAND_RINGS, STAND_FROM, CITY_FLOOR_TOP);
    if (!deepAt) continue;
    const shriekers = shriekerId === undefined ? [] : bot.findBlocks({ matching: shriekerId, maxDistance: CAVE_RADIUS, count: 400 }).filter((p) => p.y <= CITY_FLOOR_TOP).map((p) => ({ x: p.x, y: p.y, z: p.z }));
    const near = cityCaveCells(read, deepAt, shriekers);
    if (near >= CITY_CAVE_CELLS) {
      stand = deepAt;
      cave = near;
    } else pocket ??= deepAt;
  }
  const deep = startKnobs.depthFirst && (!!stand || !!pocket);
  stand ??= pocket ?? higher;
  if (!stand) {
    // No open floor near any side: a room of the bot's size in the rock at the first one (the walk digs on from there).
    const at = tried[0];
    await cmd(`execute in minecraft:overworld run fill ${at.x} ${CITY_DEPTH} ${at.z} ${at.x} ${CITY_DEPTH + 1} ${at.z} minecraft:air`);
    stand = { x: at.x, y: CITY_DEPTH, z: at.z };
    cut = true;
  }
  const arrived = help.moved(20_000);
  await cmd(`execute in minecraft:overworld run tp ${name} ${stand.x + 0.5} ${stand.y} ${stand.z + 0.5}`);
  await arrived;
  await help.loaded();
  // A respawn at the surface over the stand, as a player's is, never in the cave (the owner's word for the stronghold's start, 6e).
  const top = noteSpawnPointSet(bot, await cmd(`execute in minecraft:overworld positioned ${stand.x} 0 ${stand.z} positioned over motion_blocking_no_leaves run spawnpoint ${name} ~ ~ ~`), "the surface over the deep dark's start")?.cell ?? null;
  const below = stand;
  if (spec.surface) {
    // mode4: up to the surface over the stand found at the city's depth, where a player who digs for ore begins.
    if (!top) throw new Error(`the deep dark start: the surface over ${stand.x},${stand.z} is not known (no spawn point set there)`);
    const up = help.moved(20_000);
    await cmd(`execute in minecraft:overworld run tp ${name} ${top.x + 0.5} ${top.y} ${top.z + 0.5}`);
    if (!(await up)) throw new Error(`the deep dark start: no teleport arrived at the surface ${top.x},${top.y},${top.z}`);
    await help.loaded();
    stand = { x: top.x, y: top.y, z: top.z };
  }
  // The warnings a player has had are the server's to keep and no command sets them: what this run starts with, for its reader.
  const warned = parseEntityNumber(await cmd(`data get entity ${name} warden_spawn_tracker.warning_level`));
  const marks: Record<string, Vec3Like> = { city: { x: city.x, y: CITY_DEPTH, z: city.z }, stand, ...(top ? { top: { x: top.x, y: top.y, z: top.z } } : {}) };
  let warden: Vec3Like | null = null;
  if (spec.warden) {
    const far = Math.max(1, Math.hypot(city.x - stand.x, city.z - stand.z));
    const want = { x: Math.round(stand.x + ((city.x - stand.x) / far) * spec.warden.distance), z: Math.round(stand.z + ((city.z - stand.z) / far) * spec.warden.distance) };
    warden = floorNear(read, want.x, want.z, WARDEN_HEIGHT, 16);
    if (!warden) throw new Error(`the deep dark start: no floor with ${WARDEN_HEIGHT} free cells within 16 of ${want.x},${want.z} for the warden (the stand ${stand.x},${stand.y},${stand.z})`);
    const said = await cmd(wardenSummon(warden));
    if (!/Summoned/i.test(said)) throw new Error(`the deep dark start: the warden was not summoned at ${warden.x},${warden.y},${warden.z}: ${said}`);
    marks.warden = warden;
    watchWarden(bot, warden, help.ask, trace);
  }
  if (spec.beyond) marks.beyond = { ...beyondOf(city, stand, spec.beyond), y: CITY_DEPTH };
  let chests: Vec3Like[] = [];
  let chestsSeen = 0;
  let chestsOfDungeons = 0;
  if (spec.chest) {
    const held = (names: readonly string[]): Vec3Like[] => {
      const matching = names.map((n) => bot.registry.blocksByName[n]?.id).filter((id): id is number => typeof id === "number");
      return matching.length === 0 ? [] : bot.findBlocks({ matching, maxDistance: 160, count: 256 }).map((p) => ({ x: p.x, y: p.y, z: p.z }));
    };
    const found = held(["chest"]);
    chestsSeen = found.length;
    const ofCity = withoutDungeons(found, held(SPAWNERS));
    chestsOfDungeons = found.length - ofCity.length;
    chests = cityChests(ofCity, stand, spec.chest.chests ?? 1);
    if (chests.length === 0) throw new Error(`the deep dark start: no chest at the city's depth among the ${found.length} the client holds round the stand ${stand.x},${stand.y},${stand.z} (${chestsOfDungeons} beside a spawner)`);
    const counts = lootSplit(spec.chest.count, chests.length);
    chests = chests.slice(0, counts.length);
    for (const [i, chest] of chests.entries()) {
      const facing = String((bot.blockAt(new Vec3(chest.x, chest.y, chest.z))?.getProperties() as { facing?: unknown } | undefined)?.facing ?? "north");
      const said = await cmd(chestSet(chest, facing, spec.chest.item, counts[i]!));
      if (!/Changed the block/i.test(said)) throw new Error(`the deep dark start: the chest at ${chest.x},${chest.y},${chest.z} was not set: ${said}`);
      marks[i === 0 ? "chest" : `chest${i + 1}`] = chest;
    }
  }
  await cmd(`effect clear ${name} minecraft:resistance`);
  watchWarnings(bot, help.ask, trace, warned);
  trace("deep_dark_start", { city, stand, cut, ...(startKnobs.depthFirst ? { deep, cave } : {}), from: Math.round(Math.hypot(city.x - stand.x, city.z - stand.z)), tried, warningLevel: warned, ...(top ? { top } : {}), ...(spec.surface ? { below, on: bot.blockAt(new Vec3(stand.x, stand.y - 1, stand.z))?.name ?? null } : {}), ...(warden ? { warden, wardenFrom: Math.round(Math.hypot(warden.x - stand.x, warden.z - stand.z)) } : {}), ...(marks.beyond ? { beyond: marks.beyond } : {}), ...(chests.length > 0 ? { chests, chestsFrom: chests.map((c) => Math.round(Math.hypot(c.x - stand.x, c.z - stand.z))), chestsSeen, ...(chestsOfDungeons > 0 ? { chestsOfDungeons } : {}) } : {}) });
  return marks;
}
