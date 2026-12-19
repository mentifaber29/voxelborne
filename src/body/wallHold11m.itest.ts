// Round 11m on the server (docs/phases/11m.md): z10y-s5 (the line 8f3d446, server 5, 242.5 min, "slain by Wither Skeleton")
// in a pocket over a Nether fortress's roof. mc.findSpawner walked the pocket; flee_group "3 wither_skeleton (nearest 8.7);
// weight 3 of 3", no way out ("a pocket of 292 cells shut in all round"): walled in where it stood at (791, 72, 1380), 8
// netherrack, health 20. The model's next program (mc.findSpawner, written 4.7 s into the flight) waited for the reaction;
// the hold in the walls ended at its 60 s with "2 still round the walls"; the program's first walk (a stand looking into
// the lead's column, (792, 74, 1380) within 1) dug the east head wall and stepped up onto the feet wall: the bot's head over
// its walls beside two wither skeletons, one came over the open side into its cell; defend, a mc.wait with the shield down,
// fight_close, the walls again with a skeleton inside them: dead 11 s after the hold.
//
// The place is the fixture 11m-z10y-pocket (server 5's world after the death, read by dumpSite.ts before any test), laid in
// place before each rep (10p's layDiff: only the cells the world holds otherwise), the run's walls taken out for the flight's
// start (the bot builds its own), natural spawning off, easy, vanilla perception. The run's kit at the flight (-73.7 s): a
// golden helmet (9 uses left), an iron chestplate, leggings and boots, one shield in the off hand, two stone swords, a stone
// pickaxe, 62 netherrack, 17 blackstone, 40 basalt, 16 ender pearls, 12 cooked porkchops. Health 20, food 20.
// The model: the run's program 4.7 s after the flight's start (the walk of the stand: mc.goTo((792, 74, 1380), range 1),
// queued behind the reaction as the run's; again after a plain failure, 3 walks at most), then its rhythm: a program (mc.wait
// 6 s), 4 s of the model's turn, again.
// Cases (WALL11M names them, a comma list; default "flight"):
//   flight  the run's start: the bot at (791.5, 72, 1380.5), no walls, three wither skeletons 8 to 9 off in the pocket.
//   four    the same, and a fourth 9 off at 45 s (the run's fight had four: one killed by the first defend, three that struck).
// (Walls up before the mobs come is no case: with the bot shut in already no flight begins, no hold; the skeletons, no line
// to the bot, wander round it.)
// WALL11M_ARM: "tree" (default; the tree as it is), or with the round's knobs (wallHold.ts) when the tree has them: "off"
// (none: the line's rules), "hold" (the guard, the long hold, the arrival's hold and the fight inside, no window), "window"
// (all of them).
// WALL11M_REPS the reps (default 1), WALL11M_MS a rep's time (default 180 s), WALL11M_LOG a file for the event log,
// WALL11M_TREE a label for the lines.
// Measured per rep (one MEASURE line): alive, the health at the end, the lowest, the skeletons' blows (shield up or down),
// the wither's hurts, the walls (done at, the bot in them how long, when it left or they opened, standing at the end), the
// first program's outcome, the skeletons killed and left (within 6), the reactions.
// Run with: npx tsx tools/coordinator/lockrun.ts 5 "11m drill" --limit 40 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/wallHold11m.itest.ts
import fs from "node:fs";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite, unloadSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.WALL11M ?? "flight").split(",").map((s) => s.trim()).filter(Boolean);
const ARM = (process.env.WALL11M_ARM ?? "tree").trim();
const REPS = Math.max(1, Number(process.env.WALL11M_REPS ?? 1));
const CASE_MS = Number(process.env.WALL11M_MS ?? 180_000);
const LOG = process.env.WALL11M_LOG ?? "";
const TREE = process.env.WALL11M_TREE ?? "";
const SITE = "11m-z10y-pocket";
const TAG = "w11m";
const PROGRAM_MS = 6000;
const MODEL_TURN_MS = 4000;
/** The run's model wrote its next program 4.7 s into the flight (turn 321). */
const FIRST_PROGRAM_AFTER_MS = 4700;
const RUN_WALK = "const r = await mc.goTo({x: 792, y: 74, z: 1380}, {range: 1}); return r;";
/** The run's walk tried at most this often (again after a plain failure: no path, the movement taken over). */
const WALKS = 3;

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

const CELL: P = { x: 791, y: 72, z: 1380 };
const BOT: P = { x: 791.5, y: 72, z: 1380.5 };
const WALLS: P[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
].flatMap(([dx, dz]) => [0, 1].map((dy) => ({ x: CELL.x + dx, y: CELL.y + dy, z: CELL.z + dz })));
const SKELETONS: Record<string, P[]> = {
  flight: [
    { x: 799.5, y: 72, z: 1378.5 },
    { x: 798.5, y: 72, z: 1374.5 },
    { x: 796.5, y: 72, z: 1373.5 }
  ]
};
SKELETONS.four = [...SKELETONS.flight, { x: 798.5, y: 72, z: 1377.5 }];
/** The cases' later ones: summoned this long after the start (the rest at the start). */
const LATER: Record<string, Record<number, number>> = { four: { 3: 45_000 } };

// The round's knobs, when the tree has them (the line has none: the file runs on both).
type Knobs = { guard: boolean; window: boolean; longHold: boolean; arrive?: boolean; inside?: boolean };
let knobs: Knobs | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  knobs = (require("./wallHold") as { wallHoldKnobs?: Knobs }).wallHoldKnobs ?? null;
} catch {
  knobs = null;
}
const knobsWere = knobs ? { ...knobs } : null;
const ARMS: Record<string, Knobs> = {
  off: { guard: false, window: false, longHold: false, arrive: false, inside: false },
  hold: { guard: true, window: false, longHold: true, arrive: true, inside: true },
  window: { guard: true, window: true, longHold: true, arrive: true, inside: true }
};

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
let deaths = 0;

before(async () => {
  arena = await openArena("Wall11m");
  useArena(arena);
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  if (LOG) {
    logFile = LOG;
    fs.appendFileSync(logFile, "");
  }
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (knobs && knobsWere) Object.assign(knobs, knobsWere);
  if (arena) setPerception(arena.bot, OPEN);
  await clearBox().catch(() => undefined);
  await unloadSite(nether, readSite(SITE)).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** Every mob, item and projectile of the box and round it (the run's own mobs and drops are still in this world). */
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
const isWall = (x: number, y: number, z: number): boolean => WALLS.some((w) => w.x === x && w.y === y && w.z === z);

/** The fixture's cells the world (the client's view) holds otherwise, set (10p's layDiff); fire as air; the walls as `walls` says. */
async function layDiff(site: SiteFixture, walls: boolean, seen: string[] = []): Promise<number> {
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
      for (let k = 0; k < length; k++) {
        const x = K.x0 + dx + k;
        const fixture = site.palette[i];
        const want = isWall(x, y, z) ? (walls ? "minecraft:netherrack" : "minecraft:air") : fixture.startsWith("minecraft:fire") ? "minecraft:air" : fixture;
        const have = stateString(bot.blockAt(new Vec3(x, y, z)) as never);
        if (have === null) throw new Error(`the box is not loaded at the client at ${x},${y},${z}`);
        const same = liquidOf(want) ? liquidOf(want) === liquidOf(have) : want === have;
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

/** The place laid in place, the bot waiting on the Nether's roof over it meanwhile (its chunks at the client). */
async function layPlace(walls: boolean): Promise<void> {
  const bot = arena.bot;
  const site: SiteFixture = readSite(SITE);
  const K = site.kept;
  const cx = Math.floor((K.x0 + K.x1) / 2);
  const cz = Math.floor((K.z0 + K.z1) / 2);
  await arena.cmd("effect give {bot} minecraft:resistance 120 4 true");
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await nether(`tp {bot} ${cx + 0.5} 128 ${cz + 0.5}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.y > 127, "the bot on the Nether's roof", 30000);
  await sleep(1000);
  const t = Date.now();
  await eventually(() => !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x0, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x1, K.y0, K.z0)), "the box at the client", 30000);
  let set = 0;
  const passes: number[] = [];
  let left: string[] = [];
  for (let pass = 0; pass < 4; pass++) {
    left = [];
    const n = await layDiff(site, walls, left);
    passes.push(n);
    set += n;
    if (n === 0) break;
    await sleep(3000);
  }
  log(`laid in ${((Date.now() - t) / 1000).toFixed(1)} s: ${set} cells set (passes ${passes.join(", ")})${left.length ? `; the last pass: ${left.join(" | ")}` : ""}`);
  if (passes[passes.length - 1] > 50) throw new Error(`the place did not settle: ${passes.join(", ")} cells set in the passes`);
  await clearBox();
}

function worn(item: string, usesLeft?: number): string {
  if (usesLeft === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - usesLeft)}]`;
}

/** z10y-s5's kit at the flight (-73.7 s; the equipment's wear at -9.8 s), the stone sword in the hand. */
async function runKit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item, left] of [["head", "golden_helmet", 9], ["chest", "iron_chestplate", 161], ["legs", "iron_leggings", 146], ["feet", "iron_boots", 115]] as Array<[string, string, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 171)}`);
  // The hotbar as the run's: soul soil, a stone sword, the stone pickaxe, a stone sword, -, porkchops, soul sand, netherrack, beef.
  const hotbar: Array<[number, string]> = [[0, "minecraft:soul_soil 1"], [1, `${worn("stone_sword", 58)} 1`], [2, `${worn("stone_pickaxe", 47)} 1`], [3, `${worn("stone_sword", 62)} 1`], [5, "minecraft:cooked_porkchop 12"], [6, "minecraft:soul_sand 4"], [7, "minecraft:netherrack 62"], [8, "minecraft:cooked_beef 1"]];
  for (const [slot, item] of hotbar) await arena.cmd(`item replace entity {bot} hotbar.${slot} with ${item}`);
  await arena.cmd(`give {bot} ${worn("iron_helmet", 120)}`);
  for (const [item, n] of [["basalt", 40], ["blackstone", 17], ["ender_pearl", 16], ["gravel", 16], ["gold_nugget", 15], ["raw_gold", 13], ["coal", 19], ["flint", 8], ["nether_bricks", 6], ["arrow", 6], ["bone", 5], ["warped_wart_block", 5], ["birch_door", 3], ["warped_fungus", 3], ["spruce_planks", 2], ["warped_planks", 2], ["warped_nylium", 2], ["raw_iron", 2], ["oak_planks", 1], ["stick", 1], ["crafting_table", 1], ["spruce_boat", 1], ["warped_roots", 1], ["black_wool", 1], ["flint_and_steel", 1], ["water_bucket", 1]] as Array<[string, number]>) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.items().some((i) => i.name === "water_bucket") && bot.inventory.items().some((i) => i.name === "netherrack"), "the run's kit", 10000);
  bot.setQuickBarSlot(1);
  await readyShield(bot).catch(() => false);
}

/** Health 20 and food 20 (the run's at the flight). */
async function stateOf(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and food", 8000);
}

async function summon(p: P, name: string): Promise<void> {
  const out = await summonArmed(nether, `summon minecraft:wither_skeleton ${p.x} ${p.y} ${p.z} {PersistenceRequired:1b,Tags:["${TAG}","${TAG}${name}"],equipment:{mainhand:{id:"minecraft:stone_sword",count:1}}}`);
  if (!/Summoned/.test(out)) throw new Error(out);
}

const DAMAGE_TYPES = ["arrow", "bad_respawn_point", "cactus", "campfire", "cramming", "dragon_breath", "drown", "dry_out", "ender_pearl", "explosion", "fall", "falling_anvil", "falling_block", "falling_stalactite", "fireball", "fireworks", "fly_into_wall", "freeze", "generic", "generic_kill", "hot_floor", "in_fire", "in_wall", "indirect_magic", "lava", "lightning_bolt", "mace_smash", "magic", "mob_attack", "mob_attack_no_aggro", "mob_projectile", "on_fire", "out_of_world", "outside_border", "player_attack", "player_explosion", "sonic_boom", "spear", "spit", "stalagmite", "starve", "sting", "sweet_berry_bush", "thorns", "thrown", "trident", "unattributed_fireball", "wind_charge", "wither", "wither_skull"];

interface Outcome {
  died: boolean;
  by: string;
  end: number;
  lowest: number;
  blowsUp: number;
  blowsDown: number;
  witherHurts: number;
  wallsAt: number | null;
  inWallsS: number;
  leftAt: number | null;
  leftHow: string;
  standing: number;
  firstProgram: string;
  killed: number;
  near: number;
  alive: number;
  started: string[];
  ended: string[];
  words: string[];
  windows: string[];
  where: string;
  track: string[];
  seconds: number;
}

async function runCase(name: string, rep: number): Promise<Outcome> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  await layPlace(false);
  await runKit();
  // Facing east (yaw -90 for the command), as the run looked toward the lead.
  await nether(`tp {bot} ${BOT.x} ${BOT.y} ${BOT.z} -90 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(BOT.x, BOT.y, BOT.z)) < 0.6 && bot.entity.onGround, "the bot in its place", 20000);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  await clearBox();
  await stateOf();
  for (const e of Object.values(bot.entities)) if (e !== bot.entity && e.name === "wither_skeleton") delete bot.entities[e.id];
  if (knobs) Object.assign(knobs, ARM === "tree" ? knobsWere : ARMS[ARM]);
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const started: string[] = [];
  const ended: string[] = [];
  const windows: string[] = [];
  const track: string[] = [];
  let lowest = bot.health;
  let blowsUp = 0;
  let blowsDown = 0;
  let witherHurts = 0;
  let by = "";
  const deathsBefore = deaths;
  let over = false;
  let firstProgram = "";
  let flightAt = 0;
  const where = (): string => fmt(bot.entity.position);
  const solid = (p: P): boolean => bot.blockAt(new Vec3(p.x, p.y, p.z))?.boundingBox === "block";
  const standingNow = (): number => WALLS.filter(solid).length;
  const inCell = (): boolean => {
    const f = bot.entity.position.floored();
    return f.x === CELL.x && f.y === CELL.y && f.z === CELL.z;
  };
  let wallsAt: number | null = null;
  let leftAt: number | null = null;
  let leftHow = "";
  let inWallsTicks = 0;
  const onStart = (d: { name: string; why: string }): void => {
    started.push(`${sec().toFixed(1)} ${d.name}: ${d.why.slice(0, 140)}`);
    if (d.name === "flee_group" && !flightAt) flightAt = Date.now();
    log(`${sec().toFixed(2)} START ${d.name} at ${where()} h${r1(bot.health)}: ${d.why}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    const text = String(d.outcome ?? "");
    ended.push(`${sec().toFixed(1)} ${d.name}: ${text.slice(0, 400)}`);
    log(`${sec().toFixed(2)} END ${d.name} at ${where()} h${r1(bot.health)}: ${text}`);
  };
  const onWalls = (what: unknown): void => log(`${sec().toFixed(2)} WALLS ${String(what)}`);
  const onWindow = (what: unknown): void => {
    const text = typeof what === "string" ? what : JSON.stringify(what);
    if (windows.length < 40) windows.push(`${sec().toFixed(1)} ${text}`.slice(0, 200));
    log(`${sec().toFixed(2)} WINDOW ${text}`);
  };
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceCauseId?: number }): void => {
    if (p.entityId !== bot.entity?.id) return;
    const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
    const type = DAMAGE_TYPES[p.sourceTypeId] ?? String(p.sourceTypeId);
    const up = bot.usingHeldItem;
    if (type === "mob_attack" && cause?.name === "wither_skeleton") {
      if (up) blowsUp += 1;
      else blowsDown += 1;
      log(`${sec().toFixed(2)} BLOW shield ${up ? "up" : "down"} at ${where()} from ${cause.position ? fmt(cause.position) : "?"} walls ${standingNow()}/8 ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")}`);
    } else if (type === "wither") witherHurts += 1;
    else log(`${sec().toFixed(2)} HURT ${type}`);
  };
  const onChat = (msg: { toString(): string }): void => {
    const text = msg.toString();
    if (text.includes(bot.username) && /slain|shot|fell|died|killed|doomed|hit the ground|blown|burn|lava|withered|fire/.test(text)) by = text;
  };
  let ticks = 0;
  const onTick = (): void => {
    ticks += 1;
    const e = bot.entity;
    if (!e?.position || bot.health <= 0) return;
    const standing = standingNow();
    if (wallsAt === null && standing === 8 && inCell()) wallsAt = sec();
    if (wallsAt !== null && leftAt === null) {
      if (!inCell()) {
        leftAt = sec();
        leftHow = `out of its cell at ${where()}, ${standing}/8 standing, ${arena.body.reflexes.reacting ?? (arena.body.busy ? "a program" : "-")}`;
      } else if (standing < 7) {
        leftAt = sec();
        leftHow = `${8 - standing} of its walls open (${WALLS.filter((w) => !solid(w)).map(fmt).join(" ")}), ${arena.body.reflexes.reacting ?? (arena.body.busy ? "a program" : "-")}`;
      } else inWallsTicks += 1;
    }
    if (!logFile || ticks % 10 !== 0) return;
    const mobs = Object.values(bot.entities).filter((m) => m !== e && m.name === "wither_skeleton" && m.position).map((m) => `W${m.id % 1000}@${fmt(m.position)}`).join(" ");
    log(`${sec().toFixed(2)} T ${fmt(e.position)} h${r1(bot.health)} walls ${standing}/8${bot.usingHeldItem ? " USE" : ""}${bot.getControlState("sneak") ? " SNEAK" : ""} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")} | ${mobs}`);
  };
  // The reactions' whole words, as the model reads them (the trace's reaction_end keeps 200 characters).
  const host = arena.body as unknown as { addEvent(name: string, detail: string): void };
  const addWas = host.addEvent;
  const words: string[] = [];
  host.addEvent = (n: string, d: string): void => {
    if (words.length < 12) words.push(`${sec().toFixed(1)} ${n}: ${d}`);
    log(`${sec().toFixed(2)} WORDS ${n}: ${d}`);
    addWas.call(arena.body, n, d);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("walls" as never, onWalls as never);
  bot.on("wall_window" as never, onWindow as never);
  bot.on("health", onHealth);
  bot.on("message", onChat as never);
  bot.on("physicsTick", onTick);
  bot._client.on("damage_event", onDamage);
  log(`==== ${TREE} ${name} arm ${ARM}${knobs ? ` (knobs ${JSON.stringify(knobs)})` : " (no knobs)"} rep ${rep} at ${where()} health ${r1(bot.health)} food ${bot.food} walls ${standingNow()}/8`);
  const later = LATER[name] ?? {};
  for (const [i, p] of SKELETONS[name].entries()) if (later[i] === undefined) await summon(p, `W${i}`);
  arena.body.reflexes.start();
  const laterOnes = Object.entries(later).map(async ([i, ms]) => {
    await sleep(ms);
    if (over || deaths !== deathsBefore) return;
    await summon(SKELETONS[name][Number(i)], `W${i}`);
    log(`${sec().toFixed(2)} SUMMONED W${i} at ${fmt(SKELETONS[name][Number(i)])}`);
  });
  const model = (async (): Promise<void> => {
    // The run's program: written 4.7 s into the flight, queued behind the reaction.
    const until = Date.now() + 30000;
    while (!flightAt && Date.now() < until && !over) await sleep(100);
    if (flightAt) await sleep(Math.max(0, flightAt + FIRST_PROGRAM_AFTER_MS - Date.now()));
    if (over || deaths !== deathsBefore) return;
    // The walk again after a plain failure (the run's model ran its search again after each stop; a reflex's cut is met
    // by the waits below, as the run's "staying protected" wait), WALKS in all at most.
    for (let walk = 0; walk < WALKS && !over && deaths === deathsBefore; walk++) {
      if (walk > 0) await sleep(MODEL_TURN_MS);
      const queued = sec();
      log(`${sec().toFixed(2)} MODEL the run's walk queued (${walk + 1})`);
      const first = await arena.body.runProgram(RUN_WALK, { timeoutMs: 60000 }).catch((error: unknown) => ({ status: "threw", error: String(error) }) as never);
      const f = first as unknown as { status?: string; error?: string; value?: unknown; result?: unknown };
      const text = `queued ${queued.toFixed(1)}, ended ${sec().toFixed(1)}: ${f.status ?? "?"} ${JSON.stringify(f.error ?? f.value ?? f.result ?? "").slice(0, 220)}`;
      firstProgram += `${firstProgram ? " || " : ""}${text}`;
      log(`${sec().toFixed(2)} MODEL ${text}`);
      if (f.status !== "error" && f.status !== "threw") break;
    }
    while (!over && deaths === deathsBefore) {
      await sleep(MODEL_TURN_MS);
      if (over || deaths !== deathsBefore) break;
      await arena.body.runProgram(`await mc.wait(${PROGRAM_MS}); return "waited";`, { timeoutMs: 60000 }).catch(() => undefined);
    }
  })();
  let lastTrack = 0;
  try {
    while (sec() * 1000 < CASE_MS && deaths === deathsBefore) {
      if (Date.now() - lastTrack >= 5000 && track.length < 40) {
        lastTrack = Date.now();
        track.push(`${sec().toFixed(0)} ${where()} h${r1(bot.health)} w${standingNow()} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")}`);
      }
      await sleep(100);
    }
  } finally {
    over = true;
    host.addEvent = addWas;
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("walls" as never, onWalls as never);
    bot.removeListener("wall_window" as never, onWindow as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("message", onChat as never);
    bot.removeListener("physicsTick", onTick);
    bot._client.removeListener("damage_event", onDamage);
  }
  const seconds = sec();
  const died = deaths !== deathsBefore;
  const at = fmt(bot.entity.position);
  const end = died ? 0 : r1(bot.health);
  const standing = died ? -1 : standingNow();
  let alive = 0;
  let near = 0;
  for (let i = 0; i < SKELETONS[name].length; i++) {
    if (/passed/i.test(await nether(`execute if entity @e[type=minecraft:wither_skeleton,tag=${TAG}W${i}]`).catch(() => "test failed"))) {
      alive += 1;
      if (/passed/i.test(await nether(`execute if entity @e[type=minecraft:wither_skeleton,tag=${TAG}W${i},x=${CELL.x + 0.5},y=${CELL.y},z=${CELL.z + 0.5},distance=..6]`).catch(() => "test failed"))) near += 1;
    }
  }
  arena.body.interrupt("the test's watch is over");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await Promise.race([model, sleep(8000)]);
  await Promise.all(laterOnes).catch(() => undefined);
  await clearBox();
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  return { died, by, end, lowest: died ? 0 : r1(lowest), blowsUp, blowsDown, witherHurts, wallsAt: wallsAt === null ? null : r1(wallsAt), inWallsS: r1(inWallsTicks / 20), leftAt: leftAt === null ? null : r1(leftAt), leftHow, standing, firstProgram, killed: SKELETONS[name].length - alive, near, alive, started, ended, words, windows, where: at, track, seconds: r1(seconds) };
}

for (const name of ONLY) {
  if (!SKELETONS[name]) continue;
  for (let rep = 1; rep <= REPS; rep++) {
    test(`11m ${name} ${ARM} rep ${rep}: walled in by three wither skeletons over z10y's fortress roof`, { timeout: CASE_MS + 240_000 }, async (t) => {
      if (ARM !== "tree" && !knobs) {
        t.skip("the tree has no wallHold knobs");
        return;
      }
      const o = await runCase(name, rep);
      const line = `MEASURE ${TAG} ${TREE} ${name} ${ARM} rep ${rep}: ${o.died ? `DIED (${o.by})` : `alive at ${o.end}`}, lowest ${o.lowest}, blows ${o.blowsUp + o.blowsDown} (up ${o.blowsUp}, down ${o.blowsDown}), wither hurts ${o.witherHurts}, walls at ${o.wallsAt ?? "-"} s, in them ${o.inWallsS} s, left ${o.leftAt ?? "-"}${o.leftHow ? ` (${o.leftHow})` : ""}, standing at the end ${o.standing}/8, skeletons killed ${o.killed}, left ${o.alive} (${o.near} within 6), ${o.seconds} s, at ${o.where}`;
      for (const l of [line, `  the walks: ${o.firstProgram}`, `  started: ${o.started.join(" | ")}`, `  ended: ${o.ended.join(" | ")}`, `  words: ${o.words.join(" | ")}`, `  windows: ${o.windows.join(" | ")}`, `  track: ${o.track.join("; ")}`]) {
        t.diagnostic(l);
        console.log(l);
        log(l);
      }
    });
  }
}
