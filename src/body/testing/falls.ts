// The fall lab: sites in the sky, in the deep, in the End and the Nether, and a drop that counts
// what a fall cost. Shared by the server tests (fall.itest.ts) and the counted series (fall.series.ts).
import type { Vec3Like } from "../../core/worldState";
import type { FallReport } from "../fallBreak";
import { inventoryCount } from "../items";
import type { Arena } from "./arena";
import { eventually, sleep } from "./helpers";

let arena: Arena;
/** Binds the lab to the arena of the test file. */
export function useArena(a: Arena): void {
  arena = a;
}

export type Dim = "overworld" | "the_end" | "the_nether";

/** A fall site: a stone pad (its top at `top`) under open sky, walled with barriers low down. */
export interface Site {
  dim: Dim;
  x: number;
  z: number;
  top: number;
  /** The highest a fall may start. */
  ceiling: number;
}

export const SKY: Site = { dim: "overworld", x: 8240, z: 8200, top: 200, ceiling: 319 };
export const DEEP: Site = { dim: "overworld", x: 8280, z: 8200, top: 70, ceiling: 319 };
export const END: Site = { dim: "the_end", x: 600, z: 0, top: 60, ceiling: 160 };
// Cleared no higher than its walls: lava beside the column above them would flow in.
export const NETHER: Site = { dim: "the_nether", x: 1000, z: 1000, top: 40, ceiling: 70 };
/** The pad is 2·PAD+1 wide. */
export const PAD = 5;

export const inDim = (dim: Dim, command: string): Promise<string> => arena.cmd(`execute in minecraft:${dim} run ${command}`);

export async function fillIn(dim: Dim, lo: Vec3Like, hi: Vec3Like, block: string): Promise<void> {
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await inDim(dim, `fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} ${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error(`fill in ${dim} answered "${reply}"`);
}

const built = new Set<Site>();

/** The site's pad and walls, built once; the landing area cleared for each fall. */
export async function prepareSite(site: Site): Promise<void> {
  const { x, z, top, dim } = site;
  if (!built.has(site)) {
    await inDim(dim, `forceload add ${x - PAD - 1} ${z - PAD - 1} ${x + PAD + 1} ${z + PAD + 1}`);
    // Open sky above the pad, a floor under it, barrier walls up 30 so a sideways fall stays on it
    // (walls only: no lid).
    const wallTop = Math.min(top + 30, site.ceiling);
    const lo = { x: x - PAD - 1, z: z - PAD - 1 };
    const hi = { x: x + PAD + 1, z: z + PAD + 1 };
    await fillIn(dim, { x: lo.x, y: top - 2, z: lo.z }, { x: hi.x, y: top - 2, z: hi.z }, "minecraft:barrier");
    await fillIn(dim, { x: lo.x, y: top - 2, z: lo.z }, { x: lo.x, y: wallTop, z: hi.z }, "minecraft:barrier");
    await fillIn(dim, { x: hi.x, y: top - 2, z: lo.z }, { x: hi.x, y: wallTop, z: hi.z }, "minecraft:barrier");
    await fillIn(dim, { x: lo.x, y: top - 2, z: lo.z }, { x: hi.x, y: wallTop, z: lo.z }, "minecraft:barrier");
    await fillIn(dim, { x: lo.x, y: top - 2, z: hi.z }, { x: hi.x, y: wallTop, z: hi.z }, "minecraft:barrier");
    for (let y = top; y <= site.ceiling; y += 60) {
      await fillIn(dim, { x: x - PAD, y, z: z - PAD }, { x: x + PAD, y: Math.min(y + 59, site.ceiling), z: z + PAD }, "minecraft:air");
    }
    built.add(site);
  }
  await fillIn(dim, { x: x - PAD, y: top - 1, z: z - PAD }, { x: x + PAD, y: top - 1, z: z + PAD }, "minecraft:stone");
  await fillIn(dim, { x: x - PAD, y: top, z: z - PAD }, { x: x + PAD, y: Math.min(top + 30, site.ceiling), z: z + PAD }, "minecraft:air");
}

/** The site built again from its walls and floor up (after a test took some of them away). */
export async function rebuildSite(site: Site): Promise<void> {
  built.delete(site);
  await prepareSite(site);
}

export type BucketAt = "hand" | "hotbar" | "inventory" | "offhand" | "none";

export async function kit(bucket: BucketAt, extra: string[] = []): Promise<void> {
  await arena.cmd("clear {bot}");
  await eventually(() => arena.bot.inventory.items().length === 0, "empty inventory");
  arena.bot.setQuickBarSlot(0);
  const slots: Record<Exclude<BucketAt, "none">, string> = { hand: "hotbar.0", hotbar: "hotbar.4", inventory: "inventory.10", offhand: "weapon.offhand" };
  if (bucket !== "hand") await arena.cmd("item replace entity {bot} hotbar.0 with minecraft:stone_sword");
  if (bucket !== "none") await arena.cmd(`item replace entity {bot} ${slots[bucket]} with minecraft:water_bucket`);
  for (const [i, item] of extra.entries()) await arena.cmd(`item replace entity {bot} hotbar.${i + 1} with minecraft:${item}`);
  await eventually(() => bucket === "none" || inventoryCount(arena.bot, "water_bucket") === 1 || arena.bot.inventory.slots[45]?.name === "water_bucket", "the water bucket");
}

export interface Fall {
  height: number;
  healthBefore: number;
  /** The least health from the start of the fall to 1.5 s after the landing. */
  lowest: number;
  died: boolean;
  caught: boolean;
  report: FallReport | null;
  bucketAfter: string;
  note?: string;
}

/** Waits until the bot has landed and stood still, or died; then until the reflexes have let go. */
export async function landing(timeoutMs = 25000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let still = 0;
  while (Date.now() < deadline) {
    if (arena.bot.health <= 0) return;
    const e = arena.bot.entity as typeof arena.bot.entity & { isInWater?: boolean };
    const resting = (e.onGround || e.isInWater) && Math.abs(e.velocity.y) < 0.1;
    still = resting ? still + 1 : 0;
    if (still >= 6) break;
    await sleep(50);
  }
  await arena.body.reflexes.settled();
}

export interface DropOptions {
  site?: Site;
  height: number;
  bucket?: BucketAt;
  reflex?: boolean;
  /** Where above the landing column the fall starts, from the pad's middle. */
  dx?: number;
  dz?: number;
  /** The landing structure, built on the pad (its top surface y returned), before the fall. */
  landing?: (site: Site) => Promise<number>;
  /** Items in hotbar slots 1.. */
  extra?: string[];
  /** Health to start with (damage dealt first). */
  health?: number;
  /** How the fall starts: a teleport into the air, or a walk or sprint-jump off a ledge. */
  start?: (site: Site, surface: number, height: number) => Promise<void>;
  /** Runs while it falls (a stall, a cloud). */
  during?: (site: Site, surface: number) => Promise<void>;
  /** Runs just before it falls (a bow drawn). */
  setup?: () => Promise<void>;
}

export async function ensureIn(site: Site): Promise<void> {
  const dim = String(arena.bot.game?.dimension ?? "").replace(/^minecraft:/, "");
  if (dim === site.dim && Math.hypot(arena.bot.entity.position.x - site.x, arena.bot.entity.position.z - site.z) < 30) return;
  await inDim(site.dim, `tp {bot} ${site.x + 0.5} ${site.top} ${site.z + 0.5}`);
  await eventually(() => String(arena.bot.game?.dimension ?? "").replace(/^minecraft:/, "") === site.dim && Math.hypot(arena.bot.entity.position.x - site.x, arena.bot.entity.position.z - site.z) < 3, `the bot in ${site.dim}`, 30000);
  await sleep(1500);
}

export async function drop(options: DropOptions): Promise<Fall> {
  const site = options.site ?? SKY;
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
  // The site first (its chunks forceloaded), then the bot onto it: in the End or the Nether it
  // would otherwise arrive over the void or in the rock.
  await prepareSite(site);
  await ensureIn(site);
  // Stand on the pad meanwhile, so the kit and the health come in on the ground.
  await inDim(site.dim, `tp {bot} ${site.x + 0.5} ${site.top} ${site.z + 0.5}`);
  await eventually(() => arena.bot.entity.onGround && Math.abs(arena.bot.entity.position.y - site.top) < 0.1, "on the pad", 15000);
  // Day, and no mob at the site: under open sky a night brings zombies and spiders onto the pad,
  // whose hits a fall would be charged with (a zombie's 2.5 a hit in the first series).
  await arena.cmd("time set day");
  await inDim(site.dim, `kill @e[type=!minecraft:player,x=${site.x - PAD - 2},y=${site.top - 3},z=${site.z - PAD - 2},dx=${2 * PAD + 4},dy=${site.ceiling - site.top + 4},dz=${2 * PAD + 4}]`);
  const surface = options.landing ? await options.landing(site) : site.top;
  await kit(options.bucket ?? "hand", options.extra);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  // Food full too: an empty food bar starves the bot a point at a time, which a fall would be charged with.
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => arena.bot.health >= 20 && arena.bot.food >= 20, "full health and food");
  if (options.health !== undefined && options.health < 20) {
    await arena.cmd(`damage {bot} ${20 - options.health} minecraft:generic`);
    await eventually(() => Math.abs(arena.bot.health - (options.health as number)) < 0.6, `health ${options.health}`);
  }
  if (options.reflex === false) arena.body.reflexes.stop();
  else arena.body.reflexes.start();
  await options.setup?.();
  const reportsBefore = arena.body.reflexes.fall.reportsTotal;
  const healthBefore = arena.bot.health;
  let lowest = healthBefore;
  const onHealth = (): void => {
    lowest = Math.min(lowest, arena.bot.health);
  };
  arena.bot.on("health", onHealth);
  let died = false;
  const onDeath = (): void => {
    died = true;
  };
  arena.bot.once("death", onDeath);
  try {
    if (options.start) await options.start(site, surface, options.height);
    else await inDim(site.dim, `tp {bot} ${site.x + 0.5 + (options.dx ?? 0)} ${surface + options.height} ${site.z + 0.5 + (options.dz ?? 0)}`);
    // Until it has left the ground, then until it lands.
    await eventually(() => !arena.bot.entity.onGround || arena.bot.entity.position.y > surface + options.height - 1.5, "the fall started", 10000);
    const during = options.during?.(site, surface);
    await landing();
    await during;
    await sleep(1500);
  } finally {
    arena.bot.removeListener("health", onHealth);
    arena.bot.removeListener("death", onDeath);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
  const report = arena.body.reflexes.fall.reportsTotal > reportsBefore ? arena.body.reflexes.fall.reports[arena.body.reflexes.fall.reports.length - 1] : null;
  const bucketAfter = inventoryCount(arena.bot, "water_bucket") > 0 || arena.bot.inventory.slots[45]?.name === "water_bucket" ? "water_bucket" : inventoryCount(arena.bot, "bucket") > 0 || arena.bot.inventory.slots[45]?.name === "bucket" ? "bucket" : "none";
  if (died || arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000).catch(() => undefined);
  // With the reflex's own account, what the fall cost (a wind charge's hit before it is not the fall's).
  const caught = !died && (report ? report.healthAfter >= report.healthBefore - 0.01 : lowest >= healthBefore - 0.01);
  return { height: options.height, healthBefore, lowest: died ? 0 : lowest, died, caught, report, bucketAfter };
}

export interface Series {
  label: string;
  falls: Fall[];
}

export function summary(series: Series): { label: string; n: number; caught: number; died: number; lost: number[]; refilled: number; timing: Array<[number | null, number | null, number | null, number | null]>; notes: string[] } {
  const caught = series.falls.filter((f) => f.caught).length;
  return {
    label: series.label,
    n: series.falls.length,
    caught,
    died: series.falls.filter((f) => f.died).length,
    lost: series.falls.filter((f) => !f.caught).map((f) => Math.round((f.healthBefore - f.lowest) * 10) / 10),
    refilled: series.falls.filter((f) => f.report?.refilled).length,
    timing: series.falls.flatMap((f) => (f.report ? [[f.report.inReachTick, f.report.usedTick, f.report.waterSeenMs, f.report.landedMs] as [number | null, number | null, number | null, number | null]] : [])),
    notes: [...new Set(series.falls.flatMap((f) => (f.report && !f.caught ? [f.report.detail] : f.note ? [f.note] : [])))].slice(0, 6)
  };
}

export async function series(label: string, n: number, options: DropOptions | ((i: number) => DropOptions)): Promise<Series> {
  const falls: Fall[] = [];
  for (let i = 0; i < n; i++) falls.push(await drop(typeof options === "function" ? options(i) : options));
  const s = { label, falls };
  console.log(`FALLSERIES ${JSON.stringify(summary(s))}`);
  return s;
}

// ---- Landing structures and starts.

export const pillar = (height: number) => async (site: Site): Promise<number> => {
  await fillIn(site.dim, { x: site.x, y: site.top, z: site.z }, { x: site.x, y: site.top + height - 1, z: site.z }, "minecraft:stone");
  return site.top + height;
};
/** The block on the pad (3 by 3, or 1 by 1 with `single`), and a stone beside the cell above its middle with `wall`. */
export const onPad = (block: string, surfaceOffset = 1, opts: { single?: boolean; wall?: boolean } = {}) => async (site: Site): Promise<number> => {
  const r = opts.single ? 0 : 1;
  await fillIn(site.dim, { x: site.x - r, y: site.top, z: site.z - r }, { x: site.x + r, y: site.top, z: site.z + r }, block);
  if (opts.wall) await fillIn(site.dim, { x: site.x + 1, y: site.top + 1, z: site.z }, { x: site.x + 1, y: site.top + 1, z: site.z }, "minecraft:stone");
  return site.top + surfaceOffset;
};
export const ledge = (kind: "walk" | "sprintjump") => async (site: Site, surface: number, height: number): Promise<void> => {
  // A one-block ledge at the pad's west side, the bot on it facing east.
  const y = surface + height - 1;
  await fillIn(site.dim, { x: site.x - 3, y, z: site.z }, { x: site.x - 3, y, z: site.z }, "minecraft:stone");
  await inDim(site.dim, `tp {bot} ${site.x - 2.5} ${y + 1} ${site.z + 0.5} -90 0`);
  await eventually(() => arena.bot.entity.onGround && Math.abs(arena.bot.entity.position.y - (y + 1)) < 0.1, "on the ledge", 10000);
  await arena.bot.look(-Math.PI / 2, 0, true);
  arena.bot.setControlState("forward", true);
  if (kind === "sprintjump") {
    arena.bot.setControlState("sprint", true);
    arena.bot.setControlState("jump", true);
  }
  await eventually(() => !arena.bot.entity.onGround && arena.bot.entity.position.x > site.x - 2, "off the ledge", 5000).finally(() => arena.bot.clearControlStates());
  await fillIn(site.dim, { x: site.x - 3, y, z: site.z }, { x: site.x - 3, y, z: site.z }, "minecraft:air");
};
export const thrown = async (site: Site, surface: number, height: number): Promise<void> => {
  // Up in the air above the pad's west part, a wind charge bursting at its side pushes it east.
  const y = surface + height;
  await inDim(site.dim, `tp {bot} ${site.x - 2.5} ${y} ${site.z + 0.5}`);
  await sleep(150);
  await inDim(site.dim, `summon minecraft:wind_charge ${site.x - 3.4} ${y + 0.9} ${site.z + 0.5} {Motion:[0.5d,0.0d,0.0d]}`);
};
/** Blocks the bot's own process for `ms` once it is `above` blocks over the surface. */
export const stall = (ms: number, above = 6) => async (site: Site, surface: number): Promise<void> => {
  await eventually(() => arena.bot.entity.position.y < surface + above, "low enough", 20000).catch(() => undefined);
  const end = performance.now() + ms;
  while (performance.now() < end) {
    // the bot's event loop is held here
  }
};


export const allCaught = (s: Series): boolean => s.falls.every((f) => f.caught);

/** Frees the sites' chunks again. */
export async function releaseSites(): Promise<void> {
  for (const site of built) await inDim(site.dim, `forceload remove ${site.x - PAD - 1} ${site.z - PAD - 1} ${site.x + PAD + 1} ${site.z + PAD + 1}`).catch(() => undefined);
}

/** Waits for a landing (for a fall the test starts itself). */
export const eventuallyLanded = (timeoutMs?: number): Promise<void> => landing(timeoutMs);

// ---- Planned drops from towers (4j).

export interface TowerRun {
  label: string;
  dropped: boolean;
  caught: boolean;
  lost: number;
  seconds: number;
  bucketAfter: string;
  report: FallReport | null;
  landed: Vec3Like;
  error?: string;
}

export interface TowerCase {
  site?: Site;
  height: number;
  /** The tower's and the pad's block. */
  tower?: string;
  pad?: string;
  bucket?: boolean;
  /** Built after the tower and pad: what lies around the tower's foot. */
  around?: (site: Site) => Promise<void>;
  /** Right before the goTo, after the site's mobs are killed: entities to put there (clouds). */
  beforeGo?: (site: Site) => Promise<void>;
  /** The goal, from the tower's column: east this far, on the pad (default 4; the walls stand at PAD + 1). */
  goalDx?: number;
  /** And north (negative) or south of it this far. */
  goalDz?: number;
  /** The goal with the pad's height (the ground there), not the column alone. */
  goalY?: boolean;
  timeoutMs?: number;
}

/** A tower at the site's middle, the bot on its top, a goTo to the pad east of it; what the way down cost. */
export async function towerGoTo(label: string, c: TowerCase, goTo: (target: { x: number; y?: number; z: number }, timeoutMs: number) => Promise<unknown>): Promise<TowerRun> {
  const site = c.site ?? SKY;
  await prepareSite(site);
  await ensureIn(site);
  await fillIn(site.dim, { x: site.x - PAD, y: site.top - 1, z: site.z - PAD }, { x: site.x + PAD, y: site.top - 1, z: site.z + PAD }, c.pad ?? "minecraft:end_stone");
  const top = site.top + c.height;
  await fillIn(site.dim, { x: site.x, y: site.top, z: site.z }, { x: site.x, y: top - 1, z: site.z }, c.tower ?? "minecraft:end_stone");
  if (c.around) await c.around(site);
  await arena.cmd("time set day");
  await inDim(site.dim, `kill @e[type=!minecraft:player,x=${site.x - PAD - 2},y=${site.top - 3},z=${site.z - PAD - 2},dx=${2 * PAD + 4},dy=${Math.min(site.ceiling - site.top, c.height + 10) + 4},dz=${2 * PAD + 4}]`);
  await inDim(site.dim, `tp {bot} ${site.x + 0.5} ${top} ${site.z + 0.5}`);
  await eventually(() => arena.bot.entity.onGround && Math.abs(arena.bot.entity.position.y - top) < 0.1, "on the tower", 15000);
  await kit(c.bucket === false ? "none" : "hotbar", ["diamond_pickaxe", "cobblestone"]);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => arena.bot.health >= 20 && arena.bot.food >= 20, "full health and food");
  if (c.beforeGo) await c.beforeGo(site);
  arena.body.reflexes.start();
  const before = arena.body.reflexes.fall.reportsTotal;
  let lowest = arena.bot.health;
  const onHealth = (): void => {
    lowest = Math.min(lowest, arena.bot.health);
  };
  arena.bot.on("health", onHealth);
  const t0 = Date.now();
  let error: string | undefined;
  try {
    await goTo({ x: site.x + (c.goalDx ?? 4) + 0.5, ...(c.goalY ? { y: site.top } : {}), z: site.z + (c.goalDz ?? 0) + 0.5 }, c.timeoutMs ?? 90000);
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  } finally {
    arena.bot.removeListener("health", onHealth);
  }
  const seconds = (Date.now() - t0) / 1000;
  await arena.body.reflexes.settled();
  arena.body.reflexes.stop();
  const report = arena.body.reflexes.fall.reportsTotal > before ? arena.body.reflexes.fall.reports[arena.body.reflexes.fall.reports.length - 1] : null;
  const p = arena.bot.entity.position;
  const bucketAfter = inventoryCount(arena.bot, "water_bucket") > 0 ? "water_bucket" : inventoryCount(arena.bot, "bucket") > 0 ? "bucket" : "none";
  const run: TowerRun = {
    label,
    dropped: !!report?.planned,
    caught: !!report && report.healthAfter >= report.healthBefore - 0.01 && report.placed,
    lost: Math.round((20 - lowest) * 10) / 10,
    seconds: Math.round(seconds * 10) / 10,
    bucketAfter,
    report,
    landed: { x: Math.round((p.x - site.x) * 10) / 10, y: Math.round((p.y - site.top) * 10) / 10, z: Math.round((p.z - site.z) * 10) / 10 },
    ...(error ? { error } : {})
  };
  return run;
}
