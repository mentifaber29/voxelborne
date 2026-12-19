// Round 25b on the server (docs/phases/25b.md): z25e's death (snap-dfcd9f95, 209.3 min, the Nether, seed 1852993657658368789,
// difficulty easy as the world's level.dat has it; "tried to swim in lava to escape Magma Cube"; a golden helmet, iron chest, legs
// and boots, a shield in the off hand, an iron sword, 14 pearls, 54 netherrack, no pickaxe). In mc.findFortress on a basalt
// delta's lower magma floor a medium magma cube (Size 1, 4 of 4 health) sat one floor down in a pocket at (-5.7, 39, -878). The
// defend took it 4.7 off after the floor's hurt and was cut by the magma after 1 s; off_magma's nearest cell clear of lava was
// (-6, 39, -879), beside the cube, its way along a lava hole in the floor; the cube struck 5 times in 3 s with the shield down
// and the fifth blow put the bot into the hole (19.3 to 9.3). Out by a pearl, alight 15 s with no water, dead in the lava below.
// The place: the fixture 25b-z25e-delta (a copy of the run's Nether region file read offline, after the death), laid where it
// lies in the test server's Nether once, under a lid of netherrack one over its box, and patched back before every rep.
//
// Cases (MAGMA25B names them, a comma list; MAGMA25B_REPS the reps of each, default 6; MAGMA25B_ARM, default fix:
//   line   magmaWayOff.ts magmaWayKnobs.clearOfCubes and magmaFight.ts magmaFightKnobs (fightOn, sneak) off;
//   way    the way's cells and walk clear of the cubes' touch only (clearOfCubes on, the fight's knobs off);
//   fix    all on: the way as `way`, and the fight on the magma goes on (the defend not cut, off_magma not begun or given up
//          for a fight at hand, the fight's sneak on the magma while it stands)):
//   off    the run's off_magma start: the bot on the magma at (-3.9, 40, -874.4) (where the defend's 1 s left it), the sword in the
//          hand, facing the cube; the medium cube summoned at the run's (-5.7, 39, -878); a program standing (mc.wait, again when
//          cut, as the model's), the reflexes on, MAGMA25B_MS (30 s).
//   land   the run's defend start: the bot on the upper floor's magma at (-1.9, 41, -876.7) (where the floor first hurt it after
//          the clutch drop), netherrack in the hand, the rest as `off`.
// Measured (one MEASURE line a rep): died, the lava (first touch, seconds in it), the lowest health, the hurts by kind, the
// cube's blows and the shield's blocks, each blow's push, the reactions in order with their ends, off_magma's ways (the
// body's magma_way events), the cube killed or not, the end; the fights cut by the magma ("stopped: standing on magma"), the
// cube's blows while off_magma held the body, and the seconds a fight (defend, fight_cubes) stood on the magma sneaking and not.
// Run (one server-test job, a test server of its own):
//   MAGMA25B_ARM=line MAGMA25B_REPS=8 npm run test:file -- --keep src/body/magmaCube25b.itest.ts
import { after, before, beforeEach, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { DAMAGE_TYPES } from "../eval/hits";
import { setEndRun } from "./bowLock";
import { magmaFightKnobs } from "./magmaFight";
import { onMagmaNow } from "./magmaSneak";
import { magmaWayKnobs } from "./magmaWayOff";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { onFire } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.MAGMA25B ?? "off").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.MAGMA25B_REPS ?? 6);
const ARM = (process.env.MAGMA25B_ARM ?? "fix").trim().toLowerCase();
const CASE_MS = Number(process.env.MAGMA25B_MS ?? 30000);
const DIFFICULTY = (process.env.MAGMA25B_DIFFICULTY ?? "easy").trim().toLowerCase();
const TAG = "magma25b";

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const r2 = (n: number): number => Math.round(n * 100) / 100;
let deaths = 0;
const damages: Array<{ t: number; type: string; cause: number }> = [];
/** The shield's blocks (the bot's entity status 29). */
let blocks = 0;

const SITE = readSite("25b-z25e-delta");
const K = SITE.kept;
const BOX = `x=${K.x0},y=${K.y0},z=${K.z0},dx=${K.x1 - K.x0},dy=${K.y1 - K.y0 + 12},dz=${K.z1 - K.z0}`;
/** The lid: one layer of netherrack over the box (what the test world holds over the place stays out of it). */
const LID_Y = K.y1 + 1;
/** Where the bot waits while the place is patched: on the lid over the place. */
const PARK = { x: -3.5, y: LID_Y + 1, z: -874.5 };
/** Cells that tell the place is laid: the start's magma, the lava hole beside the run's way, the cube's pocket's floor, the upper floor's magma. */
const LAID: Array<[number, number, number, string]> = [[-4, 39, -875, "magma_block"], [-4, 39, -877, "lava"], [-6, 38, -878, "magma_block"], [-2, 40, -877, "magma_block"], [-5, 39, -877, "blackstone"]];
/** The medium cube's place in the run (its feet at the first blow). */
const CUBE = { x: -5.7, y: 39, z: -878 };
const CASES: Readonly<Record<string, { start: Vec3Like; yaw: number; hold: string }>> = {
  off: { start: { x: -3.9, y: 40, z: -874.4 }, yaw: 153, hold: "iron_sword" },
  land: { start: { x: -1.9, y: 41, z: -876.7 }, yaw: 109, hold: "netherrack" }
};

/** z25e's kit at 209 min (its last state, the worn pieces as worn as there). */
const KIT: Array<[string, number]> = [
  ["iron_sword[damage=112]", 1], ["netherrack", 54], ["ender_pearl", 14], ["cooked_beef", 14], ["cooked_porkchop", 7], ["cooked_chicken", 3], ["cooked_mutton", 1],
  ["coal", 16], ["arrow", 12], ["bow[damage=371]", 1], ["glowstone_dust", 10], ["feather", 10], ["warped_nylium", 12], ["warped_roots", 9], ["warped_wart_block", 4],
  ["warped_fungus", 1], ["stick", 4], ["jungle_planks", 2], ["iron_ingot", 2], ["crafting_table", 2], ["furnace", 1], ["flint_and_steel", 1], ["jungle_door", 3],
  ["jungle_boat", 2], ["water_bucket", 1], ["iron_helmet", 1]
];

function result(name: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${ARM} ${name} ${rep} ${JSON.stringify(data)}`);
}

before(async () => {
  arena = await openArena("Magma25bBot");
  useArena(arena);
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  // The run's: a dragon run, the bow kept for the End, the pearls kept (escape_lava's "under the 14 an End run keeps").
  setEndRun(arena.bot, true);
  await arena.cmd(`difficulty ${DIFFICULTY}`);
  await arena.cmd("gamerule spawn_mobs false");
  const client = (arena.bot as unknown as { _client: { on(e: string, f: (p: Record<string, unknown>) => void): void } })._client;
  client.on("damage_event", (p) => {
    if (p.entityId !== arena.bot.entity?.id) return;
    damages.push({ t: Date.now(), type: DAMAGE_TYPES[p.sourceTypeId as number] ?? String(p.sourceTypeId), cause: Number(p.sourceCauseId ?? 0) - 1 });
  });
  client.on("entity_status", (p) => {
    if (p.entityId === arena.bot.entity?.id && Number(p.entityStatus) === 29) blocks += 1;
  });
  // The lid first (its chunks loaded for it), then the place, once.
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  for (let tries = 0; ; tries++) {
    const out = await nether(`fill ${K.x0} ${LID_Y} ${K.z0} ${K.x1} ${LID_Y} ${K.z1} minecraft:netherrack`).catch((e: unknown) => String(e));
    if (!/not loaded|unloaded/i.test(out) || tries >= 60) break;
    await sleep(1000);
  }
  const t0 = Date.now();
  await laySite(nether, SITE);
  console.log(`${TAG}: laid z25e's delta in ${Math.round((Date.now() - t0) / 1000)} s`);
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  magmaWayKnobs.clearOfCubes = true;
  magmaFightKnobs.fightOn = true;
  magmaFightKnobs.sneak = true;
  if (arena) {
    setPerception(arena.bot, OPEN);
    setEndRun(arena.bot, false);
  }
  await arena?.cmd("difficulty easy").catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  await unloadSite(nether, SITE).catch(() => undefined);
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
  magmaWayKnobs.clearOfCubes = ARM !== "line";
  magmaFightKnobs.fightOn = ARM === "fix";
  magmaFightKnobs.sneak = ARM === "fix";
});

async function toPlace(p: Vec3Like, yaw: number): Promise<void> {
  const bot = arena.bot;
  await nether(`tp ${bot.username} ${p.x} ${p.y} ${p.z} ${yaw} 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - p.x) < 0.05 && Math.abs(bot.entity.position.z - p.z) < 0.05, "at the place", 30000);
}

/** The place as before the death: what a rep (or a death) changed put back from the fixture, the bot on the lid meanwhile. */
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

async function kit(hold: string): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [slot, item] of [["head", "golden_helmet[damage=33]"], ["chest", "iron_chestplate[damage=69]"], ["legs", "iron_leggings[damage=69]"], ["feet", "iron_boots[damage=69]"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  for (const [item, n] of KIT) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.items().some((i) => i.name === "iron_sword") && bot.inventory.items().some((i) => i.name === "ender_pearl" && i.count === 14), "the kit on", 10000);
  const held = bot.inventory.items().find((i) => i.name === hold);
  if (held) await bot.equip(held, "hand");
  await eventually(() => bot.heldItem?.name === hold, `${hold} in the hand`, 4000);
}

/** Health and food full, the fire out. */
async function vitals(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:fire_resistance 2 0 true");
  await eventually(() => !onFire(bot.entity), "the fire out", 15000).catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000);
  await arena.cmd("effect clear {bot}");
}

interface Blow {
  t: string;
  at: Vec3;
  cube: string;
  far: number;
  end: Vec3 | null;
  lava: boolean;
  shield: boolean;
}

interface Watch {
  t0: number;
  lines: string[];
  minHealth: number;
  died: boolean;
  lavaS: number;
  lavaAt: string | null;
  hurts: Record<string, number>;
  cubeBlows: number;
  blows: Blow[];
  blocked: number;
  /** Seconds a fight (defend, fight_cubes) held the body on the magma floor, sneaking and not. */
  fightMagmaS: { sneaking: number; not: number };
  stop(): void;
}

function watch(cubeIds: Set<number>): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const deaths0 = deaths;
  const damages0 = damages.length;
  const at = (t = Date.now()): string => `${((t - t0) / 1000).toFixed(2)}s`;
  const where = (): string => (bot.entity?.position ? `(${r2(bot.entity.position.x)},${r1(bot.entity.position.y)},${r2(bot.entity.position.z)})` : "?");
  let current: string | null = null;
  const w: Watch = { t0, lines: [], minHealth: bot.health, died: false, lavaS: 0, lavaAt: null, hurts: {}, cubeBlows: 0, blows: [], blocked: 0, fightMagmaS: { sneaking: 0, not: 0 }, stop: () => undefined };
  const blocks0 = blocks;
  const on = <T>(event: string, f: (d: T) => void): (() => void) => {
    bot.on(event as never, f as never);
    return () => bot.removeListener(event as never, f as never);
  };
  let lastHealth = bot.health;
  const following: Array<{ blow: Blow; ticks: number }> = [];
  let seenDamages = damages0;
  const offs = [
    on<{ name: string; why: string }>("reaction_start", (d) => {
      current = d.name;
      w.lines.push(`${at()} start ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 200)}`);
    }),
    on<{ name: string; outcome: string }>("reaction_end", (d) => {
      current = null;
      w.lines.push(`${at()} end ${d.name} ${where()} h${r1(bot.health)}: ${String(d.outcome).slice(0, 320)}`);
    }),
    on<Record<string, unknown>>("magma_way", (d) => void w.lines.push(`${at()} magma_way ${JSON.stringify(d)}`)),
    on<string>("lava_escape", (line) => void w.lines.push(`${at()} lava_escape: ${String(line).slice(0, 160)}`)),
    on<string>("cube_stand", (line) => void w.lines.push(`${at()} cube_stand: ${String(line).slice(0, 200)}`)),
    on<string>("cube_shield", (line) => void w.lines.push(`${at()} cube_shield: ${String(line).slice(0, 200)}`)),
    on<string>("walls", (line) => void w.lines.push(`${at()} walls: ${String(line).slice(0, 200)}`)),
    on<unknown>("health", () => {
      if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
      if (bot.health < lastHealth - 0.01) {
        const d = damages.length > damages0 ? damages[damages.length - 1] : null;
        w.lines.push(`${at()} hurt ${r1(lastHealth)} to ${r1(bot.health)}${d && Date.now() - d.t < 300 ? ` (${d.type})` : ""} at ${where()} held by ${current ?? (arena.body.busy ? "a program" : "nothing")}`);
      }
      lastHealth = bot.health;
    })
  ];
  const onTick = (): void => {
    const e = bot.entity as (typeof bot.entity & { isInLava?: boolean }) | undefined;
    if (e && bot.health > 0 && e.isInLava) {
      w.lavaS += 0.05;
      w.lavaAt ??= `${at()} ${where()}`;
    }
    if (e && bot.health > 0 && (current === "defend" || current === "fight_cubes") && onMagmaNow(bot)) {
      if (bot.getControlState("sneak")) w.fightMagmaS.sneaking += 0.05;
      else w.fightMagmaS.not += 0.05;
    }
    while (seenDamages < damages.length) {
      const d = damages[seenDamages++];
      if (!cubeIds.has(d.cause) || !e) continue;
      const cube = bot.entities[d.cause];
      following.push({
        ticks: 30,
        blow: {
          t: at(d.t),
          at: e.position.clone(),
          cube: cube?.position ? `(${r2(cube.position.x)},${r1(cube.position.y)},${r2(cube.position.z)})` : "?",
          far: 0,
          end: null,
          lava: false,
          shield: !!bot.usingHeldItem
        }
      });
    }
    for (const f of following) {
      if (f.ticks <= 0 || !e) continue;
      f.ticks -= 1;
      f.blow.far = Math.max(f.blow.far, Math.hypot(e.position.x - f.blow.at.x, e.position.z - f.blow.at.z));
      f.blow.end = e.position.clone();
      if (e.isInLava) f.blow.lava = true;
      if (f.ticks === 0) w.blows.push(f.blow);
    }
  };
  bot.on("physicsTick", onTick);
  w.stop = () => {
    for (const off of offs) off();
    bot.removeListener("physicsTick", onTick);
    for (const f of following) if (f.ticks > 0) w.blows.push(f.blow);
    w.died = deaths > deaths0;
    w.blocked = blocks - blocks0;
    for (const d of damages.slice(damages0)) {
      w.hurts[d.type] = (w.hurts[d.type] ?? 0) + 1;
      if (cubeIds.has(d.cause)) w.cubeBlows += 1;
    }
    w.lavaS = r1(w.lavaS);
    w.fightMagmaS = { sneaking: r1(w.fightMagmaS.sneaking), not: r1(w.fightMagmaS.not) };
  };
  return w;
}

/** The program the bot stands in (the model's), again whenever it is cut and the body is free, until `until`. */
async function standing(until: number): Promise<void> {
  while (Date.now() < until - 500 && arena.bot.health > 0) {
    const left = until - Date.now();
    await arena.body.runProgram(`await mc.wait(${Math.max(500, left - 300)}); return "waited";`, { timeoutMs: left + 2000 }).catch(() => undefined);
    await sleep(300);
  }
}

async function summonCube(p: Vec3Like): Promise<Entity> {
  const bot = arena.bot;
  const before = new Set(Object.values(bot.entities).filter((e) => e.name === "magma_cube").map((e) => e.id));
  await nether(`summon minecraft:magma_cube ${p.x} ${p.y} ${p.z} {Size:1,PersistenceRequired:1b,Tags:["${TAG}"]}`);
  let found: Entity | undefined;
  await eventually(() => !!(found = Object.values(bot.entities).find((e) => e.name === "magma_cube" && !before.has(e.id) && e.position && e.position.distanceTo(new Vec3(p.x, p.y, p.z)) < 3)), "the cube at the client", 10000);
  return found!;
}

async function deltaCase(name: string, rep: number): Promise<void> {
  const bot = arena.bot;
  const c = CASES[name];
  await patchThePlace();
  await kit(c.hold);
  // On the magma sneaking (no burn) until the reflexes start.
  bot.setControlState("sneak", true);
  for (let tries = 1; ; tries++) {
    await toPlace(c.start, c.yaw);
    const grounded = await eventually(() => bot.entity.onGround, "on the ground", 5000).then(() => true, () => false);
    if (grounded) break;
    if (tries >= 2) throw new Error("not on the ground at the place after two teleports");
    await sleep(2000);
  }
  await vitals();
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  const cube = await summonCube(CUBE);
  const cubeIds = new Set<number>([cube.id]);
  const onSpawn = (e: Entity): void => {
    if (e.name === "magma_cube") cubeIds.add(e.id);
  };
  bot.on("entitySpawn", onSpawn);
  const w = watch(cubeIds);
  arena.body.reflexes.start();
  bot.setControlState("sneak", false);
  const program = standing(w.t0 + CASE_MS);
  try {
    while (Date.now() - w.t0 < CASE_MS && bot.health > 0) await sleep(100);
  } finally {
    bot.removeListener("entitySpawn", onSpawn);
  }
  const alive = [...cubeIds].filter((id) => bot.entities[id]?.position).map((id) => `#${id}${id === cube.id ? " (the medium)" : ""}`);
  arena.body.interrupt("the case's end");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  stopNavigation(bot);
  bot.clearControlStates();
  await Promise.race([program, sleep(5000)]);
  await sleep(500);
  w.stop();
  const end = bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?";
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  if (w.died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
  result(name, rep, {
    died: w.died,
    lava: w.lavaAt !== null,
    lavaAt: w.lavaAt,
    lavaS: w.lavaS,
    minHealth: r1(w.minHealth),
    hurts: w.hurts,
    cubeBlows: w.cubeBlows,
    offMagmaBlows: w.lines.filter((l) => l.includes("(mob_attack)") && l.includes("held by off_magma")).length,
    magmaCuts: w.lines.filter((l) => / end (defend|fight_cubes) .*standing on magma/.test(l)).length,
    fightMagmaS: w.fightMagmaS,
    blocked: w.blocked,
    cubesLeft: alive,
    mediumKilled: !alive.some((s) => s.includes("medium")),
    blows: w.blows.map((b) => `${b.t} at (${r2(b.at.x)},${r1(b.at.y)},${r2(b.at.z)}), cube ${b.cube}, shield ${b.shield ? "up" : "down"}: pushed ${r2(b.far)} to ${b.end ? `(${r2(b.end.x)},${r1(b.end.y)},${r2(b.end.z)})` : "?"}${b.lava ? " INTO THE LAVA" : ""}`),
    lines: w.lines,
    end: w.died ? "dead" : end
  });
}

for (const name of Object.keys(CASES)) {
  test(`${name}: z25e's medium cube by the magma floor's lava holes (${ARM})`, { skip: !ONLY.includes(name) }, async () => {
    for (let rep = 1; rep <= REPS; rep++) await deltaCase(name, rep);
  });
}
