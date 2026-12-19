// Round 13z on the server (docs/phases/13z.md). z13j-s1 (the line df303ec1, server 1, 177.8 min, "tried to swim in lava to
// escape" a ghast): mc.findFortress had stood the bot 75 s on the end of its own lava bridge, given up after 5 (x 163 to 167,
// y 52, z -1074: one block of netherrack wide, 21 over the lava sea in a basalt delta). A ghast 35 off charged: firm_ground
// "no firm ground within 7 (0 stands looked at): off its burst by the keys: 3.8 to (163.5, 53, -1073.5)"; that shot missed.
// The model's turn came (5 s); early_gear began 0.5 s after ("no pickaxe to use, no spare": the stone pickaxe had broken
// digging the pillar down), set a table down at (162, 53, -1074) and crafted; 3 s in the ghast's next fireball hit the
// standing bot (the shield down) and burst: the bridge's 162 to 164 and the table gone, the bot thrown 3.4 south and 3 up,
// 26 down into the lava. lava_escape's pearls put it on a block of basalt in the sea, burning; dead 12 s later.
// The fixture 13z-z13j-s1-pier (regionSite.ts, a copy of server 1's world after the death); the bridge's three blocks the
// burst took laid again (PIER.restore), the fires out. The ghast as in 10h's drills: summoned at the bot's height (a ghast
// takes a target within 4 of its own height), set to the run's place (150.6, 45.4, -1096.7) at its first charge and held
// there, back to the bot's height when it has not charged for 8 s. The bot at firm_ground's start (167.3, 53, -1073.5) with
// the run's inventory at 177.4 min (no pickaxe; the worn pieces and the swords at the run's wear), health and food full.
// The drill, PIER13Z_MS long (default 40 s): a program standing (the search's stand; firm_ground cuts it), the model's turn
// (MODEL_TURN_MS), a look round (mc.observe), the model's turn again, and so on.
// Arms (PIER13Z_ARMS, a comma list, "fix" by default; "line,fix" alternates them rep by rep): "line" both knobs off (the
// line df303ec1: BLAST_CHORE's blastChoreKnobs.giveWay false, a quiet chore runs on through the shot; OFF_BURST_FURTHER's
// offBurstKnobs.further false, the step off the burst OFF_BURST along only), "chore" the chore's cut alone, "fix" both on.
// PIER13Z_REPS reps of each.
// Measured: deaths, falls (deeper than 3), lava ticks, the hits, the reactions and their ends (early_gear's), each fireball
// and burst. Asserted for the fix (assertHeld): alive, no fall deeper than 3, no tick in lava; the line is reported only.
// Needs a running server (MC_SERVER, under lockrun); the place is laid in place in the Nether.
import assert from "node:assert/strict";
import { after, before, test, type TestContext } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { DAMAGE_TYPES } from "../eval/hits";
import { blastChoreKnobs, ghastCharging, supportCells } from "./blastFloor";
import { offBurstKnobs } from "./ghastHitBack";
import { setEndRun } from "./bowLock";
import { inventoryCount } from "./items";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { onFire } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";

const ARMS = (process.env.PIER13Z_ARMS ?? "fix").split(",").map((s) => s.trim()).filter((s) => s === "line" || s === "chore" || s === "fix");
const REPS = Number(process.env.PIER13Z_REPS ?? 2);
const DRILL_MS = Number(process.env.PIER13Z_MS ?? 40000);
const TAG = "ghast13z";
/** The model's turn after a program (the run's: 5.0, 3.1, 4.0, 2.7 s). */
const MODEL_TURN_MS = Number(process.env.PIER13Z_TURN ?? 5000);
/** The search's stand (a program standing; firm_ground cuts it at the first charge). */
const STAND_MS = 20000;
/** The ghast back to the bot's height when it has not charged this long. */
const LOST_MS = 8000;

let arena: Arena;
let deaths = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);

type Box = { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number };

/** z13j-s1's place: the end of the given-up bridge; the ghast where the run's client saw it at the hit (177.55 min). */
const PIER = {
  site: "13z-z13j-s1-pier",
  /** The bridge's two blocks and its pillar's top (the shore the bridge began from) the burst took. */
  restore: [
    { x: 162, y: 52, z: -1074, block: "netherrack" },
    { x: 163, y: 52, z: -1074, block: "netherrack" },
    { x: 164, y: 52, z: -1074, block: "netherrack" }
  ],
  bot: { x: 167.3, y: 53, z: -1073.5, yaw: -90 },
  ghast: { x: 150.6, y: 45.4, z: -1096.7 },
  dipY: 54,
  // The state at 177.44 min (the inventory's counts with the worn pieces and the off hand's shield taken out).
  kit: [
    ["netherrack", 92], ["oak_planks", 21], ["cooked_porkchop", 20], ["gravel", 16], ["cooked_beef", 14], ["ender_pearl", 13], ["coal", 6], ["flint", 6], ["cooked_mutton", 5],
    ["gold_nugget", 5], ["feather", 4], ["basalt", 4], ["cobbled_deepslate", 3], ["oak_door", 3], ["white_wool", 2], ["raw_gold", 2], ["twisting_vines", 2], ["oak_boat", 2],
    ["furnace", 1], ["warped_nylium", 1], ["water_bucket", 1], ["warped_fungus", 1], ["flint_and_steel", 1], ["stick", 1], ["iron_helmet", 1], ["shield", 1], ["crafting_table", 1],
    ["iron_sword[damage=222]", 1], ["iron_sword[damage=105]", 1]
  ] as Array<[string, number]>
};

before(async () => {
  arena = await openArena("Ghast13z");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  setEndRun(arena.bot, true);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  blastChoreKnobs.giveWay = true;
  offBurstKnobs.further = true;
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await killAbout().catch(() => undefined);
  await unloadSite(nether, readSite(PIER.site)).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(2000);
  await arena?.close();
});

/** Every mob about the place (and the ghast, its fireballs, the items), within 48 across and 32 up of the box. */
async function killAbout(filter = "type=!minecraft:player"): Promise<void> {
  const K = readSite(PIER.site).kept;
  await nether(`kill @e[${filter},x=${K.x0 - 48},y=${K.y0 - 8},z=${K.z0 - 48},dx=${K.x1 - K.x0 + 96},dy=${K.y1 - K.y0 + 40},dz=${K.z1 - K.z0 + 96}]`);
}

async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of PIER.kit) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => inventoryCount(bot, "iron_sword") >= 2 && inventoryCount(bot, "water_bucket") >= 1 && inventoryCount(bot, "cobbled_deepslate") >= 3, "the kit", 10000);
  await arena.cmd("item replace entity {bot} armor.head with minecraft:golden_helmet[damage=42]");
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate[damage=48]");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings[damage=47]");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots[damage=47]");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield[damage=309]");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet", "the kit on", 8000);
}

async function fillChecked(box: Box, block: string, replace = ""): Promise<void> {
  for (let y = box.y0; y <= box.y1; y += 8) {
    const y1 = Math.min(box.y1, y + 7);
    const out = await nether(`fill ${box.x0} ${y} ${box.z0} ${box.x1} ${y1} ${box.z1} minecraft:${block}${replace ? ` replace minecraft:${replace}` : ""}`);
    assert.ok(/Successfully filled|No blocks were filled/.test(out), `fill ${block}: ${out}`);
  }
}

/** The place laid afresh (a rep's bursts take blocks and set fires), the taken blocks again, the fires out; the bot waits in the overworld. */
async function layPlace(): Promise<void> {
  const bot = arena.bot;
  const site = readSite(PIER.site);
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  await arena.cmd("effect clear {bot}");
  await arena.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5");
  await killAbout();
  await laySite(nether, site);
  const K = site.kept;
  for (const fire of ["fire", "soul_fire"]) await fillChecked({ x0: K.x0, x1: K.x1, y0: K.y0, y1: K.y1, z0: K.z0, z1: K.z1 }, "air", fire);
  for (const b of PIER.restore) await nether(`setblock ${b.x} ${b.y} ${b.z} minecraft:${b.block}`);
  await killAbout();
}

/** The bot where the run's stood, with the kit, health and food full, the place's chunks in. */
async function standAt(): Promise<void> {
  const bot = arena.bot;
  const K = readSite(PIER.site).kept;
  const at = PIER.bot;
  await kit();
  await nether(`tp {bot} ${at.x} ${at.y} ${at.z} ${at.yaw} 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - at.x) < 0.05 && Math.abs(bot.entity.position.z - at.z) < 0.05 && bot.entity.onGround, `at (${at.x}, ${at.y}, ${at.z})`, 20000);
  await eventually(() => !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) && !!bot.blockAt(new Vec3(PIER.ghast.x, PIER.ghast.y, PIER.ghast.z)), "the place's chunks at the client", 30000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await arena.cmd("time set 18000");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "health and food full", 8000);
  await sleep(300);
  assert.ok(String(bot.game.dimension).includes("nether") && bot.entity.position.distanceTo(new Vec3(at.x, at.y, at.z)) < 1, `the bot still at its place: ${bot.game.dimension} ${bot.entity.position}`);
}

interface Shot {
  id: number;
  t0: number;
  first: string;
  botAt0: string;
  last: Vec3;
  vel0: Vec3 | null;
  nearest: number;
  back: boolean;
  /** The reaction under way when it came within 8 of the bot. */
  under: string;
  end?: string;
}

interface Watch {
  t0: number;
  started: Array<{ t: number; name: string; why: string }>;
  ended: Array<{ t: number; name: string; outcome: string; at: string }>;
  hits: Record<string, { n: number; lost: number }>;
  hitsUnder: string[];
  lavaTicks: number;
  falls: Array<{ t: number; from: string; to: string; blocks: number }>;
  minHealth: number;
  programs: string[];
  shots: Map<number, Shot>;
  bursts: string[];
  track: string[];
  died: boolean;
  diedAt: number;
  over: boolean;
}

function theGhast(): Entity | null {
  return (Object.values(arena.bot.entities).find((e) => e.name === "ghast" && e.position) as Entity | undefined) ?? null;
}

function floorNow(): string {
  const bot = arena.bot;
  return supportCells((p) => bot.blockAt(p), bot.entity.position).map((c) => `${c.x},${c.y},${c.z}:${bot.blockAt(c)?.name ?? "?"}`).join(" ") || "none";
}

function reactingNow(): string {
  return arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-");
}

async function watch(ms: number, during: (w: Watch) => Promise<void>): Promise<Watch> {
  const bot = arena.bot;
  const t0 = Date.now();
  const w: Watch = { t0, started: [], ended: [], hits: {}, hitsUnder: [], lavaTicks: 0, falls: [], minHealth: bot.health, programs: [], shots: new Map(), bursts: [], track: [], died: false, diedAt: 0, over: false };
  const t = (): number => Date.now() - t0;
  const fmt = (p: Vec3): string => `${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}`;
  const where = (): string => fmt(bot.entity.position);
  const onStart = (d: { name: string; why: string }): void => {
    w.started.push({ t: t(), name: d.name, why: d.why.slice(0, 200) });
  };
  const onEnd = (d: { name: string; outcome: string }): void => {
    w.ended.push({ t: t(), name: d.name, outcome: d.outcome.slice(0, 240), at: where() });
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number }): void => {
    if (!bot.entity || p.entityId !== bot.entity.id) return;
    const kind = DAMAGE_TYPES[p.sourceTypeId] ?? String(p.sourceTypeId);
    const before = bot.health;
    if (kind !== "lava" && kind !== "on_fire" && kind !== "in_fire") w.hitsUnder.push(`${(t() / 1000).toFixed(2)} ${kind} under ${reactingNow()} at ${where()}`);
    setTimeout(() => {
      const h = (w.hits[kind] ??= { n: 0, lost: 0 });
      h.n += 1;
      h.lost += Math.max(0, before - bot.health);
    }, 150);
  };
  const onBurst = (p: { center?: { x: number; y: number; z: number }; x?: number; y?: number; z?: number; playerKnockback?: { x: number; y: number; z: number } | null }): void => {
    const c = p.center ?? (typeof p.x === "number" ? { x: p.x, y: p.y as number, z: p.z as number } : null);
    if (!c) return;
    const at = new Vec3(c.x, c.y, c.z);
    const k = p.playerKnockback;
    w.bursts.push(`${(t() / 1000).toFixed(2)} at ${fmt(at)}, ${at.distanceTo(bot.entity.position.offset(0, 0.9, 0)).toFixed(1)} from the bot's middle at ${where()} under ${reactingNow()}, floor ${floorNow()}${k ? `, pushed ${Math.hypot(k.x, k.y, k.z).toFixed(2)}` : ""}`);
  };
  let groundY = bot.entity.position.y;
  let groundAt = where();
  const onTick = (): void => {
    const e = bot.entity;
    const inLava = (e as typeof e & { isInLava?: boolean }).isInLava === true;
    if (inLava) w.lavaTicks += 1;
    if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
    if (e.onGround || (inLava && groundY - e.position.y > 3)) {
      if (groundY - e.position.y > 3) w.falls.push({ t: t(), from: groundAt, to: `${where()}${inLava ? " in lava" : ""}`, blocks: Math.round((groundY - e.position.y) * 10) / 10 });
      groundY = e.position.y;
      groundAt = where();
    }
    const middle = e.position.offset(0, 0.9, 0);
    const present = new Set<number>();
    for (const f of Object.values(bot.entities)) {
      if (f.name !== "fireball" || !f.position) continue;
      present.add(f.id);
      let s = w.shots.get(f.id);
      if (!s) {
        s = { id: f.id, t0: t(), first: fmt(f.position), botAt0: where(), last: f.position.clone(), vel0: null, nearest: f.position.distanceTo(middle), back: false, under: "" };
        w.shots.set(f.id, s);
      }
      const d = f.position.distanceTo(middle);
      if (d < 8 && !s.under) s.under = reactingNow();
      if (!s.vel0 && f.velocity.norm() > 0.05) s.vel0 = f.velocity.clone();
      if (s.vel0 && f.velocity.norm() > 0.05 && f.velocity.dot(s.vel0) < 0) s.back = true;
      s.nearest = Math.min(s.nearest, d);
      s.last = f.position.clone();
    }
    for (const s of w.shots.values()) {
      if (s.end || present.has(s.id)) continue;
      s.end = `${(t() / 1000).toFixed(2)} gone at ${fmt(s.last)}, ${s.last.distanceTo(middle).toFixed(1)} from the bot at ${where()}${s.back ? ", HIT BACK" : ""}`;
    }
  };
  const deathsBefore = deaths;
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot._client.on("damage_event", onDamage);
  bot._client.on("explosion", onBurst);
  bot.on("physicsTick", onTick);
  let running: Promise<void> | null = null;
  try {
    running = during(w).catch((error: unknown) => {
      w.track.push(`during: ${error instanceof Error ? error.message : String(error)}`);
    });
    while (t() < ms && deaths === deathsBefore) {
      if (w.track.length < 200) w.track.push(`${(t() / 1000).toFixed(1)} ${where()} h${bot.health.toFixed(1)}${onFire(bot.entity) ? " burning" : ""} ${reactingNow()}`);
      await sleep(500);
    }
  } finally {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot._client.removeListener("damage_event", onDamage);
    bot._client.removeListener("explosion", onBurst);
    bot.removeListener("physicsTick", onTick);
  }
  w.over = true;
  w.died = deaths !== deathsBefore;
  if (w.died) w.diedAt = t();
  arena.body.interrupt("the test's watch is over");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await Promise.race([running, sleep(5000)]);
  return w;
}

/** The ghast while `during` runs (10h's: at the bot's height, set to the run's place at its first charge, held there). */
async function underTheGhast(w: Watch, during: () => Promise<void>): Promise<void> {
  const g = PIER.ghast;
  await killAbout("type=minecraft:ghast");
  await nether(`summon minecraft:ghast ${g.x} ${PIER.dipY} ${g.z} {PersistenceRequired:1b,Tags:["${TAG}"]}`);
  let up = false;
  let chargedAt = Date.now();
  const watchCharge = (): void => {
    const ghast = theGhast();
    if (!ghast || !ghastCharging(ghast as never)) return;
    chargedAt = Date.now();
    if (!up) {
      up = true;
      w.track.push(`${((Date.now() - w.t0) / 1000).toFixed(1)} the ghast charging at ${ghast.position.y.toFixed(1)}: up to its place`);
      void nether(`tp @e[type=minecraft:ghast,tag=${TAG}] ${g.x} ${g.y} ${g.z}`).catch(() => undefined);
    }
  };
  arena.bot.on("physicsTick", watchCharge);
  const hold = setInterval(() => {
    if (up && Date.now() - chargedAt > LOST_MS) {
      up = false;
      w.track.push(`${((Date.now() - w.t0) / 1000).toFixed(1)} the ghast has not charged for ${LOST_MS / 1000} s: down to the bot's height`);
    }
    void nether(`tp @e[type=minecraft:ghast,tag=${TAG}] ${g.x} ${up ? g.y : PIER.dipY} ${g.z}`).catch(() => undefined);
  }, 1000);
  const sweep = setInterval(() => void killAbout(`type=!minecraft:player,type=!minecraft:ghast,type=!minecraft:fireball,type=!minecraft:item`).catch(() => undefined), 3000);
  const strays = setInterval(() => void killAbout(`type=minecraft:ghast,tag=!${TAG}`).catch(() => undefined), 3000);
  try {
    await during();
  } finally {
    arena.bot.removeListener("physicsTick", watchCharge);
    clearInterval(hold);
    clearInterval(sweep);
    clearInterval(strays);
  }
}

async function afterTheGhast(w: Watch): Promise<void> {
  await killAbout("type=minecraft:ghast").catch(() => undefined);
  await killAbout("type=minecraft:fireball").catch(() => undefined);
  if (w.died) {
    await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 15000).catch(() => undefined);
    await sleep(1500);
  }
}

function assertHeld(w: Watch): void {
  assert.equal(w.died, false, "alive");
  assert.deepEqual(w.falls, [], "no fall deeper than 3");
  assert.equal(w.lavaTicks, 0, "no tick in lava");
}

function report(t: TestContext, label: string, w: Watch): void {
  const count = (name: string): number => w.started.filter((s) => s.name === name).length;
  const p = arena.bot.entity.position;
  const shots = [...w.shots.values()];
  const gear = w.ended.filter((e) => e.name === "early_gear").map((e) => `${(e.t / 1000).toFixed(2)} ${e.outcome.slice(0, 120)}`);
  const lines = [
    `${label}: ${w.died ? `DIED at ${(w.diedAt / 1000).toFixed(1)} s` : `alive at health ${arena.bot.health.toFixed(1)} at ${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}`}, min health ${w.minHealth.toFixed(1)}, falls ${JSON.stringify(w.falls)}, lava ticks ${w.lavaTicks}, hits ${JSON.stringify(Object.fromEntries(Object.entries(w.hits).map(([k, v]) => [k, `${v.n}/${v.lost.toFixed(1)}`])))}, fireballs ${shots.length} (hit back ${shots.filter((s) => s.back).length}), bursts ${w.bursts.length}; firm_ground ${count("firm_ground")}, early_gear ${count("early_gear")}, step_aside ${count("step_aside")}, ghast_away ${count("ghast_away")}, escape_lava ${count("escape_lava")}`,
    `${label} hits under: ${JSON.stringify(w.hitsUnder)}`,
    `${label} early_gear ends: ${JSON.stringify(gear)}`,
    `${label} programs: ${JSON.stringify(w.programs)}`,
    `${label} reactions: ${JSON.stringify(w.started.map((s) => `${(s.t / 1000).toFixed(2)} ${s.name}: ${s.why}`))}`,
    `${label} ended: ${JSON.stringify(w.ended.map((e) => `${(e.t / 1000).toFixed(2)} ${e.name}: ${e.outcome} at ${e.at}`))}`,
    `${label} fireballs: ${JSON.stringify(shots.map((s) => `${(s.t0 / 1000).toFixed(2)} #${s.id} from ${s.first} (the bot at ${s.botAt0}), nearest ${s.nearest.toFixed(1)}, within 8 under ${s.under || "-"}; ${s.end ?? `still at ${s.last}`}`))}`,
    `${label} bursts: ${JSON.stringify(w.bursts)}`,
    `${label} track: ${w.track.join(" | ")}`
  ];
  for (const l of lines) {
    t.diagnostic(l);
    console.log(l);
  }
}

async function program(w: Watch, code: string, timeoutMs: number): Promise<void> {
  if (w.over) return;
  const from = Date.now();
  const r = await arena.body.runProgram(code, { timeoutMs }).catch((e: unknown) => ({ status: "error", error: { message: String(e) } }) as unknown as Awaited<ReturnType<typeof arena.body.runProgram>>);
  const why = String((r as { error?: { message?: string } }).error?.message ?? "").replace(/\s+/g, " ").slice(0, 160);
  w.programs.push(`${((from - w.t0) / 1000).toFixed(1)}+${((Date.now() - from) / 1000).toFixed(1)} s ${r.status}${why ? `: ${why}` : ""}`);
}

const order: string[] = [];
for (let rep = 1; rep <= REPS; rep++) for (const arm of ARMS) order.push(arm);

order.forEach((arm, i) => {
  const rep = Math.floor(i / ARMS.length) + 1;
  test(`pier ${arm} ${rep}: z13j-s1's end of its given-up bridge one block wide 21 over the lava sea, no pickaxe, a ghast firing from 35 off${arm === "fix" ? ": alive, no fall, no lava" : arm === "chore" ? " (the chore's cut alone, reported)" : " (the line, reported)"}`, async (t: TestContext) => {
    blastChoreKnobs.giveWay = arm !== "line";
    offBurstKnobs.further = arm === "fix";
    try {
      await layPlace();
      await standAt();
      const w = await watch(DRILL_MS, async (w0) => {
        await underTheGhast(w0, async () => {
          arena.body.reflexes.start();
          // The search's stand, cut by firm_ground at the first charge; then the model's turns and its looks round.
          await program(w0, `await mc.wait(${STAND_MS}); return "stood";`, STAND_MS + 2000);
          while (!w0.over && Date.now() < w0.t0 + DRILL_MS - 1000) {
            await sleep(Math.min(MODEL_TURN_MS, Math.max(0, w0.t0 + DRILL_MS - Date.now())));
            if (w0.over || Date.now() >= w0.t0 + DRILL_MS - 1000) break;
            await program(w0, `const p = mc.observe().position; return [p.x, p.y, p.z];`, 5000);
          }
        });
      });
      report(t, `PIER ${arm} ${rep}`, w);
      await afterTheGhast(w);
      if (arm === "fix") assertHeld(w);
    } finally {
      blastChoreKnobs.giveWay = true;
      offBurstKnobs.further = true;
    }
  });
});
