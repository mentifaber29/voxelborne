// Round 26c on the server (docs/phases/26c.md): z26c's death (snap-94a8e02d, 116.9 min, "speared by Zombified Piglin" at (228, 60,
// -108) with the seven rods) at its real place, the line (spareCellKnobs.walls off: 94a8e02d) against the fix (on): the break-off's
// walls with a calm zombified piglin in a cell of them.
// The fixture 26c-z26c-spawner, read offline from a copy of the run's Nether region r.0.-1 at the death (regionSite.ts): the
// fortress's blaze spawner room (260, 63, -108) with the cage's netherrack (its middle wall at x 260, the netherrack at (262, 63,
// -110) the piglin stood on), the carried furnace at (255, 60, -107), the corridor west to where the bot died; laid where it was in
// the test server's Nether, a shell of netherrack round the box (24c's sealShell), the spawner set with a blaze's spawn data.
// The case: the break-off as it began at 116.474 min ("health 12/20 with blaze 0.5 blocks away, 2 shooters in sight"), its walls
// at (261, 63, -110) ("plan: 0 to place, 2 held, cannot close; east a zombified_piglin in it, south a blaze in it"): the bot in
// that cell at health 12 and food 17 with the run's kit (the observation at 116.474 min and the hotbar record at 116.511 min), a
// calm zombified piglin in the east cell (on the netherrack, its body in (262, 64, -110)), two more calm ones 1 and 2 blocks
// south-east of the bot, a blaze in the south cell and one 3 off (the run's #18403 and #18358), every mob armed as the game arms it
// (spawnHand.ts); vanilla perception, the End run's mode, easy, natural spawning off, the spawner live from the start (range 16,
// its first wave SPARE26C_DELAY ticks in, 300 by default). The reflexes on and the break-off started at once through them
// (reflexes.ts takeOver, as the low-health branch starts it), so that the reflexes cut it, flee and fight as in the run; no
// program (the model's walk was cut by the break-off). A rep's watch SPARE26C_MS (60 s), ended early by a death.
// The arms (SPARE26C_ARMS, default "off,on", the order turned every other rep), SPARE26C_REPS reps of each, SPARE26C_LOG a file
// for the event log. One MEASURE line a rep: dead and by what, the lowest health, the piglins hurt by the bot (with the hit's caller
// and the hand), the tagged piglins angry at the server at any poll (1.21.11's anger_end_time past the game time, or angry_at; each
// 1.5 s) and at the end, the piglins' blows, the flights, the reactions started, the walls' notes. Asserted: nothing (a measure).
// Run with: npm run test:file -- --keep src/body/spareCell26c.itest.ts
import fs from "node:fs";
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { setEndRun } from "./bowLock";
import { forgetCaution } from "./caution";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { bunker } from "./reflexes";
import { readyShield } from "./shield";
import { spareCellKnobs } from "./spareCell";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite, unloadSite } from "./testing/siteFixture";
import { armed, summonArmed } from "./testing/spawnHand";

const ARMS = (process.env.SPARE26C_ARMS ?? "off,on").split(",").map((s) => s.trim()).filter((s) => s === "on" || s === "off") as Array<"on" | "off">;
const REPS = Math.max(1, Number(process.env.SPARE26C_REPS ?? 3));
const CASE_MS = Number(process.env.SPARE26C_MS ?? 60_000);
const DELAY = Number(process.env.SPARE26C_DELAY ?? 300);
const LOG = process.env.SPARE26C_LOG ?? "";
const TAG = "s26c";
const SITE = "26c-z26c-spawner";
const SPAWNER = { x: 260, y: 63, z: -108 };

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

/** The walls' cell (261, 63, -110), the bot in its middle, facing south-west as the run's F3 said (yaw 56). */
const START: P = { x: 261.5, y: 63, z: -109.5 };
/** The mobs at the walls' plan (116.474 to 116.487 min), put where a body stands in the room. */
const MOBS: Array<{ kind: string; at: P; name: string }> = [
  // In the east cell: on the netherrack at (262, 63, -110), its body in (262, 64, -110) (the run's #17957).
  { kind: "zombified_piglin", at: { x: 262.5, y: 64, z: -109.5 }, name: "p17957" },
  { kind: "zombified_piglin", at: { x: 262.5, y: 63, z: -108.5 }, name: "p17836" },
  { kind: "zombified_piglin", at: { x: 262.5, y: 63, z: -107.5 }, name: "p17834" },
  // In the south cell (261, 64, -109) (the run's #18403, 0.5 off), and 3 off south (#18358).
  { kind: "blaze", at: { x: 261.5, y: 64, z: -108.4 }, name: "b18403" },
  { kind: "blaze", at: { x: 261, y: 63.2, z: -106.5 }, name: "b18358" }
];
const PIGLINS = MOBS.filter((m) => m.kind === "zombified_piglin");

let arena: Arena;
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
let deaths = 0;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const KNOB_WAS = spareCellKnobs.walls;

before(async () => {
  arena = await openArena("Spare26c");
  useArena(arena);
  await arena.cmd("difficulty easy");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  if (LOG) {
    logFile = LOG;
    fs.writeFileSync(logFile, "");
  }
});

after(async () => {
  spareCellKnobs.walls = KNOB_WAS;
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  if (arena) setEndRun(arena.bot, false);
  await clearBox().catch(() => undefined);
  await nether(`data merge block ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} {RequiredPlayerRange:0s}`).catch(() => undefined);
  await unloadSite(nether, readSite(SITE)).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** Every mob, item and projectile of the box and round it. */
async function clearBox(): Promise<void> {
  const K = readSite(SITE).kept;
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 24},y=${K.y0 - 16},z=${K.z0 - 24},dx=${K.x1 - K.x0 + 48},dy=${K.y1 - K.y0 + 40},dz=${K.z1 - K.z0 + 48}]`).catch(() => undefined);
}

/** A block's state as dumpSite.ts writes it. */
function stateString(b: { name: string; getProperties?: () => Record<string, unknown> } | null): string | null {
  if (!b) return null;
  const props = Object.entries((b.getProperties?.() ?? {}) as Record<string, unknown>)
    .map(([k, v]) => `${k}=${String(v)}`)
    .sort();
  return `minecraft:${b.name}${props.length ? `[${props.join(",")}]` : ""}`;
}
const liquidOf = (s: string): string | null => (/^minecraft:(lava|water)/.test(s) ? s.replace(/\[.*$/, "") : null);

/** 24c's shell: the box's outer faces closed with netherrack where they are air or lava (the test world's own lava kept out). */
async function sealShell(K: SiteFixture["kept"]): Promise<void> {
  const [x0, y0, z0, x1, y1, z1] = [K.x0 - 1, K.y0 - 1, K.z0 - 1, K.x1 + 1, K.y1 + 1, K.z1 + 1];
  const faces: Array<[number, number, number, number, number, number]> = [
    [x0, y1, z0, x1, y1, z1],
    [x0, y0, z0, x1, y0, z1],
    [x0, y0, z0, x0, y1, z1],
    [x1, y0, z0, x1, y1, z1],
    [x0, y0, z0, x1, y1, z0],
    [x0, y0, z1, x1, y1, z1]
  ];
  for (const [a, b, c, d, e, f] of faces) {
    for (const what of ["lava", "air", "cave_air"]) await nether(`fill ${a} ${b} ${c} ${d} ${e} ${f} minecraft:netherrack replace minecraft:${what}`);
  }
}

/** The fixture's cells the world (the client's view) holds otherwise, set (21a's layDiff); the lit furnace as an unlit one. */
async function layDiff(site: SiteFixture, seen: string[] = []): Promise<number> {
  const bot = arena.bot;
  const K = site.kept;
  const solids: string[] = [];
  const liquids: string[] = [];
  let cells = 0;
  for (const [y, z, runs] of site.rows) {
    let run: { x0: number; x1: number; state: string } | null = null;
    const flush = (): void => {
      if (!run) return;
      const cmd = run.x0 === run.x1 ? `setblock ${run.x0} ${y} ${z} ${run.state}` : `fill ${run.x0} ${y} ${z} ${run.x1} ${y} ${z} ${run.state}`;
      (liquidOf(run.state) ? liquids : solids).push(cmd);
      run = null;
    };
    for (const [dx, length, i] of runs) {
      for (let n = 0; n < length; n++) {
        const x = K.x0 + dx + n;
        const want = site.palette[i].replace("lit=true", "lit=false");
        const have = stateString(bot.blockAt(new Vec3(x, y, z)) as never);
        if (have === null) throw new Error(`the box is not loaded at the client at ${x},${y},${z}`);
        // The spawner is set once below (with its spawn data), never by the lay; a fence's arms are the game's.
        const fenceSame = /_fence\[/.test(want) && want.replace(/\[.*$/, "") === have.replace(/\[.*$/, "");
        const furnaceSame = /furnace\[/.test(want) && /furnace\[/.test(have);
        const same = want === "minecraft:spawner" || fenceSame || furnaceSame || (liquidOf(want) ? liquidOf(want) === liquidOf(have) : want === have || (want === "minecraft:air" && have === "minecraft:cave_air") || (want === "minecraft:cave_air" && have === "minecraft:air"));
        if (same) {
          flush();
          continue;
        }
        cells++;
        if (seen.length < 12) seen.push(`${x},${y},${z} ${have.replace("minecraft:", "")} -> ${want.replace("minecraft:", "")}`);
        if (run && run.state === want && run.x1 === x - 1) run.x1 = x;
        else {
          flush();
          run = { x0: x, x1: x, state: want };
        }
      }
    }
    flush();
  }
  for (const cmd of [...solids, ...liquids]) await nether(cmd);
  return cells;
}

/** The place laid where it was, the bot waiting on the Nether's roof over it meanwhile (its chunks at the client). */
async function layPlace(): Promise<void> {
  const bot = arena.bot;
  const site: SiteFixture = readSite(SITE);
  const K = site.kept;
  const cx = Math.floor((K.x0 + K.x1) / 2);
  const cz = Math.floor((K.z0 + K.z1) / 2);
  await arena.cmd("effect give {bot} minecraft:resistance 120 4 true");
  await arena.cmd("effect give {bot} minecraft:fire_resistance 120 0 true");
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await nether(`data merge block ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} {RequiredPlayerRange:0s}`).catch(() => undefined);
  await nether(`tp {bot} ${cx + 0.5} 128 ${cz + 0.5}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.y > 127, "the bot on the Nether's roof", 30000);
  await sleep(1000);
  const t = Date.now();
  await eventually(() => !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x0, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x1, K.y0, K.z0)), "the box at the client", 30000);
  let set = 0;
  const passes: number[] = [];
  let left: string[] = [];
  for (let pass = 0; pass < 4; pass++) {
    await sealShell(K);
    left = [];
    const n = await layDiff(site, left);
    passes.push(n);
    set += n;
    if (n === 0) break;
    await sleep(3000);
  }
  log(`laid ${SITE} in ${((Date.now() - t) / 1000).toFixed(1)} s: ${set} cells set (passes ${passes.join(", ")})${left.length ? `; the last pass: ${left.join(" | ")}` : ""}`);
  if (passes[passes.length - 1] > 50) throw new Error(`the place did not settle: ${passes.join(", ")} cells set in the passes`);
  if (bot.blockAt(new Vec3(SPAWNER.x, SPAWNER.y, SPAWNER.z))?.name !== "spawner") {
    await nether(`setblock ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} minecraft:spawner{SpawnData:{entity:{id:"minecraft:blaze"}},RequiredPlayerRange:0s}`);
    await eventually(() => bot.blockAt(new Vec3(SPAWNER.x, SPAWNER.y, SPAWNER.z))?.name === "spawner", "the spawner set", 5000);
  }
  await clearBox();
}

function worn(item: string, left: number): string {
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, Math.round(max * (1 - left)))}]`;
}

/** z26c's kit at 116.474 min (its observation; the wear and the hotbar from the records at 116.474 and 116.511 min), the sword held. */
async function runKit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item, left] of [["head", "golden_helmet", 0.64], ["chest", "iron_chestplate", 0.82], ["legs", "iron_leggings", 0.81], ["feet", "iron_boots", 0.78]] as Array<[string, string, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 0.61)}`);
  const hotbar: Array<[number, string]> = [
    [0, worn("iron_pickaxe", 0.06)],
    [1, worn("iron_pickaxe", 0.13)],
    [2, "minecraft:crafting_table"],
    [3, worn("iron_sword", 0.31)],
    [4, "minecraft:cooked_beef 35"],
    [5, worn("iron_pickaxe", 0.92)],
    [6, "minecraft:blaze_rod 7"],
    [7, "minecraft:netherrack 39"],
    [8, "minecraft:netherrack 64"]
  ];
  for (const [slot, item] of hotbar) await arena.cmd(`item replace entity {bot} hotbar.${slot} with ${item}`);
  for (const [item, n] of [["feather", 13], ["birch_log", 10], ["arrow", 7], ["birch_door", 3], ["gold_nugget", 3], ["shield", 2], ["birch_boat", 2], ["crimson_roots", 2], ["bone", 1], ["coal", 1], ["ender_pearl", 1], ["flint_and_steel", 1], ["iron_helmet", 1], ["iron_ingot", 1], ["leather", 1], ["water_bucket", 1], ["white_wool", 1]] as Array<[string, number]>) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.items().some((i) => i.name === "water_bucket") && bot.inventory.items().some((i) => i.name === "iron_sword"), "the run's kit", 10000);
  bot.setQuickBarSlot(3);
  await readyShield(bot).catch(() => false);
}

/** Health and food as at the break-off (12 and 17): healed full, the saturation drained, then a magic hit and hunger. */
async function healthTo(health: number, food: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and food", 8000);
  await arena.cmd("effect give {bot} minecraft:hunger 3 255 true");
  await sleep(3200);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  if (bot.food > food) {
    await arena.cmd("effect give {bot} minecraft:hunger 10 60 true");
    await eventually(() => bot.food <= food, `food ${food} (at ${bot.food})`, 15000).catch(() => undefined);
    await arena.cmd("effect clear {bot} minecraft:hunger");
  }
  if (health < 20) {
    await arena.cmd(`damage {bot} ${Math.max(1, bot.health - health)} minecraft:magic`);
    await eventually(() => bot.health <= health + 0.5, `health ${health} (at ${bot.health})`, 8000);
  }
}

/** The server's anger of each tagged piglin: angry (anger_end_time past the game time, or an angry_at), calm, or gone. */
async function angerAll(): Promise<Array<"angry" | "calm" | "gone">> {
  const now = Number(/(\d+)/.exec(await nether("time query gametime"))?.[1] ?? 0);
  const out: Array<"angry" | "calm" | "gone"> = [];
  for (const { name } of PIGLINS) {
    const end = await nether(`data get entity @e[tag=${TAG}${name},limit=1] anger_end_time`).catch(() => "");
    if (/No entity/.test(end)) {
      out.push("gone");
      continue;
    }
    const m = /data: (-?\d+)/.exec(end);
    const at = await nether(`data get entity @e[tag=${TAG}${name},limit=1] angry_at`).catch(() => "");
    out.push((m && Number(m[1]) > now) || /has the following entity data/.test(at) ? "angry" : "calm");
  }
  return out;
}

/** The frames of src/body in a stack, short: the hit's caller. */
function callers(stack: string | undefined): string {
  return (stack ?? "")
    .split("\n")
    .slice(2)
    .map((l) => /at (?:async )?([^\s(]+)?\s*\(?.*[\\/](\w+\.ts):(\d+)/.exec(l))
    .filter((m): m is RegExpExecArray => !!m && !/itest/.test(m[2]))
    .slice(0, 4)
    .map((m) => `${m[1] ?? "?"}@${m[2]}:${m[3]}`)
    .join(" < ");
}

interface Outcome {
  died: boolean;
  by: string;
  lowest: number;
  piglinsHurt: string[];
  hits: number;
  piglinHits: number;
  everAngry: number;
  angryEnd: number;
  blows: number;
  flights: number;
  started: string[];
  walls: string[];
  seconds: number;
  where: string;
}

async function runRep(knob: "on" | "off", rep: number): Promise<Outcome> {
  const bot = arena.bot;
  spareCellKnobs.walls = knob === "on";
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  setPerception(bot, VANILLA);
  setEndRun(bot, true);
  await arena.cmd("gamerule spawn_mobs false");
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  await layPlace();
  await runKit();
  await nether(`tp {bot} ${START.x} ${START.y} ${START.z} 56 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(START.x, START.y, START.z)) < 0.6 && bot.entity.onGround, "the bot in its place", 20000);
  await clearBox();
  await healthTo(12, 17);
  await eventually(() => !Object.values(bot.entities).some((e) => e !== bot.entity && (e.name === "blaze" || e.name === "zombified_piglin")), "the box's mobs gone at the client", 5000).catch(() => undefined);
  // The piglins first (the one in the east cell where the walls' plan reads it), the blazes last, the clock at once after.
  for (const m of MOBS) {
    const out = await summonArmed(nether, `summon minecraft:${m.kind} ${m.at.x} ${m.at.y} ${m.at.z} ${armed(m.kind, `{PersistenceRequired:1b,Tags:["${TAG}","${TAG}${m.name}"]}`)}`);
    if (!/Summoned/.test(out)) throw new Error(out);
  }
  await eventually(() => Object.values(bot.entities).filter((e) => e.name === "blaze" || e.name === "zombified_piglin").length >= MOBS.length, "the mobs at the client", 5000).catch(() => undefined);
  await nether(`data merge block ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} {RequiredPlayerRange:16s,Delay:${DELAY}s}`);
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const where = (): string => fmt(bot.entity.position);
  const doing = (): string => arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-");
  const started: string[] = [];
  const walls: string[] = [];
  const piglinsHurt: string[] = [];
  let hits = 0;
  let piglinHits = 0;
  let blows = 0;
  let flights = 0;
  let lowest = bot.health;
  let by = "";
  const ever = new Set<string>();
  let lastHit: { t: number; id: number; name: string; caller: string; hand: string } | null = null;
  const deathsBefore = deaths;
  const rawAttack = bot.attack;
  bot.attack = ((target: Entity, swing?: boolean) => {
    hits += 1;
    if (target?.name === "zombified_piglin") piglinHits += 1;
    const caller = callers(new Error().stack);
    lastHit = { t: Date.now(), id: target?.id ?? -1, name: target?.name ?? "?", caller, hand: bot.heldItem?.name ?? "-" };
    log(`${sec().toFixed(2)} HIT ${target?.name}#${target?.id} at ${target?.position ? fmt(target.position) : "?"} from ${where()} hand ${bot.heldItem?.name ?? "-"} in ${doing()} | ${caller}`);
    return (rawAttack as (t: Entity, s?: boolean) => void).call(bot, target, swing);
  }) as typeof bot.attack;
  const onHurt = (entity: Entity, source?: Entity): void => {
    if (!entity) return;
    if (entity === bot.entity) {
      if (source?.name === "zombified_piglin") blows += 1;
      log(`${sec().toFixed(2)} HURT by ${source?.name ?? "?"} h${r1(bot.health)} in ${doing()}`);
      return;
    }
    if (entity.name !== "zombified_piglin" || source !== bot.entity) return;
    const hit = lastHit && Date.now() - lastHit.t < 600 ? lastHit : null;
    const line = `${sec().toFixed(1)} Z${entity.id} at ${fmt(entity.position)} by ${hit ? (hit.id === entity.id ? `a hit at it with ${hit.hand} (${hit.caller})` : `a hit at ${hit.name} with ${hit.hand} (${hit.caller})`) : "no hit of the bot just before"} in ${doing()}`;
    piglinsHurt.push(line);
    log(`${sec().toFixed(2)} PIGLIN HURT ${line}`);
  };
  const onStart = (d: { name: string; why: string }): void => {
    started.push(`${sec().toFixed(1)} ${d.name} h${r1(bot.health)}: ${d.why.slice(0, 110)}`);
    if (d.name === "flee_group" || d.name === "flee") flights += 1;
    log(`${sec().toFixed(2)} START ${d.name} at ${where()} h${r1(bot.health)}: ${d.why}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => log(`${sec().toFixed(2)} END ${d.name} at ${where()} h${r1(bot.health)}: ${String(d.outcome ?? "")}`);
  const onWalls = (what: unknown): void => {
    const text = typeof what === "string" ? what : JSON.stringify(what);
    if (walls.length < 12) walls.push(`${sec().toFixed(1)} ${text.slice(0, 200)}`);
    log(`${sec().toFixed(2)} WALLS ${text}`);
  };
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
  };
  const onChat = (msg: { toString(): string }): void => {
    const text = msg.toString();
    if (text.includes(bot.username) && /slain|shot|fell|died|killed|doomed|speared|burn|lava|fire|crisp|fireball/.test(text)) by = text;
  };
  let ticks = 0;
  const onTick = (): void => {
    ticks += 1;
    const e = bot.entity;
    if (!logFile || !e?.position || bot.health <= 0 || ticks % 10 !== 0) return;
    const mobs = Object.values(bot.entities)
      .filter((m) => m !== e && (m.name === "blaze" || m.name === "zombified_piglin") && m.position && m.position.distanceTo(e.position) <= 12)
      .map((m) => `${m.name === "blaze" ? "B" : "Z"}${m.id}${fmt(m.position)}`)
      .join(" ");
    log(`${sec().toFixed(2)} T ${fmt(e.position)} ${e.onGround ? "G" : "air"} h${r1(bot.health)} hand ${bot.heldItem?.name ?? "-"} ${doing()} | ${mobs}`);
  };
  bot.on("entityHurt", onHurt);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("walls" as never, onWalls as never);
  bot.on("health", onHealth);
  bot.on("message", onChat as never);
  bot.on("physicsTick", onTick);
  log(`==== knob ${knob} rep ${rep} at ${where()} health ${r1(bot.health)} food ${bot.food}`);
  arena.body.reflexes.start();
  const blaze = Object.values(bot.entities).filter((e) => e.name === "blaze" && e.position).sort((a, b) => a.position.distanceTo(bot.entity.position) - b.position.distanceTo(bot.entity.position))[0];
  type TakeOver = { takeOver(name: string, why: string, ms: number, react: (ctx: unknown) => Promise<string>, target?: number): Promise<void> };
  void (arena.body.reflexes as unknown as TakeOver).takeOver("break_off", "26c drill: health 12/20 with blaze 0.5 blocks away, 2 shooters in sight", 45000, (ctx) => bunker(ctx as never), blaze?.id);
  let polling = true;
  const poll = (async (): Promise<void> => {
    while (polling) {
      const anger = await angerAll().catch(() => [] as string[]);
      anger.forEach((a, i) => {
        if (a === "angry" && !ever.has(PIGLINS[i].name)) {
          ever.add(PIGLINS[i].name);
          log(`${sec().toFixed(2)} ANGRY ${PIGLINS[i].name} at the server`);
        }
      });
      await sleep(1500);
    }
  })();
  try {
    while (sec() * 1000 < CASE_MS && deaths === deathsBefore) await sleep(100);
  } finally {
    bot.attack = rawAttack;
    bot.removeListener("entityHurt", onHurt);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("walls" as never, onWalls as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("message", onChat as never);
    bot.removeListener("physicsTick", onTick);
  }
  const seconds = sec();
  const died = deaths !== deathsBefore;
  const at = where();
  const end = await angerAll().catch(() => [] as string[]);
  polling = false;
  await poll;
  arena.body.interrupt("the test's watch is over");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await nether(`data merge block ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} {RequiredPlayerRange:0s}`).catch(() => undefined);
  await clearBox();
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  log(`anger at the end (${PIGLINS.map((p) => p.name).join(", ")}): ${end.join(", ")}`);
  return { died, by, lowest: died ? 0 : r1(lowest), piglinsHurt, hits, piglinHits, everAngry: ever.size, angryEnd: end.filter((a) => a === "angry").length, blows, flights, started, walls, seconds: r1(seconds), where: at };
}

for (let rep = 1; rep <= REPS; rep++) {
  const order = rep % 2 === 1 ? ARMS : [...ARMS].reverse();
  for (const knob of order) {
    test(`26c walls knob ${knob} rep ${rep}: the break-off's walls at z26c's spawner with a calm zombified piglin in a cell`, { timeout: CASE_MS + 300_000 }, async (t) => {
      const o = await runRep(knob, rep);
      const line = `MEASURE ${TAG} knob ${knob} rep ${rep}: ${o.died ? `DIED (${o.by})` : "alive"}, lowest ${o.lowest}, piglins hurt by the bot ${o.piglinsHurt.length} (the bot's hits ${o.hits}, at a piglin ${o.piglinHits}), piglins angry at the server ${o.everAngry} of ${PIGLINS.length} (at the end ${o.angryEnd}), piglin blows ${o.blows}, flights ${o.flights}, ${o.seconds} s, at ${o.where}`;
      for (const l of [line, `  hurt: ${o.piglinsHurt.join(" | ") || "-"}`, `  started: ${o.started.join(" | ")}`, `  walls: ${o.walls.join(" | ")}`]) {
        t.diagnostic(l);
        console.log(l);
        log(l);
      }
    });
  }
}
