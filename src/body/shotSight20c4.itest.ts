// Round 20c4 on the server (docs/phases/20c4.md; shotSight.ts shotSightKnobs): the owner's word on 20c3's question 1 (in the
// vanilla profile the projectiles only on sight, or their shot heard: turn and block; the open profile as before), measured with
// real shooters (summonArmed: the bow, the crossbow, the trident read back from the server), each held where it stands (its
// movement speed 0, fire resistance), in the sky arena (testing/arena.ts) or on an open platform for the ghast. The bot in the
// run's mid-game kit (iron armour, the shield in the off hand and two more, an iron sword held, cobblestone, cooked beef), full
// health and food, the reflexes on, the vanilla perception (SHOT20C4_PERCEPTION "vanilla", default, or "open").
// The arms (SHOT20C4_ARMS, a comma list, default "line,fix,turn", alternating within a rep): "line" shotSightKnobs off (20c3 as
// merged, 3142c453: the guard reads every arrow within 12 from the server's data, behind the bot and through walls), "fix" all
// on with `raiseAtSound` (arm A: a shot heard raises the shield with the turn toward it, 20c3 as built), "turn" all on without it
// (arm B: the turn at the sound, the shield up once the arrow is seen and would hit).
// Cases (SHOT20C4, a comma list, default "front,walk,wall"; SHOT20C4_REPS the reps of each arm, default 4):
//   front   a skeleton 10 north of the bot, the bot facing it (in the view); the model's rhythm between programs (mc.wait(8000),
//           3 s, mc.wait(3000), 2 s, again), 30 s or the skeleton dead.
//   walk    a skeleton behind the bot on a walk: the skeleton at the arena's west end, the bot's mc.goTo from 6 east of it to 21
//           east of it (it loses the bot beyond 16, its follow range), set back after each leg (the skeleton too, a new one when
//           the bot killed it), SHOT20C4_WALK_MS (default 60 s).
//   wall    a skeleton 10 behind the bot on a pillar 2 high behind a wall 3 high (its body hidden from the bot's eyes, its head
//           over the wall: it sees the bot and shoots over), the bot facing away; the model's rhythm, 30 s.
//   behind  the same without the wall (not in the default).
//   pillager, drowned  the sound probe: a pillager (its crossbow) 7 behind the bot; a drowned with a trident 7 behind at night
//           (a drowned takes a target on land only at night); 20 s each.
//   ghast   an open platform in the sky; a ghast 24 behind the bot and 3 up (a ghast takes a target within 4 up or down), held
//           there every half second (invulnerable: its fireball hit back does not end the rep), 20 s first for the count of
//           12b's "no way out" (ghastPin.ts) of the rep before to lapse; the model's rhythm, 30 s; mob_griefing off meanwhile
//           (its fireballs leave the platform and no fire).
// Measured: each shot's sound the client got (the name, how far, how far off the look) and the level events 1015 and 1016 of a
// ghast; of the shots heard within 16 (a ghast's within 64) those out of the view, those the fix answered (shotSight.ts
// arrowShotHeard, bigShotHeard), those the look came within 45 degrees of in 1.5 s ("turned to", and how soon), and how each
// shot heard out of the view ended within 2 s (a hit, the shield's block, neither: a miss); the projectiles in the view at a tick
// of their flight (projectileInView, every arm); the hits (the
// damage events of an arrow, a trident, a fireball or its blast) with the shield up or down, from ahead or behind; the arrows
// blocked (the shield's sound at the bot); the shield's time up (and beside the walk), its raises; the walk's legs and pace;
// the reactions; the mob killed; deaths, the lowest health, the health lost.
// One MEASURE line a rep, a SUMMARY line an arm and case at the end. Not asserted (a measurement).
// Run: SHOT20C4=walk npx tsx tools/coordinator/lockrun.ts 2 "20c4 walk" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/shotSight20c4.itest.ts
// Round wedge2 (docs/phases/wedge2.md; wedge.ts wedgeKnobs.shieldOnWalk): the arm "nowedge2" is "fix" with wedge2's walk rule
// off (main before wedge2: a shield left up by nobody lowered at a wedge only), wedge2's line; every other arm keeps the default
// (on). Run: SHOT20C4=walk SHOT20C4_ARMS=nowedge2,fix.
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { walkingNow } from "./farBlaze";
import { soundName } from "./hearing";
import { PINNED_MS } from "./ghastPin";
import { forgetMobs } from "./mobKnown";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { wedgeKnobs } from "./wedge";
import { GHAST_SHOOT_EVENT, SHOT_SOUNDS, arrowShotHeard, bigShotHeard, projectileInView, shotSightKnobs } from "./shotSight";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

const CASES = (process.env.SHOT20C4 ?? "front,walk,wall").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.SHOT20C4_REPS ?? 4));
const ARMS = (process.env.SHOT20C4_ARMS ?? "line,fix,turn").split(",").map((s) => s.trim()).filter(Boolean);
const STAND_MS = Number(process.env.SHOT20C4_MS ?? 30_000);
const WALK_MS = Number(process.env.SHOT20C4_WALK_MS ?? 60_000);
const PROBE_MS = 20_000;
/** A shot heard out of the view is closed by a hit or a block within this, else counted a miss (an arrow's flight to 16 is under 0.6 s). */
const HEARD_WINDOW_MS = 2000;
const PERCEPTION = (process.env.SHOT20C4_PERCEPTION ?? "vanilla").trim() === "open" ? OPEN : VANILLA;
/** The view's half-angle across (sight.ts: FOV 70 at 16:9). */
const VIEW_HALF_DEG = 51.2;
/** A ghast's warning before its shot (its level event). */
const GHAST_WARN_EVENT = 1015;
const TAG = "shot20c4";
/** The open platform of the ghast (the arena's box would stop its fireball at the walls). */
const G = { x: 9500, y: 150, z: 9500 };

let arena: Arena;
let deaths = 0;
let griefing = false;
const r1 = (n: number): number => Math.round(n * 10) / 10;
const knobsWere = { ...shotSightKnobs };
const wedgeWere = wedgeKnobs.shieldOnWalk;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

function applyArm(arm: string): void {
  // wedge2 (docs/phases/wedge2.md): "nowedge2" is the fix with wedge2's walk rule off (its line); every other arm the default.
  wedgeKnobs.shieldOnWalk = arm === "nowedge2" ? false : wedgeWere;
  if (arm === "nowedge2") arm = "fix";
  const on = arm !== "line";
  shotSightKnobs.arrows = on;
  shotSightKnobs.draws = on;
  shotSightKnobs.ghasts = on;
  shotSightKnobs.dragon = on;
  shotSightKnobs.waits = on;
  // "turn" (arm B): the shield only once the projectile is seen; "line" and "fix" (arm A) raise it at the sound (20c3 as built).
  shotSightKnobs.raiseAtSound = arm !== "turn";
}

before(async () => {
  arena = await openArena("Shot20c4");
  setPerception(arena.bot, PERCEPTION);
  console.log(`${TAG}: perception ${PERCEPTION.mode}, arms ${ARMS.join(",")}, cases ${CASES.join(",")}, ${REPS} reps`);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  arena.bot.on("death", () => {
    deaths += 1;
  });
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  Object.assign(shotSightKnobs, knobsWere);
  if (arena) setPerception(arena.bot, OPEN);
  if (griefing) await arena?.cmd("gamerule mob_griefing true").catch(() => undefined);
  await ow(`kill @e[type=!minecraft:player,x=${G.x - 48},y=${G.y - 16},z=${G.z - 32},dx=96,dy=48,dz=64]`).catch(() => undefined);
  await ow(`forceload remove ${G.x - 44} ${G.z - 24} ${G.x + 44} ${G.z + 24}`).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

interface Out {
  case: string;
  arm: string;
  died: boolean;
  lowest: number;
  lost: number;
  hits: number;
  hitsUp: number;
  hitsBehind: number;
  blocked: number;
  /** The shot sounds (and a ghast's level events 1016) the client got, those within hearing, out of the view, answered, turned to. */
  sounds: Record<string, number>;
  heard: number;
  heardOutOfView: number;
  answered: number;
  turnedTo: number;
  turnMs: number[];
  warnings: number;
  /** The projectiles of the case spawned, and of them in the view at some tick of their flight (shotSight.ts projectileInView, in every arm). */
  projectiles: number;
  seen: number;
  /** Each shot heard out of the view by its end within HEARD_WINDOW_MS: a hit, the shield's block, neither (a miss). */
  heardHit: number;
  heardBlocked: number;
  heardMiss: number;
  upS: number;
  raises: number;
  upWalkingS: number;
  legs: number;
  legsOk: number;
  walkedS: number;
  way: number;
  kills: number;
  reactions: string;
  log: string[];
  seconds: number;
}

/** The run's mid-game kit. */
async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  const hotbar: Array<[string, number]> = [["iron_sword", 1], ["iron_pickaxe", 1], ["cobblestone", 64], ["cooked_beef", 16], ["oak_planks", 32], ["stone_pickaxe", 1]];
  for (let i = 0; i < hotbar.length; i++) await arena.cmd(`item replace entity {bot} hotbar.${i} with minecraft:${hotbar[i][0]} ${hotbar[i][1]}`);
  await arena.cmd("give {bot} minecraft:shield 2");
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.items().some((i) => i.name === "oak_planks"), "the kit", 10000);
  bot.setQuickBarSlot(0);
  await readyShield(bot).catch(() => false);
}

interface Place {
  x: number;
  y: number;
  z: number;
}

/** The case's places: the bot's start (its yaw: Minecraft's, 0 south, 180 north, -90 east), the walk's end, the mob. */
function placesOf(name: string): { bot: Place; yaw: number; to: Place | null; mob: Place } {
  const o = name === "ghast" ? G : arena.origin;
  const p = (dx: number, dy: number, dz: number): Place => ({ x: o.x + dx + 0.5, y: o.y + dy, z: o.z + dz + 0.5 });
  if (name === "front") return { bot: p(0, 0, 5), yaw: 180, to: null, mob: p(0, 0, -5) };
  if (name === "wall") return { bot: p(0, 0, 5), yaw: 0, to: null, mob: p(0, 2, -5) };
  if (name === "behind") return { bot: p(0, 0, 5), yaw: 0, to: null, mob: p(0, 0, -5) };
  if (name === "walk") return { bot: p(-5, 0, 0), yaw: -90, to: p(10, 0, 0), mob: p(-11, 0, 0) };
  if (name === "pillager" || name === "drowned") return { bot: p(0, 0, 3), yaw: 0, to: null, mob: p(0, 0, -4) };
  if (name === "ghast") return { bot: p(0, 0, 0), yaw: 0, to: null, mob: p(0, 3, -24) };
  throw new Error(`no case ${name}`);
}

async function layCase(name: string): Promise<void> {
  const o = arena.origin;
  if (name === "wall") {
    // The pillar the skeleton stands on (2 high) and the wall before it (3 high): its middle hidden, its head over the wall.
    await ow(`fill ${o.x} ${o.y} ${o.z - 5} ${o.x} ${o.y + 1} ${o.z - 5} minecraft:stone`);
    await ow(`fill ${o.x - 3} ${o.y} ${o.z - 4} ${o.x + 3} ${o.y + 2} ${o.z - 4} minecraft:stone`);
  }
  if (name === "ghast") {
    await ow(`forceload add ${G.x - 44} ${G.z - 24} ${G.x + 44} ${G.z + 24}`);
    await ow(`fill ${G.x - 40} ${G.y - 1} ${G.z - 30} ${G.x + 40} ${G.y - 1} ${G.z + 20} minecraft:stone`);
    await ow(`fill ${G.x - 40} ${G.y} ${G.z - 30} ${G.x + 40} ${G.y + 20} ${G.z + 20} minecraft:air`);
    await ow(`kill @e[type=!minecraft:player,x=${G.x - 48},y=${G.y - 16},z=${G.z - 32},dx=96,dy=48,dz=64]`);
  }
}

/** The case's shooter, armed (summonArmed reads its hand back), held where it stands. */
async function summonMob(name: string, at: Place): Promise<void> {
  const nbt = `PersistenceRequired:1b,CanPickUpLoot:0b,Tags:["${TAG}"]`;
  if (name === "ghast") {
    // Invulnerable: its fireball hit back does not end the case after its first shot.
    await ow(`summon minecraft:ghast ${at.x} ${at.y} ${at.z} {PersistenceRequired:1b,Invulnerable:1b,Tags:["${TAG}"]}`);
    return;
  }
  if (name === "pillager") await summonArmed(ow, `summon minecraft:pillager ${at.x} ${at.y} ${at.z} {${nbt}}`);
  else if (name === "drowned") await summonArmed(ow, `summon minecraft:drowned ${at.x} ${at.y} ${at.z} {${nbt},equipment:{mainhand:{id:"minecraft:trident",count:1}}}`);
  else await summonArmed(ow, `summon minecraft:skeleton ${at.x} ${at.y} ${at.z} {${nbt},equipment:{mainhand:{id:"minecraft:bow",count:1}}}`);
  await ow(`effect give @e[tag=${TAG}] minecraft:fire_resistance infinite 0 true`);
  await ow(`attribute @e[tag=${TAG},limit=1] minecraft:movement_speed base set 0`);
}

const SHOOTERS: Readonly<Record<string, string>> = { front: "skeleton", wall: "skeleton", behind: "skeleton", walk: "skeleton", pillager: "pillager", drowned: "drowned", ghast: "ghast" };

async function runRep(name: string, arm: string, rep: number): Promise<Out> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "the respawn", 20000);
  await arena.reset();
  await layCase(name);
  await kit();
  const places = placesOf(name);
  const ghast = name === "ghast";
  const walk = name === "walk";
  if (ghast && !griefing) {
    await arena.cmd("gamerule mob_griefing false");
    griefing = true;
  }
  const setBack = async (): Promise<void> => {
    await ow(`tp {bot} ${places.bot.x} ${places.bot.y} ${places.bot.z} ${places.yaw} 0`);
    await eventually(() => bot.entity.position.distanceTo(new Vec3(places.bot.x, places.bot.y, places.bot.z)) < 0.8 && bot.entity.onGround, "the bot in its place", 15000);
  };
  await setBack();
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and food", 8000);
  if (name === "drowned") await arena.cmd("time set midnight");
  // A ghast's case: the count of 12b's "no way out" (ghastPin.ts, its bursts and dodges in the last 20 s) of the rep before let go.
  if (ghast) await sleep(PINNED_MS + 500);
  forgetMobs(bot);
  applyArm(arm);
  setPerception(bot, PERCEPTION);
  await sleep(500);
  await summonMob(name, places.mob);
  const kind = SHOOTERS[name];
  // The ghast drifts between its holds (a second apart): within 16 of its place.
  const mob = (): Entity | undefined => Object.values(bot.entities).find((e) => e.name === kind && e.position && e.position.distanceTo(new Vec3(places.mob.x, places.mob.y, places.mob.z)) < (ghast ? 16 : 4));
  await eventually(() => !!mob(), "the shooter", 5000);
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const deaths0 = deaths;
  const out: Out = { case: name, arm, died: false, lowest: bot.health, lost: 0, hits: 0, hitsUp: 0, hitsBehind: 0, blocked: 0, sounds: {}, heard: 0, heardOutOfView: 0, answered: 0, turnedTo: 0, turnMs: [], warnings: 0, projectiles: 0, seen: 0, heardHit: 0, heardBlocked: 0, heardMiss: 0, upS: 0, raises: 0, upWalkingS: 0, legs: 0, legsOk: 0, walkedS: 0, way: 0, kills: 0, reactions: "", log: [], seconds: 0 };
  const reactions: Record<string, number> = {};
  const log = (s: string): void => void out.log.push(`${sec().toFixed(2)} ${s}`);
  let current: string | null = null;
  let legOn = false;
  const deg = (a: number): number => (a * 180) / Math.PI;
  /** Across, how far the point lies off the bot's look (the client's yaw). */
  const offLook = (point: Vec3Like): number => {
    const e = bot.entity.position;
    const bearing = Math.atan2(-(point.x - e.x), -(point.z - e.z));
    let d = deg(bearing - bot.entity.yaw) % 360;
    if (d > 180) d -= 360;
    if (d < -180) d += 360;
    return Math.round(Math.abs(d));
  };
  const eyes = (): Vec3 => bot.entity.position.offset(0, 1.62, 0);
  const following: Array<{ t: number; point: Vec3Like; d: number; offAt: number; minOff: number; minAt: number; turnAt: number; answered: boolean; sound: string }> = [];
  const followTurns = (now: number): void => {
    for (let i = following.length - 1; i >= 0; i--) {
      const f = following[i];
      const off = offLook(f.point);
      if (off < f.minOff) {
        f.minOff = off;
        f.minAt = now - f.t;
      }
      if (off <= 45 && f.turnAt < 0) f.turnAt = now - f.t;
      if (now - f.t < 1500) continue;
      following.splice(i, 1);
      if (f.offAt > VIEW_HALF_DEG && f.turnAt >= 0) {
        out.turnedTo += 1;
        out.turnMs.push(f.turnAt);
      }
      log(`HEARD ${f.sound} ${r1(f.d)} off, ${f.offAt} deg off the look${f.offAt > VIEW_HALF_DEG ? " (out of the view)" : ""}, answered ${f.answered ? "yes" : "no"}, nearest ${f.minOff} deg at ${f.minAt} ms, ${walkingNow(bot) ? "walking" : "standing"}`);
    }
  };
  const heardShot = (sound: string, point: Vec3Like, range: number): void => {
    out.sounds[sound] = (out.sounds[sound] ?? 0) + 1;
    const d = eyes().distanceTo(new Vec3(point.x, point.y, point.z));
    if (d > range) {
      log(`SOUND ${sound} ${r1(d)} off (beyond ${range})`);
      return;
    }
    out.heard += 1;
    const off = offLook(point);
    if (off > VIEW_HALF_DEG) {
      out.heardOutOfView += 1;
      outcomes.push({ t: Date.now(), end: "" });
    }
    const f = { t: Date.now(), point, d, offAt: off, minOff: off, minAt: 0, turnAt: off <= 45 ? 0 : -1, answered: false, sound };
    following.push(f);
    // The fix's answer, read once the client's handlers of the packet ran.
    setImmediate(() => {
      f.answered = !!(SHOT_SOUNDS[sound]?.family === "arrow" ? arrowShotHeard(bot) : bigShotHeard(bot));
      if (f.answered && off > VIEW_HALF_DEG) out.answered += 1;
    });
  };
  /** The shots heard out of the view, each closed by the first hit or block within HEARD_WINDOW_MS, else a miss. */
  const outcomes: Array<{ t: number; end: string }> = [];
  const closeOutcome = (end: "hit" | "blocked"): string => {
    const now = Date.now();
    const o = outcomes.find((x) => !x.end && now - x.t <= HEARD_WINDOW_MS);
    if (!o) return "";
    o.end = end;
    if (end === "hit") out.heardHit += 1;
    else out.heardBlocked += 1;
    return ` (the shot heard ${now - o.t} ms before)`;
  };
  const onSound = (p: Record<string, unknown>): void => {
    if (!bot.entity) return;
    const s = (soundName(bot, p.sound as never, p.soundId as number | undefined) ?? "").replace(/^minecraft:/, "");
    const point = { x: Number(p.x) / 8, y: Number(p.y) / 8, z: Number(p.z) / 8 };
    if (SHOT_SOUNDS[s]) heardShot(s, point, 16 * Math.max(1, Number(p.volume ?? 1)));
    else if (/shoot|throw|crossbow|ghast/.test(s)) {
      out.sounds[s] = (out.sounds[s] ?? 0) + 1;
      log(`SOUND ${s}`);
    }
    if (/shield\.block/.test(s) && Math.hypot(point.x - bot.entity.position.x, point.z - bot.entity.position.z) <= 2) {
      out.blocked += 1;
      log(`BLOCK (the shield's sound) ${current ?? "none"}${closeOutcome("blocked")}`);
    }
  };
  const onWorldEvent = (p: Record<string, unknown>): void => {
    const id = Number(p.effectId);
    const at = p.location as Vec3Like | undefined;
    if (!at || !bot.entity) return;
    if (id === GHAST_WARN_EVENT) {
      out.warnings += 1;
      out.sounds["event 1015"] = (out.sounds["event 1015"] ?? 0) + 1;
    }
    if (id === GHAST_SHOOT_EVENT) heardShot("entity.ghast.shoot", { x: at.x + 0.5, y: at.y + 0.5, z: at.z + 0.5 }, 64);
  };
  const onDamage = (p: Record<string, unknown>): void => {
    if (p.entityId !== bot.entity?.id) return;
    const direct = bot.entities[Number(p.sourceDirectId ?? 0) - 1];
    const cause = bot.entities[Number(p.sourceCauseId ?? 0) - 1];
    const shot = ["arrow", "trident", "fireball"].includes(direct?.name ?? "") || cause?.name === "ghast";
    const from = cause?.position ?? direct?.position;
    const off = from ? offLook(from) : -1;
    let heardBefore = "";
    if (shot) {
      out.hits += 1;
      if (bot.usingHeldItem) out.hitsUp += 1;
      if (off > 90) out.hitsBehind += 1;
      heardBefore = closeOutcome("hit");
    }
    log(`HURT ${direct?.name ?? "-"} by ${cause?.name ?? "-"} h ${r1(bot.health)} shield ${bot.usingHeldItem ? "up" : "down"}, the shooter ${off} deg off the look, ${walkingNow(bot) ? "walking" : "standing"}, ${current ?? "none"}${heardBefore}`);
  };
  const flying = new Map<number, { t: number; seen: number }>();
  const onSpawn = (e: Entity): void => {
    if (!["arrow", "trident", "fireball"].includes(e.name ?? "")) return;
    out.projectiles += 1;
    flying.set(e.id, { t: Date.now(), seen: -1 });
  };
  const onGone = (e: Entity): void => {
    flying.delete(e.id);
  };
  const onStart = (d: { name: string; why: string }): void => {
    current = d.name;
    reactions[d.name] = (reactions[d.name] ?? 0) + 1;
    log(`START ${d.name} h ${r1(bot.health)}: ${String(d.why).slice(0, 200)}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    current = null;
    log(`END ${d.name}: ${String(d.outcome ?? "").slice(0, 200)}`);
  };
  let healthWas = bot.health;
  const onHealth = (): void => {
    if (bot.health < healthWas) out.lost += healthWas - bot.health;
    healthWas = bot.health;
    if (bot.health > 0) out.lowest = Math.min(out.lowest, bot.health);
  };
  let tickAt = Date.now();
  let wasUp = false;
  const onTick = (): void => {
    if (!bot.entity?.position) return;
    const now = Date.now();
    queueMicrotask(() => {
      if (following.length > 0) followTurns(now);
      // Each projectile in flight in the view (the fix's sight, read in every arm), for 3 s from its spawn.
      for (const [id, f] of flying) {
        const e = bot.entities[id];
        if (now - f.t > 3000) flying.delete(id);
        else if (f.seen < 0 && e && projectileInView(bot, e)) {
          f.seen = now - f.t;
          out.seen += 1;
        }
      }
      for (const o of outcomes) {
        if (o.end || now - o.t <= HEARD_WINDOW_MS) continue;
        o.end = "miss";
        out.heardMiss += 1;
      }
    });
    const dt = (now - tickAt) / 1000;
    if (bot.usingHeldItem) {
      out.upS += dt;
      if (!wasUp) out.raises += 1;
      if (walk && legOn) out.upWalkingS += dt;
    }
    wasUp = bot.usingHeldItem;
    tickAt = now;
  };
  const client = bot._client as unknown as { on(e: string, f: (p: Record<string, unknown>) => void): void; removeListener(e: string, f: (p: Record<string, unknown>) => void): void };
  bot.on("entitySpawn", onSpawn);
  bot.on("entityGone", onGone);
  bot.on("physicsTick", onTick);
  bot.on("health", onHealth);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  // wedge2 (docs/phases/wedge2.md): the shield left up by nobody lowered as the walk goes on, in the log (WEDGE2 lines).
  const onWedge2 = (words: unknown): void => log(`WEDGE2 ${String(words)}`);
  bot.on("wedge2" as never, onWedge2 as never);
  client.on("sound_effect", onSound);
  client.on("damage_event", onDamage);
  client.on("world_event", onWorldEvent);
  let over = false;
  arena.body.reflexes.start();
  // The ghast held where it is (it drifts otherwise), every half second.
  const hold = ghast ? setInterval(() => void ow(`tp @e[type=minecraft:ghast,tag=${TAG}] ${places.mob.x} ${places.mob.y} ${places.mob.z}`).catch(() => undefined), 500) : null;
  const model = (async (): Promise<void> => {
    if (walk) {
      let i = 0;
      while (!over && deaths === deaths0) {
        if (i > 0) {
          await setBack().catch(() => undefined);
          if (!mob()) {
            out.kills += 1;
            await summonMob(name, places.mob).catch(() => undefined);
            await sleep(500);
          }
          await sleep(300);
          if (over) break;
        }
        const to = places.to as Place;
        const from = bot.entity.position.clone();
        const t = Date.now();
        legOn = true;
        const r = await arena.body.runProgram(`await mc.goTo({x: ${to.x}, y: ${to.y}, z: ${to.z}}, {range: 1, timeoutMs: 30000}); return 1;`, { timeoutMs: 40_000 }).catch((error: unknown) => ({ status: "error", error: String(error) }));
        legOn = false;
        const s1 = (Date.now() - t) / 1000;
        const way = from.distanceTo(bot.entity.position);
        const status = (r as { status: string }).status;
        if (!over) {
          out.legs += 1;
          if (status === "ok") {
            out.legsOk += 1;
            out.walkedS += s1;
            out.way += way;
          }
          log(`LEG ${i}: ${status} in ${r1(s1)} s, ${r1(way)} blocks`);
        }
        if (over) break;
        i += 1;
      }
      return;
    }
    let i = 0;
    while (!over && deaths === deaths0) {
      const ms = i % 2 === 0 ? 8000 : 3000;
      const r = await arena.body.runProgram(`await mc.wait(${ms}); return mc.observe().health;`, { timeoutMs: 20_000 }).catch((error: unknown) => ({ status: "error", error: String(error) }));
      log(`PROGRAM wait ${ms}: ${(r as { status: string }).status}`);
      if (over) break;
      await sleep(i % 2 === 0 ? 3000 : 2000);
      i += 1;
    }
  })();
  const limit = walk ? WALK_MS : name === "pillager" || name === "drowned" ? PROBE_MS : STAND_MS;
  try {
    while (sec() * 1000 < limit && deaths === deaths0) {
      if (!walk && !mob()) {
        out.kills += 1;
        log("the shooter dead");
        break;
      }
      await sleep(100);
    }
  } finally {
    over = true;
    out.seconds = r1(sec());
    out.died = deaths !== deaths0;
    if (hold) clearInterval(hold);
    arena.body.reflexes.stop();
    await Promise.race([model, sleep(5000)]);
    await arena.body.reflexes.settled().catch(() => undefined);
    bot.removeListener("entitySpawn", onSpawn);
    bot.removeListener("entityGone", onGone);
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("health", onHealth);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("wedge2" as never, onWedge2 as never);
    client.removeListener("sound_effect", onSound);
    client.removeListener("damage_event", onDamage);
    client.removeListener("world_event", onWorldEvent);
    following.splice(0);
    await ow(`kill @e[tag=${TAG}]`).catch(() => undefined);
    if (ghast) await ow(`kill @e[type=minecraft:fireball,x=${G.x - 48},y=${G.y - 16},z=${G.z - 32},dx=96,dy=48,dz=64]`).catch(() => undefined);
    if (out.died) await eventually(() => bot.health > 0 && !!bot.entity, "the respawn", 20000).catch(() => undefined);
  }
  out.upS = r1(out.upS);
  out.upWalkingS = r1(out.upWalkingS);
  out.lost = r1(out.lost);
  out.reactions = Object.entries(reactions).map(([k, v]) => `${k} ${v}`).join(", ") || "-";
  void rep;
  return out;
}

function median(xs: number[]): number {
  if (xs.length === 0) return -1;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

function measureLine(o: Out, rep: number): string {
  const pace = o.walkedS > 0 ? r1(o.way / o.walkedS) : 0;
  const sounds = Object.entries(o.sounds).map(([k, v]) => `${k} ${v}`).join(", ") || "-";
  return `MEASURE ${TAG} ${o.case} ${o.arm} rep ${rep}: died ${o.died}, lowest ${r1(o.lowest)}, lost ${o.lost}, hits ${o.hits} (shield up ${o.hitsUp}, from behind ${o.hitsBehind}), blocked ${o.blocked}, projectiles ${o.projectiles} (seen ${o.seen}), heard ${o.heard} (out of the view ${o.heardOutOfView}: hit ${o.heardHit}, blocked ${o.heardBlocked}, missed ${o.heardMiss}; answered ${o.answered}, turned to ${o.turnedTo}, ${median(o.turnMs)} ms median), warnings ${o.warnings}, sounds [${sounds}], shield up ${o.upS} s (${o.raises} raises; beside the walk ${o.upWalkingS} s), legs ${o.legsOk}/${o.legs} pace ${pace}, kills ${o.kills}, reactions ${o.reactions}, ${o.seconds} s`;
}

test("20c4: shots seen or heard in the vanilla profile, line against the fix (a measurement)", { timeout: 120 * 60_000 }, async () => {
  const all: Out[] = [];
  for (const name of CASES) {
    for (let rep = 1; rep <= REPS; rep++) {
      for (const arm of ARMS) {
        const o = await runRep(name, arm, rep);
        all.push(o);
        console.log(measureLine(o, rep));
        for (const l of o.log) console.log(`  ${name} ${arm} ${rep} ${l}`);
      }
    }
    for (const arm of ARMS) {
      const os = all.filter((o) => o.case === name && o.arm === arm);
      const sum = (f: (o: Out) => number): number => r1(os.reduce((n, o) => n + f(o), 0));
      const walked = sum((o) => o.walkedS);
      const turns = os.flatMap((o) => o.turnMs);
      const minutes = sum((o) => o.seconds) / 60;
      console.log(`SUMMARY ${TAG} ${name} ${arm} (${os.length} reps): died ${os.filter((o) => o.died).length}, hits ${sum((o) => o.hits)} (shield up ${sum((o) => o.hitsUp)}, from behind ${sum((o) => o.hitsBehind)}), blocked ${sum((o) => o.blocked)}, lost ${sum((o) => o.lost)}, lowest ${Math.min(...os.map((o) => o.lowest))}, projectiles ${sum((o) => o.projectiles)} (seen ${sum((o) => o.seen)}), heard ${sum((o) => o.heard)} (out of the view ${sum((o) => o.heardOutOfView)}: hit ${sum((o) => o.heardHit)}, blocked ${sum((o) => o.heardBlocked)}, missed ${sum((o) => o.heardMiss)}; answered ${sum((o) => o.answered)}, turned to ${sum((o) => o.turnedTo)}, ${median(turns)} ms median, at most ${turns.length ? Math.max(...turns) : -1}), shield up ${sum((o) => o.upS)} s (${r1(sum((o) => o.upS) / Math.max(0.01, minutes))} s a minute; beside the walk ${sum((o) => o.upWalkingS)} s), legs ${sum((o) => o.legsOk)}/${sum((o) => o.legs)} pace ${walked > 0 ? r1(sum((o) => o.way) / walked) : 0}, kills ${sum((o) => o.kills)}`);
    }
  }
});
