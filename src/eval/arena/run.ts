// The fortress arena while a run goes (5u): the pressure (a steady stream and waves of blazes,
// wither skeletons, skeletons and magma cubes, summoned by command at the fortress's spots a player
// meets them at, within a band round the bot, under caps), a drill's scene, the meter of every life,
// and at the end what the bot's blocks left. Summons and counts go over the run's own RCON, on the
// server the run holds; where the bot is comes from its own client. Nothing of it is told to the
// agent: the trace has the spawns (arena_spawn), the drill (arena_drill), the lives (arena_life)
// and the blocks left (arena_left).
import type { Bot } from "mineflayer";
import type { Vec3Like } from "../../core/worldState";
import { ARENA_START, DIRECTOR_TICK_MS, DRILLS, LEVELS, NO_PRESSURE, PRESSURE_MOBS, SPOT_PREFERENCE, WAVE_SPREAD, groundOf, type ArenaMob, type ArenaSpec, type Drill, type DrillMob, type Pressure } from "./knobs";
import { countLeftBehind, placeOf, toWorld, type GroundPlace } from "./ground";
import { LifeMeter } from "./meter";
import { fortressSpots, type Spot } from "./spots";
import { summonArmed } from "../../body/testing/spawnHand";

type Send = (command: string) => Promise<string>;
type Trace = (type: string, data?: Record<string, unknown>) => void;

export interface ArenaRunOptions {
  /** The random draw (tests pass a seeded one). */
  random?: () => number;
  /** Overrides the level's pressure (tests). */
  pressure?: Pressure;
  /** false: no meter (tests). */
  meter?: boolean;
}

/** A drill's terrain (its seals), laid by the setup before the bot is put at the drill's place. */
export async function layDrill(cmd: Send, drill: Drill, place: GroundPlace): Promise<void> {
  for (const s of drill.seals) {
    const a = toWorld(s.from, place);
    const b = toWorld(s.to, place);
    await cmd(`execute in minecraft:the_nether run fill ${a.x} ${a.y} ${a.z} ${b.x} ${b.y} ${b.z} ${s.block}`);
  }
}

/** Parses "Test passed, count: 3" (execute if entity) to 3; "Test failed" to 0. */
export function parseCount(out: string): number {
  const m = /count:\s*(\d+)/i.exec(out);
  if (m) return Number(m[1]);
  return /passed/i.test(out) ? 1 : 0;
}

/** A whole number in [a, b] by the draw. */
export function drawBetween(range: [number, number], random: () => number): number {
  const [a, b] = range;
  return a + Math.floor(random() * (b - a + 1));
}

/** One of the keys, by weight. */
export function drawWeighted<K extends string>(weights: Partial<Record<K, number>>, random: () => number): K | null {
  const entries = Object.entries(weights).filter(([, w]) => (w as number) > 0) as Array<[K, number]>;
  const total = entries.reduce((n, [, w]) => n + w, 0);
  if (total <= 0) return null;
  let r = random() * total;
  for (const [k, w] of entries) {
    r -= w;
    if (r < 0) return k;
  }
  return entries[entries.length - 1][0];
}

/** The spots for a kind within the band of `from` (world coordinates), each with its weight. */
export function spotsInBand(spots: Spot[], place: GroundPlace, from: Vec3Like, kind: ArenaMob, band: [number, number], quietRadius = 0): Array<{ spot: Spot; weight: number }> {
  const pref = SPOT_PREFERENCE[kind];
  const out: Array<{ spot: Spot; weight: number }> = [];
  for (const s of spots) {
    const weight = pref[s.kind] ?? 0;
    if (weight <= 0) continue;
    if (quietRadius > 0 && Math.hypot(s.x - ARENA_START.x, s.y - ARENA_START.y, s.z - ARENA_START.z) < quietRadius) continue;
    const d = Math.hypot(s.x + place.dx + 0.5 - from.x, s.y - from.y, s.z + place.dz + 0.5 - from.z);
    if (d >= band[0] && d <= band[1]) out.push({ spot: s, weight });
  }
  return out;
}

/** A spot by weight, and for a group of n the spots within WAVE_SPREAD of it (itself first, then the nearest). */
export function pickGroup(candidates: Array<{ spot: Spot; weight: number }>, all: Spot[], kind: ArenaMob, n: number, random: () => number): Spot[] {
  if (candidates.length === 0 || n <= 0) return [];
  const total = candidates.reduce((s, c) => s + c.weight, 0);
  let r = random() * total;
  let centre = candidates[candidates.length - 1].spot;
  for (const c of candidates) {
    r -= c.weight;
    if (r < 0) {
      centre = c.spot;
      break;
    }
  }
  if (n === 1) return [centre];
  const pref = SPOT_PREFERENCE[kind];
  const near = all
    .filter((s) => (pref[s.kind] ?? 0) > 0 && Math.abs(s.y - centre.y) <= 1 && Math.hypot(s.x - centre.x, s.z - centre.z) <= WAVE_SPREAD)
    .sort((a, b) => Math.hypot(a.x - centre.x, a.z - centre.z) - Math.hypot(b.x - centre.x, b.z - centre.z));
  return near.slice(0, n);
}

export class ArenaRun {
  readonly place: GroundPlace;
  readonly drill: Drill | null;
  readonly pressure: Pressure;
  private readonly random: () => number;
  private readonly spots: Spot[];
  private meter: LifeMeter | null = null;
  private timer: NodeJS.Timeout | null = null;
  private ticking = false;
  private beganAt = 0;
  private nextSteady = Infinity;
  private nextWave = Infinity;
  private stopped = false;
  /** What was summoned, by source and kind. */
  readonly spawned: Record<string, Record<string, number>> = {};
  /** ARENA_WATCHER: a player who watches the run, put in spectator mode beside the bot whenever they join. */
  private readonly watcher: string | null;
  private watcherPlaced = false;

  constructor(
    private readonly bot: Bot,
    private readonly cmd: Send,
    readonly spec: ArenaSpec,
    private readonly trace: Trace,
    private readonly options: ArenaRunOptions = {}
  ) {
    this.place = placeOf(groundOf(spec));
    this.drill = spec.drill ? DRILLS[spec.drill] : null;
    this.pressure = options.pressure ?? (spec.level ? LEVELS[spec.level].pressure : NO_PRESSURE);
    this.random = options.random ?? Math.random;
    this.spots = fortressSpots();
    this.watcher = options.meter === false ? null : (process.env.ARENA_WATCHER?.trim() || null);
  }

  private nether(command: string): Promise<string> {
    return this.cmd(`execute in minecraft:the_nether run ${command}`);
  }

  private say(type: string, data: Record<string, unknown>): void {
    try {
      this.trace(type, data);
    } catch {
      // the trace is closed
    }
  }

  private seconds(): number {
    return Math.round((Date.now() - this.beganAt) / 100) / 10;
  }

  /** Summons one mob at a cell (world coordinates, its centre), tagged by its source; whether it came. */
  async summon(kind: ArenaMob, at: Vec3Like, source: string, size?: number): Promise<boolean> {
    const x = at.x + 0.5;
    const z = at.z + 0.5;
    // Without NBT the game equips it as one it spawns itself (a wither skeleton's stone sword, a
    // skeleton's bow); a magma cube's size is given only when the drill asks for it.
    const nbt = size !== undefined ? ` {Size:${size}}` : "";
    const out = await summonArmed((command) => this.nether(command), `summon minecraft:${kind} ${x} ${at.y} ${z}${nbt}`);
    if (!/Summoned/i.test(out)) {
      this.say("arena_summon_failed", { kind, at: [at.x, at.y, at.z], source, out });
      return false;
    }
    await this.nether(`execute positioned ${x} ${at.y} ${z} run tag @e[type=minecraft:${kind},distance=..1.5,tag=!arena_${source},limit=1,sort=nearest] add arena_${source}`);
    this.spawned[source] ??= {};
    this.spawned[source][kind] = (this.spawned[source][kind] ?? 0) + 1;
    return true;
  }

  /** How many of a kind the server has within the cap's radius of the bot. */
  async near(kind: ArenaMob): Promise<number> {
    const p = this.bot.entity.position;
    return parseCount(await this.nether(`execute positioned ${p.x.toFixed(1)} ${p.y.toFixed(1)} ${p.z.toFixed(1)} if entity @e[type=minecraft:${kind},distance=..${this.pressure.capRadius}]`));
  }

  /** The drill's scene and the pressure's clock (right after the agent started), and the meter. */
  async begin(): Promise<void> {
    this.beganAt = Date.now();
    this.say("arena_begin", { ground: this.place.ground, offset: { dx: this.place.dx, dz: this.place.dz }, level: this.spec.level ?? null, drill: this.drill?.name ?? null, pressure: this.pressure });
    if (this.drill) await this.setScene(this.drill);
    if (this.options.meter !== false) {
      this.meter = new LifeMeter(this.bot, this.trace, this.drill !== null);
      this.meter.start();
    }
    const p = this.pressure;
    if (p.steadyEverySeconds > 0) this.nextSteady = p.firstAfterSeconds;
    if (p.waveEverySeconds > 0) this.nextWave = p.firstAfterSeconds;
    if (Number.isFinite(this.nextSteady) || Number.isFinite(this.nextWave) || this.watcher) this.timer = setInterval(() => void this.tick(), DIRECTOR_TICK_MS);
  }

  /**
   * The watcher (ARENA_WATCHER, the owner's player): once they are on the server, spectator mode and
   * a teleport to 4 above the bot, again after each join. A spectator spawns no mob, wakes no spawner
   * and is no target; the commands go over the run's own RCON, in turn with its others.
   */
  private async placeWatcher(): Promise<void> {
    const w = this.watcher;
    if (!w) return;
    const online = Object.keys(this.bot.players ?? {}).includes(w);
    if (!online) {
      this.watcherPlaced = false;
      return;
    }
    if (this.watcherPlaced || !this.bot.entity) return;
    const p = this.bot.entity.position;
    await this.cmd(`gamemode spectator ${w}`);
    const out = await this.nether(`tp ${w} ${p.x.toFixed(1)} ${(p.y + 4).toFixed(1)} ${p.z.toFixed(1)}`);
    this.watcherPlaced = true;
    this.say("arena_watcher", { name: w, at: [Math.round(p.x), Math.round(p.y + 4), Math.round(p.z)], out });
  }

  /** The drill's beginning: the bot's health and the fire as the drill has them, and its mobs (the seals and the bot's place came with the setup, layDrill). */
  private async setScene(drill: Drill): Promise<void> {
    const name = this.bot.username;
    const at = toWorld(drill.bot, this.place);
    let health = this.bot.health;
    if (drill.health !== undefined && health > drill.health) {
      await this.cmd(`damage ${name} ${(health - drill.health).toFixed(1)} minecraft:magic`);
      await new Promise((r) => setTimeout(r, 300));
      health = this.bot.health;
    }
    if (drill.fire) {
      const feet = this.bot.entity.position.floored();
      await this.nether(`setblock ${feet.x} ${feet.y} ${feet.z} minecraft:fire`);
    }
    const mobs: Array<DrillMob & { came: boolean }> = [];
    for (const m of drill.mobs) mobs.push({ ...m, came: await this.summon(m.kind, toWorld(m.at, this.place), "drill", m.size) });
    const me = this.bot.entity.position;
    this.say("arena_drill", {
      name: drill.name,
      title: drill.title,
      place: [at.x, at.y, at.z],
      bot: [Math.round(me.x * 10) / 10, Math.round(me.y * 10) / 10, Math.round(me.z * 10) / 10],
      health,
      fire: drill.fire ?? false,
      mobs: mobs.map((m) => ({ kind: m.kind, at: [m.at.x + this.place.dx, m.at.y, m.at.z + this.place.dz], ...(m.size !== undefined ? { size: m.size } : {}), came: m.came })),
      seals: drill.seals.map((s) => s.why),
      spawners: drill.spawners,
      expected: drill.expected
    });
  }

  /** The director's beat: a steady mob and a wave when due, each under the caps. */
  async tick(): Promise<void> {
    if (this.ticking || this.stopped) return;
    this.ticking = true;
    try {
      const bot = this.bot;
      await this.placeWatcher();
      if (!bot.entity || bot.health <= 0 || !String(bot.game?.dimension ?? "").includes("nether")) return;
      const t = (Date.now() - this.beganAt) / 1000;
      const p = this.pressure;
      if (t >= this.nextSteady) {
        this.nextSteady += p.steadyEverySeconds;
        const kind = drawWeighted(p.steadyWeights, this.random);
        if (kind) await this.spawnGroup(kind, 1, "steady");
      }
      if (t >= this.nextWave) {
        this.nextWave += p.waveEverySeconds + (this.random() * 2 - 1) * p.waveJitterSeconds;
        const wave: Record<string, unknown> = {};
        for (const kind of PRESSURE_MOBS) {
          const range = p.wave[kind];
          if (!range) continue;
          const n = drawBetween(range, this.random);
          if (n > 0) wave[kind] = await this.spawnGroup(kind, n, "wave");
        }
        this.say("arena_wave", { s: this.seconds(), wave });
      }
    } catch (error) {
      this.say("arena_error", { error: String(error) });
    } finally {
      this.ticking = false;
    }
  }

  /** Up to n of a kind at one place in the band round the bot, as many as the cap leaves room for. */
  async spawnGroup(kind: ArenaMob, n: number, source: "steady" | "wave"): Promise<{ asked: number; spawned: number; near: number; cap: number | null }> {
    const cap = this.pressure.caps[kind];
    const near = await this.near(kind);
    const room = cap === undefined ? n : Math.max(0, Math.min(n, cap - near));
    const me = this.bot.entity.position;
    const from = { x: me.x, y: me.y, z: me.z };
    let spawned = 0;
    let where: Spot[] = [];
    if (room > 0) {
      where = pickGroup(spotsInBand(this.spots, this.place, from, kind, this.pressure.band, this.pressure.quietRadius), this.spots, kind, room, this.random);
      for (const s of where) if (await this.summon(kind, toWorld(s, this.place), source)) spawned++;
    }
    this.say("arena_spawn", {
      s: this.seconds(),
      source,
      kind,
      asked: n,
      spawned,
      near,
      cap: cap ?? null,
      bot: [Math.round(me.x), Math.round(me.y), Math.round(me.z)],
      at: where.map((s) => [s.x + this.place.dx, s.y, s.z + this.place.dz]),
      spot: where[0]?.kind ?? null,
      ...(room > 0 && where.length === 0 ? { why: "no spot in the band" } : room === 0 ? { why: "capped" } : {})
    });
    return { asked: n, spawned, near, cap: cap ?? null };
  }

  /** The run's end: the pressure stops, the life that runs ends, and what the bot's blocks left is counted. */
  async stop(countLeft = true): Promise<void> {
    if (this.stopped) return;
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    // A beat that runs finishes first.
    for (let i = 0; i < 50 && this.ticking; i++) await new Promise((r) => setTimeout(r, 100));
    this.meter?.stop();
    this.meter = null;
    this.say("arena_spawned", { spawned: this.spawned });
    if (!countLeft) return;
    try {
      const left = await countLeftBehind(this.cmd, this.place);
      this.say("arena_left", { cobblestone: left.box, nearSpawners: left.spawners });
    } catch (error) {
      this.say("arena_error", { error: `counting the blocks left: ${String(error)}` });
    }
  }
}
