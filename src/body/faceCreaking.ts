// Round 26a (docs/phases/26a.md): the answer to a creaking bound to its heart, the half that acts (the pure half: creaking.ts).
// z26e (73.9 to 78.9 min): the defend reflex struck a creaking that nothing hurts for five minutes, and every hit the bot took came
// while it looked away. A player who meets one looks at it (it cannot move while looked at), backs away from it with the look held
// until it falls still beyond its follow range, and breaks its heart when the heart is in sight and reach.
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { sleep, type ActionContext } from "./context";
import { keysFor } from "./cubeFight";
import { creakingActive, creakingAim, creakingKnobs, forgetCreaking, heartAs, heartInLook, heartShown, heartWords, lineClear, noteOwnSwing, noteTwitch, planRetreat, ACTIVATION_RANGE, CREAKING, RETREAT_TO, type CellLookup, type CreakingSight } from "./creaking";
import { stopNavigation } from "./nav";
import { perceptionOf } from "./perception";
import { deathOf, isDead } from "./threats";
import { blockSight, eyesOf } from "./vanilla";

/** The longest a face_creaking runs (a program waiting stops a reaction after 20 s: body.ts SETTLE_LIMIT_MS). */
export const FACE_CREAKING_MS = 30000;
/** A way back that has not moved the bot this far in STUCK_MS is planned anew; after STUCK_TRIES the bot stands looking. */
const STUCK_MOVE = 0.15;
const STUCK_MS = 1500;
const STUCK_TRIES = 3;
/** At RETREAT_TO with the creaking still awake, the look is held this long for it to fall still (its sensor reads each second). */
const FALL_STILL_MS = 3000;
/** The axes and pickaxes the heart is broken with, best first (never by hand). */
const HEART_TOOLS = ["netherite_axe", "diamond_axe", "iron_axe", "stone_axe", "golden_axe", "wooden_axe", "netherite_pickaxe", "diamond_pickaxe", "iron_pickaxe", "stone_pickaxe", "golden_pickaxe", "wooden_pickaxe"];

const r1 = (v: number): number => Math.round(v * 10) / 10;

function across(a: Vec3Like, b: Vec3Like): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

/** The block lookup of one plan, each cell read once. */
function cachedLookup(bot: Bot): CellLookup {
  const cache = new Map<string, { name: string; boundingBox: string } | null>();
  return (x, y, z) => {
    const k = `${x},${y},${z}`;
    let b = cache.get(k);
    if (b === undefined) {
      const block = bot.blockAt(new Vec3(x, y, z));
      b = block ? { name: block.name, boundingBox: block.boundingBox } : null;
      cache.set(k, b);
    }
    return b;
  };
}

/** The hearts in sight are looked for no more often than this (bot.findBlocks within HEART_NEAR, then the eyes' sight). */
const HEART_LOOK_MS = 250;
const HEART_NEAR = 6;

/**
 * The profile's name for the creaking's rules (creaking.ts creakingKnobs.shown): the heart's place from the entity data only in
 * open, or in vanilla once the bot's own blow showed it.
 */
export function creakingSightOf(bot: Bot): CreakingSight {
  return perceptionOf(bot).mode;
}

/**
 * A heart to break now (creaking.ts heartInLook), or null: the creaking's own heart where the profile may use its place
 * (heartAs), or a creaking_heart block the eyes see within reach, an ordinary block in sight (whose it is, the bot does not know:
 * its break ends its creaking, any other's is a heart broken too). In sight and reach, an axe or a pickaxe carried, the creaking
 * in the look while the hand digs.
 */
function heartNow(bot: Bot, id: number, creaking: { position: Vec3; name?: string; metadata?: unknown[] }, sight: CreakingSight): { position: Vec3; tool: string } | null {
  const tool = HEART_TOOLS.find((name) => bot.inventory.items().some((i) => i.name === name));
  if (!tool) return null;
  const cells: Vec3[] = [];
  const home = heartAs(creaking, sight, heartShown(bot, id));
  if (home) cells.push(new Vec3(home.x, home.y, home.z));
  const heartBlock = bot.registry.blocksByName.creaking_heart;
  if (heartBlock) for (const p of bot.findBlocks({ matching: heartBlock.id, maxDistance: HEART_NEAR, count: 4 })) if (!cells.some((c) => c.equals(p))) cells.push(p);
  const eye = eyesOf(bot);
  const lookup = cachedLookup(bot);
  for (const pos of cells) {
    const block = bot.blockAt(pos);
    if (!block || block.name !== "creaking_heart") continue;
    const seen = blockSight(bot.world as never, eye, pos);
    if (!("sight" in seen)) continue;
    if (heartInLook(eye, seen.sight.point, creaking.position, (p) => lineClear(lookup, eye, p))) return { position: pos, tool };
  }
  return null;
}

/**
 * 26a (creaking.ts noteOwnSwing, noteTwitch; the owner's word of 2026-12-11): the record of the hearts a blow of the bot's showed.
 * The bot's own bot.attack at a creaking (outside vanilla.ts's reach rule, which refuses one it cannot hit) and the creaking's
 * twitch within SHOW_MS (entity event 66: hurt by nothing, struck; the server sends its heart's trail then): its heart is shown.
 * Forgotten when the creaking is gone. Once a bot.
 */
const watched = new WeakSet<Bot>();
export function watchCreakingBlows(bot: Bot): void {
  if (watched.has(bot)) return;
  watched.add(bot);
  const attack = bot.attack.bind(bot);
  bot.attack = ((target: Parameters<Bot["attack"]>[0], ...rest: unknown[]) => {
    const out = (attack as (...args: unknown[]) => unknown)(target, ...rest);
    if (target && (target as { name?: string }).name === CREAKING) noteOwnSwing(bot, target.id);
    return out;
  }) as Bot["attack"];
  bot._client?.on("entity_status", (packet: { entityId: number; entityStatus: number }) => {
    if (packet.entityStatus === 66) noteTwitch(bot, packet.entityId);
  });
  bot.on("entityGone", (entity) => {
    if (entity) forgetCreaking(bot, entity.id);
  });
}

/**
 * 26a: faces the creaking `id` and keeps it in the look (it stands while looked at), breaks its heart when that is in sight and
 * reach with the creaking in the look (creakingKnobs.heart), else backs away from it with the look held along planRetreat's way
 * until it falls still (no longer awake, beyond its wake range) or is gone. Never a blow, never a step toward it. The outcome's
 * words (model-facing).
 */
export async function faceCreaking(ctx: ActionContext, id: number, options: { maxMs?: number } = {}): Promise<string> {
  const { bot } = ctx;
  const maxMs = options.maxMs ?? FACE_CREAKING_MS;
  const start = Date.now();
  const from = bot.health;
  const startAt = bot.entity.position.clone();
  stopNavigation(bot);
  let hits = 0;
  const hurt = (entity: { id?: number } | undefined): void => {
    if (entity === (bot.entity as unknown)) hits += 1;
  };
  bot.on("entityHurt", hurt as never);
  const clearKeys = (): void => {
    for (const k of ["forward", "back", "left", "right", "sprint", "jump"] as const) bot.setControlState(k, false);
  };
  const sight = creakingSightOf(bot);
  const home = heartAs(bot.entities[id], sight, heartShown(bot, id));
  let heartAt = 0;
  let plan: Vec3Like[] = [];
  let step = 0;
  let stuckTries = 0;
  let farSince = 0;
  let moved = { p: bot.entity.position.clone(), t: Date.now() };
  let heartTried = false;
  let end = "";
  try {
    while (Date.now() - start < maxMs) {
      if (ctx.signal.aborted) break;
      const c = bot.entities[id];
      if (!c || isDead(bot, c) || deathOf(bot, id)) {
        end = heartTried ? "it is gone: its heart broken" : "it is gone";
        break;
      }
      const me = bot.entity.position;
      const d = across(me, c.position);
      const aim = creakingAim(c.position);
      await bot.lookAt(new Vec3(aim.x, aim.y, aim.z), true);
      if (!creakingActive(c) && d > ACTIVATION_RANGE) {
        end = `it stands still, ${r1(d)} blocks away`;
        break;
      }
      if (d >= RETREAT_TO) {
        farSince ||= Date.now();
        if (Date.now() - farSince > FALL_STILL_MS) {
          end = `${r1(d)} blocks away, still awake`;
          break;
        }
      } else farSince = 0;
      // The heart, when it may be broken from here: the creaking stays in the look while the hand digs.
      if (creakingKnobs.heart && !heartTried && Date.now() - heartAt >= HEART_LOOK_MS) {
        heartAt = Date.now();
        const heart = heartNow(bot, id, c, sight);
        if (heart) {
          heartTried = true;
          clearKeys();
          const tool = bot.inventory.items().find((i) => i.name === heart.tool);
          if (tool && bot.heldItem?.name !== tool.name) await bot.equip(tool, "hand").catch(() => undefined);
          const block = bot.blockAt(heart.position);
          if (block && block.name === "creaking_heart") {
            const stop = (): void => {
              try {
                bot.stopDigging();
              } catch {
                // not digging
              }
            };
            ctx.signal.addEventListener("abort", stop, { once: true });
            await bot.dig(block, true).catch(() => undefined);
            ctx.signal.removeEventListener("abort", stop);
          }
          continue;
        }
      }
      // The way back, with the look held.
      const now = Date.now();
      if (me.distanceTo(moved.p) > STUCK_MOVE) moved = { p: me.clone(), t: now };
      const stuck = step < plan.length && now - moved.t > STUCK_MS;
      if (stuck) stuckTries += 1;
      if (((step >= plan.length && d < RETREAT_TO) || stuck) && stuckTries < STUCK_TRIES) {
        // The hearts known: every creaking's at the client (its own and others': z26e's flight ran into a second one's reach), where
        // the profile may use their places (heartAs: vanilla only those a blow of the bot's showed).
        const hearts = Object.values(bot.entities).flatMap((e) => heartAs(e, sight, heartShown(bot, e.id)) ?? []);
        const p = planRetreat(cachedLookup(bot), { x: Math.floor(me.x), y: Math.floor(me.y + 0.01), z: Math.floor(me.z) }, c.position, { hearts });
        plan = p.path;
        step = 0;
        moved = { p: me.clone(), t: now };
        if (plan.length === 0) stuckTries = STUCK_TRIES;
      }
      // Arrived at the step's cell: the next one.
      while (step < plan.length && Math.hypot(plan[step].x + 0.5 - me.x, plan[step].z + 0.5 - me.z) < 0.3 && Math.abs(plan[step].y - me.y) < 0.6) step++;
      if (step >= plan.length || stuckTries >= STUCK_TRIES) {
        clearKeys();
        await sleep(ctx, 50);
        continue;
      }
      const next = plan[step];
      const dx = next.x + 0.5 - me.x;
      const dz = next.z + 0.5 - me.z;
      const length = Math.hypot(dx, dz) || 1;
      const keys = keysFor(bot.entity.yaw, dx / length, dz / length);
      for (const k of ["forward", "back", "left", "right"] as const) bot.setControlState(k, keys[k]);
      bot.setControlState("sprint", false);
      bot.setControlState("jump", next.y > me.y + 0.5 && bot.entity.onGround && length < 1.4);
      await sleep(ctx, 50);
    }
  } finally {
    clearKeys();
    bot.removeListener("entityHurt", hurt as never);
  }
  const c = bot.entities[id];
  const now = c ? r1(across(bot.entity.position, c.position)) : null;
  const lost = r1(Math.max(0, from - bot.health));
  const back = r1(across(bot.entity.position, startAt));
  const why = end || (ctx.signal.aborted ? "stopped" : stuckTries >= STUCK_TRIES ? `no way back from here${now !== null ? `, ${now} blocks from it` : ""}` : `time up${now !== null ? `, ${now} blocks from it` : ""}`);
  // The numbers and the end first (the trace keeps 200 characters of an outcome), then what the creaking is.
  return `backed off ${back} blocks in ${r1((Date.now() - start) / 1000)} s with the look on it, ${hits} hit${hits === 1 ? "" : "s"}, health lost ${lost}; ${why}. The creaking is bound to its heart ${heartWords(home)}: nothing hurts it while the heart stands, and it moves only while not looked at`;
}
