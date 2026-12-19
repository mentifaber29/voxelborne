// Round 9x on the server (docs/phases/9x.md): the blaze cage at a spawner whose room holds lava. Round 9n made
// mc.findSpawner find z9d-s5's throne spawner at (-1448, 63, -1155): a basalt delta's lava pool lies at y 66 over the
// throne's open top and its lava has fallen into the throne. The cage refused it ("lava inside the spawner's room").
// The place is the fixture 9n-z9d-fortress (laid once per server 3000 east of its place, cloned over its place before
// every rep, as spawnerFind9n.itest.ts does). Needs a running server (MC_SERVER, under lockrun).
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { setEndRun } from "./bowLock";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { onFire } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { laySite, readSite } from "./testing/siteFixture";

const ONLY = (process.env.CAGE9X ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const SITE = "9n-z9d-fortress";
/** The master copy: this far east of the place. */
const DX = 3000;
/** One clone is at most 32768 blocks: slices of 2 along x (2 x 51 x 243). */
const SLICE = 2;
const SPAWNERS = [new Vec3(-1448, 63, -1155), new Vec3(-1388, 69, -1208)];
const THRONE = SPAWNERS[0];
/** The roof over the throne, where the bot waits while the place is laid again. */
const ROOF = new Vec3(-1449.5, 128, -1150.5);

let arena: Arena;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);

before(async () => {
  arena = await openArena("Cage9x");
  setPerception(arena.bot, VANILLA);
  setEndRun(arena.bot, true);
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await nether("forceload remove all").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(2000);
  await arena?.close();
});

function shifted(site: SiteFixture, dx: number): SiteFixture {
  return { ...site, kept: { ...site.kept, x0: site.kept.x0 + dx, x1: site.kept.x1 + dx } };
}

async function passed(command: string): Promise<boolean> {
  return /passed/i.test(await nether(command).catch(() => ""));
}

/** The master copy 3000 east, laid from the fixture once per server (a lodestone under its corner marks it). */
async function keepMaster(): Promise<string> {
  const site = readSite(SITE);
  const K = site.kept;
  const mark = `${K.x0 + DX} ${K.y0 - 1} ${K.z0}`;
  await nether(`forceload add ${K.x0 + DX} ${K.z0} ${K.x1 + DX} ${K.z1}`);
  for (let tries = 0; tries < 120 && !(await passed(`execute if loaded ${K.x0 + DX} ${K.y0} ${K.z0}`)); tries++) await sleep(500);
  if (await passed(`execute if block ${mark} minecraft:lodestone`)) return "the master copy kept";
  const started = Date.now();
  const commands = await laySite(nether, shifted(site, DX));
  for (const s of SPAWNERS) await nether(`setblock ${s.x + DX} ${s.y} ${s.z} minecraft:spawner{SpawnData:{entity:{id:"minecraft:blaze"}}} replace`);
  await nether(`setblock ${mark} minecraft:lodestone`);
  return `the master copy laid (${commands} commands, ${((Date.now() - started) / 1000).toFixed(0)} s)`;
}

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.interrupt("the test's rep is over");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 30000).catch(() => undefined);
}

/** The place cloned again from the master, its mobs killed; the bot on the Nether's roof over the throne meanwhile. */
async function layPlace(): Promise<void> {
  const bot = arena.bot;
  const K = readSite(SITE).kept;
  await quiet();
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await nether(`tp {bot} ${ROOF.x} ${ROOF.y} ${ROOF.z}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.onGround && bot.entity.position.y > 127, "the bot on the Nether's roof", 30000);
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 16},y=${K.y0 - 8},z=${K.z0 - 16},dx=${K.x1 - K.x0 + 32},dy=${K.y1 - K.y0 + 16},dz=${K.z1 - K.z0 + 32}]`);
  for (let x = K.x0; x <= K.x1; x += SLICE) {
    const x1 = Math.min(K.x1, x + SLICE - 1);
    const out = await nether(`clone ${x + DX} ${K.y0} ${K.z0} ${x1 + DX} ${K.y1} ${K.z1} ${x} ${K.y0} ${K.z0}`);
    if (!/cloned|^$/i.test(out) && !/No blocks/i.test(out)) throw new Error(`clone at x ${x}: ${out}`);
  }
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 16},y=${K.y0 - 8},z=${K.z0 - 16},dx=${K.x1 - K.x0 + 32},dy=${K.y1 - K.y0 + 16},dz=${K.z1 - K.z0 + 32}]`);
  await sleep(3000);
}

/** The throne's cells as the bot's world holds them, a slice a level (y from top to bottom). */
function view(centre: Vec3, r: number, y0: number, y1: number): string {
  const abbr = (n: string, level: unknown): string => {
    if (n === "air" || n === "cave_air") return ".";
    if (n === "lava") return Number(level) === 0 ? "L" : String(Math.min(9, Number(level)));
    if (n === "spawner") return "S";
    if (n === "nether_bricks") return "#";
    if (n === "nether_brick_fence") return "f";
    if (n === "nether_brick_stairs") return "s";
    if (n === "basalt" || n === "polished_basalt") return "b";
    if (n === "blackstone") return "k";
    if (n === "magma_block") return "m";
    if (n === "netherrack") return "n";
    if (n === "fire") return "F";
    if (n === "cobblestone") return "c";
    return "?";
  };
  const lines: string[] = [];
  for (let y = y1; y >= y0; y--) {
    lines.push(`y=${y} (x ${centre.x - r}..${centre.x + r} across)`);
    for (let z = centre.z - r; z <= centre.z + r; z++) {
      let line = "";
      for (let x = centre.x - r; x <= centre.x + r; x++) {
        const b = arena.bot.blockAt(new Vec3(x, y, z));
        line += b ? abbr(b.name, (b.getProperties() as { level?: unknown }).level) : " ";
      }
      lines.push(`${String(z).padStart(6)} ${line}`);
    }
  }
  return lines.join("\n");
}

test("the fortress's master copy", { timeout: 3_600_000 }, async (t) => {
  const said = await keepMaster();
  t.diagnostic(said);
  console.log(said);
});

/** A box of the bot's world as a site fixture (dumpSite.ts's format): the throne as the lava left it after the clone. */
function dumpLive(name: string, box: { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }): SiteFixture {
  const palette: string[] = [];
  const index = new Map<string, number>();
  const rows: SiteFixture["rows"] = [];
  for (let y = box.y0; y <= box.y1; y++) {
    for (let z = box.z0; z <= box.z1; z++) {
      const runs: Array<[number, number, number]> = [];
      let last = -1;
      for (let x = box.x0; x <= box.x1; x++) {
        const b = arena.bot.blockAt(new Vec3(x, y, z));
        if (!b) throw new Error(`unloaded at ${x},${y},${z}`);
        const props = Object.entries((b.getProperties?.() ?? {}) as Record<string, unknown>).map(([k, v]) => `${k}=${String(v)}`).sort();
        const state = `minecraft:${b.name}${props.length ? `[${props.join(",")}]` : ""}`;
        let i = index.get(state);
        if (i === undefined) {
          i = palette.length;
          palette.push(state);
          index.set(state, i);
        }
        if (i === last) runs[runs.length - 1][1]++;
        else runs.push([x - box.x0, 1, i]);
        last = i;
      }
      rows.push([y, z, runs]);
    }
  }
  return { name, dim: "the_nether", kept: box, from: `server ${process.env.MC_SERVER ?? "?"}, ${new Date().toISOString().slice(0, 16)}, the 9n fixture cloned in place, the lava settled`, palette, rows };
}

if (want("probe")) {
  test("probe: the throne as laid, and after the lava's flow", { timeout: 600_000 }, async () => {
    await layPlace();
    for (const wait of [0, 5000, 20000]) {
      await sleep(wait);
      console.log(`--- after ${wait / 1000} s more ---\n${view(THRONE, 6, 59, 69)}`);
    }
    if (process.env.CAGE9X_DUMP) {
      const fixture = dumpLive("9x-throne-live", { x0: -1464, y0: 54, z0: -1174, x1: -1432, y1: 74, z1: -1138 });
      const fs = await import("node:fs");
      const zlib = await import("node:zlib");
      fs.writeFileSync(process.env.CAGE9X_DUMP, zlib.gzipSync(JSON.stringify(fixture)));
      console.log(`dumped ${fixture.palette.length} states, ${fixture.rows.length} rows to ${process.env.CAGE9X_DUMP}`);
    }
  });
}

type Kit = Array<[string, number]>;
/** z9d-s5's kit in the fortress (spawnerFind9n.itest's: its inventory at 103 and 158 min): full iron, a diamond sword, 3 shields, 130 blocks, 17 meals. */
const RUN_KIT: Kit = [
  ["cobblestone", 64], ["netherrack", 32], ["basalt", 17], ["blackstone", 17], ["coal", 31], ["cooked_beef", 10], ["cooked_porkchop", 7], ["oak_log", 6],
  ["arrow", 4], ["oak_door", 3], ["shield", 2], ["stone_pickaxe", 3], ["iron_pickaxe", 1], ["flint", 2], ["oak_boat", 2], ["oak_planks", 2], ["string", 2],
  ["bow", 1], ["bucket", 1], ["crafting_table", 1], ["flint_and_steel", 1], ["furnace", 1], ["golden_helmet", 1], ["water_bucket", 1], ["diamond_sword", 1]
];

async function kit(items: Kit = RUN_KIT): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of items) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => bot.inventory.items().some((i) => i.name === "diamond_sword"), "the kit", 10000);
  await arena.cmd("item replace entity {bot} armor.head with minecraft:iron_helmet");
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "iron_helmet", "the kit on", 8000);
  const sword = bot.inventory.items().find((i) => i.name === "diamond_sword");
  if (sword) await bot.equip(sword, "hand").catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "health and food full", 8000);
}

interface CageRep {
  calls: number;
  cuts: number;
  /** A call's cage built and closed. */
  caged: boolean;
  /** The first refusal's reason. */
  refused: string;
  lava: string;
  rods: number;
  seconds: number;
  minHealth: number;
  hurts: number;
  lost: number;
  /** Samples (every 250 ms) with the bot in lava, and burning. */
  inLava: number;
  burning: number;
  died: boolean;
  results: string[];
  log: string[];
  reactions: string[];
  end: string;
}

const r1 = (n: number): number => Math.round(n * 10) / 10;
const rodsCarried = (): number => arena.bot.inventory.items().filter((i) => i.name === "blaze_rod").reduce((n, i) => n + i.count, 0);

/**
 * The model's calls of the cage at `spawner` from where the bot stands, again after a cut or a stop for time or "not
 * closed", until the rods are in, a refusal, a death, `maxCalls` calls or `budgetS`; the reflexes on, as in a run.
 */
async function cageRep(spawner: Vec3, budgetS: number, maxCalls = 4): Promise<CageRep> {
  const bot = arena.bot;
  const out: CageRep = { calls: 0, cuts: 0, caged: false, refused: "", lava: "", rods: 0, seconds: 0, minHealth: bot.health, hurts: 0, lost: 0, inLava: 0, burning: 0, died: false, results: [], log: [], reactions: [], end: "" };
  const t0 = Date.now();
  const rodsBefore = rodsCarried();
  let health = bot.health;
  let dead = false;
  const onHealth = (): void => {
    if (bot.health < health) {
      out.hurts++;
      out.lost += health - bot.health;
    }
    health = bot.health;
    if (bot.health > 0) out.minHealth = Math.min(out.minHealth, bot.health);
  };
  const onDeath = (): void => {
    dead = true;
  };
  const onLine = (line: string): void => {
    out.log.push(`${((Date.now() - t0) / 1000).toFixed(0)} s ${line}`);
    // The skill's own lines (a call's value over 4000 characters reaches the program as a preview of its start).
    if (/built: \d+ placed in [\d.]+ s, closed/.test(line)) out.caged = true;
    const lava = /lava inside the spawner's room at [^:]*: ((?:not )?made safe): (.*)$/.exec(line);
    if (lava) out.lava = `${lava[1]}: ${lava[2].slice(0, 160)}`;
  };
  const onReaction = (d: { name: string; why: string }): void => {
    if (out.reactions.length < 40) out.reactions.push(`${((Date.now() - t0) / 1000).toFixed(0)} s ${d.name}: ${d.why.slice(0, 90)}`);
  };
  let sampling = true;
  const sampler = (async () => {
    while (sampling) {
      const e = bot.entity as unknown as { isInLava?: boolean } | undefined;
      if (e?.isInLava) out.inLava++;
      if (bot.entity && onFire(bot.entity)) out.burning++;
      await sleep(250);
    }
  })();
  bot.on("health", onHealth);
  bot.on("death", onDeath);
  bot.on("blaze_cage" as never, onLine as never);
  bot.on("reaction_start" as never, onReaction as never);
  arena.body.reflexes.start();
  try {
    while (!dead && out.calls < maxCalls && Date.now() - t0 < budgetS * 1000) {
      const res = await arena.body.runProgram(`return await mc.blazeCage({ spawner: { x: ${spawner.x}, y: ${spawner.y}, z: ${spawner.z} } });`, { timeoutMs: 600000 }).catch((error: unknown) => ({ status: "threw", error: { message: String(error) } }) as never);
      out.calls++;
      const status = (res as { status?: string }).status ?? "?";
      const raw = (res as { value?: Record<string, unknown> }).value;
      // A value over 4000 characters comes as { truncated, preview } (program.ts): its stop and reason read from the preview's start.
      const preview = raw && raw.truncated && typeof raw.preview === "string" ? raw.preview : null;
      const v: Record<string, unknown> | undefined = preview
        ? { stoppedBecause: /"stoppedBecause":"([^"]*)"/.exec(preview)?.[1], why: /"why":"([^"]*)"/.exec(preview)?.[1], rods: /"rods":(\d+)/.exec(preview)?.[1], killed: /"killed":(\d+)/.exec(preview)?.[1], truncated: true }
        : raw;
      if (status === "interrupted") out.cuts++;
      const built = v?.built as { closed?: boolean; placed?: number } | undefined;
      const lava = v?.lava as { safe: boolean; placed: number; sources: number; seconds: number; text: string } | undefined;
      if (built?.closed) out.caged = true;
      const said = v ? `: ${String(v.stoppedBecause)}${v.why ? ` (${String(v.why).slice(0, 220)})` : ""}, rods ${String(v.rods)}, killed ${String(v.killed)}${built ? `, built ${String(built.placed)} closed ${String(built.closed)}` : ""}${lava ? `, lava ${lava.safe} ${lava.placed}/${lava.sources} ${lava.seconds} s` : ""}` : `: ${String((res as { error?: { message?: string } }).error?.message ?? "").slice(0, 160)}`;
      out.results.push(`${((Date.now() - t0) / 1000).toFixed(0)} s ${status}${said}`);
      if (v?.stoppedBecause === "refused" && !out.refused) out.refused = String(v.why ?? "");
      if (v?.stoppedBecause === "refused" || v?.stoppedBecause === "rods" || String(v?.stoppedBecause ?? "").startsWith("food")) break;
      if (status === "interrupted") await arena.body.reflexes.settled();
      await sleep(500);
    }
  } finally {
    out.seconds = r1((Date.now() - t0) / 1000);
    sampling = false;
    await sampler;
    bot.removeListener("health", onHealth);
    bot.removeListener("death", onDeath);
    bot.removeListener("blaze_cage" as never, onLine as never);
    bot.removeListener("reaction_start" as never, onReaction as never);
    out.died = dead;
    out.end = bot.entity.position.floored().toString();
    out.rods = rodsCarried() - rodsBefore;
    await quiet();
  }
  out.minHealth = r1(out.minHealth);
  out.lost = r1(out.lost);
  return out;
}

function summary(name: string, i: number, r: CageRep): string {
  return `${name} rep ${i}: ${r.refused ? `REFUSED (${r.refused.slice(0, 200)})` : r.caged ? "CAGED" : "not caged"}, rods ${r.rods}, ${r.seconds} s, ${r.calls} calls (${r.cuts} cut)${r.lava ? `, lava ${r.lava}` : ""}, min health ${r.minHealth}, ${r.hurts} hurts (${r.lost} lost), in lava ${r.inLava}, burning ${r.burning}${r.died ? ", DIED" : ""}, at the end ${r.end}`;
}

function print(t: { diagnostic(s: string): void }, name: string, i: number, r: CageRep): void {
  for (const l of [summary(name, i, r), `${name} rep ${i} results: ${JSON.stringify(r.results)}`, `${name} rep ${i} reactions: ${JSON.stringify(r.reactions)}`, `${name} rep ${i} log: ${JSON.stringify(r.log)}`]) {
    t.diagnostic(l);
    console.log(l);
  }
}

const REPS = Number(process.env.CAGE9X_REPS ?? 2);
const BUDGET_S = Number(process.env.CAGE9X_BUDGET ?? 600);
/** The basalt delta's top over the throne (spawnerFind9n's "throne" start): where the run's search began, 8 off the spawner. */
const THRONE_START = new Vec3(-1443.5, 67, -1148.5);

if (want("throne")) {
  test(`the cage at z9d's throne spawner in the delta's lava (the fixture in place), ${REPS} reps of ${BUDGET_S} s`, { timeout: (BUDGET_S + 300) * 1000 * REPS }, async (t) => {
    await arena.cmd("gamerule spawn_mobs true");
    for (let i = 1; i <= REPS; i++) {
      await layPlace();
      await kit();
      await nether(`tp {bot} ${THRONE_START.x} ${THRONE_START.y} ${THRONE_START.z}`);
      await eventually(() => arena.bot.entity.position.distanceTo(THRONE_START) < 2 && arena.bot.entity.onGround, "at the throne start", 30000);
      await sleep(1500);
      const r = await cageRep(THRONE, BUDGET_S);
      print(t, "throne", i, r);
    }
  });
}

// --- the built cases (the brief's small ones): a spawner's throne of nether bricks built in the open air over the lava sea
// south of the fortress, inside the fixture's box (the next clone puts the place back): a floor 13 by 13 at y 71, the room 5 by
// 5 round the spawner (y 72 up), a ring of bricks at the room's walls' feet (3 out), the spawner with its blaze. ---

const BUILT = new Vec3(-1482, 72, -1090);
const BUILT_BOX = { x0: BUILT.x - 8, y0: 70, z0: BUILT.z - 8, x1: BUILT.x + 8, y1: 79, z1: BUILT.z + 8 };
/** On the floor outside the ring, south-east of the room: where the bot calls the cage. */
const BUILT_START = new Vec3(BUILT.x + 5.5, 72, BUILT.z + 4.5);
type BuiltKind = "side" | "beside" | "lake";
const BUILT_WHAT: Record<BuiltKind, string> = {
  side: "a lava source in a channel east of the room flowing in through a gap at the foot of its east wall (the ring 2 high), over the room's floor",
  beside: "a lava source beside the spawner in the room (the ring 1 high), its flow over the room's floor",
  lake: "the room under a lava lake two deep (a basin round the room's top, its walls 3 high), pouring in: lava it cannot stop"
};

async function buildThrone(kind: BuiltKind): Promise<void> {
  const C = BUILT;
  const B = "minecraft:nether_bricks";
  const fill = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string): Promise<string> => nether(`fill ${C.x + x0} ${y0} ${C.z + z0} ${C.x + x1} ${y1} ${C.z + z1} ${block}`);
  const set = (dx: number, y: number, dz: number, block: string): Promise<string> => nether(`setblock ${C.x + dx} ${y} ${C.z + dz} ${block}`);
  await nether(`forceload add ${BUILT_BOX.x0 - 16} ${BUILT_BOX.z0 - 16} ${BUILT_BOX.x1 + 16} ${BUILT_BOX.z1 + 16}`);
  await nether(`fill ${BUILT_BOX.x0} ${BUILT_BOX.y0} ${BUILT_BOX.z0} ${BUILT_BOX.x1} ${BUILT_BOX.y1} ${BUILT_BOX.z1} minecraft:air`);
  await fill(-6, 71, -6, 6, 71, 6, B);
  const ringTop = kind === "side" ? 73 : 72;
  await fill(-3, 72, -3, 3, ringTop, -3, B);
  await fill(-3, 72, 3, 3, ringTop, 3, B);
  await fill(-3, 72, -3, -3, ringTop, 3, B);
  await fill(3, 72, -3, 3, ringTop, 3, B);
  await set(0, 72, 0, `minecraft:spawner{SpawnData:{entity:{id:"minecraft:blaze"}}}`);
  if (kind === "side") {
    // The gap at the east wall's foot, the channel east of it: the source on the floor, its walls north, south and east 1 high.
    await set(3, 72, 0, "minecraft:air");
    await set(4, 72, -1, B);
    await set(4, 72, 1, B);
    await set(5, 72, 0, B);
    await set(4, 72, 0, "minecraft:lava");
  }
  if (kind === "beside") await set(1, 72, 0, "minecraft:lava");
  if (kind === "lake") {
    // The basin's floor round the room's top (y 74, the room's top layer open over it), its walls at 6 out up to 77, the lake 75 and 76.
    await fill(-6, 74, -6, 6, 74, 6, B);
    await fill(-2, 74, -2, 2, 74, 2, "minecraft:air");
    await fill(-6, 75, -6, 6, 77, 6, B);
    await fill(-5, 75, -5, 5, 77, 5, "minecraft:air");
    await fill(-5, 75, -5, 5, 76, 5, "minecraft:lava");
  }
  await nether(`kill @e[type=!minecraft:player,x=${BUILT_BOX.x0 - 24},y=40,z=${BUILT_BOX.z0 - 24},dx=${BUILT_BOX.x1 - BUILT_BOX.x0 + 48},dy=60,dz=${BUILT_BOX.z1 - BUILT_BOX.z0 + 48}]`);
  // The lava's flow settled (the Nether's: a level a 0.5 s).
  await sleep(8000);
}

const BUILT_KINDS = (process.env.CAGE9X_BUILT ?? "side,beside,lake").split(",").filter(Boolean) as BuiltKind[];
const BUILT_REPS = Number(process.env.CAGE9X_BUILT_REPS ?? 2);

if (want("built")) {
  for (const kind of BUILT_KINDS) {
    test(`the built throne "${kind}": ${BUILT_WHAT[kind]}, ${BUILT_REPS} reps of ${BUDGET_S} s`, { timeout: (BUDGET_S + 300) * 1000 * BUILT_REPS }, async (t) => {
      await arena.cmd("gamerule spawn_mobs true");
      for (let i = 1; i <= BUILT_REPS; i++) {
        await quiet();
        await nether(`forceload add ${BUILT_BOX.x0 - 16} ${BUILT_BOX.z0 - 16} ${BUILT_BOX.x1 + 16} ${BUILT_BOX.z1 + 16}`);
        // On the Nether's roof over it while it is built.
        await nether(`tp {bot} ${BUILT.x + 0.5} 128 ${BUILT.z + 0.5}`);
        await eventually(() => String(arena.bot.game.dimension).includes("nether") && arena.bot.entity.onGround && arena.bot.entity.position.y > 127, "the bot on the Nether's roof", 30000);
        await buildThrone(kind);
        await kit();
        await nether(`tp {bot} ${BUILT_START.x} ${BUILT_START.y} ${BUILT_START.z}`);
        await eventually(() => arena.bot.entity.position.distanceTo(BUILT_START) < 2 && arena.bot.entity.onGround, "at the built throne's start", 30000);
        await sleep(1500);
        const r = await cageRep(BUILT, BUDGET_S);
        print(t, kind, i, r);
      }
    });
  }
}
