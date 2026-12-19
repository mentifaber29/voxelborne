// Round 12n on the server (docs/phases/12n.md): z11k-s1 (the line 60a725e, server 1, 17 min into a whole run, the first
// night in a badlands, "shot by Skeleton"). A wooden sword, no armour, no food (the bar at 17: no healing), health 7; 21 oak
// planks, 57 terracotta of six colours, 2 coarse dirt carried. The night's flights ran it into a lake 7 deep; flee_group
// there: "no way out through the terrain (a pocket of 1 cells shut in all round): no blocks to wall in with" (the walls
// counted the pillar's blocks only: the 2 coarse dirt); the flight through the water to the west beach, a zombie there
// (7 to 4.5 to 2), a skeleton's arrow.
//
// The place is the fixture 12n-z11k-s1-badlands (server 1's world after the death, read by dumpSite.ts before any test),
// laid in place before each rep (only the cells the world holds otherwise), natural spawning off, easy, vanilla
// perception, the night (time 19000, as the run's 20062 to 21602 the day not near). The run's kit, health 7, the bar at 17.
// The model: a program (mc.wait 6 s) and 4 s of its turn, again (the reflexes have the bot, as in the run's last minute).
// Cases (WALL12N names them, a comma list; default "lake,beach"):
//   lake   where the flight found no way out (-16.3 s): the bot in the lake at (11961.5, 62, -20465.5), a zombie in the water
//          8 east, a spider on the east shore, a skeleton on the west beach (where the run's last three met it).
//   beach  the west beach where it died (-2 s): the bot at (11940.5, 63, -20480.5) on the red sand between the cliff and the
//          lake, a zombie 6 north on the beach, a spider 6 south, a skeleton 10 south a step up.
// WALL12N_REPS the reps (default 1), WALL12N_MS a rep's time (default 90 s), WALL12N_LOG a file for the event log,
// WALL12N_TREE a label for the lines.
// Measured per rep (one MEASURE line): alive, the health at the end, the lowest, walled in (all 8 cells round the bot's cell
// solid) when and how long, the wall blocks used (coarse dirt, terracotta, planks), the reactions with their words (the
// walls' "no blocks to wall in with", "no walls could go up", "walled in where it stood"), the mobs left.
// Run with: npx tsx tools/coordinator/lockrun.ts 1 "12n drill" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/wallKit12n.itest.ts
import fs from "node:fs";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite, unloadSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.WALL12N ?? "lake,beach").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.WALL12N_REPS ?? 1));
const CASE_MS = Number(process.env.WALL12N_MS ?? 90_000);
const LOG = process.env.WALL12N_LOG ?? "";
const TREE = process.env.WALL12N_TREE ?? "";
/** The client's hand and the server's (its selected slot and item, the bot's position there), logged at the start and at a refused wall. */
const DIAG = process.env.WALL12N_DIAG === "1";
const SITE = "12n-z11k-s1-badlands";
const TAG = "w12n";
const PROGRAM_MS = 6000;
const MODEL_TURN_MS = 4000;
const HEALTH = 7;
const FOOD = 17;
/** Where the bot's health and food are set (the east shore, dry, away from the cases' mobs). */
const READY: P = { x: 11975.5, y: 64, z: -20474.5 };

type P = { x: number; y: number; z: number };
type Mob = { kind: "zombie" | "spider" | "skeleton"; at: P };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

const CASES: Record<string, { bot: P; yaw: number; mobs: Mob[] }> = {
  lake: {
    bot: { x: 11961.5, y: 62, z: -20465.5 },
    yaw: 90,
    mobs: [
      { kind: "zombie", at: { x: 11969.5, y: 61, z: -20464.5 } },
      { kind: "spider", at: { x: 11976.5, y: 64, z: -20468.5 } },
      { kind: "skeleton", at: { x: 11940.5, y: 63, z: -20478.5 } }
    ]
  },
  beach: {
    bot: { x: 11940.5, y: 63, z: -20480.5 },
    yaw: 0,
    mobs: [
      { kind: "zombie", at: { x: 11940.5, y: 63, z: -20474.5 } },
      { kind: "spider", at: { x: 11940.5, y: 63, z: -20486.5 } },
      { kind: "skeleton", at: { x: 11937.5, y: 64, z: -20490.5 } }
    ]
  }
};

/** z11k-s1's inventory in its last 90 s (the trace's state lines), the wooden sword at 49 of 59 uses. */
const KIT: Array<[string, number]> = [
  ["oak_planks", 21],
  ["oak_door", 3],
  ["red_terracotta", 9],
  ["stick", 7],
  ["orange_terracotta", 3],
  ["sand", 1],
  ["oak_log", 2],
  ["coarse_dirt", 2],
  ["leaf_litter", 10],
  ["leather", 1],
  ["brown_terracotta", 1],
  ["terracotta", 26],
  ["light_gray_terracotta", 12],
  ["white_terracotta", 6]
];

let arena: Arena;
const over = (c: string): Promise<string> => inDim("overworld", c);
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
let deaths = 0;

before(async () => {
  arena = await openArena("Wall12n");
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
  if (arena) setPerception(arena.bot, OPEN);
  await clearBox().catch(() => undefined);
  await unloadSite(over, readSite(SITE)).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("time set day").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** Every mob, item and arrow of the box and round it (the run's own mobs and drops are in this world). */
async function clearBox(): Promise<void> {
  const K = readSite(SITE).kept;
  await over(`kill @e[type=!minecraft:player,x=${K.x0 - 24},y=${K.y0 - 16},z=${K.z0 - 24},dx=${K.x1 - K.x0 + 48},dy=${K.y1 - K.y0 + 40},dz=${K.z1 - K.z0 + 48}]`).catch(() => undefined);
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

/** The fixture's cells the world (the client's view) holds otherwise, set (10p's layDiff); fire as air. */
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
      for (let k = 0; k < length; k++) {
        const x = K.x0 + dx + k;
        const fixture = site.palette[i];
        const want = fixture.startsWith("minecraft:fire") ? "minecraft:air" : fixture;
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
  for (const cmd of [...solids, ...liquids]) await over(cmd);
  return cells;
}

/** The place laid in place, the bot on the east shore meanwhile (its chunks at the client). */
async function layPlace(): Promise<void> {
  const bot = arena.bot;
  const site: SiteFixture = readSite(SITE);
  const K = site.kept;
  await arena.cmd("effect give {bot} minecraft:resistance 120 4 true");
  await over(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await over(`tp {bot} ${READY.x} ${READY.y} ${READY.z}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(READY.x, READY.y, READY.z)) < 2, "the bot at the place", 30000);
  const t = Date.now();
  await eventually(() => !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x0, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x1, K.y0, K.z0)), "the box at the client", 30000);
  await sleep(1000);
  let set = 0;
  const passes: number[] = [];
  let left: string[] = [];
  for (let pass = 0; pass < 4; pass++) {
    left = [];
    const n = await layDiff(site, left);
    passes.push(n);
    set += n;
    if (n === 0) break;
    await sleep(3000);
  }
  log(`laid in ${((Date.now() - t) / 1000).toFixed(1)} s: ${set} cells set (passes ${passes.join(", ")})${left.length ? `; the last pass: ${left.join(" | ")}` : ""}`);
  if (passes[passes.length - 1] > 50) throw new Error(`the place did not settle: ${passes.join(", ")} cells set in the passes`);
  await clearBox();
}

/** The run's kit, the sword in the hand (the run held nothing: the reflexes take it out as they need). */
async function runKit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  const max = bot.registry.itemsByName.wooden_sword?.maxDurability ?? 59;
  await arena.cmd(`item replace entity {bot} hotbar.0 with minecraft:wooden_sword[minecraft:damage=${max - 49}] 1`);
  for (const [item, n] of KIT) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => bot.inventory.items().some((i) => i.name === "white_terracotta") && bot.inventory.items().some((i) => i.name === "wooden_sword"), "the run's kit", 10000);
  // mineflayer keeps its held slot over a respawn while the server's new player holds slot 0, and setQuickBarSlot sends
  // nothing for the slot it thinks is held (the round's DIAG: client 8, server 0 after a rep's death, every wall click
  // "the server refused it"): another slot first, so the server holds the one the client does.
  bot.setQuickBarSlot(bot.quickBarSlot === 0 ? 1 : 0);
  await sleep(100);
  bot.setQuickBarSlot(8);
}

/** The bar to FOOD or a little less (no healing under 18), then the health to HEALTH (answers7r's lowAt). */
async function vitals(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and food", 8000);
  await arena.cmd("effect give {bot} minecraft:hunger 10 255 true");
  await eventually(() => bot.food <= FOOD, `food ${FOOD}`, 20000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await sleep(300);
  await arena.cmd(`damage {bot} ${Math.max(1, Math.round(bot.health - HEALTH))} minecraft:magic`);
  await eventually(() => Math.abs(bot.health - HEALTH) < 1.01, `health ${HEALTH}`, 8000);
}

async function summon(m: Mob, i: number): Promise<void> {
  const extra = m.kind === "skeleton" ? `,equipment:{mainhand:{id:"minecraft:bow",count:1}}` : m.kind === "zombie" ? `,IsBaby:0b` : "";
  const out = await summonArmed(over, `summon minecraft:${m.kind} ${m.at.x} ${m.at.y} ${m.at.z} {PersistenceRequired:1b,Tags:["${TAG}","${TAG}M${i}"]${extra}}`);
  if (!/Summoned/.test(out)) throw new Error(out);
}

/** DIAG: the client's hand and inventory slots of the wall blocks against the server's. */
async function hands(when: string): Promise<void> {
  const bot = arena.bot;
  const slots = bot.inventory.slots.map((it, i) => (it && /coarse_dirt|terracotta|planks/.test(it.name) ? `${i}:${it.name}x${it.count}` : "")).filter(Boolean).join(" ");
  const server: string[] = [];
  for (const q of ["SelectedItemSlot", "SelectedItem", "Pos"]) server.push(await over(`data get entity {bot} ${q}`).catch((e) => String(e)));
  log(`DIAG ${when}: client slot ${bot.quickBarSlot} held ${bot.heldItem?.name ?? "-"}x${bot.heldItem?.count ?? 0} at ${fmt(bot.entity.position)} [${slots}] | server ${server.map((x) => x.replace(/^.*has the following entity data: /, "")).join(" | ")}`);
}

/** The wall blocks a rep can use, by kind (the drill's own: the line's tree has no wallBlocks.ts). */
function wallStock(): { dirt: number; terracotta: number; planks: number } {
  const items = arena.bot.inventory.items();
  const n = (pred: (name: string) => boolean): number => items.filter((i) => pred(i.name)).reduce((s, i) => s + i.count, 0);
  return { dirt: n((x) => x === "coarse_dirt"), terracotta: n((x) => x.endsWith("terracotta")), planks: n((x) => x.endsWith("_planks")) };
}

interface Outcome {
  died: boolean;
  by: string;
  end: number;
  lowest: number;
  walledAt: number | null;
  walledS: number;
  used: string;
  started: string[];
  ended: string[];
  words: string[];
  walls: string[];
  left: number;
  where: string;
  track: string[];
  seconds: number;
}

async function runCase(name: string, rep: number): Promise<Outcome> {
  const bot = arena.bot;
  const c = CASES[name];
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  await arena.cmd("time set 19000");
  await layPlace();
  await runKit();
  await vitals();
  await over(`tp {bot} ${c.bot.x} ${c.bot.y} ${c.bot.z} ${c.yaw} 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(c.bot.x, c.bot.y, c.bot.z)) < 0.8, "the bot in its place", 20000);
  await clearBox();
  for (const e of Object.values(bot.entities)) if (e !== bot.entity && (e.name === "zombie" || e.name === "spider" || e.name === "skeleton")) delete bot.entities[e.id];
  const stockFrom = wallStock();
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const started: string[] = [];
  const ended: string[] = [];
  const walls: string[] = [];
  const track: string[] = [];
  let lowest = bot.health;
  let by = "";
  const deathsBefore = deaths;
  let done = false;
  const where = (): string => fmt(bot.entity.position);
  const solid = (p: Vec3): boolean => bot.blockAt(p)?.boundingBox === "block";
  const standingNow = (): number => {
    const f = bot.entity.position.floored();
    let n = 0;
    for (const dy of [0, 1]) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (solid(f.offset(dx, dy, dz))) n++;
    return n;
  };
  let walledAt: number | null = null;
  let walledTicks = 0;
  const onStart = (d: { name: string; why: string }): void => {
    started.push(`${sec().toFixed(1)} ${d.name}: ${d.why.slice(0, 160)}`);
    log(`${sec().toFixed(2)} START ${d.name} at ${where()} h${r1(bot.health)}: ${d.why}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    const text = String(d.outcome ?? "");
    ended.push(`${sec().toFixed(1)} ${d.name}: ${text.slice(0, 300)}`);
    log(`${sec().toFixed(2)} END ${d.name} at ${where()} h${r1(bot.health)}: ${text}`);
  };
  const onWalls = (what: unknown): void => {
    if (walls.length < 12) walls.push(`${sec().toFixed(1)} ${String(what).slice(0, 200)}`);
    log(`${sec().toFixed(2)} WALLS ${String(what)}`);
    if (DIAG && /plan:|refused/.test(String(what))) void hands(`at walls ${sec().toFixed(1)}`);
  };
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
  };
  const onChat = (msg: { toString(): string }): void => {
    const text = msg.toString();
    if (text.includes(bot.username) && /slain|shot|fell|died|killed|drowned|hit the ground|blown|burn|lava|fire|suffocated/.test(text)) by = text;
  };
  let ticks = 0;
  const onTick = (): void => {
    ticks += 1;
    const e = bot.entity;
    if (!e?.position || bot.health <= 0) return;
    const standing = standingNow();
    if (standing === 8) {
      if (walledAt === null) walledAt = sec();
      walledTicks += 1;
    }
    if (!logFile || ticks % 10 !== 0) return;
    const mobs = Object.values(bot.entities)
      .filter((m) => m !== e && m.position && (m.name === "zombie" || m.name === "spider" || m.name === "skeleton"))
      .map((m) => `${m.name![0].toUpperCase()}${m.id % 1000}@${fmt(m.position)}`)
      .join(" ");
    log(`${sec().toFixed(2)} T ${fmt(e.position)} h${r1(bot.health)} f${bot.food} walls ${standing}/8 ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")} | ${mobs}`);
  };
  // The reactions' whole words, as the model reads them.
  const host = arena.body as unknown as { addEvent(name: string, detail: string): void };
  const addWas = host.addEvent;
  const words: string[] = [];
  host.addEvent = (n: string, d: string): void => {
    if (words.length < 14) words.push(`${sec().toFixed(1)} ${n}: ${d}`);
    log(`${sec().toFixed(2)} WORDS ${n}: ${d}`);
    addWas.call(arena.body, n, d);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("walls" as never, onWalls as never);
  bot.on("health", onHealth);
  bot.on("message", onChat as never);
  bot.on("physicsTick", onTick);
  if (DIAG) await hands("at the start");
  log(`==== ${TREE} ${name} rep ${rep} at ${where()} health ${r1(bot.health)} food ${bot.food} stock ${JSON.stringify(stockFrom)}`);
  for (const [i, m] of c.mobs.entries()) await summon(m, i);
  arena.body.reflexes.start();
  const model = (async (): Promise<void> => {
    while (!done && deaths === deathsBefore) {
      await sleep(MODEL_TURN_MS);
      if (done || deaths !== deathsBefore) break;
      await arena.body.runProgram(`await mc.wait(${PROGRAM_MS}); return "waited";`, { timeoutMs: 60000 }).catch(() => undefined);
    }
  })();
  let lastTrack = 0;
  try {
    while (sec() * 1000 < CASE_MS && deaths === deathsBefore) {
      if (Date.now() - lastTrack >= 5000 && track.length < 30) {
        lastTrack = Date.now();
        track.push(`${sec().toFixed(0)} ${where()} h${r1(bot.health)} w${standingNow()} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")}`);
      }
      await sleep(100);
    }
  } finally {
    done = true;
    host.addEvent = addWas;
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("walls" as never, onWalls as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("message", onChat as never);
    bot.removeListener("physicsTick", onTick);
  }
  const seconds = sec();
  const died = deaths !== deathsBefore;
  const at = fmt(bot.entity.position);
  const end = died ? 0 : r1(bot.health);
  const stockTo = died ? null : wallStock();
  const used = stockTo ? `dirt ${stockFrom.dirt - stockTo.dirt}, terracotta ${stockFrom.terracotta - stockTo.terracotta}, planks ${stockFrom.planks - stockTo.planks}` : "-";
  let left = 0;
  for (let i = 0; i < c.mobs.length; i++) {
    if (/passed/i.test(await over(`execute if entity @e[tag=${TAG}M${i}]`).catch(() => "test failed"))) left += 1;
  }
  arena.body.interrupt("the test's watch is over");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await Promise.race([model, sleep(8000)]);
  await clearBox();
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  return { died, by, end, lowest: died ? 0 : r1(lowest), walledAt: walledAt === null ? null : r1(walledAt), walledS: r1(walledTicks / 20), used, started, ended, words, walls, left, where: at, track, seconds: r1(seconds) };
}

for (const name of ONLY) {
  if (!CASES[name]) continue;
  for (let rep = 1; rep <= REPS; rep++) {
    test(`12n ${name} rep ${rep}: z11k-s1's night at the badlands lake, health 7, the bar at 17, terracotta and planks carried`, { timeout: CASE_MS + 240_000 }, async (t) => {
      const o = await runCase(name, rep);
      const line = `MEASURE ${TAG} ${TREE} ${name} rep ${rep}: ${o.died ? `DIED (${o.by})` : `alive at ${o.end}`}, lowest ${o.lowest}, walled in ${o.walledAt === null ? "never" : `at ${o.walledAt} s for ${o.walledS} s`}, used ${o.used}, mobs left ${o.left}, ${o.seconds} s, at ${o.where}`;
      for (const l of [line, `  started: ${o.started.join(" | ")}`, `  ended: ${o.ended.join(" | ")}`, `  walls: ${o.walls.join(" | ")}`, `  words: ${o.words.join(" | ")}`, `  track: ${o.track.join("; ")}`]) {
        t.diagnostic(l);
        console.log(l);
        log(l);
      }
    });
  }
}
