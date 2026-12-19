// Round below1 on the server (docs/phases/below1.md; ghastHitBack.ts belowKnobs): tobyclara2 run 04's death (the Nether, 2026-12-12,
// the last recording's piece at 377.5 to 388.8 s; a golden helmet, iron chest, legs and boots, a shield in the off hand, an iron
// sword, the fortress search bridging). The bot stood at the north edge of its bridge's end, (-715.5, 65, -45.14), over a drop of
// 15 (no span of span1's: a fall there is outlived); a ghast 31 east and 30 below shot its third ball, which came up from below the
// edge at 42 degrees. ghast_away found no cell aside and no way out of its sight, and its hit back (10h's, no option) gave "no swing:
// it never came within reach, nearest 1.8 from the eyes": every look on the ball was further down than MAX_DOWN. The ball burst at the
// bot's head and its push threw it off the bridge (15 down, 17.9 to 1.9); the ghast's next ball killed it.
// The place: the fixture below1-tc04-bridge (replaySite.ts: the run's recording at 377 s, the box x -725..-676, y 28..72, z -72..-35,
// the ball's whole way and the ghast in it), laid where it lies in the test server's Nether once, under a lid of netherrack and in
// a shell of barrier round its sides and floor (the test world's lava kept out), patched back before every rep.
//
// Each rep: the bot at the run's stand, its look on the ghast, the run's kit (cobblestone in the hand), health 20, a program standing
// (mc.wait), the vanilla profile; the ghast still (no AI, silent) where it shot, its cries and warn by playsound, then its ball made
// where the run's was made, with the run's first motion (0.1 a tick, up at 42 degrees) and acceleration. mob_griefing off (the burst
// leaves the bridge; its push is the same), difficulty easy (the runs' worlds). Watched BELOW1_MS (7 s): the reactions and their words
// (the hit back's), the hurts, the falls, the deaths, the lowest health, the ball's nearest to the bot's middle and whether it went
// back off, the burst's distance from the bot, the ghast hurt.
// Arms (BELOW1_ARM): line, belowKnobs.rising off; fix, on. BELOW1_REPS (default 6).
// Run (one server-test job, a test server of its own):
//   BELOW1_ARM=line BELOW1_REPS=6 npm run test:file -- src/body/below1.itest.ts
import { after, before, beforeEach, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { DAMAGE_TYPES } from "../eval/hits";
import { setEndRun } from "./bowLock";
import { recordFalls, type FallRecord } from "./fallLog";
import { belowKnobs } from "./ghastHitBack";
import { forgetMobs } from "./mobKnown";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { forgetShotsHeard } from "./shotSight";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, unloadSite } from "./testing/siteFixture";

const REPS = Number(process.env.BELOW1_REPS ?? 6);
const ARM = (process.env.BELOW1_ARM ?? "fix").trim().toLowerCase();
const CASE_MS = Number(process.env.BELOW1_MS ?? 7000);
const TAG = "below1";

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const r2 = (n: number): number => Math.round(n * 100) / 100;
let deaths = 0;
const falls: FallRecord[] = [];
let griefing: string | null = null;
let lastEnd = 0;
/** No rep within the one before's dodge memory (9t's 15 s, 12b's pin 20 s): span1's wait. */
const QUIET_MS = 21000;

const SITE = readSite("below1-tc04-bridge");
const K = SITE.kept;
const BOX = `x=${K.x0},y=${K.y0},z=${K.z0},dx=${K.x1 - K.x0},dy=${K.y1 - K.y0 + 12},dz=${K.z1 - K.z0}`;
const LID_Y = K.y1 + 1;
/** Where the bot waits while the place is patched: on the lid over the bridge, in a room of glass (the test world's ground over the lid). */
const PARK = { x: -715.5, y: LID_Y + 1, z: -44.5 };
const ROOM = `-718 ${LID_Y} -47 -713 ${LID_Y + 4} -42`;
/** The bridge's end and its way back east (cobblestone, then netherrack), the ground 15 under the end. */
const LAID: Array<[number, number, number, string]> = [[-716, 64, -45], [-716, 64, -44], [-716, 64, -43], [-715, 64, -42], [-717, 64, -42]].map(([x, y, z]) => [x, y, z, "cobblestone"] as [number, number, number, string]).concat([[-714, 64, -42, "netherrack"], [-704, 64, -42, "netherrack"], [-716, 48, -46, "netherrack"]]);
/** The run's stand at the third ball (sneaking at the north edge of the end), its look on the ghast. */
const START = { x: -715.5, y: 65, z: -45.14 };
const YAW = -120;
const PITCH = 40;
/** The ghast where it shot the third ball (rec 377.5 s), and the ball as it was made: its feet and its first motion. */
const GHAST = { x: -684.33, y: 34.47, z: -62.8 };
const BALL = { x: -687.82, y: 36.97, z: -60.84 };
const MOTION = [-0.0644, 0.0673, 0.0365];

/** run 04's kit at the third ball (its last state; the worn pieces as worn as there). */
const KIT: Array<[string, number]> = [
  ["cooked_mutton", 8], ["oak_boat", 1], ["netherrack", 64], ["crafting_table", 1], ["cobblestone", 21], ["iron_sword[damage=32]", 1], ["cooked_chicken", 11],
  ["soul_soil", 2], ["netherrack", 64], ["netherrack", 64], ["netherrack", 55], ["oak_log", 27], ["quartz", 1], ["oak_door", 3], ["oak_planks", 7], ["water_bucket", 1],
  ["white_wool", 2], ["flint_and_steel", 1], ["iron_ingot", 10], ["feather", 20], ["furnace", 1], ["bone", 4], ["cooked_porkchop", 24], ["arrow", 3], ["gold_ingot", 5],
  ["iron_pickaxe", 1], ["iron_helmet", 1], ["diorite", 8], ["stick", 2], ["stone_pickaxe", 1], ["flint", 5], ["shield", 2]
];

before(async () => {
  arena = await openArena("Below1Bot");
  useArena(arena);
  recordFalls(arena.bot, (fall) => falls.push(fall));
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  setEndRun(arena.bot, true);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  const was = await arena.cmd("gamerule mob_griefing");
  griefing = /true/.test(was) ? "true" : "false";
  await arena.cmd("gamerule mob_griefing false");
  await nether(`forceload add ${K.x0 - 1} ${K.z0 - 1} ${K.x1 + 1} ${K.z1 + 1}`);
  for (let tries = 0; ; tries++) {
    const out = await nether(`fill ${K.x0 - 1} ${LID_Y} ${K.z0 - 1} ${K.x1 + 1} ${LID_Y} ${K.z1 + 1} minecraft:netherrack`).catch((e: unknown) => String(e));
    if (!/not loaded|unloaded/i.test(out) || tries >= 60) break;
    await sleep(1000);
  }
  // The shell of barrier round the box's sides and under its floor.
  for (const f of [
    `${K.x0 - 1} ${K.y0 - 1} ${K.z0 - 1} ${K.x1 + 1} ${K.y0 - 1} ${K.z1 + 1}`,
    `${K.x0 - 1} ${K.y0} ${K.z0 - 1} ${K.x0 - 1} ${K.y1} ${K.z1 + 1}`,
    `${K.x1 + 1} ${K.y0} ${K.z0 - 1} ${K.x1 + 1} ${K.y1} ${K.z1 + 1}`,
    `${K.x0} ${K.y0} ${K.z0 - 1} ${K.x1} ${K.y1} ${K.z0 - 1}`,
    `${K.x0} ${K.y0} ${K.z1 + 1} ${K.x1} ${K.y1} ${K.z1 + 1}`
  ]) {
    await nether(`fill ${f} minecraft:barrier`);
  }
  await nether(`fill ${ROOM} minecraft:glass hollow`);
  const t0 = Date.now();
  await laySite(nether, SITE);
  console.log(`${TAG}: laid run 04's bridge in ${Math.round((Date.now() - t0) / 1000)} s`);
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  belowKnobs.rising = true;
  if (arena) {
    setPerception(arena.bot, OPEN);
    setEndRun(arena.bot, false);
  }
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  if (griefing) await arena?.cmd(`gamerule mob_griefing ${griefing}`).catch(() => undefined);
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  await unloadSite(nether, SITE).catch(() => undefined);
  await nether(`forceload remove ${K.x0 - 1} ${K.z0 - 1} ${K.x1 + 1} ${K.z1 + 1}`).catch(() => undefined);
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
  forgetShotsHeard(arena.bot);
  forgetMobs(arena.bot);
  belowKnobs.rising = ARM !== "line";
});

async function toPlace(p: Vec3Like, yaw: number, pitch = 0): Promise<void> {
  const bot = arena.bot;
  await nether(`tp ${bot.username} ${p.x} ${p.y} ${p.z} ${yaw} ${pitch}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - p.x) < 0.05 && Math.abs(bot.entity.position.z - p.z) < 0.05, "at the place", 30000);
}

async function patchThePlace(): Promise<void> {
  const bot = arena.bot;
  await toPlace(PARK, 0);
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z)) && !!bot.blockAt(new Vec3(x, K.y1, z))), "the place's chunks at the client", 30000);
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  await sleep(1000);
  const set = await patchSite(nether, SITE, (p) => bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: patched ${set.join("+")} cells`);
  await eventually(() => LAID.every(([x, y, z, name]) => bot.blockAt(new Vec3(x, y, z))?.name === name), "the place laid", 8000);
}

async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [slot, item] of [["head", "golden_helmet[damage=8]"], ["chest", "iron_chestplate[damage=10]"], ["legs", "iron_leggings[damage=9]"], ["feet", "iron_boots[damage=10]"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  for (const [item, n] of KIT) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield[damage=13]");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.items().some((i) => i.name === "iron_sword") && bot.inventory.items().some((i) => i.name === "cooked_porkchop" && i.count === 24), "the kit on", 10000);
  const held = bot.inventory.items().find((i) => i.name === "cobblestone");
  if (held) await bot.equip(held, "hand");
  await eventually(() => bot.heldItem?.name === "cobblestone", "cobblestone in the hand", 4000);
}

async function vitals(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000);
  await arena.cmd("effect clear {bot}");
}

async function bridgeCase(rep: number): Promise<void> {
  const bot = arena.bot;
  await patchThePlace();
  await kit();
  // Sneaking at the edge (the run's stand holds the body by 0.16 of its width) until the reflexes start.
  bot.setControlState("sneak", true);
  for (let tries = 1; ; tries++) {
    await toPlace(START, YAW, PITCH);
    const grounded = await eventually(() => bot.entity.onGround, "on the ground", 5000).then(() => true, () => false);
    if (grounded && bot.entity.position.y > 64.9) break;
    if (tries >= 3) throw new Error("not on the bridge's end after three teleports");
    await sleep(2000);
  }
  await vitals();
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  await nether(`summon minecraft:ghast ${GHAST.x} ${GHAST.y} ${GHAST.z} {NoAI:1b,PersistenceRequired:1b,Silent:1b,Tags:["${TAG}"]}`);
  let ghast: Entity | undefined;
  await eventually(() => !!(ghast = Object.values(bot.entities).find((e) => e.name === "ghast" && e.position.distanceTo(new Vec3(GHAST.x, GHAST.y, GHAST.z)) < 1.5)), "the ghast at the client", 10000);
  while (Date.now() < lastEnd + QUIET_MS) await sleep(200);
  const feet = bot.entity.position.clone();
  console.log(`${TAG}: ${ARM} ${rep} at (${r2(feet.x)},${r2(feet.y)},${r2(feet.z)}) h${r1(bot.health)}, the ghast #${ghast!.id}`);
  const program = arena.body.runProgram("await mc.wait(30000); return 'waited';", { timeoutMs: 35000 }).catch(() => null);
  await sleep(300);
  arena.body.reflexes.start();
  bot.setControlState("sneak", false);
  const sound = (s: string): Promise<string> => nether(`playsound minecraft:entity.ghast.${s} hostile @a ${GHAST.x} ${GHAST.y + 2} ${GHAST.z} 10 1`);
  await sound("ambient");
  await sleep(1500);
  await sound("warn");
  await sleep(500);
  // Watched from the shot on.
  const t0 = Date.now();
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}s`;
  const where = (): string => (bot.entity?.position ? `(${r2(bot.entity.position.x)},${r1(bot.entity.position.y)},${r2(bot.entity.position.z)})` : "?");
  const deaths0 = deaths;
  const falls0 = falls.length;
  const started: string[] = [];
  const ended: string[] = [];
  const hurts: string[] = [];
  let minHealth = bot.health;
  let lowest = bot.entity.position.y;
  let ballId: number | null = null;
  let ballNear = Infinity;
  let ballNearAt = "";
  let ballLast = Infinity;
  let ghastHurt = 0;
  let explosion = "";
  const onSpawn = (e: Entity): void => {
    if (e.name === "fireball" && ballId === null) ballId = e.id;
  };
  const onStart = (d: { name: string; why: string }): void => void started.push(`${at()} ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 260)}`);
  const onEnd = (d: { name: string; outcome: string }): void => void ended.push(`${at()} ${d.name} ${where()}: ${String(d.outcome).slice(0, 320)}`);
  const onTick = (): void => {
    if (!bot.entity?.position) return;
    lowest = Math.min(lowest, bot.entity.position.y);
    if (bot.health > 0) minHealth = Math.min(minHealth, bot.health);
    const e = ballId === null ? undefined : bot.entities[ballId];
    if (e?.position) {
      const d = e.position.offset(0, 0.5, 0).distanceTo(bot.entity.position.offset(0, 0.9, 0));
      ballLast = d;
      if (d < ballNear) {
        ballNear = d;
        ballNearAt = `${at()} bot ${where()} ${bot.entity.onGround ? "g" : "a"}`;
      }
    }
  };
  const client = (bot as unknown as { _client: { on(e: string, f: (p: Record<string, unknown>) => void): void; removeListener(e: string, f: (p: Record<string, unknown>) => void): void } })._client;
  const onDamage = (p: Record<string, unknown>): void => {
    if (ghast && p.entityId === ghast.id) {
      ghastHurt += 1;
      return;
    }
    if (!bot.entity || p.entityId !== bot.entity.id) return;
    const t = at();
    const pos = where();
    setTimeout(() => hurts.push(`${t} ${DAMAGE_TYPES[p.sourceTypeId as number] ?? p.sourceTypeId} at ${pos} h${r1(bot.health)}`), 150);
  };
  const onExplosion = (p: Record<string, unknown>): void => {
    const c = (p.center ?? p) as { x?: number; y?: number; z?: number };
    if (typeof c.x !== "number" || !bot.entity?.position) return;
    const d = new Vec3(c.x, c.y ?? 0, c.z ?? 0).distanceTo(bot.entity.position.offset(0, 0.9, 0));
    explosion ||= `${at()} ${r1(d)} from the bot's middle at (${r1(c.x)},${r1(c.y ?? 0)},${r1(c.z ?? 0)})`;
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("physicsTick", onTick);
  bot.on("entitySpawn", onSpawn as never);
  client.on("damage_event", onDamage);
  client.on("explosion", onExplosion);
  await sound("shoot");
  await nether(`summon minecraft:fireball ${BALL.x} ${BALL.y} ${BALL.z} {Motion:[${MOTION.map((m) => `${m}d`).join(",")}],acceleration_power:0.1d,ExplosionPower:1b}`);
  while (Date.now() - t0 < CASE_MS && bot.health > 0) await sleep(100);
  await sleep(bot.health > 0 ? 500 : 1500);
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  arena.body.interrupt?.("the case's end");
  await Promise.race([program, sleep(3000)]);
  lastEnd = Date.now();
  bot.removeListener("reaction_start" as never, onStart as never);
  bot.removeListener("reaction_end" as never, onEnd as never);
  bot.removeListener("physicsTick", onTick);
  bot.removeListener("entitySpawn", onSpawn as never);
  client.removeListener("damage_event", onDamage);
  client.removeListener("explosion", onExplosion);
  const died = deaths > deaths0;
  const fell = falls.slice(falls0).filter((f) => f.blocks >= 2).map((f) => `${f.blocks} from (${r1(f.from.x)},${r1(f.from.y)},${r1(f.from.z)}) to (${r1(f.to.x)},${r1(f.to.y)},${r1(f.to.z)}) into ${f.landedIn}`);
  const hitBack = ended.find((l) => / ghast_away .*(hit back with|swung at it|no swing)/.test(l) || / hit_back /.test(l)) ?? null;
  const data = {
    died,
    fell: fell.some((f) => Number(f.split(" ")[0]) >= 3),
    falls: fell,
    healthLost: r1(20 - minHealth),
    lowestY: r1(lowest),
    swing: hitBack === null ? "none" : /hit back with/.test(hitBack) ? "sent back" : /swung at it/.test(hitBack) ? "swung, burst" : /no swing/.test(hitBack) ? "no swing" : "?",
    fireballHurt: hurts.some((h) => /fireball|explosion/.test(h)),
    ballNear: Number.isFinite(ballNear) ? r1(ballNear) : null,
    ballNearAt,
    ballLast: Number.isFinite(ballLast) ? r1(ballLast) : null,
    sentOff: Number.isFinite(ballLast) && ballLast >= ballNear + 4,
    explosion,
    ghastHurt,
    end: bot.entity?.position ? where() : null,
    started,
    ended,
    hurts
  };
  console.log(`MEASURE ${TAG} ${ARM} bridge ${rep} ${JSON.stringify(data)}`);
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  if (died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

test(`bridge: run 04's ball from a ghast 30 below, up past the bridge's end (${ARM})`, async () => {
  for (let rep = 1; rep <= REPS; rep++) await bridgeCase(rep);
});
