// Round 16p on the server (docs/phases/16p.md): z16f-s7 (the line ad423e5a, server 7, z1-dragon-from-nothing, vanilla
// perception) had no iron after 50 minutes. The model's mc.stripMine({ want: { iron: 20 } }) dug its stair down to y 16 again
// and again, and each time the stair stopped and the call ended with it: an open cave under its next step at y 33 (15.5 min,
// out of full gear), water round its step at y 53 (20.9) and at y 62 (30.4), a perch at its start (31.5). The owner's word
// (2026-12-02, "Yes, start again by itself"): at such a stop the strip mine walks a few blocks on and starts its stair again there.
//
// The places, laid in place from fixtures (the server's own world round them is the same seed's):
//  - cave:    16p-z16f-s7-cave (read offline from world.z16f-s7-death): the run's stair north to the open cave under its foot
//             at y 33 (its refused step filled again, 10d). The bot on the stair at (-12977.5, 43, -1253.5), 10 steps over the
//             stop (above it the run's two stairs side by side, which the walk veto reads as a cave's room).
//  - water53: 16p-z16f-s7-water53 (world.z16f-s7-death): the run's stair from (-13022, 78, -1193) north to y 53 over the
//             aquifer at y 44..52. The bot at the stair's top (-13021.5, 78, -1192.5).
//  - water62: 16p-z16f-s7-water62 (world.z16f-s7-death): the run's stair from (-13344, 71, -1535) north 7 steps to the stream
//             at y 60..62. The bot at its top (-13343.5, 71, -1534.5).
//  - perch:   16p-z16f-s7-perch (world.z16f-s7-death, the run's stair and tunnel dug after the stop put back as the seed makes
//             them): the bot on the perch at (-13427.5, 69, -1430.5) (snow on grass, a fall of 4 on two sides).
// The kit: the run's of 31.5 min (two stone pickaxes, one at 60 uses; a stone and a wooden sword; 118 cobblestone, 10 coal, a
// furnace, a crafting table, 16 spruce logs, the run's stone and copper, three doors) and 6 bread; health and food 20; easy;
// natural spawning off; vanilla perception; the reflexes on. The program: the run's, mc.stripMine({ want: { iron: 20 } })
// (300 s; 14s2's floor raises the iron to 46 as in the run).
// Arms (STRIP16P_ARMS, default "line,fix", the order turned every other rep): line: stairRestartKnobs off (the stair to its stop,
// one digDown of 400 steps); fix: both on (the stair in legs with the worn pickaxes' making, started again a few blocks on).
// STRIP16P the places (default all), STRIP16P_REPS the reps (default 3), STRIP16P_LOG a file for the MEASURE lines,
// STRIP16P_CALLS the calls a rep (default 1: the second, the model's "call mc.stripMine again", only when the first did not
// reach the level and did not throw).
// Measured per rep (one MEASURE line): the call's status and stop, whether the stair reached the level and when (the tunnel's
// first line), the raw iron got, the new starts (the strip mine's lines), the deepest feet, the blocks dug, the pickaxes made,
// deaths, the lowest health, ticks in lava, in water (when and where) and on fire, the lowest air.
// The round's measure (docs/phases/16p.md): 3 pairs at each place, then STRIP16P_ARMS=fix STRIP16P_CALLS=2 STRIP16P_REPS=1 at
// water53, water62 and perch.
// Run with: npx tsx tools/coordinator/lockrun.ts 10 "16p drill" --limit 240 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/stripRestart16p.itest.ts
import fs from "node:fs";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { forgetCave, forgetCaveCues } from "./caves";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { setReacting } from "./reacting";
import { forgetStripMine, stairRestartKnobs } from "./stripMine";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite, unloadSite } from "./testing/siteFixture";

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)}, ${r1(p.y)}, ${r1(p.z)})`;

interface Place {
  name: string;
  site: string;
  bot: P;
  /** The tp's yaw (0 south, 180 north). */
  yaw: number;
}

const PLACES: Place[] = [
  { name: "cave", site: "16p-z16f-s7-cave", bot: { x: -12977.5, y: 43, z: -1253.5 }, yaw: 180 },
  { name: "water53", site: "16p-z16f-s7-water53", bot: { x: -13021.5, y: 78, z: -1192.5 }, yaw: 180 },
  { name: "water62", site: "16p-z16f-s7-water62", bot: { x: -13343.5, y: 71, z: -1534.5 }, yaw: 180 },
  { name: "perch", site: "16p-z16f-s7-perch", bot: { x: -13427.5, y: 69, z: -1430.5 }, yaw: 0 }
];
const ONLY = (process.env.STRIP16P ?? PLACES.map((p) => p.name).join(",")).split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.STRIP16P_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.STRIP16P_REPS ?? 3));
const CALLS = Math.max(1, Number(process.env.STRIP16P_CALLS ?? 1));
const LOG = process.env.STRIP16P_LOG ?? "";
const LEVEL = 16;

let arena: Arena;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const laid = new Set<string>();
const knobsWere = { ...stairRestartKnobs };

before(async () => {
  arena = await openArena("Strip16p");
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  await arena.cmd("time set day");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  Object.assign(stairRestartKnobs, knobsWere);
  if (arena) setPerception(arena.bot, OPEN);
  for (const name of laid) {
    await clearBox(readSite(name)).catch(() => undefined);
    await unloadSite(ow, readSite(name)).catch(() => undefined);
  }
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function clearBox(site: SiteFixture): Promise<void> {
  const K = site.kept;
  await ow(`kill @e[type=!minecraft:player,x=${K.x0 - 16},y=${K.y0 - 8},z=${K.z0 - 16},dx=${K.x1 - K.x0 + 32},dy=${K.y1 - K.y0 + 40},dz=${K.z1 - K.z0 + 32}]`).catch(() => undefined);
}

function stateString(b: { name: string; getProperties?: () => Record<string, unknown> } | null): string | null {
  if (!b) return null;
  const props = Object.entries((b.getProperties?.() ?? {}) as Record<string, unknown>)
    .map(([k, v]) => `${k}=${String(v)}`)
    .sort();
  return `minecraft:${b.name}${props.length ? `[${props.join(",")}]` : ""}`;
}
const liquidOf = (s: string): string | null => (/^minecraft:(lava|water)/.test(s) ? s.replace(/\[.*$/, "") : null);

/** The fixture's cells the client sees otherwise, set bottom up (solids first, liquids last): 14u's layDiff. */
async function layDiff(site: SiteFixture, seen: string[] = []): Promise<number> {
  const bot = arena.bot;
  const K = site.kept;
  const solids: string[] = [];
  const liquids: string[] = [];
  for (const [y, z, runs] of site.rows) {
    for (const [dx, length, i] of runs) {
      for (let k = 0; k < length; k++) {
        const x = K.x0 + dx + k;
        const want = site.palette[i];
        const have = stateString(bot.blockAt(new Vec3(x, y, z)) as never);
        if (have === null) throw new Error(`the site is not loaded at the client at ${x},${y},${z}`);
        const same = liquidOf(want) ? liquidOf(want) === liquidOf(have) : want === have || (/^minecraft:(cave_)?air$/.test(want) && /^minecraft:(cave_)?air$/.test(have));
        if (same) continue;
        if (seen.length < 6) seen.push(`${x},${y},${z} ${have.replace("minecraft:", "")} -> ${want.replace("minecraft:", "")}`);
        (liquidOf(want) ? liquids : solids).push(`setblock ${x} ${y} ${z} ${want}`);
      }
    }
  }
  let n = 0;
  for (const cmd of [...solids, ...liquids]) {
    await ow(cmd);
    if (++n % 400 === 0) await new Promise((r) => setImmediate(r));
  }
  return solids.length + liquids.length;
}

/** The place laid in place, the bot over it meanwhile (its chunks at the client). */
async function layPlace(place: Place): Promise<string> {
  const bot = arena.bot;
  const site = readSite(place.site);
  const K = site.kept;
  const cx = Math.floor((K.x0 + K.x1) / 2);
  const cz = Math.floor((K.z0 + K.z1) / 2);
  await arena.cmd("effect give {bot} minecraft:resistance 600 4 true");
  await arena.cmd("effect give {bot} minecraft:slow_falling 600 0 true");
  await ow(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  laid.add(place.site);
  await ow(`tp {bot} ${cx + 0.5} 130 ${cz + 0.5}`);
  await eventually(() => bot.entity.position.y > 110 && Math.abs(bot.entity.position.x - cx - 0.5) < 2, "the bot over the place", 30000);
  await sleep(1000);
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z)) && !!bot.blockAt(new Vec3(x, K.y1, z))), "the site at the client", 90000);
  const passes: number[] = [];
  let left: string[] = [];
  for (let pass = 0; pass < 6; pass++) {
    left = [];
    const n = await layDiff(site, left);
    passes.push(n);
    if (n === 0) break;
    await sleep(2000);
  }
  await clearBox(site);
  return `${passes.join(",")}${passes[passes.length - 1] > 0 ? ` (the last pass: ${left.join(" | ")})` : ""}`;
}

/** The run's kit of 31.5 min (the trace's observation), 6 bread. */
async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  const stoneMax = bot.registry.itemsByName.stone_pickaxe?.maxDurability ?? 131;
  const hotbar = ["minecraft:stone_sword", "minecraft:stone_pickaxe", `minecraft:stone_pickaxe[minecraft:damage=${stoneMax - 60}]`, "minecraft:cobblestone 64", "minecraft:wooden_sword", "minecraft:crafting_table", "minecraft:furnace", "minecraft:bread 6", "minecraft:spruce_door 3"];
  for (let i = 0; i < hotbar.length; i++) await arena.cmd(`item replace entity {bot} hotbar.${i} with ${hotbar[i]}`);
  const rest = ["minecraft:cobblestone 54", "minecraft:coal 10", "minecraft:spruce_log 16", "minecraft:spruce_planks 3", "minecraft:stick 1", "minecraft:dirt 7", "minecraft:andesite 12", "minecraft:diorite 12", "minecraft:granite 9", "minecraft:gravel 25", "minecraft:raw_copper 36", "minecraft:dripstone_block 7", "minecraft:flint 3"];
  for (let i = 0; i < rest.length; i++) await arena.cmd(`item replace entity {bot} inventory.${i} with ${rest[i]}`);
  await eventually(() => bot.inventory.items().some((i) => i.name === "flint") && bot.inventory.items().filter((i) => i.name === "stone_pickaxe").length === 2, "the kit", 10000);
  bot.setQuickBarSlot(1);
}

const countOf = (name: string): number =>
  arena.bot.inventory
    .items()
    .filter((i) => i.name === name)
    .reduce((n, i) => n + i.count, 0);

interface Rep {
  place: string;
  arm: string;
  reached: boolean;
  levelAt: number | null;
  iron: number;
  restarts: number;
  died: boolean;
  seconds: number;
}
const reps: Rep[] = [];

function log(line: string): void {
  console.log(line);
  if (LOG) fs.appendFileSync(LOG, `${line}\n`);
}

async function runRep(place: Place, arm: string, n: number): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  forgetCaution(bot);
  forgetCave(bot);
  forgetCaveCues(bot);
  forgetStripMine(bot);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  const passes = await layPlace(place);
  await kit();
  await ow(`tp {bot} ${place.bot.x} ${place.bot.y} ${place.bot.z} ${place.yaw} 0`);
  await arena.cmd("effect clear {bot}");
  await eventually(() => bot.entity.position.distanceTo(new Vec3(place.bot.x, place.bot.y, place.bot.z)) < 1 && bot.entity.onGround, "the bot in its place", 20000);
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and food", 8000);
  await clearBox(readSite(place.site));
  await sleep(1000);
  Object.assign(stairRestartKnobs, knobsWere);
  stairRestartKnobs.restart = arm === "fix";
  stairRestartKnobs.pickaxe = arm === "fix";

  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  let died = false;
  let lowest = bot.health;
  let lavaTicks = 0;
  let waterTicks = 0;
  let fireTicks = 0;
  let lowestAir = 20;
  let deepest = Math.floor(bot.entity.position.y);
  /** When and where the body was in water (the first tick of each spell). */
  const wet: string[] = [];
  let wasWet = false;
  const onDeath = (): void => {
    died = true;
  };
  const onTick = (): void => {
    const e = bot.entity as unknown as { isInLava?: boolean; isInWater?: boolean; metadata?: number[] };
    if (e.isInLava) lavaTicks++;
    if (e.isInWater) waterTicks++;
    if (e.isInWater && !wasWet && wet.length < 8) wet.push(`${sec().toFixed(1)} s at ${fmt(bot.entity.position)}`);
    wasWet = !!e.isInWater;
    if (typeof e.metadata?.[0] === "number" && (e.metadata[0] & 0x01) !== 0) fireTicks++;
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
    lowestAir = Math.min(lowestAir, (bot as unknown as { oxygenLevel?: number }).oxygenLevel ?? 20);
    deepest = Math.min(deepest, Math.floor(bot.entity.position.y + 0.05));
  };
  const lines: string[] = [];
  let levelAt: number | null = null;
  const onStrip = (line: string): void => {
    lines.push(`${sec().toFixed(1)} ${line.slice(0, 260)}`);
    if (levelAt === null && (/^a strip mine at y /.test(line) || /^the stair stopped at y \d+ over an open cave/.test(line))) levelAt = sec();
  };
  const reactions: string[] = [];
  const onStart = (d: { name: string }): void => void reactions.push(`${sec().toFixed(1)} ${d.name}`);
  const picks: string[] = [];
  const onPick = (d: unknown): void => void picks.push(`${sec().toFixed(1)} ${JSON.stringify(d).slice(0, 160)}`);
  const dug = new Map<string, number>();
  const onDug = (was: { name: string; position: Vec3 } | null, now: { name: string } | null): void => {
    if (!was || !now || !/^(cave_)?air$/.test(now.name) || /^(cave_|void_)?air$|^(lava|water|fire)$/.test(was.name)) return;
    if (bot.entity.position.distanceTo(was.position.offset(0.5, 0.5, 0.5)) > 6) return;
    dug.set(was.name, (dug.get(was.name) ?? 0) + 1);
  };
  bot.on("death", onDeath);
  bot.on("physicsTick", onTick);
  bot.on("strip_mine" as never, onStrip as never);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("pickaxe_first" as never, onPick as never);
  bot.on("blockUpdate", onDug as never);
  const iron0 = countOf("raw_iron");
  let status = "";
  let value: Record<string, unknown> | null = null;
  try {
    arena.body.reflexes.start();
    for (let call = 1; call <= CALLS; call++) {
      if (call > 1) {
        if (status !== "ok" || levelAt !== null || deepest <= LEVEL + 2) break;
        lines.push(`${sec().toFixed(1)} -- call ${call} --`);
      }
      const out = await arena.body.runProgram("return await mc.stripMine({ want: { iron: 20 } });", { timeoutMs: 360_000 });
      status = out.status === "ok" ? "ok" : `${out.status}: ${JSON.stringify(out.error ?? "").slice(0, 300)}`;
      value = (out.value ?? null) as Record<string, unknown> | null;
    }
  } finally {
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    if (arena.body.busy) arena.body.interrupt("16p rep end");
    bot.removeListener("death", onDeath);
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("strip_mine" as never, onStrip as never);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("pickaxe_first" as never, onPick as never);
    bot.removeListener("blockUpdate", onDug as never);
  }
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  // (set in the listener: no narrowing to null)
  const levelAtS = levelAt as number | null;
  const iron = countOf("raw_iron") - iron0;
  const restarts = lines.filter((l) => /: started again \(\d of \d\)/.test(l)).length;
  const reached = levelAtS !== null || deepest <= LEVEL + 2;
  const stopped = typeof value?.stoppedBecause === "string" ? value.stoppedBecause : "";
  const descended = value?.descended ? JSON.stringify(value.descended) : "-";
  const allDug = [...dug.values()].reduce((k, v) => k + v, 0);
  reps.push({ place: place.name, arm, reached, levelAt: levelAtS, iron, restarts, died, seconds: sec() });
  log(
    `STRIP16P ${arm} ${place.name} ${n}: ${reached ? `reached y ${LEVEL} at ${levelAtS === null ? "?" : `${levelAtS.toFixed(1)} s`}` : "NOT reached"}, raw iron ${iron}, new starts ${restarts}, deepest y ${deepest}; ${status}; stopped: ${stopped.slice(0, 260)}; descended ${descended}; dug ${allDug} (${[...dug].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k} ${v}`).join(", ")}); pickaxes made ${picks.length}; lowest health ${lowest.toFixed(1)}, lava ticks ${lavaTicks}, water ticks ${waterTicks}${wet.length ? ` (${wet.join("; ")})` : ""}, fire ticks ${fireTicks}, lowest air ${lowestAir}${died ? ", DIED" : ""}; bot now ${fmt(bot.entity.position)}; ${sec().toFixed(1)} s; laid ${passes} || strip: ${lines.join(" | ").slice(0, 2400)} || reactions: ${reactions.join(" | ").slice(0, 500)} || picks: ${picks.join(" | ").slice(0, 500)}`
  );
}

for (const place of PLACES.filter((p) => ONLY.includes(p.name))) {
  test(`16p: the strip mine's stair at z16f-s7's ${place.name}, ${ARMS.join(" vs ")}, ${REPS} reps`, { timeout: REPS * ARMS.length * CALLS * 520_000 }, async () => {
    for (let n = 1; n <= REPS; n++) {
      const order = n % 2 === 1 ? ARMS : [...ARMS].reverse();
      for (const arm of order) await runRep(place, arm, n);
    }
    const sum = (arm: string): string => {
      const rs = reps.filter((r) => r.place === place.name && r.arm === arm);
      return `${arm}: reached ${rs.filter((r) => r.reached).length} of ${rs.length}, raw iron ${rs.map((r) => r.iron).join(",")}, levels at ${rs.map((r) => (r.levelAt === null ? "-" : r.levelAt.toFixed(0))).join(",")} s, new starts ${rs.map((r) => r.restarts).join(",")}, deaths ${rs.filter((r) => r.died).length}`;
    };
    log(`STRIP16P SUM ${place.name}: ${ARMS.map(sum).join("; ")}`);
  });
}
