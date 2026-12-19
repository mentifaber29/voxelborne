// Server test of round 14g (docs/phases/14g.md): the flight from a piglin brute on a bastion's floors, z13o-s4's and z13p-s6's
// deaths (2026-11-29, the line df303ec1, servers 4 and 6, "slain by Piglin Brute"): each 10 s flight walked at 3 to 4 blocks a
// second ("sprinting it would miss its landing; walked") against the brute's 5.3, and a blow landed at every stall (14c's
// record). The places are 14c's fixtures (copies of the runs' DIM-1 region files at the deaths), laid in place in the Nether
// and put back between the reps: the bot where the run's first flight began, facing as in the run, the run's kit, health 20,
// vanilla perception, the reflexes on, no program; one brute where the run's stood (4.6 to 4.9 off). 60 s a rep (BRUTE14G_MS).
// BRUTE14G_PLACE z13o (default) or z13p; BRUTE14G_WALK=1 (z13o) walks the bot in from the run's goTo start first, the reflexes
// on (their trail: the flight's way back). Arms in turn (BRUTE14G_ARMS, "line,fix"; BRUTE14G_REPS of each, 4).
// Recorded per rep: alive, the lowest health, the brute's blows; per flight (flee, flee_group): its time, the way it went
// (the sum of its moves across), its speed, the ticks with the sprint key down, walked (forward without sprint), jumping and
// standing, the guard's step_held lines by kind, the gap to the brute at its start and its end, the blows in it.
// Asserted (MEASURE=1: nothing): every fix rep alive.
// Run with: npx tsx tools/coordinator/lockrun.ts 8 "14g flight" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/bruteFlight14g.itest.ts
import assert from "node:assert/strict";
import { after, before, describe, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { forgetCaution } from "./caution";
import { inventoryCount } from "./items";
import { goTo, stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, unloadSite } from "./testing/siteFixture";
import { setFlightArm } from "./bruteSprint";
import { summonArmed } from "./testing/spawnHand";

const MEASURE = !!process.env.MEASURE;
const REPS = Number(process.env.BRUTE14G_REPS ?? 4);
const CASE_MS = Number(process.env.BRUTE14G_MS ?? 60_000);
type Arm = "line" | "fix";
const ARMS = (process.env.BRUTE14G_ARMS ?? "line,fix").split(",").map((a) => a.trim()).filter((a): a is Arm => a === "line" || a === "fix");
const WALK = process.env.BRUTE14G_WALK === "1";

interface Place {
  site: string;
  start: { x: number; y: number; z: number };
  yaw: number;
  brute: { x: number; y: number; z: number };
  area: string;
  kit: () => Promise<void>;
  walkFrom?: { x: number; y: number; z: number };
}
const PLACES: Record<string, Place> = {
  // z13o-s4 (the trace's -32.2 s): the bastion's edge by the warped forest.
  z13o: {
    site: "14g-z13o-s4-bastion",
    start: { x: -387.1, y: 74, z: -1020.5 },
    yaw: 90,
    brute: { x: -391, y: 74, z: -1017.5 },
    area: "x=-430,y=24,z=-1055,dx=70,dy=76,dz=70",
    kit: () => kitZ13o(),
    walkFrom: { x: -379.5, y: 75, z: -1026.5 }
  },
  // z13p-s6 (the trace's -18.7 s): a bastion's side, on mc.findFortress.
  z13p: {
    site: "14g-z13p-s6-bastion",
    start: { x: 131.9, y: 67, z: 2607.9 },
    yaw: -41.2,
    brute: { x: 136.6, y: 67, z: 2607.7 },
    area: "x=75,y=30,z=2585,dx=85,dy=70,dz=55",
    kit: () => kitZ13p()
  }
};
const PLACE = PLACES[process.env.BRUTE14G_PLACE ?? "z13o"];
const START = PLACE.start;
const BRUTE = PLACE.brute;

let arena: Arena;
let siteLaid = false;
const h = arenaHelpers(() => arena);
const cmd = (c: string): Promise<string> => arena.cmd(c);
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);

before(async () => {
  arena = await openArena("BruteFlight14g");
  await cmd("difficulty easy");
  await cmd("tick unfreeze");
  await cmd("gamerule spawn_mobs false");
});

after(async () => {
  setFlightArm(true);
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await cmd("gamerule spawn_mobs true").catch(() => undefined);
  await nether(`kill @e[type=!minecraft:player,${PLACE.area}]`).catch(() => undefined);
  if (siteLaid) await unloadSite(nether, readSite(PLACE.site)).catch(() => undefined);
  await cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

function worn(item: string, usesLeft: number): string {
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - usesLeft)}]`;
}

/** z13o-s4's kit at -32 s (its observation), the stone pickaxe in the hand. */
async function kitZ13o(): Promise<void> {
  const bot = arena.bot;
  await cmd("clear {bot}");
  await cmd(`item replace entity {bot} armor.head with ${worn("golden_helmet", 68)}`);
  await cmd(`item replace entity {bot} armor.chest with ${worn("iron_chestplate", 231)}`);
  await cmd(`item replace entity {bot} armor.legs with ${worn("iron_leggings", 216)}`);
  await cmd(`item replace entity {bot} armor.feet with ${worn("iron_boots", 186)}`);
  await cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 42)}`);
  const items: Array<[string, number]> = [["netherrack", 64], ["netherrack", 14], ["cooked_porkchop", 33], ["gravel", 16], ["cooked_mutton", 14], ["cobblestone", 11], ["cooked_beef", 10], ["feather", 9], ["oak_log", 9], ["coal", 5], ["ender_pearl", 5], ["oak_planks", 4], ["birch_door", 3], ["cooked_chicken", 3], ["shield", 1], ["crafting_table", 1], ["iron_helmet", 1], ["oak_boat", 1], ["water_bucket", 1]];
  await cmd(`give {bot} ${worn("stone_pickaxe", 131)}`);
  await cmd(`give {bot} ${worn("stone_pickaxe", 73)}`);
  await cmd(`give {bot} ${worn("iron_sword", 127)}`);
  for (const [item, n] of items) await h.give(item, n);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && inventoryCount(bot, "netherrack") === 78 && inventoryCount(bot, "water_bucket") === 1, "z13o-s4's kit", 10000);
  const pick = bot.inventory.items().find((i) => i.name === "stone_pickaxe");
  if (pick) await bot.equip(pick, "hand");
}

/** z13p-s6's kit at -18.7 s (its observation), cobblestone in the hand. */
async function kitZ13p(): Promise<void> {
  const bot = arena.bot;
  await cmd("clear {bot}");
  await cmd(`item replace entity {bot} armor.head with ${worn("golden_helmet", 76)}`);
  await cmd(`item replace entity {bot} armor.chest with ${worn("iron_chestplate", 205)}`);
  await cmd(`item replace entity {bot} armor.legs with ${worn("iron_leggings", 190)}`);
  await cmd(`item replace entity {bot} armor.feet with ${worn("iron_boots", 160)}`);
  await cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 282)}`);
  await cmd(`give {bot} ${worn("stone_sword", 103)}`);
  await cmd(`give {bot} ${worn("stone_pickaxe", 101)}`);
  for (const [item, n] of [["netherrack", 64], ["netherrack", 64], ["netherrack", 28], ["cobblestone", 25], ["cooked_porkchop", 9], ["cooked_chicken", 7], ["oak_log", 6], ["oak_planks", 6], ["oak_door", 3], ["shield", 2], ["oak_boat", 2], ["crafting_table", 1], ["furnace", 1]] as Array<[string, number]>) await h.give(item, n);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && inventoryCount(bot, "netherrack") === 156 && inventoryCount(bot, "furnace") === 1, "z13p-s6's kit", 10000);
  const cobble = bot.inventory.items().find((i) => i.name === "cobblestone");
  if (cobble) await bot.equip(cobble, "hand");
}

async function layPlace(): Promise<void> {
  const bot = arena.bot;
  await quiet();
  const site = readSite(PLACE.site);
  const K = site.kept;
  await cmd("effect give {bot} minecraft:resistance 120 4 true");
  if (!siteLaid) {
    await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
    await nether(`tp {bot} ${START.x} 128 ${START.z}`);
    await eventually(() => String(bot.game?.dimension ?? "").includes("nether"), "in the Nether", 30000);
    await sleep(1500);
    await laySite(nether, site);
    siteLaid = true;
  }
  await nether(`kill @e[type=!minecraft:player,${PLACE.area}]`);
  await nether(`tp {bot} ${START.x} ${START.y} ${START.z} ${PLACE.yaw} 0`);
  await eventually(() => String(bot.game?.dimension ?? "").includes("nether"), "in the Nether", 30000);
  await eventually(() => !!bot.blockAt(new Vec3(K.x0, START.y, K.z0)) && !!bot.blockAt(new Vec3(K.x1, START.y, K.z1)), "the box at the client", 30000);
  // The rep before's blocks (a flight's steps and towers) put back as the fixture has them.
  await patchSite(nether, site, (p) => bot.blockAt(p), 3, 1500);
  await nether(`kill @e[type=!minecraft:player,${PLACE.area}]`);
  await nether(`tp {bot} ${START.x} ${START.y} ${START.z} ${PLACE.yaw} 0`);
  await eventually(() => bot.entity.onGround && bot.entity.position.distanceTo(new Vec3(START.x, START.y, START.z)) < 0.3, "the bot at the flight's start", 15000);
  await PLACE.kit();
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "full health and food", 8000).catch(() => undefined);
  forgetCaution(bot);
  setPerception(bot, VANILLA);
}

/** The brute nearest to `near`, within 8 of it (the server's own bastions far off have theirs). */
function bruteOf(near: { x: number; y: number; z: number }): { id: number; position: Vec3 } | null {
  const at = new Vec3(near.x, near.y, near.z);
  const e = Object.values(arena.bot.entities).filter((x) => x.name === "piglin_brute" && x.position && x.position.distanceTo(at) <= 8).sort((a, b) => a.position.distanceTo(at) - b.position.distanceTo(at))[0];
  return e ? { id: e.id, position: e.position } : null;
}

const FLIGHTS = new Set(["flee", "flee_group"]);

interface Flight {
  start: number;
  end: number | null;
  ticks: number;
  sprint: number;
  walked: number;
  jumping: number;
  standing: number;
  way: number;
  across: number;
  held: Map<string, number>;
  /** Where the bot was every 10 ticks of the flight, and the brute (x z y, the gap). */
  path: string[];
  /** Ticks the brute's eyes had a clear line to the bot's (a ray through no block). */
  seen: number;
  seenEnd: boolean | null;
  gapStart: number | null;
  gapEnd: number | null;
  blows: number;
  outcome: string;
}

interface Rep {
  arm: Arm;
  alive: boolean;
  lowest: number;
  blows: number;
  flights: Flight[];
  lines: string[];
}

async function caseRep(t: TestContext, arm: Arm, label: string): Promise<Rep> {
  const bot = arena.bot;
  setFlightArm(arm === "fix");
  await layPlace();
  let walked = "";
  if (WALK && PLACE.walkFrom) {
    const w = PLACE.walkFrom;
    await nether(`tp {bot} ${w.x} ${w.y} ${w.z} ${PLACE.yaw} 0`);
    await eventually(() => bot.entity.onGround && bot.entity.position.distanceTo(new Vec3(w.x, w.y, w.z)) < 0.5, "at the walk's start", 15000);
    arena.body.reflexes.start();
    await goTo(arena.body.context(new AbortController().signal), START, { range: 0.5, timeoutMs: 30000 }).catch((e: unknown) => void (walked = `the walk: ${e instanceof Error ? e.message.slice(0, 120) : String(e)}`));
    walked = `walked in, ${(arena.body.reflexes as unknown as { trail: unknown[] }).trail.length} trail points${walked ? `; ${walked}` : ""}`;
  }
  const out = await summonArmed(nether, `summon minecraft:piglin_brute ${BRUTE.x} ${BRUTE.y} ${BRUTE.z} {PersistenceRequired:1b,equipment:{mainhand:{id:"minecraft:golden_axe",count:1}}}`);
  assert.match(out, /Summoned/, out);
  await eventually(() => bruteOf(BRUTE) !== null, "the brute at the client", 8000);
  const brute = bruteOf(BRUTE)!;
  const t0 = Date.now();
  const stamp = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  const lines: string[] = walked ? [`0.0 ${walked}`] : [];
  const flights: Flight[] = [];
  let current: Flight | null = null;
  let died = false;
  let lowest = bot.health;
  let blows = 0;
  const gap = (): number | null => {
    const b = bot.entities[brute.id];
    return b?.position ? Math.round(b.position.distanceTo(bot.entity.position) * 10) / 10 : null;
  };
  /** Whether the brute's eyes see the bot's (a ray between them through no block). */
  const sees = (): boolean => {
    const b = bot.entities[brute.id];
    if (!b?.position) return false;
    const from = b.position.offset(0, 1.7, 0);
    const to = bot.entity.position.offset(0, 1.62, 0);
    const d = to.distanceTo(from);
    if (d < 0.5) return true;
    return !bot.world.raycast(from, to.minus(from).normalize(), d);
  };
  let last = bot.entity.position.clone();
  let from = bot.entity.position.clone();
  const onTick = (): void => {
    const p = bot.entity.position;
    const step = Math.hypot(p.x - last.x, p.z - last.z);
    last = p.clone();
    if (!current) return;
    const c = bot.controlState;
    current.ticks += 1;
    current.way += step;
    if (c.sprint && c.forward) current.sprint += 1;
    else if (c.forward) current.walked += 1;
    if (!bot.entity.onGround) current.jumping += 1;
    if (step < 0.05) current.standing += 1;
    const seenNow = sees();
    if (seenNow) current.seen += 1;
    if (current.ticks % 10 === 1) {
      const b = bot.entities[brute.id];
      current.path.push(`(${p.x.toFixed(1)} ${p.z.toFixed(1)} ${p.y.toFixed(1)}${c.sprint ? "" : " w"}${bot.entity.onGround ? "" : " air"})${b?.position ? ` b ${b.position.distanceTo(p).toFixed(1)}${seenNow ? "" : " unseen"}` : ""}`);
    }
  };
  const onStart = (d: { name: string; why: string }): void => {
    lines.push(`${stamp()} start ${d.name}: ${String(d.why).slice(0, 160)} [h ${bot.health.toFixed(1)}, gap ${gap()}]`);
    if (!FLIGHTS.has(d.name)) return;
    from = bot.entity.position.clone();
    current = { start: Date.now() - t0, end: null, ticks: 0, sprint: 0, walked: 0, jumping: 0, standing: 0, way: 0, across: 0, held: new Map(), path: [], seen: 0, seenEnd: null, gapStart: gap(), gapEnd: null, blows: 0, outcome: "" };
    flights.push(current);
  };
  const onEnd = (d: { name: string; outcome: string }): void => {
    lines.push(`${stamp()} end ${d.name}: ${String(d.outcome).slice(0, 260)} [h ${bot.health.toFixed(1)}, gap ${gap()}]`);
    if (!FLIGHTS.has(d.name) || !current) return;
    current.end = Date.now() - t0;
    current.gapEnd = gap();
    current.seenEnd = sees();
    const p = bot.entity.position;
    current.across = Math.hypot(p.x - from.x, p.z - from.z);
    current.outcome = String(d.outcome).slice(0, 200);
    current = null;
  };
  const onHeld = (text: string): void => {
    if (!current) return;
    const kind = String(text).replace(/^at [-\d.,]+: /, "");
    current.held.set(kind, (current.held.get(kind) ?? 0) + 1);
  };
  const onDamage = (p: { entityId: number; sourceCauseId: number; sourceDirectId: number }): void => {
    if (p.entityId !== bot.entity.id) return;
    const by = bot.entities[p.sourceCauseId - 1]?.name ?? bot.entities[p.sourceDirectId - 1]?.name ?? "?";
    if (by !== "piglin_brute") return;
    blows += 1;
    if (current) current.blows += 1;
    lines.push(`${stamp()} a blow, health ${bot.health.toFixed(1)}${current ? " (in a flight)" : ""}`);
  };
  const onDeath = (): void => {
    died = true;
    lines.push(`${stamp()} DIED`);
  };
  bot.on("physicsTick", onTick);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("step_held" as never, onHeld as never);
  bot._client.on("damage_event", onDamage);
  bot.once("death", onDeath);
  try {
    arena.body.reflexes.start();
    let lastSay = 0;
    while (Date.now() - t0 < CASE_MS && !died) {
      lowest = Math.min(lowest, bot.health);
      if (Date.now() - lastSay >= 2000) {
        lastSay = Date.now();
        const p = bot.entity.position;
        lines.push(`${stamp()} at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}), gap ${gap()}, ${sees() ? "in its sight" : "out of its sight"}${arena.body.reflexes.reacting ? `, ${arena.body.reflexes.reacting}` : ""}`);
      }
      await sleep(50);
    }
  } finally {
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("step_held" as never, onHeld as never);
    bot._client.removeListener("damage_event", onDamage);
    bot.removeListener("death", onDeath);
    await quiet();
  }
  await sleep(200);
  const r: Rep = { arm, alive: !died, lowest, blows, flights, lines };
  const fl = (f: Flight): string => {
    const s = ((f.end ?? f.start) - f.start) / 1000;
    const held = [...f.held].map(([k, n]) => `${k} x${n}`).join("; ");
    return `${(f.start / 1000).toFixed(1)}-${f.end === null ? "?" : (f.end / 1000).toFixed(1)} s: ${f.way.toFixed(1)} walked (${f.across.toFixed(1)} across), ${s > 0 ? (f.way / s).toFixed(1) : "-"} b/s; ticks ${f.ticks}: sprint ${f.sprint}, walk ${f.walked}, air ${f.jumping}, standing ${f.standing}; gap ${f.gapStart} to ${f.gapEnd}; in its sight ${f.ticks ? ((100 * f.seen) / f.ticks).toFixed(0) : 0} %, at the end ${f.seenEnd === null ? "?" : f.seenEnd ? "seen" : "unseen"}; blows ${f.blows}${held ? `; held: ${held}` : ""}`;
  };
  t.diagnostic(`${label}: ${r.alive ? `alive at ${bot.health.toFixed(1)}` : "DEAD"}, lowest ${lowest.toFixed(1)}, the brute's blows ${blows}, flights ${flights.length}`);
  for (const f of flights) {
    t.diagnostic(`${label} flight ${fl(f)}`);
    t.diagnostic(`${label} path ${f.path.join(" ")}`);
  }
  for (const l of lines) t.diagnostic(`${label} | ${l.slice(0, 400)}`);
  await nether(`kill @e[type=!minecraft:player,${PLACE.area}]`).catch(() => undefined);
  return r;
}

describe("the flight from a piglin brute on a bastion's floors (14g)", () => {
  test("the line and the fix in turn", { timeout: REPS * ARMS.length * 300_000 + 300_000 }, async (t) => {
    const reps: Rep[] = [];
    for (let rep = 0; rep < REPS; rep++) for (const arm of ARMS) reps.push(await caseRep(t, arm, `${arm} rep ${rep + 1}`));
    for (const arm of ARMS) {
      const of = reps.filter((r) => r.arm === arm);
      const fl = of.flatMap((r) => r.flights).filter((f) => f.end !== null && f.end > f.start);
      const secs = fl.reduce((n, f) => n + ((f.end as number) - f.start) / 1000, 0);
      const way = fl.reduce((n, f) => n + f.way, 0);
      const ticks = fl.reduce((n, f) => n + f.ticks, 0);
      const sprint = fl.reduce((n, f) => n + f.sprint, 0);
      const walk = fl.reduce((n, f) => n + f.walked, 0);
      const held = fl.reduce((n, f) => n + [...f.held.values()].reduce((a, b) => a + b, 0), 0);
      const gaps = fl.map((f) => f.gapEnd ?? "-").join(", ");
      t.diagnostic(`SUMMARY ${arm}: alive ${of.filter((r) => r.alive).length}/${of.length}; lowest ${of.map((r) => r.lowest.toFixed(1)).join(", ")}; blows ${of.map((r) => r.blows).join(", ")}; flights ${fl.length}, ${secs.toFixed(1)} s, ${way.toFixed(0)} walked, ${secs > 0 ? (way / secs).toFixed(2) : "-"} b/s; ticks ${ticks}: sprint ${ticks ? ((100 * sprint) / ticks).toFixed(0) : 0} %, walk ${ticks ? ((100 * walk) / ticks).toFixed(0) : 0} %; step_held ${held}; gaps at the ends ${gaps}`);
    }
    if (MEASURE) return;
    for (const r of reps.filter((x) => x.arm === "fix")) assert.ok(r.alive, "alive");
  });
});
