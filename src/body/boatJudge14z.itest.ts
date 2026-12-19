// Round 14z on the server (docs/phases/14z.md): z14j-s1's end (line a1f6ae18, server 1, the Nether, vanilla perception).
// At 297.0 min the model's mc.goTo({x:-25,y:33,z:320},{range:8,timeoutMs:45000}) from a shelf over the lava sea, no
// pickaxe and no blocks to bridge with: no way on foot, none with lava bridges, then goTo's boat (boatDrop.ts boatDown)
// judged its edges in one piece, every ride planned with each cell's sight a ray. The event loop was held 28,072 ms, no
// keep-alive was answered, and the server timed the bot out ("disconnect.timeout") at 297.2 min, no death. The run's world:
// the kick's copy read into fixtures (testing/fixtures/sites/14z-z14j-s1-*.json.gz, regionSite.ts) and patched back into
// the server's world before each rep (siteFixture.ts patchSite: only the cells the world holds otherwise; on server 1, the
// run's own world, only what an earlier rep changed).
//
// Cases (BOAT14Z names them, a comma list; default: shelf; BOAT14Z_REPS the reps of each, default 2, line and fix
// alternating by the round's knob boatJudgeKnobs.slices: odd reps the line, even reps the fix; BOAT14Z_ARM=line or fix: every
// rep that arm). Each the run's own program text, from where it began, with the kit of then (worn as then), the reflexes and
// the standstill watch on, vanilla perception:
//   shelf  297.0 min: the run's last call, from (-125.5, 41, -22.5). The round's case.
//   hold   the same call from where the loop was held (-119.5, 41, -20.5).
//   ledge  293.7 min: the same goal with range 6, from the soul sand at (-133.5, 41, -22.5) (a hold of 4,861 ms in the run).
//   west   252.2 min: goTo (-128, 21, -17) range 4 from (-127.7, 41, -17.4) (3,944 ms).
//   east   273.4 min: goTo (-106, 13, -36) range 3 from (-105.5, 42, -36.5) (992 ms).
//   delta  174.2 min: the portal from the basalt delta, (-36.5, 56, -831.5) in the kick's world (the run's cell is gone),
//          its kit then (94 netherrack, an iron sword), timeoutMs 170000 (1,220 ms).
//   wastes 151.7 min: goTo (145, -850) range 4 from (113.5, 71, -898.5), its kit then (276 netherrack): an "ok" walk.
// boatDown keeps its refusal at a place for REFUSAL_MEMORY_MS (60 s) and goTo then says it again without judging: each rep's
// goTo begins that long and a second after the one before it ended, or it would judge nothing.
// BOAT14Z_STARVE=N (Windows only): while the program runs, the test's process and N busy processes share one core
// (BOAT14Z_CORE, default 22): a machine whose other work starves the agent's process of CPU, as at z14j-s1's end (its other
// eval process, z14i-s6, ran on; server 5's tick was stuck in a field's laying). Measured: one ride's judging about 10 times
// as long with 5 (0.9 to 2.7 s), 15 to 80 times with 11 (1.7 to 8.4 s). Asserts off for it (BOAT14Z_ASSERT=0): a starved
// fix holds the loop up to a ride's judging, and the standstill watch may cut its program.
// One MEASURE line a rep: the longest loop lag and what was running in it (lag.ts), the holds over 1 s, kicked or not, the
// program's outcome and the goTo's error (its code, and "by boat" with what the boat said), the boat's lines, where it ended.
// Asserted (BOAT14Z_ASSERT, default on): every fix rep stayed connected and no hold in it reached BOAT14Z_MAX_LAG_MS (2500).
// Needs a running server (MC_SERVER, under lockrun); on server 1 the run's world.
import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { after, before, test, type TestContext } from "node:test";
import { boatDownEvents, boatJudgeKnobs, REFUSAL_MEMORY_MS } from "./boatDrop";
import { watchLoopLag } from "./lag";
import { lavaBridgeEvents } from "./lavaBridge";
import { OPEN, VANILLA, setPerception } from "./perception";
import { openArena, type Arena } from "./testing/arena";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { eventually, sleep } from "./testing/helpers";
import { patchSite, readSite, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.BOAT14Z ?? "shelf").split(",").filter(Boolean);
const REPS = Number(process.env.BOAT14Z_REPS ?? 2);
const ARM = process.env.BOAT14Z_ARM ?? "";
const CHECK = process.env.BOAT14Z_ASSERT !== "0";
const MAX_LAG_MS = Number(process.env.BOAT14Z_MAX_LAG_MS ?? 2500);
const STARVE = Number(process.env.BOAT14Z_STARVE ?? 0);
const CORE = Number(process.env.BOAT14Z_CORE ?? 22);

/** Windows: the process's cores (a mask). */
function pin(pid: number, mask: number): void {
  const out = spawnSync("powershell", ["-NoProfile", "-Command", `(Get-Process -Id ${pid}).ProcessorAffinity = ${mask}`], { encoding: "utf8" });
  if (out.status !== 0) throw new Error(`affinity of ${pid}: ${out.stderr}`);
}

/** STARVE busy processes on CORE with this process; the undo. */
function starve(): () => void {
  if (STARVE <= 0) return () => undefined;
  const one = 2 ** CORE;
  const was = Number(spawnSync("powershell", ["-NoProfile", "-Command", `[int64](Get-Process -Id ${process.pid}).ProcessorAffinity`], { encoding: "utf8" }).stdout.trim());
  const busy: ChildProcess[] = [];
  for (let i = 0; i < STARVE; i++) busy.push(spawn(process.execPath, ["-e", "for(;;){}"], { stdio: "ignore" }));
  for (const b of busy) pin(b.pid!, one);
  pin(process.pid, one);
  return () => {
    for (const b of busy) b.kill();
    pin(process.pid, was);
  };
}

type Armour = { head: string; chest: string; legs: string; feet: string };
/** z14j-s1 at 297.0 min (the shelf's cases): no pickaxe, no blocks to bridge with, two boats. */
const KIT_END = ["oak_door 3", "wooden_sword 1", "oak_boat 2", "coal 22", "bone 2", "flint_and_steel 1", "feather 1", "shield 1", "iron_helmet 1", "flint 2", "magma_cream 3", "blaze_rod 10", "stick 1", "bucket 1", "ender_pearl 2", "gravel 17", "soul_sand 5", "cooked_porkchop 10", "stone_sword 1", "warped_roots 1", "red_mushroom 1", "brown_mushroom 1", "iron_chestplate 1"];
/** At 174.2 min (the delta) and 151.7 min (the wastes), without their netherrack. */
const KIT_MID = ["stick 1", "white_wool 2", "oak_door 3", "quartz 1", "water_bucket 1", "coal 22", "cobbled_deepslate 1", "bone 2", "gray_wool 1", "flint_and_steel 1", "basalt 1", "feather 1", "shield 1", "soul_soil 8", "gravel 16", "oak_boat 2", "soul_sand 16", "blaze_rod 10", "furnace 1", "gold_nugget 23", "cooked_porkchop 15", "magma_cream 3", "crafting_table 1", "iron_sword 1", "cooked_beef 4", "iron_chestplate 1"];
const GOLD: Armour = { head: "golden_helmet", chest: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" };
const IRON: Armour = { head: "iron_helmet", chest: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" };

interface Case {
  site: string;
  start: { x: number; y: number; z: number };
  code: string;
  programMs: number;
  kit: string[];
  armour: Armour;
}

const TO_PORTAL_END = "const r=await mc.goTo({x:-25,y:33,z:320},{range:8,timeoutMs:45000});\nlog(r);\nreturn mc.observe();";
const CASES: Record<string, Case> = {
  shelf: { site: "14z-z14j-s1-shelf", start: { x: -125.5, y: 41, z: -22.5 }, code: TO_PORTAL_END, programMs: 70000, kit: KIT_END, armour: GOLD },
  hold: { site: "14z-z14j-s1-shelf", start: { x: -119.5, y: 41, z: -20.5 }, code: TO_PORTAL_END, programMs: 70000, kit: KIT_END, armour: GOLD },
  ledge: { site: "14z-z14j-s1-shelf", start: { x: -133.5, y: 41, z: -22.5 }, code: "const r=await mc.goTo({x:-25,y:33,z:320},{range:6,timeoutMs:30000});\nlog(r);\nreturn mc.observe();", programMs: 60000, kit: KIT_END, armour: GOLD },
  west: { site: "14z-z14j-s1-shelf", start: { x: -127.7, y: 41, z: -17.4 }, code: 'const r=await mc.goTo({x:-128,y:21,z:-17},{range:4,timeoutMs:30000});\nlog("lower ground route",r);\nreturn {position:mc.observe().position};', programMs: 45000, kit: KIT_END, armour: GOLD },
  east: { site: "14z-z14j-s1-shelf", start: { x: -105.5, y: 42, z: -36.5 }, code: "const r=await mc.goTo({x:-106,y:13,z:-36},{range:3,timeoutMs:30000}); return {r,pos:mc.observe().position,health:mc.observe().health};", programMs: 45000, kit: KIT_END, armour: GOLD },
  delta: { site: "14z-z14j-s1-delta", start: { x: -36.5, y: 56, z: -831.5 }, code: 'const r=await mc.goTo({x:-25,y:33,z:320},{range:5,timeoutMs:170000});\nlog("portal route",r);\nreturn {position:mc.observe().position};', programMs: 200000, kit: [...KIT_MID, "netherrack 64", "netherrack 30"], armour: IRON },
  wastes: { site: "14z-z14j-s1-wastes", start: { x: 113.5, y: 71, z: -898.5 }, code: "const r=await mc.goTo({x:145,z:-850},{range:4,timeoutMs:55000}); log(r); return mc.observe();", programMs: 80000, kit: [...KIT_MID, "iron_helmet 1", "netherrack 64", "netherrack 64", "netherrack 64", "netherrack 64", "netherrack 20"], armour: GOLD }
};

let arena: Arena;
/** When the last rep's program ended (the boat's refusal kept a minute from then). */
let lastEnded = 0;
const sites = new Map<string, SiteFixture>();
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);

before(async () => {
  arena = await openArena("Boat14zBot");
  arena.body.reflexes.start();
});

after(async () => {
  boatJudgeKnobs.slices = true;
  if (arena?.bot?.entity) setPerception(arena.bot, OPEN);
  for (const s of sites.values()) await unloadSite(nether, s).catch(() => undefined);
  arena?.body.reflexes.stop();
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

function siteOf(name: string): SiteFixture {
  let s = sites.get(name);
  if (!s) {
    s = readSite(name);
    sites.set(name, s);
  }
  return s;
}

async function toStart(c: Case): Promise<void> {
  const bot = arena.bot;
  await nether(`tp ${bot.username} ${c.start.x} ${c.start.y} ${c.start.z} 0 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - c.start.x) < 0.5 && Math.abs(bot.entity.position.z - c.start.z) < 0.5 && bot.entity.onGround, "at the start, on the ground", 30000);
}

async function kit(c: Case): Promise<void> {
  await arena.cmd("clear {bot}");
  await arena.cmd("effect clear {bot}");
  for (const i of c.kit) await arena.cmd(`give {bot} minecraft:${i}`);
  await arena.cmd(`item replace entity {bot} armor.head with minecraft:${c.armour.head}`);
  await arena.cmd(`item replace entity {bot} armor.chest with minecraft:${c.armour.chest}`);
  await arena.cmd(`item replace entity {bot} armor.legs with minecraft:${c.armour.legs}`);
  await arena.cmd(`item replace entity {bot} armor.feet with minecraft:${c.armour.feet}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await sleep(1500);
}

async function rep(t: TestContext, name: string, c: Case, n: number): Promise<void> {
  const bot = arena.bot;
  if (!bot.entity) throw new Error("the bot is gone (kicked in an earlier rep)");
  const arm = ARM === "line" || ARM === "fix" ? ARM : n % 2 === 1 ? "line" : "fix";
  setPerception(bot, OPEN);
  await toStart(c);
  await sleep(4000);
  const site = siteOf(c.site);
  const patched = await patchSite(nether, site, (p) => bot.blockAt(p));
  const K = site.kept;
  await nether(`kill @e[type=!minecraft:player,x=${K.x0},y=${K.y0},z=${K.z0},dx=${K.x1 - K.x0},dy=${K.y1 - K.y0},dz=${K.z1 - K.z0}]`);
  await toStart(c);
  await kit(c);
  setPerception(bot, VANILLA);
  await sleep(3000);
  const wait = lastEnded + REFUSAL_MEMORY_MS + 1000 - Date.now();
  if (wait > 0) await sleep(wait);
  boatJudgeKnobs.slices = arm === "fix";
  const lags: Array<{ ms: number; during: string | null }> = [];
  const stopLag = watchLoopLag(
    (l) => lags.push(l),
    () => undefined
  );
  let kicked = "";
  const onKick = (reason: unknown): void => {
    kicked = JSON.stringify(reason).slice(0, 120);
  };
  const onEnd = (): void => {
    kicked ||= "ended";
  };
  bot.on("kicked", onKick);
  bot.on("end", onEnd);
  const boats = boatDownEvents(bot).length;
  const bridges = lavaBridgeEvents(bot).length;
  const unstarve = starve();
  const started = Date.now();
  const r = await arena.body.runProgram(c.code, { timeoutMs: c.programMs, standstill: true }).finally(unstarve);
  const seconds = (Date.now() - started) / 1000;
  lastEnded = Date.now();
  stopLag();
  bot.removeListener("kicked", onKick);
  bot.removeListener("end", onEnd);
  boatJudgeKnobs.slices = true;
  const worst = lags.reduce((w, l) => (l.ms > w.ms ? l : w), { ms: 0, during: null as string | null });
  const error = r.error ? `${r.error.code ?? ""}: ${r.error.message ?? ""}` : "";
  const boat = /by boat: (.*)$/.exec(error)?.[1] ?? "";
  const boatLines = boatDownEvents(bot).slice(boats);
  const p = bot.entity?.position;
  const measure = {
    case: name,
    arm,
    rep: n,
    ...(STARVE > 0 ? { starve: STARVE } : {}),
    patched,
    status: r.status,
    seconds: Math.round(seconds * 10) / 10,
    worstLagMs: worst.ms,
    worstDuring: worst.during,
    holdsOver1s: lags.filter((l) => l.ms >= 1000).map((l) => l.ms),
    kicked: kicked || null,
    standstill: r.standstill ? `${r.standstill.seconds} s` : null,
    errorCode: r.error?.code ?? null,
    byBoat: boat ? boat.slice(0, 160) : null,
    boatLines: boatLines.length,
    lastBoatLine: boatLines[boatLines.length - 1]?.slice(9, 170) ?? null,
    bridgeLines: lavaBridgeEvents(bot).length - bridges,
    end: p ? [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10, Math.round(p.z * 10) / 10] : null
  };
  t.diagnostic(`MEASURE ${JSON.stringify(measure)}`);
  t.diagnostic(`error: ${error.slice(0, 1200)}`);
  t.diagnostic(`logs: ${JSON.stringify(r.logs).slice(0, 600)}`);
  if (CHECK && arm === "fix") {
    assert.equal(kicked, "", "the fix's bot stayed connected");
    assert.ok(worst.ms < MAX_LAG_MS, `the fix's longest hold ${worst.ms} ms (${worst.during})`);
  }
}

for (const name of ONLY) {
  const c = CASES[name];
  if (!c) throw new Error(`BOAT14Z: no case ${name} (${Object.keys(CASES).join(", ")})`);
  for (let n = 1; n <= REPS; n++) {
    test(`14z ${name} rep ${n}: the run's goTo, the event loop's longest hold`, { timeout: c.programMs + 180000 }, async (t) => rep(t, name, c, n));
  }
}
