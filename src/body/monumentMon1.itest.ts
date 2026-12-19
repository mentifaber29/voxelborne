// mon1 drills (docs/phases/mon1.md) at the tests' world's ocean monument (3936, 11456): its blocks' chunks x 3904..3968,
// z 11424..11488, its three elders as the world made them (monumentFactsMon1.itest.ts), six guardians summoned fresh over its
// roof each rep (the world's own ones killed first; the elders kept), day, the r3-ocean-stronghold kit (iron armour, iron
// sword, iron and stone pickaxes, 3 oak doors, cobblestone, food). In the vanilla profile, the reflexes on. Each rep starts the
// bot in the water at WEST (3790.5, 11456.5), 79 west of the zone (its elders' 50 at x 3869) and 146 from the middle.
//   line: monumentKnobs all off (4o2's line);  fix: all on.
// Parts (MON1_PARTS, default "end,round,fatigue"; "down" on its own, it is long):
//   end (part 1): mc.goTo({x: 3936, z: 11456}), the monument's middle, by boat (one carried) and swimming ({boat: false}), then
//        20 s held: where it ended, where the bot got out of the boat, the guardians' hits, the lowest health, deaths, the
//        Mining Fatigue got. MON1_REPS_END (6) each way and arm.
//   down (part 2): mc.findStronghold with its point preset under the monument's middle (the start's column (3936, 11456), the
//        scan down from the top: a point confirmed) and a room of stone bricks under it at y -24..-16 (the stronghold's
//        stand-in, out of the elders' 50), a boat carried, until a stronghold block is seen or MON1_DOWN_CAP minutes (line 8,
//        fix 15): where it went down, the lowest air, the doors set, the seal over the shaft, the effect, the hits, deaths,
//        the seconds to the bricks. The ground of the shaft, the tunnel and the stair is put back before each rep (their
//        boxes' air and the water under y 0 filled with stone, the room rebuilt). MON1_REPS_DOWN (4).
//   fatigue (part 3): Mining Fatigue III given (300 s) at WEST, then mc.goTo({x, y: 25, z}, {underWater: "dive"}) there (into
//        the sea bed under the bot) for at most 150 s, 20 s held: the observation's line, the dive's words, its seconds, the
//        lowest air and health, deaths. MON1_REPS_FATIGUE (2).
//   round (part 4): mc.goTo({x: 4082, z: 11456}) by boat from WEST, the straight way over the monument's middle: the effect,
//        the hits, the nearest an elder came, the samples in the zone, the blocks rowed, the seconds. MON1_REPS_ROUND (4).
// MON1_ARMS (default "line,fix"); MON1_WAYS (part 1's, default "boat,swim"); MON1_LOG=<file>: every line as it comes. Lines are printed as `MON1 ...`.
// Run: MON1_PARTS=end,round,fatigue npm run test:file -- --keep src/body/monumentMon1.itest.ts
import assert from "node:assert/strict";
import type { EventEmitter } from "node:events";
import fs from "node:fs";
import { after, before, test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { renderObservation } from "../brain/render";
import { fatigueOf, watchFatigue } from "./miningFatigue";
import { monumentKnobs, monumentNear } from "./monument";
import { observe } from "./observe";
import { OPEN, VANILLA, setPerception } from "./perception";
import { forgetStronghold, presetStrongholdPoint, strongholdTimes } from "./strongholdSearch";
import { forgetStrongholdSightings } from "./strongholdSight";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

let arena: Arena;
const PARTS = new Set((process.env.MON1_PARTS ?? "end,round,fatigue").split(",").map((s) => s.trim()));
const ARMS = (process.env.MON1_ARMS ?? "line,fix").split(",").map((s) => s.trim()) as Arm[];
const REPS_END = Number(process.env.MON1_REPS_END ?? 6);
const REPS_DOWN = Number(process.env.MON1_REPS_DOWN ?? 4);
const REPS_FATIGUE = Number(process.env.MON1_REPS_FATIGUE ?? 2);
const REPS_ROUND = Number(process.env.MON1_REPS_ROUND ?? 4);
const LOG = process.env.MON1_LOG;
const WAYS = (process.env.MON1_WAYS ?? "boat,swim").split(",").map((s) => s.trim()) as Array<"boat" | "swim">;
/** The reflexes on during each rep, as in a run (MON1_REFLEXES=off: off, as drill 1 and 2 ran). */
const REFLEXES = process.env.MON1_REFLEXES !== "off";
type Arm = "line" | "fix";

const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const fmt = (p: Vec3Like): string => `(${Math.round(p.x)}, ${Math.round(p.y)}, ${Math.round(p.z)})`;

/** The monument's middle, the sea's top cell, the start west of the zone and the target east of it (read on the server). */
const MON = { x: 3936, z: 11456 };
const TOP = 62;
const WEST = { x: 3790.5, z: 11456.5 };
const EAST = { x: 4082, z: 11456 };
/** The stronghold's stand-in under the middle: a room of stone bricks, its top at the reach's top there (y -16, the elders' wander kept). */
const ROOM = { minX: 3932, maxX: 3940, minY: -24, maxY: -16, minZ: 11452, maxZ: 11460 };
/** The point preset for the search: its start's column (corner + 4) is the monument's middle. */
const CORNER = { x: MON.x - 4, z: MON.z - 4 };
const GUARDIAN_SPOTS: Array<[number, number]> = [[-12, 0], [12, 0], [0, -12], [0, 12], [-20, -20], [20, 20]];
const KIT = [
  "minecraft:iron_pickaxe 1",
  "minecraft:stone_pickaxe 2",
  "minecraft:iron_axe 1",
  "minecraft:oak_door 3",
  "minecraft:iron_sword 1",
  "minecraft:cooked_beef 32",
  "minecraft:cobblestone 64",
  "minecraft:crafting_table 1",
  "minecraft:oak_planks 16"
];
const WEAR_IRON = ["head iron_helmet", "chest iron_chestplate", "legs iron_leggings", "feet iron_boots"].map((pair) => {
  const [slot, item] = pair.split(" ");
  return `item replace entity {bot} armor.${slot} with minecraft:${item}`;
});

const LINE = { endOut: false, descentOut: false, fatigue: false, boatRound: false };
const FIX = { endOut: true, descentOut: true, fatigue: true, boatRound: true };
const setArm = (arm: Arm): void => {
  Object.assign(monumentKnobs, arm === "line" ? LINE : FIX);
};

function say(t: { diagnostic(s: string): void }, line: string): void {
  t.diagnostic(line);
  if (LOG) fs.appendFileSync(LOG, `${line}\n`);
}

before(async () => {
  arena = await openArena("MonDrillBot");
  setPerception(arena.bot, VANILLA);
  watchFatigue(arena.bot);
  await ow(`forceload add ${MON.x - 84} ${MON.z - 16} ${MON.x + 12} ${MON.z + 16}`);
});

after(async () => {
  arena?.body.reflexes.stop();
  Object.assign(monumentKnobs, FIX);
  if (arena) setPerception(arena.bot, OPEN);
  await ow(`forceload remove ${MON.x - 84} ${MON.z - 16} ${MON.x + 12} ${MON.z + 16}`).catch(() => undefined);
  await arena?.cmd("effect clear {bot}").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The elders the bot knows of now. */
const elders = (bot: Bot): Vec3[] => Object.values(bot.entities).filter((e) => e.name === "elder_guardian").map((e) => e.position);
/** The nearest elder known, from the bot (Infinity: none known). */
const elderOff = (bot: Bot): number => r1(Math.min(Infinity, ...elders(bot).map((e) => e.distanceTo(bot.entity.position))));

/** The bot at a start in the water with the kit, the area clean, six guardians fresh over the roof. */
async function prepare(start: { x: number; z: number }, extra: string[] = []): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  arena.body.interrupt("mon1 drill: the next rep");
  await arena.body.reflexes.settled();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 30000);
  await arena.cmd("gamemode spectator {bot}");
  await ow(`tp ${bot.username} ${start.x} ${TOP + 3} ${start.z}`);
  await sleep(1500);
  await ow("time set day");
  for (const type of ["oak_boat", "item", "guardian", "drowned", "experience_orb"]) await ow(`kill @e[type=minecraft:${type},x=${MON.x},y=50,z=${MON.z},distance=..260]`);
  for (const [dx, dz] of GUARDIAN_SPOTS) {
    let y = 61;
    for (const cy of [61, 60, 59, 58]) {
      if (bot.blockAt(new Vec3(MON.x + dx, cy, MON.z + dz))?.name === "water") {
        y = cy;
        break;
      }
    }
    await ow(`summon minecraft:guardian ${MON.x + dx + 0.5} ${y} ${MON.z + dz + 0.5} {PersistenceRequired:1b}`);
  }
  await arena.cmd("clear {bot}");
  await arena.cmd("effect clear {bot}");
  for (const c of WEAR_IRON) await arena.cmd(c);
  for (const item of [...KIT, ...extra]) await arena.cmd(`give {bot} ${item}`);
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await ow(`tp ${bot.username} ${start.x} ${TOP + 1} ${start.z}`);
  await arena.cmd("gamemode survival {bot}");
  await sleep(2500);
  await arena.cmd("effect clear {bot}");
  await eventually(() => bot.health >= 19.5, "healed", 10000).catch(() => undefined);
  if (REFLEXES) arena.body.reflexes.start();
}

interface Watch {
  hits: Array<{ by: string; type: number; at: Vec3Like; inZone: boolean; health: number }>;
  lowest: number;
  lowestAir: number;
  died: boolean;
  fatigueAt?: number;
  outs: Array<{ at: Vec3Like; inZone: boolean; elder: number }>;
  boat: string[];
  zoneSamples: number;
  nearestElder: number;
  doorsSet: number;
  stop(): void;
}

/** What happens to the bot from now on: the hits and by whom, the lowest health and air, a death, the effect, getting out. */
function watch(bot: Bot): Watch {
  const t0 = Date.now();
  const w: Watch = { hits: [], lowest: bot.health, lowestAir: bot.oxygenLevel ?? 20, died: false, outs: [], boat: [], zoneSamples: 0, nearestElder: Infinity, doorsSet: 0, stop: () => undefined };
  const onBoat = (line: string): void => {
    w.boat.push(`${r1((Date.now() - t0) / 1000)} s ${line}`);
  };
  const client = (bot as unknown as { _client: EventEmitter })._client;
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceCauseId: number; sourceDirectId: number }): void => {
    if (p.entityId !== bot.entity?.id) return;
    const cause = bot.entities[p.sourceCauseId - 1] ?? bot.entities[p.sourceDirectId - 1];
    const at = bot.entity.position;
    w.hits.push({ by: cause?.name ?? (p.sourceCauseId > 0 ? `#${p.sourceCauseId - 1}` : "-"), type: p.sourceTypeId, at: { x: r1(at.x), y: r1(at.y), z: r1(at.z) }, inZone: elderOff(bot) <= 50, health: r1(bot.health) });
  };
  const onDeath = (): void => {
    w.died = true;
  };
  const onDismount = (): void => {
    const at = bot.entity.position;
    const elder = elderOff(bot);
    w.outs.push({ at: { x: r1(at.x), y: r1(at.y), z: r1(at.z) }, inZone: elder <= 50, elder });
  };
  const onBlock = (_old: unknown, now: { name?: string; getProperties?: () => Record<string, unknown>; position?: Vec3 } | null): void => {
    if (now?.name === "oak_door" && now.getProperties?.().half === "lower" && now.position && now.position.distanceTo(bot.entity.position) < 6) w.doorsSet++;
  };
  client.on("damage_event", onDamage);
  (bot as unknown as EventEmitter).on("boat_water", onBoat);
  bot.on("death", onDeath);
  bot.on("blockUpdate", onBlock as never);
  let riding = false;
  const timer = setInterval(() => {
    if (!bot.entity) return;
    // Out of the boat: the vehicle gone (a boat broken under the rider sends no dismount).
    const now = !!(bot as unknown as { vehicle?: unknown }).vehicle;
    if (riding && !now) onDismount();
    riding = now;
    w.lowest = Math.min(w.lowest, bot.health);
    w.lowestAir = Math.min(w.lowestAir, bot.oxygenLevel ?? 20);
    const f = fatigueOf(bot);
    if (f && w.fatigueAt === undefined) w.fatigueAt = r1((Date.now() - t0) / 1000);
    const p = bot.entity.position;
    if (elderOff(bot) <= 50) w.zoneSamples++;
    for (const e of elders(bot)) w.nearestElder = Math.min(w.nearestElder, e.distanceTo(p));
  }, 250);
  w.stop = () => {
    clearInterval(timer);
    client.removeListener("damage_event", onDamage);
    (bot as unknown as EventEmitter).removeListener("boat_water", onBoat);
    bot.removeListener("death", onDeath);
    bot.removeListener("blockUpdate", onBlock as never);
  };
  return w;
}

const guardianHits = (w: Watch): string => {
  const g = w.hits.filter((h) => /guardian/.test(h.by));
  const kinds = new Map<string, number>();
  for (const h of w.hits) kinds.set(`${h.by}/${h.type}`, (kinds.get(`${h.by}/${h.type}`) ?? 0) + 1);
  return `${g.length} (${g.filter((h) => h.by === "elder_guardian").length} elder; all by cause/type: ${[...kinds].map(([k, n]) => `${k} x${n}`).join(", ") || "none"})`;
};

const failWords = (r: { status: string; error?: { code: string; message: string } }): string => (r.error ? `${r.status} ${r.error.code}: ${r.error.message.slice(0, 260)}` : r.status);

test("mon1 site: the water at the start and the target, the elders known from the start", async (t) => {
  const bot = arena.bot;
  await prepare(WEST);
  const read = (x: number, z: number): string => `${bot.blockAt(new Vec3(Math.floor(x), TOP, Math.floor(z)))?.name}/${bot.blockAt(new Vec3(Math.floor(x), TOP + 1, Math.floor(z)))?.name}`;
  const seen = monumentNear(bot, { x: MON.x, y: TOP, z: MON.z });
  say(t, `MON1 site: at WEST ${read(WEST.x, WEST.z)}, the middle ${read(MON.x, MON.z)}; the monument as the bot sees it from WEST: blocks ${JSON.stringify(seen?.blocks)}, ${seen?.guardians.length ?? 0} guardians, ${seen?.elders.length ?? 0} elders ${seen?.elders.map((e) => fmt(e)).join(" ")}`);
  assert.equal(bot.blockAt(new Vec3(Math.floor(WEST.x), TOP, Math.floor(WEST.z)))?.name, "water");
});

/** Part 1: a goTo to the middle by boat or swimming. */
async function endRep(t: { diagnostic(s: string): void }, arm: Arm, way: "boat" | "swim", rep: number): Promise<{ inZone: boolean; outInZone: boolean; died: boolean; hits: number }> {
  const bot = arena.bot;
  setArm(arm);
  await prepare(WEST, way === "boat" ? ["minecraft:oak_boat 1"] : []);
  const w = watch(bot);
  const t0 = Date.now();
  const r = await arena.body.runProgram(`return await mc.goTo({ x: ${MON.x}, z: ${MON.z} }${way === "swim" ? ", { boat: false }" : ""});`, { timeoutMs: 240_000 });
  const goSeconds = r1((Date.now() - t0) / 1000);
  const endAt = bot.entity.position.clone();
  const endElder = elderOff(bot);
  await sleep(20_000);
  w.stop();
  const holdAt = bot.entity.position;
  const v = (r.value ?? {}) as { monument?: string; rowed?: { blocks: number; out: string } };
  const inZone = endElder <= 50;
  const outInZone = w.outs.some((o) => o.inZone);
  say(
    t,
    `MON1 end ${arm} ${way} #${rep}: ${failWords(r)} in ${goSeconds} s; ended at ${fmt(endAt)} ${Math.round(Math.hypot(endAt.x - MON.x, endAt.z - MON.z))} from the middle, ${inZone ? "IN the elders' 50" : "out of the elders' 50"} (the nearest ${endElder}); out of the boat ${w.outs.map((o) => `${fmt(o.at)}${o.inZone ? " IN" : " out"} (elder ${o.elder})`).join(", ") || "never"}; after 20 s at ${fmt(holdAt)}; guardian hits ${guardianHits(w)}, all hits ${w.hits.length}; lowest health ${r1(w.lowest)}; died ${w.died}; fatigue ${w.fatigueAt !== undefined ? `at ${w.fatigueAt} s` : "none"}; rowed ${v.rowed ? `${v.rowed.blocks} out ${v.rowed.out}` : "-"}; note ${v.monument ?? "-"}`
  );
  if (w.boat.length) say(t, `MON1 end ${arm} ${way} #${rep} boat: ${w.boat.join(" | ").slice(0, 1600)}`);
  return { inZone, outInZone, died: w.died || r.death !== undefined, hits: w.hits.filter((h) => /guardian/.test(h.by)).length };
}

test("mon1 part 1: a goTo to the monument's middle, by boat and swimming, line and fix", { skip: !PARTS.has("end"), timeout: 4 * 3600_000 }, async (t) => {
  const sums: string[] = [];
  for (const arm of ARMS) {
    for (const way of WAYS) {
      const rows: Array<Awaited<ReturnType<typeof endRep>>> = [];
      for (let rep = 1; rep <= REPS_END; rep++) rows.push(await endRep(t, arm, way, rep));
      sums.push(`MON1 end sum ${arm} ${way}: ${rows.length} reps, ended within the elders' 50 ${rows.filter((r) => r.inZone).length}, got out within it ${rows.filter((r) => r.outInZone).length}, guardian hits ${rows.reduce((n, r) => n + r.hits, 0)}, deaths ${rows.filter((r) => r.died).length}`);
      say(t, sums[sums.length - 1]);
    }
  }
  for (const s of sums) say(t, s);
});

/** Part 4: by boat from WEST to EAST, past the monument. */
async function roundRep(t: { diagnostic(s: string): void }, arm: Arm, rep: number): Promise<{ fatigue: boolean; hits: number; died: boolean; seconds: number; rowed: number; zone: number }> {
  const bot = arena.bot;
  setArm(arm);
  await prepare(WEST, ["minecraft:oak_boat 1"]);
  const w = watch(bot);
  const t0 = Date.now();
  const r = await arena.body.runProgram(`return await mc.goTo({ x: ${EAST.x}, z: ${EAST.z} });`, { timeoutMs: 400_000 });
  const seconds = r1((Date.now() - t0) / 1000);
  await sleep(5000);
  w.stop();
  const p = bot.entity.position;
  const v = (r.value ?? {}) as { rowed?: { blocks: number; seconds: number; out: string } };
  say(
    t,
    `MON1 round ${arm} #${rep}: ${failWords(r)} in ${seconds} s; at ${fmt(p)}, ${Math.round(Math.hypot(p.x - EAST.x, p.z - EAST.z))} from the target; rowed ${v.rowed ? `${v.rowed.blocks} blocks in ${v.rowed.seconds} s, out ${v.rowed.out}` : "-"}; within the elders' 50 ${r1(w.zoneSamples / 4)} s; nearest elder ${r1(w.nearestElder)}; fatigue ${w.fatigueAt !== undefined ? `at ${w.fatigueAt} s` : "none"}; guardian hits ${guardianHits(w)}; lowest health ${r1(w.lowest)}; died ${w.died}`
  );
  if (w.boat.length) say(t, `MON1 round ${arm} #${rep} boat: ${w.boat.join(" | ").slice(0, 1600)}`);
  return { fatigue: w.fatigueAt !== undefined, hits: w.hits.filter((h) => /guardian/.test(h.by)).length, died: w.died || r.death !== undefined, seconds, rowed: v.rowed?.blocks ?? 0, zone: w.zoneSamples / 4 };
}

test("mon1 part 4: the boat's way past the monument, line (straight over it) and fix (round its zone)", { skip: !PARTS.has("round"), timeout: 4 * 3600_000 }, async (t) => {
  const sums: string[] = [];
  for (const arm of ARMS) {
    const rows: Array<Awaited<ReturnType<typeof roundRep>>> = [];
    for (let rep = 1; rep <= REPS_ROUND; rep++) rows.push(await roundRep(t, arm, rep));
    const mean = (f: (r: (typeof rows)[number]) => number): number => r1(rows.reduce((n, r) => n + f(r), 0) / Math.max(1, rows.length));
    sums.push(`MON1 round sum ${arm}: ${rows.length} reps, fatigue ${rows.filter((r) => r.fatigue).length}, guardian hits ${rows.reduce((n, r) => n + r.hits, 0)}, deaths ${rows.filter((r) => r.died).length}, mean ${mean((r) => r.seconds)} s, mean rowed ${mean((r) => r.rowed)} blocks, mean within the elders' 50 ${mean((r) => r.zone)} s`);
    say(t, sums[sums.length - 1]);
  }
  for (const s of sums) say(t, s);
});

/** Part 3: Mining Fatigue III given, then a dive into the sea bed under the bot. */
/** The hold after part 3's program: the bot left in the water as the refusal leaves it (MON1_HOLD_FATIGUE_S, 40). */
const HOLD_FATIGUE_MS = Number(process.env.MON1_HOLD_FATIGUE_S ?? 40) * 1000;

async function fatigueRep(t: { diagnostic(s: string): void }, arm: Arm, rep: number): Promise<{ refused: boolean; died: boolean; lowestAir: number; seconds: number }> {
  const bot = arena.bot;
  setArm(arm);
  await prepare(WEST);
  await arena.cmd("effect give {bot} minecraft:mining_fatigue 300 2");
  await eventually(() => fatigueOf(bot) !== null, "the effect", 5000);
  await sleep(1000);
  const line = renderObservation(observe(bot)).split("\n").find((l) => l.startsWith("MINING FATIGUE")) ?? "(no line)";
  const w = watch(bot);
  const t0 = Date.now();
  const r = await arena.body.runProgram(`return await mc.goTo({ x: ${WEST.x}, y: 25, z: ${WEST.z} }, { underWater: "dive" });`, { timeoutMs: 150_000 });
  const seconds = r1((Date.now() - t0) / 1000);
  const endAt = bot.entity.position.clone();
  const cursor = arena.body.events.cursor();
  await sleep(HOLD_FATIGUE_MS);
  w.stop();
  const held = arena.body.events
    .since(cursor)
    .map((e) => (e.type === "reflex" ? `${e.name}: ${e.detail.slice(0, 160)}` : e.type === "damage" ? `hurt ${e.amount} to ${e.health}` : ""))
    .filter((l) => l !== "");
  const refused = r.status === "error" && /Mining Fatigue/.test(r.error?.message ?? "");
  say(t, `MON1 fatigue ${arm} #${rep}: the observation's line: ${line}`);
  say(t, `MON1 fatigue ${arm} #${rep}: ${failWords(r)} after ${seconds} s at ${fmt(endAt)}; after ${HOLD_FATIGUE_MS / 1000} s at ${fmt(bot.entity.position)}; lowest air ${w.lowestAir}; lowest health ${r1(w.lowest)}; died ${w.died}; doors set ${w.doorsSet}`);
  say(t, `MON1 fatigue ${arm} #${rep} hold: ${held.join(" | ") || "nothing"}`);
  return { refused, died: w.died || r.death !== undefined, lowestAir: w.lowestAir, seconds };
}

test("mon1 part 3: a dive under Mining Fatigue III, line (dug) and fix (refused with the words)", { skip: !PARTS.has("fatigue"), timeout: 2 * 3600_000 }, async (t) => {
  const sums: string[] = [];
  for (const arm of ARMS) {
    const rows: Array<Awaited<ReturnType<typeof fatigueRep>>> = [];
    for (let rep = 1; rep <= REPS_FATIGUE; rep++) rows.push(await fatigueRep(t, arm, rep));
    sums.push(`MON1 fatigue sum ${arm}: ${rows.length} reps, refused ${rows.filter((r) => r.refused).length}, deaths ${rows.filter((r) => r.died).length}, lowest air ${Math.min(...rows.map((r) => r.lowestAir))}, seconds ${rows.map((r) => r.seconds).join(", ")}`);
    say(t, sums[sums.length - 1]);
  }
  for (const s of sums) say(t, s);
});

/** Part 2's ground put back: the shaft's, the tunnel's and the stair's boxes' air (and the water under y 0) filled, the room rebuilt. */
async function groundBack(): Promise<void> {
  const boxes = [
    { x0: 3846, x1: 3878, z0: 11446, z1: 11466, y0: -30, y1: 48, water: false },
    { x0: 3846, x1: 3946, z0: 11448, z1: 11464, y0: -30, y1: 0, water: true },
    { x0: 3922, x1: 3950, z0: 11442, z1: 11470, y0: -50, y1: 0, water: true }
  ];
  for (const b of boxes) {
    for (let x = b.x0; x <= b.x1; x += 8) {
      for (const what of ["air", "cave_air", ...(b.water ? ["water"] : [])]) await ow(`fill ${x} ${b.y0} ${b.z0} ${Math.min(b.x1, x + 7)} ${b.y1} ${b.z1} minecraft:stone replace minecraft:${what}`);
    }
  }
  await ow(`fill ${ROOM.minX} ${ROOM.minY} ${ROOM.minZ} ${ROOM.maxX} ${ROOM.maxY} ${ROOM.maxZ} minecraft:stone_bricks hollow`);
}

/** A seal over a shaft near a point: a cobblestone with water over it. */
function sealNear(bot: Bot, at: { x: number; z: number }): string {
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      for (let y = 20; y <= 56; y++) {
        const c = new Vec3(Math.floor(at.x) + dx, y, Math.floor(at.z) + dz);
        // The seal: a solid block with the water over it and the shaft's air under it (the dive seals with the first seal
        // block it carries: cobblestone, or the dirt it dug from the sea bed).
        const b = bot.blockAt(c);
        if (b && b.boundingBox === "block" && bot.blockAt(c.offset(0, 1, 0))?.name === "water" && /^(cave_)?air$/.test(bot.blockAt(c.offset(0, -1, 0))?.name ?? "")) return `${fmt(c)} ${b.name}`;
      }
    }
  }
  return "none";
}

async function downRep(t: { diagnostic(s: string): void }, arm: Arm, rep: number): Promise<{ inStronghold: boolean; died: boolean; seconds: number; lowestAir: number; fatigue: boolean; hits: number }> {
  const bot = arena.bot;
  setArm(arm);
  arena.body.reflexes.stop();
  await groundBack();
  await prepare(WEST, ["minecraft:oak_boat 1"]);
  forgetStronghold(bot);
  forgetStrongholdSightings(bot);
  presetStrongholdPoint(bot, CORNER, "the lines", 2, TOP);
  const lines: string[] = [];
  const onLine = (l: string): void => {
    lines.push(l);
    if (LOG) fs.appendFileSync(LOG, `  step ${arm} #${rep} ${r1((Date.now() - t0) / 1000)} s: ${l}\n`);
  };
  (bot as unknown as EventEmitter).on("stronghold_search", onLine);
  const doorsBefore = bot.inventory.items().filter((i) => i.name === "oak_door").reduce((n, i) => n + i.count, 0);
  const w = watch(bot);
  const t0 = Date.now();
  const capMs = Number(process.env.MON1_DOWN_CAP ?? (arm === "line" ? 8 : 15)) * 60_000;
  let last = "";
  let programs = 0;
  while (Date.now() - t0 < capMs && !w.died) {
    const left = Math.max(20, Math.min(540, Math.floor((capMs - (Date.now() - t0)) / 1000)));
    const seenTimer = setInterval(() => {
      if (strongholdTimes(bot)?.firstBlockMs !== undefined) arena.body.interrupt("mon1 drill: a stronghold block seen");
    }, 500);
    const cursor = arena.body.events.cursor();
    const r = await arena.body.runProgram(`return await mc.findStronghold({ maxSeconds: ${left} });`, { timeoutMs: (left + 60) * 1000 });
    clearInterval(seenTimer);
    programs++;
    const v = (r.value ?? {}) as { stoppedBecause?: string; stage?: string };
    last = r.status === "ok" ? `${v.stage}: ${v.stoppedBecause ?? "-"}` : failWords(r);
    const reflexes = arena.body.events
      .since(cursor)
      .filter((e) => e.type === "reflex")
      .map((e) => (e.type === "reflex" ? `${e.name}: ${e.detail.slice(0, 200)}` : ""));
    if (LOG) fs.appendFileSync(LOG, `  program ${arm} #${rep} ${programs} ${r1((Date.now() - t0) / 1000)} s at ${fmt(bot.entity.position)}: ${last.slice(0, 400)}${reflexes.length ? ` | reflexes: ${reflexes.join(" | ")}` : ""}
`);
    if (strongholdTimes(bot)?.firstBlockMs !== undefined || r.death) break;
    if (r.status === "ok" && v.stoppedBecause && v.stoppedBecause !== "time") break;
    if (r.status === "error" && !/aborted|interrupted/.test(r.error?.code ?? "")) break;
  }
  const seconds = r1((Date.now() - t0) / 1000);
  await sleep(3000);
  w.stop();
  (bot as unknown as EventEmitter).removeListener("stronghold_search", onLine);
  const times = strongholdTimes(bot);
  const inStronghold = times?.firstBlockMs !== undefined;
  const downLine = lines.find((l) => /down at \(/.test(l));
  const downAt = downLine ? /down at \((-?\d+), (-?\d+)\)/.exec(downLine) : null;
  const doorsAfter = bot.inventory.items().filter((i) => i.name === "oak_door").reduce((n, i) => n + i.count, 0);
  say(
    t,
    `MON1 down ${arm} #${rep}: ${inStronghold ? `the stronghold's block seen after ${r1(times!.firstBlockMs! / 1000)} s` : "no stronghold block"} (${seconds} s, ${programs} programs, last: ${last}); at ${fmt(bot.entity.position)}; went down at ${downAt ? `(${downAt[1]}, ${downAt[2]}), ${Math.round(Math.hypot(Number(downAt[1]) - MON.x, Number(downAt[2]) - MON.z))} from the column` : "-"}; seal ${downAt ? sealNear(bot, { x: Number(downAt[1]), z: Number(downAt[2]) }) : "-"}; lowest air ${w.lowestAir}; doors set ${w.doorsSet}, carried ${doorsBefore} -> ${doorsAfter}; fatigue ${w.fatigueAt !== undefined ? `at ${w.fatigueAt} s` : "none"}; guardian hits ${guardianHits(w)}; lowest health ${r1(w.lowest)}; died ${w.died}; out of the boat ${w.outs.map((o) => `${fmt(o.at)}${o.inZone ? " IN" : " out"}`).join(", ") || "never"}`
  );
  say(t, `MON1 down ${arm} #${rep} steps: ${lines.slice(-12).join(" | ").slice(0, 2400)}`);
  // Below the ground without the stronghold (drills 6 and 9: the tunnel's way down stuck at y 18 at the edge): the liquids and
  // the open cells under and beside the bot as its client has them, 3 round and 8 down.
  if (!inStronghold) {
    const feet = bot.entity.position.floored();
    const odd: string[] = [];
    for (let dy = 0; dy >= -8; dy--)
      for (let dx = -3; dx <= 3; dx++)
        for (let dz = -3; dz <= 3; dz++) {
          const b = bot.blockAt(feet.offset(dx, dy, dz));
          if (b && /water|lava|^air$|cave_air|gravel|sand$/.test(b.name)) odd.push(`${b.name}@${dx},${dy},${dz}`);
        }
    say(t, `MON1 down ${arm} #${rep} under ${fmt(feet)}: ${odd.join(" ").slice(0, 2400) || "solid"}`);
  }
  return { inStronghold, died: w.died, seconds, lowestAir: w.lowestAir, fatigue: w.fatigueAt !== undefined, hits: w.hits.filter((h) => /guardian/.test(h.by)).length };
}

test("mon1 part 2: the search's way down to a start's column under the monument, line and fix", { skip: !PARTS.has("down"), timeout: 6 * 3600_000 }, async (t) => {
  const sums: string[] = [];
  for (const arm of ARMS) {
    const rows: Array<Awaited<ReturnType<typeof downRep>>> = [];
    for (let rep = 1; rep <= REPS_DOWN; rep++) rows.push(await downRep(t, arm, rep));
    sums.push(`MON1 down sum ${arm}: ${rows.length} reps, in the stronghold ${rows.filter((r) => r.inStronghold).length}, deaths ${rows.filter((r) => r.died).length}, fatigue ${rows.filter((r) => r.fatigue).length}, guardian hits ${rows.reduce((n, r) => n + r.hits, 0)}, lowest air ${Math.min(...rows.map((r) => r.lowestAir))}, seconds ${rows.map((r) => r.seconds).join(", ")}`);
    say(t, sums[sums.length - 1]);
  }
  for (const s of sums) say(t, s);
});
