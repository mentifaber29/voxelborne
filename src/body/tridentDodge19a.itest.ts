// Server test of round 19a (docs/phases/19a.md): z19f-s7's death (the line e8efd24d, server 7, 13.3 min, "EvalBot was
// impaled by Drowned" at (12625, 63, 14124)) at its own place, laid from the fixture 19a-z19f-s7-river (read offline from a
// copy of server 7's region file r.24.27.mca of the world world.z19f-s7-death) at its own coordinates in the test server's
// overworld: a river 30 wide and 17 deep (its water's top y 62) between cliffs, its west bank a strip of beach at the
// foot of a cliff that rises two for one. The run's kit at 12.88 min: no armour, no shield, a stone sword (held, 33 uses
// left), two stone pickaxes, 46 planks, 3 oak doors, raw meat, food 18. By day (time 3500), vanilla perception.
// Cases (TRIDENT19A, a comma list; "swim,far,shore" by default; TRIDENT19A_REPS the reps of each arm, 4):
//   swim   the run's first hit: the bot at the river's surface where the first trident struck it (12624.2, 62.3, 14113.8),
//          health 20, a drowned with a trident where it threw from, 12 down and 12 across (12636.7, 50.4, 14118.8), 18 off;
//          the run's program (turn 16: mc.goTo((12752, 62, 13855)) across the river) at once, its next (turn 17:
//          mc.nearestLand, mc.goTo to it, mc.wait) 3 s after it ends. 45 s.
//   far    the same with the thrower on the same line 22 off (12639.5, 47.8, 14119.9): the run's bot swam west away from it
//          and its throws came from 18.0 and 17.6, past the flight's 16; a fresh one 18 off closes in before its first.
//   shore  the beach where the run's first flight left the water (12614.5, 63, 14119.5), health 6 after a trident from the
//          drowned (the harness's, by the drowned), the drowned where the run's 4th trident came from (12624.4, 56.8,
//          14118.4), set on the bot (a touch of the bot's: its target, as the run's was kept from the water); the reflexes
//          and the run's turn 17 a second later. 40 s.
// Arms in turn (TRIDENT19A_ARMS, "line,fix": waterThreats.ts tridentDodgeKnobs reach, early and wide off and on). One
// TRIDENT19A line a rep: alive or DEAD, the lowest health, the tridents that struck (before the first flight, all), the
// seconds to the first trident and to the first flee_drowned, the end (on land, in the water, walled), whether the drowned
// saw the bot at the end, the reactions and their ends. Asserted (MEASURE=1: nothing): no fix rep dead.
// Run with: npx tsx tools/coordinator/lockrun.ts 7 "19a river" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/tridentDodge19a.itest.ts
import assert from "node:assert/strict";
import { after, before, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { DAMAGE_TYPES } from "../eval/hits";
import { holdsWater } from "./breathing";
import { forgetCaution } from "./caution";
import { inventoryCount } from "./items";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { sealedIn } from "./reflexes";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite } from "./testing/siteFixture";
import { setTridentDodgeArm } from "./waterThreats";
import { summonArmed } from "./testing/spawnHand";

const MEASURE = !!process.env.MEASURE;
const ONLY = (process.env.TRIDENT19A ?? "swim,far,shore").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.TRIDENT19A_REPS ?? 4);
type Arm = "line" | "fix";
const ARMS = (process.env.TRIDENT19A_ARMS ?? "line,fix").split(",").map((a) => a.trim()).filter((a): a is Arm => a === "line" || a === "fix");

let arena: Arena;
const h = arenaHelpers(() => arena);
const SITE = readSite("19a-z19f-s7-river");
const K = SITE.kept;
const AREA = `x=${K.x0 - 8},y=${K.y0 - 4},z=${K.z0 - 8},dx=${K.x1 - K.x0 + 16},dy=${K.y1 - K.y0 + 24},dz=${K.z1 - K.z0 + 16}`;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const r1 = (v: number): number => Math.round(v * 10) / 10;
let laid = false;
let deaths = 0;

before(async () => {
  arena = await openArena("Trident19aBot");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  await arena.cmd("difficulty easy");
  await arena.cmd("tick unfreeze");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  setTridentDodgeArm(true);
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  await ow(`forceload remove ${K.x0} ${K.z0} ${K.x1} ${K.z1}`).catch(() => undefined);
  await arena?.cmd("time set day").catch(() => undefined);
  await sleep(1000);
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

/** The place as the run left it: laid once whole, then put back cell by cell; no mob in it. */
async function placeBack(): Promise<number[]> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:slow_falling 60 0 true");
  await arena.cmd("effect give {bot} minecraft:resistance 60 255 true");
  await ow(`tp {bot} 12600.5 ${K.y1 + 20} 14100.5 0 0`);
  await eventually(() => bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) !== null && bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) !== null, "the box seen", 120000);
  if (!laid) {
    await laySite(ow, SITE);
    laid = true;
    await sleep(2500);
  }
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  const patched = await patchSite(ow, SITE, (p) => bot.blockAt(p));
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  return patched;
}

function worn(item: string, usesLeft: number): string {
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - usesLeft)}]`;
}

/** The run's kit at 12.88 min (the stone sword held), food 18, the health `health`, the bot at `at` facing `yaw` (the game's degrees). */
async function atStart(at: { x: number; y: number; z: number }, yaw: number, health: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  await arena.cmd(`give {bot} ${worn("stone_sword", 33)}`);
  await arena.cmd(`give {bot} ${worn("stone_pickaxe", 130)}`);
  await arena.cmd(`give {bot} ${worn("stone_pickaxe", 100)}`);
  await arena.cmd(`give {bot} ${worn("wooden_pickaxe", 54)}`);
  const items: Array<[string, number]> = [["birch_planks", 24], ["oak_planks", 22], ["porkchop", 15], ["mutton", 14], ["feather", 11], ["chicken", 10], ["oak_log", 7], ["stick", 7], ["white_wool", 4], ["oak_door", 3], ["birch_log", 1], ["crafting_table", 1], ["light_gray_wool", 1], ["oak_sapling", 1], ["cobblestone", 1]];
  for (const [item, n] of items) await h.give(item, n);
  await eventually(() => inventoryCount(bot, "stone_sword") === 1 && inventoryCount(bot, "porkchop") === 15 && inventoryCount(bot, "oak_door") === 3, "the run's kit", 10000);
  const sword = bot.inventory.items().find((i) => i.name === "stone_sword");
  if (sword) await bot.equip(sword, "hand").catch(() => undefined);
  // Hovering over the place (placeBack's slow falling) while the bar and the health are set.
  await arena.cmd("effect give {bot} minecraft:slow_falling 60 0 true");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:hunger 3 255 true");
  await eventually(() => bot.food <= 18, "food down", 15000).catch(() => undefined);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await arena.cmd("effect clear {bot} minecraft:resistance");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 19.9, "full health", 8000).catch(() => undefined);
  await sleep(600);
  for (let attempt = 0; attempt < 3 && bot.health > health + 0.5; attempt++) {
    await arena.cmd(`damage {bot} ${Math.max(0.5, bot.health - health)} minecraft:magic`);
    await eventually(() => bot.health <= health + 0.5, `health ${health}`, 3000).catch(() => undefined);
  }
  await arena.cmd("time set 3500");
  await arena.cmd("weather clear");
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z} ${yaw} 0`);
  await eventually(() => Math.abs(bot.entity.position.x - at.x) < 0.3 && Math.abs(bot.entity.position.z - at.z) < 0.3, "at the start", 10000);
  await arena.cmd("effect clear {bot} minecraft:slow_falling");
  forgetCaution(bot);
  setPerception(bot, VANILLA);
}

const THROWER = `{PersistenceRequired:1b,CanPickUpLoot:0b,Tags:["t19a"],equipment:{mainhand:{id:"minecraft:trident",count:1}}}`;

async function summonThrower(x: number, y: number, z: number): Promise<void> {
  const out = await summonArmed(ow, `summon minecraft:drowned ${x} ${y} ${z} ${THROWER}`);
  assert.match(out, /Summoned/, out);
  await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "drowned"), "the drowned at the client", 8000);
}

/** The run's turn 16 (the crossing). */
const TURN16 = `await mc.goTo({x:12752,y:62,z:13855},{timeoutMs:120000});\nlog("arrived",mc.observe().position);\nreturn mc.inventory();`;
/** The run's turn 17 (after the first flight). */
const TURN17 = `const land=mc.nearestLand({maxDistance:160});\nlog("shore",land);\nif(land) await mc.goTo(land.position,{timeoutMs:60000});\nawait mc.wait(50000);\nreturn {position:mc.observe().position,health:mc.observe().health,inventory:mc.inventory()};`;

interface Rep {
  arm: Arm;
  name: string;
  alive: boolean;
  lowest: number;
  tridents: number;
  before: number;
  firstTrident: number | null;
  firstFlight: number | null;
  end: string;
  lines: string[];
}

/** The reflexes on (and the programs, the first `firstAfterMs` in, the next 3 s after each ends): `ms` long or to a death. */
async function measure(arm: Arm, name: string, ms: number, programs: string[], firstAfterMs = 0): Promise<Rep> {
  const bot = arena.bot;
  const drowned = Object.values(bot.entities).find((e) => e.name === "drowned");
  const t0 = Date.now();
  const stamp = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  const lines: string[] = [`t0 ${new Date(t0).toISOString().slice(17, 23)}`];
  const deaths0 = deaths;
  let lowest = bot.health;
  let tridents = 0;
  let before = 0;
  let firstTrident: number | null = null;
  let firstFlight: number | null = null;
  const gap = (): number | null => {
    const d = drowned ? bot.entities[drowned.id] : undefined;
    return d?.position ? r1(d.position.distanceTo(bot.entity.position)) : null;
  };
  const sees = (): boolean => {
    const d = drowned ? bot.entities[drowned.id] : undefined;
    if (!d?.position) return false;
    const from = d.position.offset(0, 1.95 * 0.85, 0);
    const to = bot.entity.position.offset(0, 1.62, 0);
    const dist = to.distanceTo(from);
    return dist < 0.5 || !bot.world.raycast(from, to.minus(from).normalize(), dist);
  };
  const wet = (): boolean => holdsWater(bot.blockAt(bot.entity.position.floored())) || holdsWater(bot.blockAt(bot.entity.position.offset(0, 1.62, 0).floored()));
  const at = (): string => {
    const p = bot.entity.position;
    return `(${r1(p.x)}, ${r1(p.y)}, ${r1(p.z)})`;
  };
  const onStart = (d: { name: string; why: string }): void => {
    if (d.name === "flee_drowned" && firstFlight === null) firstFlight = r1((Date.now() - t0) / 1000);
    lines.push(`${stamp()} start ${d.name}: ${String(d.why).slice(0, 180)} [h ${bot.health.toFixed(1)}, drowned ${gap()}${sees() ? " seeing" : ""}, at ${at()}${wet() ? " wet" : ""}]`);
  };
  const onEnd = (d: { name: string; outcome: string }): void => {
    lines.push(`${stamp()} end ${d.name}: ${String(d.outcome).slice(0, 420)} [h ${bot.health.toFixed(1)}, drowned ${gap()}${sees() ? " seeing" : ""}, at ${at()}${wet() ? " wet" : ""}]`);
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceCauseId: number }): void => {
    if (!bot.entity || p.entityId !== bot.entity.id) return;
    const type = DAMAGE_TYPES[p.sourceTypeId] ?? String(p.sourceTypeId);
    const hp = bot.health;
    const g = gap();
    const where = at();
    const during = arena.body.reflexes.reacting;
    setTimeout(() => {
      if (type === "trident") {
        tridents += 1;
        if (firstFlight === null) before += 1;
        if (firstTrident === null) firstTrident = r1((Date.now() - t0 - 150) / 1000);
      }
      lines.push(`${stamp()} hurt ${type} -${r1(hp - bot.health)} to ${r1(bot.health)} (${during ?? "no reaction"}, drowned ${g}, at ${where})`);
    }, 150);
  };
  const onWalls = (text: string): void => void lines.push(`${stamp()} walls ${String(text).slice(0, 200)}`);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("walls" as never, onWalls as never);
  bot._client.on("damage_event", onDamage);
  const cursor = arena.body.events.cursor();
  const outcomes: string[] = [];
  try {
    arena.body.reflexes.start();
    let next = 0;
    let running: Promise<void> | null = null;
    let ended = 0;
    const start = (code: string): void => {
      lines.push(`${stamp()} program ${next}`);
      running = arena.body.runProgram(code, { timeoutMs: Math.max(5000, ms - (Date.now() - t0)) }).then(
        (r) => {
          outcomes.push(`${stamp()} ${r.status}${r.error ? `: ${JSON.stringify(r.error).slice(0, 160)}` : ""}`);
          ended = Date.now();
          running = null;
        },
        (e: unknown) => {
          outcomes.push(`threw: ${String(e).slice(0, 160)}`);
          ended = Date.now();
          running = null;
        }
      );
    };
    let lastSay = 0;
    while (Date.now() - t0 < ms && deaths === deaths0) {
      lowest = Math.min(lowest, bot.health);
      if (next === 0 && programs.length > 0 && Date.now() - t0 >= firstAfterMs) start(programs[next++]);
      else if (!running && next > 0 && next < programs.length && ended > 0 && Date.now() - ended > 3000) start(programs[next++]);
      if (Date.now() - lastSay >= 2000) {
        lastSay = Date.now();
        lines.push(`${stamp()} at ${at()}${wet() ? " wet" : ""} h ${bot.health.toFixed(1)}, drowned ${gap()}${sees() ? " seeing" : " unseen"}${arena.body.reflexes.reacting ? `, ${arena.body.reflexes.reacting}` : ""}`);
      }
      await sleep(50);
    }
    if (running) arena.body.interrupt("the drill's time is up");
    await Promise.race([running ?? Promise.resolve(), sleep(5000)]);
  } finally {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("walls" as never, onWalls as never);
    bot._client.removeListener("damage_event", onDamage);
    await quiet();
  }
  await sleep(300);
  // The flights' own words whole (the trace's reaction_end keeps 200 characters of them).
  for (const e of arena.body.events.since(cursor)) if (e.type === "reflex" && /drowned/.test(e.name)) lines.push(`  words ${e.name}: ${e.detail}`);
  const died = deaths > deaths0;
  const end = died ? "dead" : `${sealedIn(bot) ? "walled" : wet() ? "in the water" : "on land"} at ${at()}, ${sees() ? "seen by the drowned" : "out of its sight"} ${gap()} off`;
  if (outcomes.length) lines.push(`programs: ${outcomes.join(" | ")}`);
  if (died) await eventually(() => bot.health > 0, "respawned", 20000).catch(() => undefined);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  return { arm, name, alive: !died, lowest: died ? 0 : r1(lowest), tridents, before, firstTrident, firstFlight, end, lines };
}

/** `far`: the thrower on the same line from the bot 22 off (the run's bot swam west away from it, its throws came from 18.0 and 17.6: past the flight's 16). */
async function swimRep(arm: Arm, far = false): Promise<Rep> {
  setTridentDodgeArm(arm === "fix");
  await quiet();
  await placeBack();
  await atStart({ x: 12624.2, y: 62.3, z: 14113.8 }, -154, 20);
  if (far) await summonThrower(12639.5, 47.8, 14119.9);
  else await summonThrower(12636.7, 50.4, 14118.8);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  return measure(arm, far ? "far" : "swim", 45_000, [TURN16, TURN17]);
}

async function shoreRep(arm: Arm): Promise<Rep> {
  setTridentDodgeArm(arm === "fix");
  await quiet();
  await placeBack();
  await atStart({ x: 12614.5, y: 63, z: 14119.5 }, -90, 11);
  await summonThrower(12624.4, 56.8, 14118.4);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  await eventually(() => !Object.keys(arena.bot.entity.effects ?? {}).length, "the resistance off at the client", 3000).catch(() => undefined);
  // Its target the bot, as the run's was kept from the water (a blow of the bot's), and its trident's hit just now (11 to 6).
  const set = await ow("damage @e[tag=t19a,type=minecraft:drowned,limit=1] 1 minecraft:player_attack by {bot}");
  await sleep(600);
  const hit = await ow("damage {bot} 5 minecraft:trident by @e[tag=t19a,type=minecraft:drowned,limit=1]");
  await eventually(() => arena.bot.health <= 6.5, "health 6", 3000).catch(() => undefined);
  const health = r1(arena.bot.health);
  const r = await measure(arm, "shore", 40_000, [TURN17], 1000);
  r.lines.unshift(`set-up: ${set.trim()} | ${hit.trim()} | health at the start ${health}`);
  return r;
}

function report(t: TestContext, r: Rep, n: number): void {
  t.diagnostic(`TRIDENT19A ${r.arm} ${r.name} ${n}: ${r.alive ? "alive" : "DEAD"}; lowest ${r.lowest}; tridents ${r.tridents} (${r.before} before the flight); first trident ${r.firstTrident ?? "none"} s, first flee_drowned ${r.firstFlight ?? "none"} s; end ${r.end}`);
  for (const line of r.lines) t.diagnostic(`  ${r.arm} ${r.name} ${n} | ${line}`);
}

function summary(t: TestContext, reps: Rep[], name: string): void {
  for (const arm of ARMS) {
    const of = reps.filter((r) => r.arm === arm && r.name === name);
    if (!of.length) continue;
    t.diagnostic(`TRIDENT19A SUMMARY ${arm} ${name}: dead ${of.filter((r) => !r.alive).length}/${of.length}; lowest ${of.map((r) => r.lowest).join(", ")}; tridents ${of.map((r) => `${r.tridents} (${r.before} before)`).join(", ")}; first flight ${of.map((r) => r.firstFlight ?? "-").join(", ")} s; ends: ${of.map((r) => r.end.replace(/ at \(.*?\)/, "")).join(" | ")}`);
  }
}

test("z19f-s7 swim: at the surface where the first trident struck, the drowned 18 off under it, the crossing's goTo", { skip: !ONLY.includes("swim"), timeout: 3_600_000 }, async (t) => {
  const reps: Rep[] = [];
  for (let i = 1; i <= REPS; i++) {
    for (const arm of ARMS) {
      const r = await swimRep(arm);
      reps.push(r);
      report(t, r, i);
    }
  }
  summary(t, reps, "swim");
  if (!MEASURE) for (const r of reps.filter((x) => x.arm === "fix")) assert.ok(r.alive, `fix rep dead: ${r.lines.filter((l) => / start | end /.test(l)).join(" | ")}`);
});

test("z19f-s7 far: the same with the thrower 22 off on the same line (its throws from past the flight's 16, as the run's)", { skip: !ONLY.includes("far"), timeout: 3_600_000 }, async (t) => {
  const reps: Rep[] = [];
  for (let i = 1; i <= REPS; i++) {
    for (const arm of ARMS) {
      const r = await swimRep(arm, true);
      reps.push(r);
      report(t, r, i);
    }
  }
  summary(t, reps, "far");
  if (!MEASURE) for (const r of reps.filter((x) => x.arm === "fix")) assert.ok(r.alive, `fix rep dead: ${r.lines.filter((l) => / start | end /.test(l)).join(" | ")}`);
});

test("z19f-s7 shore: on the beach under the cliff at health 6, the drowned in the river after the bot", { skip: !ONLY.includes("shore"), timeout: 3_600_000 }, async (t) => {
  const reps: Rep[] = [];
  for (let i = 1; i <= REPS; i++) {
    for (const arm of ARMS) {
      const r = await shoreRep(arm);
      reps.push(r);
      report(t, r, i);
    }
  }
  summary(t, reps, "shore");
  if (!MEASURE) for (const r of reps.filter((x) => x.arm === "fix")) assert.ok(r.alive, `fix rep dead: ${r.lines.filter((l) => / start | end /.test(l)).join(" | ")}`);
});
