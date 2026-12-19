// What hits the bot in the End (phase 4o, part E: 4n's two deaths by the dragon's magic at the
// fight's waiting spot had no source in their traces). Every hurt of the bot, from the server's
// damage_event: the damage type, the entity that caused it and the one that dealt it, the bot's
// place and health, and the clouds about it (a dragon's breath or a fireball's leaves one).
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { reactingOf } from "../body/reacting";
import { shieldInOffHand } from "../body/shield";
import { onFire } from "../body/threats";

/**
 * The 1.21.11 server's damage type ids as it sends them: its registry's entries in alphabetical
 * order, measured with /damage of each of the 50 types (4o.md, E).
 */
export const DAMAGE_TYPES = [
  "arrow", "bad_respawn_point", "cactus", "campfire", "cramming", "dragon_breath", "drown", "dry_out", "ender_pearl", "explosion",
  "fall", "falling_anvil", "falling_block", "falling_stalactite", "fireball", "fireworks", "fly_into_wall", "freeze", "generic", "generic_kill",
  "hot_floor", "in_fire", "in_wall", "indirect_magic", "lava", "lightning_bolt", "mace_smash", "magic", "mob_attack", "mob_attack_no_aggro",
  "mob_projectile", "on_fire", "out_of_world", "outside_border", "player_attack", "player_explosion", "sonic_boom", "spear", "spit", "stalagmite",
  "starve", "sting", "sweet_berry_bush", "thorns", "thrown", "trident", "unattributed_fireball", "wind_charge", "wither", "wither_skull"
];

const CLOUDS_WITHIN = 12;
const r1 = (v: number): number => Math.round(v * 10) / 10;

interface DamageEvent {
  entityId: number;
  sourceTypeId: number;
  sourceCauseId: number;
  sourceDirectId: number;
}

const watching = new WeakMap<Bot, () => void>();

/** Stops a tracing started before (a run's setup starts afresh). */
export function stopHits(bot: Bot): void {
  watching.get(bot)?.();
  watching.delete(bot);
}

/** Starts tracing the bot's hurts. */
export function watchHits(bot: Bot, trace: (type: string, data?: Record<string, unknown>) => void): void {
  stopHits(bot);
  const named = (id: number): { id: number; name: string | undefined; at: number[] | null } | null => {
    if (id <= 0) return null;
    const e: Entity | undefined = bot.entities[id - 1];
    return { id: id - 1, name: e?.name, at: e?.position ? [r1(e.position.x), r1(e.position.y), r1(e.position.z)] : null };
  };
  const onDamage = (p: DamageEvent): void => {
    if (!bot.entity || p.entityId !== bot.entity.id) return;
    const before = bot.health;
    const b = bot.entity.position;
    // 5l: the shield (in the off hand and raised, or not), the fire, the reaction steering the bot.
    const held = bot.heldItem?.name ?? "";
    const shield = !bot.inventory || !shieldInOffHand(bot) ? "none" : bot.usingHeldItem && !/(beef|bread|porkchop|mutton|chicken|potato|carrot|apple|stew|bow|crossbow)/.test(held) ? "up" : "down";
    const burning = onFire(bot.entity);
    const reaction = reactingOf(bot);
    const clouds = Object.values(bot.entities)
      .filter((e) => e.name === "area_effect_cloud" && e.position && e.position.distanceTo(b) <= CLOUDS_WITHIN)
      .map((e) => {
        const radius = (e.metadata as unknown[] | undefined)?.[8];
        return { id: e.id, at: [r1(e.position.x), r1(e.position.y), r1(e.position.z)], radius: typeof radius === "number" ? r1(radius) : null, across: r1(Math.hypot(e.position.x - b.x, e.position.z - b.z)), dy: r1(b.y - e.position.y) };
      });
    // The health after the hit comes in its own packet a moment later.
    setTimeout(() => {
      try {
        trace("hurt", {
          damage: DAMAGE_TYPES[p.sourceTypeId] ?? p.sourceTypeId,
          cause: named(p.sourceCauseId),
          direct: named(p.sourceDirectId),
          at: [r1(b.x), r1(b.y), r1(b.z)],
          health: [r1(before), r1(bot.health)],
          shield,
          burning,
          reaction,
          clouds
        });
      } catch {
        // The run's trace is closed: nothing more to say.
      }
    }, 150);
  };
  bot._client.on("damage_event", onDamage);
  // Each dragon fireball (4p): when the client first sees it, and where it ends (its burst) against the bot.
  const fireballs = new Map<number, { t: number; last: number[] }>();
  const at = (e: Entity): number[] => [r1(e.position.x), r1(e.position.y), r1(e.position.z)];
  const say = (type: string, data: Record<string, unknown>): void => {
    try {
      trace(type, data);
    } catch {
      // The run's trace is closed.
    }
  };
  const onSpawn = (e: Entity): void => {
    if (e.name !== "dragon_fireball" || !e.position || !bot.entity) return;
    fireballs.set(e.id, { t: Date.now(), last: at(e) });
    say("fireball", { id: e.id, at: at(e), bot: at(bot.entity), distance: r1(e.position.distanceTo(bot.entity.position)) });
  };
  const onMoved = (e: Entity): void => {
    const f = fireballs.get(e.id);
    if (f && e.position) f.last = at(e);
  };
  const onGone = (e: Entity): void => {
    const f = fireballs.get(e.id);
    if (!f || !bot.entity) return;
    fireballs.delete(e.id);
    const b = bot.entity.position;
    say("fireball_gone", { id: e.id, at: f.last, bot: at(bot.entity), across: r1(Math.hypot(f.last[0] - b.x, f.last[2] - b.z)), dy: r1(f.last[1] - b.y), flewMs: Date.now() - f.t });
  };
  // Each cloud that came about the bot (its middle within 4 across when first seen): when the bot was
  // out of its reach (its radius and the body's half width), and whether before its first harm (it
  // hurts first a second after the burst) or after (4p: the margin under load).
  const clouds = new Map<number, { seen: number; hurts: number; firstHurt: number | null }>();
  // Every cloud's first sight, and the bot's walks into one later (4p: a lingering cloud walked into,
  // at the waiting spot or the arrival platform): its age then, the time in it, the hurts in it.
  const born = new Map<number, number>();
  const walkedIn = new Map<number, { at: number; age: number; hurts: number }>();
  const radiusOf = (e: Entity, age: number): number => {
    // Its radius in the client's data when the game has sent it (a sitting dragon's breath: 5 at
    // once); a fireball's cloud's comes a second or two late, so until then the game's growth.
    const meta = (e.metadata as unknown[] | undefined)?.[8];
    return typeof meta === "number" ? meta : 3 + age * (4 / 30);
  };
  const inIt = (e: Entity, age: number, b: { x: number; y: number; z: number }): boolean => b.y - e.position.y > -1.85 && b.y - e.position.y < 0.55 && Math.hypot(e.position.x - b.x, e.position.z - b.z) <= radiusOf(e, age) + 0.3;
  const onCloudSpawn = (e: Entity): void => {
    if (e.name !== "area_effect_cloud" || !e.position || !bot.entity) return;
    born.set(e.id, Date.now());
    const b = bot.entity.position;
    if (Math.hypot(e.position.x - b.x, e.position.z - b.z) <= 4 && Math.abs(e.position.y - b.y) <= 2) clouds.set(e.id, { seen: Date.now(), hurts: 0, firstHurt: null });
  };
  const onCloudHurt = (p: DamageEvent): void => {
    if (!bot.entity || p.entityId !== bot.entity.id) return;
    const w = walkedIn.get(p.sourceDirectId - 1);
    if (w) w.hurts++;
    const c = clouds.get(p.sourceDirectId - 1);
    if (!c) return;
    c.hurts++;
    c.firstHurt ??= Date.now() - c.seen;
  };
  const cloudTimer = setInterval(() => {
    if (!bot.entity) return;
    const b = bot.entity.position;
    for (const [id, c] of clouds) {
      const e = bot.entities[id];
      const age = (Date.now() - c.seen) / 1000;
      const gone = !e || !e.position;
      const out = !gone && Math.hypot(e.position.x - b.x, e.position.z - b.z) > radiusOf(e, age) + 0.3;
      if (out || gone || age > 30) {
        clouds.delete(id);
        say("cloud_left", { id, leftAfterMs: Date.now() - c.seen, beforeFirstHarm: c.hurts === 0, hurts: c.hurts, firstHurtAfterMs: c.firstHurt, how: out ? "out of its reach" : gone ? "gone" : "30 s" });
      }
    }
    for (const [id, t] of born) {
      const e = bot.entities[id];
      const w = walkedIn.get(id);
      if (!e || !e.position) {
        born.delete(id);
        if (w) say("cloud_walked_in", { id, ageAtEntryMs: w.age, inMs: Date.now() - w.at, hurts: w.hurts, how: "gone" });
        walkedIn.delete(id);
        continue;
      }
      if (clouds.has(id)) continue;
      const age = (Date.now() - t) / 1000;
      const inside = inIt(e, age, b);
      // In it before its first harm (a second): it came over the bot (a sitting dragon's breath, wide
      // as it is, first seen more than 4 across), counted with the clouds at the bot, not walked into.
      if (inside && !w && age < 1) {
        clouds.set(id, { seen: t, hurts: 0, firstHurt: null });
        continue;
      }
      if (inside && !w) walkedIn.set(id, { at: Date.now(), age: Date.now() - t, hurts: 0 });
      if (!inside && w) {
        walkedIn.delete(id);
        say("cloud_walked_in", { id, ageAtEntryMs: w.age, inMs: Date.now() - w.at, hurts: w.hurts, radius: Math.round(radiusOf(e, age) * 10) / 10, how: "out" });
      }
    }
  }, 50);
  bot.on("entitySpawn", onSpawn);
  bot.on("entitySpawn", onCloudSpawn);
  bot.on("entityMoved", onMoved);
  bot.on("entityGone", onGone);
  bot._client.on("damage_event", onCloudHurt);
  // Not what keeps a process alive, and gone with its bot (5n: setup.itest's first test connects a
  // new bot after a Nether start; the old bot's 50 ms timer, which no later prepareBot stops, kept
  // the test process alive after its last test until it was killed at its limit).
  (cloudTimer as unknown as { unref?: () => void }).unref?.();
  const stop = (): void => {
    bot._client.removeListener("damage_event", onDamage);
    bot._client.removeListener("damage_event", onCloudHurt);
    bot.removeListener("entitySpawn", onSpawn);
    bot.removeListener("entitySpawn", onCloudSpawn);
    bot.removeListener("entityMoved", onMoved);
    bot.removeListener("entityGone", onGone);
    bot.removeListener("end", onEnd);
    clearInterval(cloudTimer);
  };
  const onEnd = (): void => {
    if (watching.get(bot) === stop) watching.delete(bot);
    stop();
  };
  bot.once("end", onEnd);
  watching.set(bot, stop);
}
