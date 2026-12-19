// Round wedge2 on the server (docs/phases/wedge2.md; wedge.ts wedgeKnobs.shieldOnWalk): the owner's word of 2026-12-05 on
// wedge1's question 1: a shield left up by nobody is lowered as soon as a program's walk goes on (not the guard's, no reaction's,
// no fight's), not only at the wedge (wedge1's `shield`, after 1.5 s with no key). In the sky arena (testing/arena.ts), the bot in
// the run's mid-game kit (iron armour, a shield in the off hand and two more, an iron sword held, an iron pickaxe, cobblestone,
// cooked beef), full health and food, the reflexes on, the vanilla perception.
// The arms (WEDGE2_ARMS, default "line,fix", alternating within a rep): "line" shieldOnWalk off (main as merged: wedge1's knobs
// on, the shield lowered at a wedge only), "fix" on.
// Cases (WEDGE2, a comma list, default "flat,skeleton"; WEDGE2_REPS the reps of each arm, default 4):
//   flat      the shield raised and left up by nobody (the guard's after its forgetGuard, a reaction's end), then the model's
//             mc.goTo from 9 west of the arena's middle to 9 east of it (18 blocks of flat stone); no mob. Time to the goal, the
//             time with the shield up, the pace.
//   skeleton  the chain of the runs: a skeleton (summonArmed: its bow read back; held, its movement speed 0) at the arena's west
//             end, the bot's mc.goTo from 6 east of it through a stone wall two thick and full high (x -2..-1, the arena's width:
//             the plugin digs its way, the iron pickaxe) to 21 east of it (it loses the bot beyond 16, its follow range), set back
//             after each leg, the wall laid again and a fresh skeleton (a held one that had lost the bot at a leg's end shot no
//             more in the next legs, the shield up or down: the first measure, the record's section 6.2), WEDGE2_LEGS legs a rep
//             (default 3: as many skeletons met in either arm), at most WEDGE2_WALK_MS (default 150 s). A leg a fight cut (the
//             fight_shooters reflex: the skeleton seen or a hit) counts as one. The guard raises the shield at its shots
//             (beside the walk, 20c4's arm A at the sound; 20c2's rule), the plugin's dig takes the hand (reflexes.ts
//             shieldBeside's forgetGuard): on the line the shield stays up by nobody for the rest of the leg (the guard never
//             takes it again), on the fix the guard takes it while a shot comes and the walk lowers it once none does.
// Measured: each leg's time and way (the pace), the shield's time up beside the walk and of it "left up" (in use, not the
// guard's, no reaction), the forgotten shields (the guard's up and then nobody's, the use going on), those a reaction left up at
// its end (a reaction's up and then nobody's), those the guard took
// again, wedge2's lowerings (the `wedge2` event) and wedge1's at a wedge, the wedged plans; the arrows' hits (the shield up or
// down), the blocks (the shield's sound at the bot), the reactions; deaths and the lowest health.
// One MEASURE line a rep, a SUMMARY line an arm and case at the end. Not asserted (a measurement).
// Run: WEDGE2=flat npx tsx tools/coordinator/lockrun.ts 5 "wedge2 drill" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/wedge2.itest.ts
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { walkingNow } from "./farBlaze";
import { soundName } from "./hearing";
import { forgetMobs } from "./mobKnown";
import { OPEN, VANILLA, setPerception } from "./perception";
import { reactingOf, setReacting } from "./reacting";
import { guardUp, readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";
import { usingItem } from "./useSlow";
import { wedgeKnobs } from "./wedge";

const CASES = (process.env.WEDGE2 ?? "flat,skeleton").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.WEDGE2_REPS ?? 4));
const ARMS = (process.env.WEDGE2_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const WALK_MS = Number(process.env.WEDGE2_WALK_MS ?? 150_000);
const LEGS = Math.max(1, Number(process.env.WEDGE2_LEGS ?? 3));
const TAG = "wedge2";

let arena: Arena;
let deaths = 0;
const r1 = (n: number): number => Math.round(n * 10) / 10;
const knobsWere = { ...wedgeKnobs };
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("Wedge2");
  setPerception(arena.bot, VANILLA);
  console.log(`${TAG}: arms ${ARMS.join(",")}, cases ${CASES.join(",")}, ${REPS} reps`);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  arena.bot.on("death", () => {
    deaths += 1;
  });
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  Object.assign(wedgeKnobs, knobsWere);
  if (arena) setPerception(arena.bot, OPEN);
  await ow(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The run's mid-game kit (shotSight20c4.itest.ts's). */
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

/** The case's places: the bot's start (its yaw: Minecraft's, -90 east), the walk's end, the skeleton. */
function placesOf(name: string): { bot: Place; yaw: number; to: Place; mob: Place | null } {
  const o = arena.origin;
  const p = (dx: number, dy: number, dz: number): Place => ({ x: o.x + dx + 0.5, y: o.y + dy, z: o.z + dz + 0.5 });
  if (name === "flat") return { bot: p(-9, 0, 0), yaw: -90, to: p(9, 0, 0), mob: null };
  if (name === "skeleton") return { bot: p(-5, 0, 0), yaw: -90, to: p(10, 0, 0), mob: p(-11, 0, 0) };
  throw new Error(`no case ${name}`);
}

/** The skeleton's wall: two thick (x -2..-1) and full high across the arena's width; the plugin digs its way through it. */
async function layWall(): Promise<void> {
  const o = arena.origin;
  await ow(`fill ${o.x - 2} ${o.y} ${o.z - 12} ${o.x - 1} ${o.y + 8} ${o.z + 12} minecraft:stone`);
}

async function summonSkeleton(at: Place): Promise<void> {
  await summonArmed(ow, `summon minecraft:skeleton ${at.x} ${at.y} ${at.z} {PersistenceRequired:1b,CanPickUpLoot:0b,Tags:["${TAG}"],equipment:{mainhand:{id:"minecraft:bow",count:1}}}`);
  await ow(`effect give @e[tag=${TAG}] minecraft:fire_resistance infinite 0 true`);
  await ow(`attribute @e[tag=${TAG},limit=1] minecraft:movement_speed base set 0`);
}

interface Out {
  case: string;
  arm: string;
  died: boolean;
  lowest: number;
  lost: number;
  legs: number;
  legsOk: number;
  legS: number[];
  walkedS: number;
  way: number;
  upWalkingS: number;
  leftUpWalkingS: number;
  forgotten: number;
  /** A reaction's shield up and then nobody's at its end, the use going on. */
  leftByReaction: number;
  /** Arrow hits with the shield left up by nobody (not the guard's, no reaction). */
  hitsLeft: number;
  taken: number;
  lowered: number;
  wedge1: number;
  wedged: number;
  hits: number;
  hitsUp: number;
  blocked: number;
  /** Arrows seen to spawn within 24 of the bot (the skeleton's shots), and of them while the shield was left up by nobody. */
  arrows: number;
  arrowsLeft: number;
  /** Seconds of the legs a reaction held the body (the program waits for it). */
  reactS: number;
  reactions: string;
  log: string[];
  seconds: number;
}

async function runRep(name: string, arm: string, rep: number): Promise<Out> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "the respawn", 20000);
  await arena.reset();
  await kit();
  const places = placesOf(name);
  const skeleton = name === "skeleton";
  const setBack = async (): Promise<void> => {
    await ow(`tp {bot} ${places.bot.x} ${places.bot.y} ${places.bot.z} ${places.yaw} 0`);
    await eventually(() => bot.entity.position.distanceTo(new Vec3(places.bot.x, places.bot.y, places.bot.z)) < 0.8 && bot.entity.onGround, "the bot in its place", 15000);
  };
  await setBack();
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and food", 8000);
  forgetMobs(bot);
  // "line": main as merged (wedge1's knobs as they are, the walk's lowering off); "fix": on.
  wedgeKnobs.shieldOnWalk = arm === "fix";
  setPerception(bot, VANILLA);
  if (skeleton) await layWall();
  await sleep(500);
  const mob = (): boolean => Object.values(bot.entities).some((e) => e.name === "skeleton" && !!e.position && !!places.mob && e.position.distanceTo(new Vec3(places.mob.x, places.mob.y, places.mob.z)) < 4);
  if (places.mob) {
    await summonSkeleton(places.mob);
    await eventually(mob, "the skeleton", 5000);
  }
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const deaths0 = deaths;
  const out: Out = { case: name, arm, died: false, lowest: bot.health, lost: 0, legs: 0, legsOk: 0, legS: [], walkedS: 0, way: 0, upWalkingS: 0, leftUpWalkingS: 0, forgotten: 0, leftByReaction: 0, hitsLeft: 0, taken: 0, lowered: 0, wedge1: 0, wedged: 0, hits: 0, hitsUp: 0, blocked: 0, arrows: 0, arrowsLeft: 0, reactS: 0, reactions: "", log: [], seconds: 0 };
  const reactions: Record<string, number> = {};
  const log = (s: string): void => void out.log.push(`${sec().toFixed(2)} ${s}`);
  let current: string | null = null;
  let legOn = false;
  const onSound = (p: Record<string, unknown>): void => {
    if (!bot.entity) return;
    const s = (soundName(bot, p.sound as never, p.soundId as number | undefined) ?? "").replace(/^minecraft:/, "");
    const point = { x: Number(p.x) / 8, y: Number(p.y) / 8, z: Number(p.z) / 8 };
    if (/shield\.block/.test(s) && Math.hypot(point.x - bot.entity.position.x, point.z - bot.entity.position.z) <= 2) {
      out.blocked += 1;
      log(`BLOCK ${current ?? "none"}`);
    }
  };
  const onArrow = (e: { name?: string; position?: Vec3 }): void => {
    if (e.name !== "arrow" || !e.position || !bot.entity?.position || e.position.distanceTo(bot.entity.position) > 24) return;
    out.arrows += 1;
    const left = usingItem(bot) && !guardUp(bot) && reactingOf(bot) === null;
    if (left) out.arrowsLeft += 1;
    const yaw = bot.entity.yaw;
    const look = { x: -Math.sin(yaw), z: -Math.cos(yaw) };
    const to = { x: e.position.x - bot.entity.position.x, z: e.position.z - bot.entity.position.z };
    const off = Math.round((Math.acos(Math.max(-1, Math.min(1, (look.x * to.x + look.z * to.z) / Math.max(1e-6, Math.hypot(to.x, to.z))))) * 180) / Math.PI);
    log(`ARROW ${r1(e.position.distanceTo(bot.entity.position))} off, ${off} deg off the look, shield ${usingItem(bot) ? (guardUp(bot) ? "guard" : left ? "left" : "up") : "down"}, ${walkingNow(bot) ? "walking" : "standing"}, ${current ?? "none"}`);
  };
  const onDamage = (p: Record<string, unknown>): void => {
    if (p.entityId !== bot.entity?.id) return;
    const direct = bot.entities[Number(p.sourceDirectId ?? 0) - 1];
    if (direct?.name === "arrow") {
      out.hits += 1;
      if (bot.usingHeldItem) out.hitsUp += 1;
      if (bot.usingHeldItem && !guardUp(bot) && reactingOf(bot) === null) out.hitsLeft += 1;
    }
    log(`HURT ${direct?.name ?? "-"} h ${r1(bot.health)} shield ${bot.usingHeldItem ? (guardUp(bot) ? "guard" : "up") : "down"}, ${walkingNow(bot) ? "walking" : "standing"}, ${current ?? "none"}`);
  };
  const onStart = (d: { name: string; why: string }): void => {
    current = d.name;
    reactions[d.name] = (reactions[d.name] ?? 0) + 1;
    log(`START ${d.name} h ${r1(bot.health)}: ${String(d.why).slice(0, 160)}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    current = null;
    log(`END ${d.name}: ${String(d.outcome ?? "").slice(0, 160)}`);
  };
  const onWedge2 = (words: unknown): void => {
    out.lowered += 1;
    log(`WEDGE2 ${String(words)}`);
  };
  const onWedge1 = (words: unknown): void => {
    out.wedge1 += 1;
    log(`WEDGE1 ${String(words)}`);
  };
  const onWedged = (): void => {
    out.wedged += 1;
  };
  let healthWas = bot.health;
  const onHealth = (): void => {
    if (bot.health < healthWas) out.lost += healthWas - bot.health;
    healthWas = bot.health;
    if (bot.health > 0) out.lowest = Math.min(out.lowest, bot.health);
  };
  let tickAt = Date.now();
  let was: "guard" | "left" | "down" | "other" = "down";
  const onTick = (): void => {
    if (!bot.entity?.position) return;
    const now = Date.now();
    const dt = (now - tickAt) / 1000;
    tickAt = now;
    const using = usingItem(bot);
    const state = !using ? "down" : guardUp(bot) ? "guard" : reactingOf(bot) !== null ? "other" : "left";
    if (legOn && using) out.upWalkingS += dt;
    if (legOn && reactingOf(bot) !== null) out.reactS += dt;
    if (legOn && state === "left") out.leftUpWalkingS += dt;
    if (was === "guard" && state === "left") {
      out.forgotten += 1;
      log(`FORGOTTEN the guard's shield up by nobody now${bot.targetDigBlock ? ` (the dig of ${bot.targetDigBlock.name})` : ""}`);
    }
    if (was === "other" && state === "left") {
      out.leftByReaction += 1;
      log("LEFT a reaction's shield up by nobody at its end");
    }
    if (was === "left" && state === "guard") {
      out.taken += 1;
      log("TAKEN the shield left up is the guard's again");
    }
    was = state;
  };
  const client = bot._client as unknown as { on(e: string, f: (p: Record<string, unknown>) => void): void; removeListener(e: string, f: (p: Record<string, unknown>) => void): void };
  bot.on("physicsTick", onTick);
  bot.on("health", onHealth);
  bot.on("entitySpawn", onArrow as never);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("wedge2" as never, onWedge2 as never);
  bot.on("wedge1" as never, onWedge1 as never);
  bot.on("wedged_replan" as never, onWedged as never);
  client.on("sound_effect", onSound);
  client.on("damage_event", onDamage);
  let over = false;
  arena.body.reflexes.start();
  const model = (async (): Promise<void> => {
    let i = 0;
    while (!over && deaths === deaths0 && (!skeleton || out.legs < LEGS)) {
      if (i > 0) {
        if (!skeleton) break;
        await setBack().catch(() => undefined);
        await layWall().catch(() => undefined);
        // A fresh skeleton every leg (one that had lost the bot at the leg's end shot no more: the record's section 6.2).
        if (places.mob) {
          await ow(`kill @e[tag=${TAG}]`).catch(() => undefined);
          await summonSkeleton(places.mob).catch(() => undefined);
          await eventually(mob, "the skeleton", 5000).catch(() => undefined);
        }
        await sleep(300);
        if (over) break;
      }
      // flat: the shield raised before the call and left up by nobody (no guard, no reaction holds it).
      if (!skeleton) {
        bot.activateItem(true);
        await eventually(() => usingItem(bot), "the shield up", 3000);
        log(`the shield up, left by nobody (guard ${guardUp(bot)})`);
      }
      const to = places.to;
      const from = bot.entity.position.clone();
      const t = Date.now();
      legOn = true;
      const r = await arena.body.runProgram(`await mc.goTo({x: ${to.x}, y: ${to.y}, z: ${to.z}}, {range: 1, timeoutMs: 45000}); return 1;`, { timeoutMs: 60_000 }).catch((error: unknown) => ({ status: "error", error: String(error) }));
      legOn = false;
      const s1 = (Date.now() - t) / 1000;
      const way = from.distanceTo(bot.entity.position);
      const status = (r as { status: string }).status;
      if (!over) {
        out.legs += 1;
        if (status === "ok") {
          out.legsOk += 1;
          out.legS.push(r1(s1));
          out.walkedS += s1;
          out.way += way;
        }
        log(`LEG ${i}: ${status} in ${r1(s1)} s, ${r1(way)} blocks${status === "ok" ? "" : ` (${JSON.stringify((r as { error?: unknown }).error ?? "").slice(0, 200)})`}`);
      }
      if (over) break;
      i += 1;
    }
  })();
  try {
    while (sec() * 1000 < (skeleton ? WALK_MS : 70_000) && deaths === deaths0) {
      if (out.legs >= (skeleton ? LEGS : 1)) break;
      await sleep(100);
    }
  } finally {
    over = true;
    out.seconds = r1(sec());
    out.died = deaths !== deaths0;
    arena.body.reflexes.stop();
    arena.body.interrupt("the rep's end");
    await Promise.race([model, sleep(8000)]);
    await arena.body.reflexes.settled().catch(() => undefined);
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("health", onHealth);
    bot.removeListener("entitySpawn", onArrow as never);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("wedge2" as never, onWedge2 as never);
    bot.removeListener("wedge1" as never, onWedge1 as never);
    bot.removeListener("wedged_replan" as never, onWedged as never);
    client.removeListener("sound_effect", onSound);
    client.removeListener("damage_event", onDamage);
    if (usingItem(bot)) bot.deactivateItem();
    await ow(`kill @e[tag=${TAG}]`).catch(() => undefined);
    if (out.died) await eventually(() => bot.health > 0 && !!bot.entity, "the respawn", 20000).catch(() => undefined);
  }
  out.upWalkingS = r1(out.upWalkingS);
  out.leftUpWalkingS = r1(out.leftUpWalkingS);
  out.lost = r1(out.lost);
  out.reactions = Object.entries(reactions).map(([k, v]) => `${k} ${v}`).join(", ") || "-";
  void rep;
  return out;
}

function measureLine(o: Out, rep: number): string {
  const pace = o.walkedS > 0 ? r1(o.way / o.walkedS) : 0;
  return `MEASURE ${TAG} ${o.case} ${o.arm} rep ${rep}: died ${o.died}, lowest ${r1(o.lowest)}, lost ${o.lost}, legs ${o.legsOk}/${o.legs} (${o.legS.join("/")} s; in reactions ${r1(o.reactS)} s) pace ${pace}, shield up beside the walk ${o.upWalkingS} s (left up by nobody ${o.leftUpWalkingS} s), forgotten ${o.forgotten}, left by a reaction ${o.leftByReaction}, taken by the guard ${o.taken}, wedge2 lowered ${o.lowered}, wedge1 ${o.wedge1}, wedged ${o.wedged}, hits ${o.hits} (shield up ${o.hitsUp}, of them left up ${o.hitsLeft}), blocked ${o.blocked}, arrows ${o.arrows} (shield left up ${o.arrowsLeft}), reactions ${o.reactions}, ${o.seconds} s`;
}

test("wedge2: walks with a shield left up by nobody, the line against the fix", { timeout: 4 * 3600_000 }, async () => {
  const all: Out[] = [];
  for (const name of CASES) {
    for (let rep = 1; rep <= REPS; rep++) {
      for (const arm of rep % 2 === 1 ? ARMS : [...ARMS].reverse()) {
        const o = await runRep(name, arm, rep);
        all.push(o);
        for (const line of o.log) console.log(`  ${name} ${arm} ${rep} ${line}`);
        console.log(measureLine(o, rep));
      }
    }
  }
  for (const name of CASES) {
    for (const arm of ARMS) {
      const os = all.filter((o) => o.case === name && o.arm === arm);
      const sum = (f: (o: Out) => number): number => r1(os.reduce((a, o) => a + f(o), 0));
      const walked = sum((o) => o.walkedS);
      const legs = os.flatMap((o) => o.legS);
      console.log(`SUMMARY ${TAG} ${name} ${arm} (${os.length} reps): died ${os.filter((o) => o.died).length}, legs ${sum((o) => o.legsOk)}/${sum((o) => o.legs)} (${legs.join("/")} s; in reactions ${sum((o) => o.reactS)} s; the time of all legs ${sum((o) => o.seconds)} s) pace ${walked > 0 ? r1(sum((o) => o.way) / walked) : 0}, shield up beside the walk ${sum((o) => o.upWalkingS)} s (left up by nobody ${sum((o) => o.leftUpWalkingS)} s), forgotten ${sum((o) => o.forgotten)}, left by a reaction ${sum((o) => o.leftByReaction)}, taken ${sum((o) => o.taken)}, wedge2 lowered ${sum((o) => o.lowered)}, wedge1 ${sum((o) => o.wedge1)}, wedged ${sum((o) => o.wedged)}, hits ${sum((o) => o.hits)} (shield up ${sum((o) => o.hitsUp)}, of them left up ${sum((o) => o.hitsLeft)}), blocked ${sum((o) => o.blocked)}, arrows ${sum((o) => o.arrows)} (shield left up ${sum((o) => o.arrowsLeft)}), lost ${sum((o) => o.lost)}, lowest ${Math.min(...os.map((o) => o.lowest))}`);
    }
  }
});
