// The cleanup after a fight (5l, the user's rule): once it is safe again, a climb's pillar comes
// down (dug from the top, each a drop of one block, the pickaxe for it), then the blocks a reaction
// placed nearby (a break-off's walls, cover, a flight's bridge) are dug back nearest first and
// picked up. Never the block the bot stands on but its own pillar's, never one that holds back lava
// (placed.ts, cleanupPlan); the program's own builds stay.
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { mine } from "./blocks";
import type { ActionContext } from "./context";
import { shotComing } from "./shield";
import { nearbyEntities } from "./observe";
import { stepDownOrWhy } from "./pillar";
import { cellsUnderBox, cleanupPlan, forgetPlaced, ownToDigBack, ownToTidy, pillarUnder, placedAt, placedBlocks, siteTidy, tidyBuildSite } from "./placed";
import { onFire } from "./threats";
import { goWithinReach, walkVetoOf, withWalkVeto } from "./nav";
import { blockSight, eyesOf } from "./vanilla";
import { withParched } from "./parched";
import { coverKeptFor } from "./farBlaze";
import { projectilePerceived, shotSightKnobs, vanillaShots } from "./shotSight";

/**
 * Safe, the user's rule after a cleanup among six blazes (5l, run E or F, on the rule before this):
 * all of these, for the cleanup and the gathering alike, looked at again every 100 ms while they
 * work (`whileSafe`): none of the DANGEROUS within SAFE_CLEAR_OF, seen or not, nor any of them with
 * a line of sight at all (within SAFE_SIGHT); no projectile in flight toward the bot; no hurt in the
 * last SAFE_QUIET_MS; health SAFE_HEALTH or more; not burning. And no other hostile within 10.
 */
// 17c (parched.ts): the parched too (parchedKnobs.shooter).
export const DANGEROUS = withParched(["blaze", "ghast", "skeleton", "wither_skeleton", "stray", "bogged"]);
export const SAFE_CLEAR_OF = 24;
/** As far as any of them shoots: a ghast's 64. */
export const SAFE_SIGHT = 64;
export const SAFE_QUIET_MS = 10_000;
export const SAFE_HEALTH = 16;
/** No other hostile this near. */
export const SAFE_CLEAR_OF_OTHERS = 10;
/** Projectiles that are in flight while they exist (an arrow may lie in the ground: it counts only coming at the bot). */
const FLYING = new Set(["fireball", "small_fireball", "dragon_fireball", "wither_skull", "shulker_bullet"]);
const FLYING_WITHIN = 32;
/** A dig of the pillar under the feet takes at most this long (cobblestone by hand: 7.5 s). */
const PILLAR_DIG_MS = 8000;
/** At most this many blocks dug back in one go. */
const TIDY_MAX = 12;

/** What the safety rule looks at, from the bot (`safetyOf`) or a test. */
export interface Safety {
  health: number;
  burning: boolean;
  msSinceHurt: number;
  /** Hostiles about: name, distance, whether it sees the bot. */
  hostiles: Array<{ name: string; distance: number; seesBot: boolean }>;
  /** A projectile in flight toward the bot (or a fireball flying near), named. */
  projectile: string | null;
}

/** Why it is not safe (the first condition that fails), or null when every one holds. */
export function unsafeReason(s: Safety): string | null {
  const danger = s.hostiles.filter((h) => DANGEROUS.has(h.name)).sort((a, b) => a.distance - b.distance);
  const near = danger.find((h) => h.distance <= SAFE_CLEAR_OF);
  if (near) return `${near.name} ${Math.round(near.distance)} blocks away`;
  const seeing = danger.find((h) => h.seesBot && h.distance <= SAFE_SIGHT);
  if (seeing) return `${seeing.name} in sight ${Math.round(seeing.distance)} blocks away`;
  if (s.projectile) return `a ${s.projectile} coming`;
  if (s.msSinceHurt < SAFE_QUIET_MS) return `hurt ${Math.round(s.msSinceHurt / 1000)} s ago`;
  if (s.health < SAFE_HEALTH) return `health ${Math.round(s.health)}/20`;
  if (s.burning) return "burning";
  const other = s.hostiles.find((h) => !DANGEROUS.has(h.name) && h.distance <= SAFE_CLEAR_OF_OTHERS);
  if (other) return `${other.name} ${Math.round(other.distance)} blocks away`;
  return null;
}

const lastHurt = new WeakMap<Bot, number>();

/** Notes each hurt of the bot (its health going down) for the safety rule. Install once. */
export function watchSafety(bot: Bot): void {
  let health = bot.health;
  bot.on("health", () => {
    if (bot.health < health - 0.01) lastHurt.set(bot, Date.now());
    health = bot.health;
  });
  bot.on("entityHurt", (entity) => {
    if (entity === bot.entity) lastHurt.set(bot, Date.now());
  });
}

const EYES = 1.62;

/** The safety rule's view of the bot now; `except`: mobs left out (6k: the enderman the watcher fights). */
export function safetyOf(bot: Bot, except?: ReadonlySet<number>): Safety {
  const eyes = bot.entity.position.offset(0, EYES, 0);
  const hostiles = nearbyEntities(bot, { kind: "hostile", maxDistance: SAFE_SIGHT }).filter((e) => !except?.has(e.id)).map((e) => {
    let seesBot = false;
    // 8i: a witch's sight too, for the gathering's rule (gearDanger.ts); the cleanup's own rule reads DANGEROUS only.
    if (DANGEROUS.has(e.name) || e.name === "witch") {
      const entity = bot.entities[e.id];
      if (entity?.position) {
        const from = entity.position.offset(0, (entity.height ?? 1.8) * 0.85, 0);
        const d = from.distanceTo(eyes);
        seesBot = d < 0.5 || !bot.world.raycast(from, eyes.minus(from).normalize(), d);
      }
    }
    return { name: e.name, distance: e.distance, seesBot };
  });
  let projectile = shotComing(bot)?.name ?? null;
  if (!projectile) {
    for (const e of Object.values(bot.entities)) {
      // 20c4 (shotSight.ts shotSightKnobs.waits): in the vanilla profile one flying only once seen.
      if (e.name && FLYING.has(e.name) && e.position && e.position.distanceTo(bot.entity.position) <= FLYING_WITHIN && (!(shotSightKnobs.waits && vanillaShots(bot)) || projectilePerceived(bot, e))) {
        projectile = e.name;
        break;
      }
    }
  }
  const hurt = lastHurt.get(bot);
  return { health: bot.health, burning: onFire(bot.entity), msSinceHurt: hurt === undefined ? Infinity : Date.now() - hurt, hostiles, projectile };
}

/** Why it is not safe to tidy up (or gather) now; null when it is. */
export function notSafeToTidy(bot: Bot): string | null {
  if (!bot.entity) return "not in the world";
  return unsafeReason(safetyOf(bot));
}

/**
 * Runs `work` with a context that is aborted the moment it stops being safe (looked at every
 * 100 ms): a dig or a walk stops at once. `stopped` says why when that cut it. `unsafe`: the rule
 * (6k: the enderman watcher's, which leaves out its own target and the hurt it takes).
 */
export async function whileSafe<T>(ctx: ActionContext, work: (ctx: ActionContext) => Promise<T>, unsafe: (bot: Bot) => string | null = notSafeToTidy): Promise<{ value?: T; stopped?: string }> {
  const controller = new AbortController();
  const outer = (): void => controller.abort(ctx.signal.reason);
  if (ctx.signal.aborted) controller.abort(ctx.signal.reason);
  ctx.signal.addEventListener("abort", outer);
  let stopped: string | undefined;
  const timer = setInterval(() => {
    const why = unsafe(ctx.bot);
    if (why && !stopped) {
      stopped = why;
      controller.abort(`no longer safe: ${why}`);
    }
  }, 100);
  try {
    // 9q: a judge of the walks bound to the context (nav.ts withWalkVeto: the cave guard) kept for the work's own context.
    const inner: ActionContext = { ...ctx, signal: controller.signal };
    const veto = walkVetoOf(ctx);
    return { value: await work(veto ? withWalkVeto(inner, veto) : inner) };
  } catch (error) {
    if (stopped && !ctx.signal.aborted) return { stopped };
    throw error;
  } finally {
    clearInterval(timer);
    ctx.signal.removeEventListener("abort", outer);
  }
}

function dimensionOf(bot: Bot): string {
  return String(bot.game?.dimension ?? "").replace(/^minecraft:/, "");
}

function feetOf(bot: Bot): Vec3 {
  const p = bot.entity.position;
  return new Vec3(Math.floor(p.x), Math.floor(p.y + 0.2), Math.floor(p.z));
}

/** The body's own to take down at a cell: a reaction's block, and on a building site a program's helper block (w16, placed.ts). */
const byReaction = (bot: Bot) => (c: Vec3): boolean => {
  const e = placedAt(bot, c);
  return !!e && ownToTidy(bot, e);
};

/** The reaction-placed pillar under the feet (placed.ts, pillarUnder). */
export function ownPillarUnder(bot: Bot): Vec3[] {
  return pillarUnder((c) => bot.blockAt(c), byReaction(bot), feetOf(bot));
}

/** Blocks a dig back failed at, per bot, not tried again for SKIP_MS. */
const SKIP_MS = 5 * 60_000;
const skipped = new WeakMap<Bot, Map<string, number>>();

function skipOf(bot: Bot): Set<string> {
  let map = skipped.get(bot);
  if (!map) skipped.set(bot, (map = new Map()));
  const now = Date.now();
  for (const [k, at] of map) if (now - at > SKIP_MS) map.delete(k);
  return new Set(map.keys());
}

function skipNow(bot: Bot, k: string): void {
  let map = skipped.get(bot);
  if (!map) skipped.set(bot, (map = new Map()));
  map.set(k, Date.now());
}

/**
 * How far off the bot's own blocks are walked back to once it is safe (5n, the owner's note on the
 * cobblestone heaps: within CLEANUP_WITHIN of the feet alone, one clean_up ran in 5l's six runs H to
 * M and 33 to 166 of its cobblestone stood round each fortress at the end; the strict "safe" never
 * holds by a spawner that spawns, so the walls are taken once the bot is away from it).
 */
export const CLEANUP_FAR = 24;
/**
 * A spawner spawns only while a player is within 16 of it: blocks within this of one (16, and a
 * player's reach to dig from) are left while the bot is not within 16 of it already, so that the
 * cleanup does not wake it. With the bot by it (a lull, every blaze dead) they are taken as any.
 */
export const SPAWNER_RANGE = 16;
const SPAWNER_DIG_MARGIN = 4.5;
const SPAWNERS_KEPT_MS = 10_000;

/** Whether digging back the block at `cell` leaves every spawner as it is: none within its range of the cell that the bot is not within range of already. */
export function wakesNoSpawner(cell: Vec3, feet: Vec3, spawners: readonly Vec3[]): boolean {
  const c = cell.offset(0.5, 0.5, 0.5);
  const f = feet.offset(0.5, 0.5, 0.5);
  return spawners.every((s) => {
    const at = s.offset(0.5, 0.5, 0.5);
    return at.distanceTo(f) <= SPAWNER_RANGE || at.distanceTo(c) > SPAWNER_RANGE + SPAWNER_DIG_MARGIN;
  });
}

const spawnerCache = new WeakMap<Bot, { at: number; dimension: string; cells: Vec3[] }>();

/** The spawners within CLEANUP_FAR plus their range of the bot, looked up at most every 10 s. */
function spawnersNear(bot: Bot): Vec3[] {
  const dimension = dimensionOf(bot);
  const cached = spawnerCache.get(bot);
  if (cached && cached.dimension === dimension && Date.now() - cached.at < SPAWNERS_KEPT_MS) return cached.cells;
  const id = bot.registry.blocksByName.spawner?.id;
  const cells = id === undefined ? [] : bot.findBlocks({ matching: id, maxDistance: CLEANUP_FAR + SPAWNER_RANGE + SPAWNER_DIG_MARGIN, count: 8 });
  spawnerCache.set(bot, { at: Date.now(), dimension, cells });
  return cells;
}

/** The cleanup's plan (Nether only): the reaction's blocks within CLEANUP_FAR, nearest first, none that would wake a spawner. */
function planOf(bot: Bot, skip: ReadonlySet<string>): Vec3[] {
  const dimension = dimensionOf(bot);
  // w16: on a building site in every dimension; else in the Nether only, as before.
  if (dimension !== "the_nether" && !siteTidy(bot)) return [];
  const feet = feetOf(bot);
  const plan = cleanupPlan(placedBlocks(bot), (c) => bot.blockAt(c), feet, cellsUnderBox(bot.entity.position), dimension, { skip, within: CLEANUP_FAR, own: (e) => ownToDigBack(bot, e), topFirst: siteTidy(bot) });
  if (plan.length === 0) return plan;
  const spawners = spawnersNear(bot);
  return plan.filter((c) => wakesNoSpawner(c, feet, spawners));
}

/** Where a tidy-up is wanted (the pillar under the bot, or reaction blocks near): the reason, or null. */
export function tidyWanted(bot: Bot): string | null {
  const skip = skipOf(bot);
  const dimension = dimensionOf(bot);
  if (dimension === "the_end" || !bot.entity) return null;
  if (!placedBlocks(bot).some((e) => ownToDigBack(bot, e) && e.dimension === dimension)) return null;
  if (notSafeToTidy(bot)) return null;
  // 20c2 (docs/phases/20c2.md, farBlaze.ts walkOnKnobs.keepCover): the cover against a blaze that shot at the bot is not dug
  // back while it lives within its range (behind the cover it does not see the bot: the rule above reads it as safe).
  if (coverKeptFor(bot)) return null;
  const pillar = ownPillarUnder(bot);
  const plan = planOf(bot, skip);
  if (pillar.length === 0 && plan.length === 0) return null;
  const nearest = plan[0] ? Math.round(plan[0].offset(0.5, 0.5, 0.5).distanceTo(feetOf(bot).offset(0.5, 0.5, 0.5))) : 0;
  const whose = siteTidy(bot) ? "of its helper blocks (a tower, a bridge, a step: a building site is left clean)" : "of its blocks from the fight";
  return pillar.length > 0 ? `on its own pillar ${pillar.length} up, nothing about any more` : `${plan.length} ${whose} within ${CLEANUP_FAR} blocks (the nearest ${nearest} off), nothing about any more`;
}

/**
 * Waits up to `ms` for it to be safe, then tidies up: for a reaction that built (a climb, a
 * break-off), at its end. Says why it did not when it stayed unsafe.
 */
export async function tidyWhenSafe(ctx: ActionContext, ms: number): Promise<string> {
  const { bot } = ctx;
  const until = Date.now() + ms;
  let why = notSafeToTidy(bot);
  while (why && Date.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    if (ctx.signal.aborted) return `left its blocks: ${why}`;
    why = notSafeToTidy(bot);
  }
  if (why) return `left its blocks for later: ${why}`;
  return tidyUp(ctx);
}

/** Down the reaction's pillar under the feet: each block dug from the top, a drop of one. */
export async function comeDown(ctx: ActionContext): Promise<{ dug: number; why: string | null }> {
  const { bot } = ctx;
  let dug = 0;
  for (const cell of ownPillarUnder(bot)) {
    const unsafe = notSafeToTidy(bot);
    if (unsafe) return { dug, why: unsafe };
    const step = await whileSafe(ctx, (safe) => stepDownOrWhy(safe, PILLAR_DIG_MS));
    if (step.stopped) return { dug, why: `stopped: ${step.stopped}` };
    const why = step.value ?? null;
    if (why) return { dug, why };
    forgetPlaced(bot, cell);
    dug += 1;
  }
  return { dug, why: null };
}

/**
 * The cleanup: the pillar first, then the reaction's blocks within reach nearest first, each
 * picked up; stops when it is no longer safe. A block that could not be dug is left for SKIP_MS.
 */
export async function tidyUp(ctx: ActionContext): Promise<string> {
  const { bot } = ctx;
  const skip = skipOf(bot);
  const parts: string[] = [];
  const down = await comeDown(ctx);
  if (down.dug > 0 || down.why) parts.push(`came down ${down.dug} block${down.dug === 1 ? "" : "s"} of its pillar${down.why ? ` (then ${down.why})` : ""}`);
  if (down.why) return parts.join("; ");
  if (dimensionOf(bot) !== "the_nether" && !siteTidy(bot)) return parts.join("; ") || "nothing to tidy";
  let dug = 0;
  const failed: string[] = [];
  for (let n = 0; n < TIDY_MAX; n++) {
    const unsafe = notSafeToTidy(bot);
    if (unsafe) {
      parts.push(`stopped: ${unsafe}`);
      break;
    }
    const [next] = planOf(bot, skip);
    if (!next) break;
    try {
      // In sight first, and only its own blocks in the way: mine() digs whatever is between the eyes
      // and the block, and a fortress block there stays (the cage's surroundings as they were).
      // The walk and the dig stop the moment it is no longer safe (whileSafe).
      const done = await whileSafe(ctx, async (safe) => {
        await goWithinReach(safe, next, `back to its block at (${next.x}, ${next.y}, ${next.z})`);
        const seen = blockSight(bot.world, eyesOf(bot), next);
        if ("why" in seen && (!seen.blocker || !byReaction(bot)(seen.blocker.position))) throw new Error(`not in sight: ${seen.why}`);
        await mine(safe, next, { pickUp: true });
      });
      if (done.stopped) {
        parts.push(`stopped: ${done.stopped}`);
        break;
      }
      forgetPlaced(bot, next);
      dug += 1;
    } catch (error) {
      if (ctx.signal.aborted) throw error;
      skip.add(`${next.x},${next.y},${next.z}`);
      skipNow(bot, `${next.x},${next.y},${next.z}`);
      failed.push(`(${next.x}, ${next.y}, ${next.z}): ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (dug > 0 || failed.length > 0) parts.push(`dug back ${dug} of the blocks it placed ${siteTidy(bot) ? "to stand on and walk over" : "in the fight"}${failed.length ? `; left ${failed.length}: ${failed.slice(0, 2).join("; ")}` : ""}`);
  return parts.join("; ") || "nothing to tidy";
}

/**
 * ct35: the bot's helper blocks taken down now, by whoever has the bot: a build job at its end
 * (ended, stopped or failed alike), a sub-agent about to leave the game. Until this round only the
 * clean-up between programs took them (reflexes.ts), which a builder that takes package after
 * package seldom reaches and one that leaves never does; the castle town of 2026-12-01 was left
 * with helper blocks in a road's line and on a neighbour's plot. As on a building site: every
 * helper block of the bot within CLEANUP_FAR, whatever the task's switch says, in rounds of
 * TIDY_MAX until none is left or `rounds` are done. Returns what it did, "" when there was nothing.
 */
export async function takeHelpersDown(ctx: ActionContext, rounds = 4): Promise<string> {
  const { bot } = ctx;
  if (!bot.entity) return "";
  const was = siteTidy(bot);
  tidyBuildSite(bot, true);
  const done: string[] = [];
  try {
    for (let round = 0; round < rounds && !ctx.signal.aborted; round++) {
      if (!tidyWanted(bot)) break;
      const said = await tidyUp(ctx);
      if (said && said !== "nothing to tidy") done.push(said);
      if (/stopped: |then /.test(said)) break;
    }
  } finally {
    tidyBuildSite(bot, was);
  }
  return done.join("; ");
}
