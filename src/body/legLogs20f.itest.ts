// Round 20f on the server (docs/phases/20f.md, legLogs.ts legLogsOnTheWay and trunkNear): z20d-s5's leg to the stronghold. The
// run (snap-58b554ce, server 5) walked its leg at the surface from 399.7 min with 1 stick and no log (mc.findStronghold, one call:
// 14d's take cuts only a goTo or a wait), past acacias within 9 at 399.8 and an oak 4.3 off at 400.8; from 403.6 on no log
// within 64. Its pickaxe broke at 404.9 and the next came of a dead bush's sticks at 425.0.
// The places (read offline from a copy of server-data-5/world.z20d-s5-death's region files, regionSite.ts), laid where the
// death world had them; the bot set where the trace had it, the search's memory as the run's (the crossing (12000, 16480) from
// the lines: presetStrongholdPoint), so mc.findStronghold walks the leg toward it as the run did:
//   savanna  fixtures/sites/20f-z20d-s5-savanna: (13419.5, 68, 17930.5) at 399.8 min, up at the surface; acacia trunks 8.6 and
//            11 off (their lowest logs at the feet), more 17 to 26 off.
//   jungle   fixtures/sites/20f-z20d-s5-jungle: (13104.5, 67, 17705.5) at 403.07 min; no trunk within 12, a jungle bush's log
//            26.9 off, a tall jungle tree 31.2 off (its foot 2 over the feet), an oak 37 off.
// The kit: iron armour (a golden helmet, as in the run) and a shield worn, a stone pickaxe and sword, 13 eyes, 20 cooked beef,
// 64 netherrack, 1 stick: the run's wood, with free slots (the run had 0 to 2: section 5 of the record). The vanilla profile,
// a run for the dragon (setEndRun), reflexes on, day; the prey hunt off in every arm (wayFoodKnobs.hunt: animals of the live
// world round the place are none of the case).
// The arms: LEGLOGS20F_ARM "line", "fix" or "both" (default both). savanna: line = legLogsKnobs.leg and .far off (the run's
// code), fix = both on. jungle: line = leg on, far off (the leg's take alone), fix = both on (the wider look).
// LEGLOGS20F (a comma list: savanna, jungle; default both), LEGLOGS20F_REPS (4), LEGLOGS20F_SECONDS (the call's maxSeconds, 75).
// Measured (one MEASURE line a rep): the logs carried after the call, the logs the takes took (their step lines), the wood's
// worth carried (woodReserve.ts pickaxeWood: planks' worth, a stick half) before and after, a crafting table and a boat
// carried (15e's boat may be made of the taken logs before a sea: boatCraft.ts), how far the bot got toward the crossing, the
// call's outcome and seconds. Asserted: the savanna line takes none; every fix takes logs on the way.
// Run with: npx tsx tools/coordinator/lockrun.ts <n> "20f leg logs" --limit 90 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/legLogs20f.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { setEndRun } from "./bowLock";
import { legLogsKnobs } from "./legLogs";
import { OPEN, VANILLA, setPerception } from "./perception";
import { forgetStronghold, presetStrongholdPoint } from "./strongholdSearch";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, unloadSite } from "./testing/siteFixture";
import { wayFoodKnobs } from "./wayFood";
import { pickaxeWood } from "./woodReserve";

const TAG = "[20f]";
const ONLY = (process.env.LEGLOGS20F ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.LEGLOGS20F_REPS ?? 4);
const SECONDS = Number(process.env.LEGLOGS20F_SECONDS ?? 75);
const ARMS = ((): Array<"line" | "fix"> => {
  const a = (process.env.LEGLOGS20F_ARM ?? "both").trim().toLowerCase();
  return a === "line" ? ["line"] : a === "fix" ? ["fix"] : ["line", "fix"];
})();
/** The crossing of the run's two lines (the leg's end, 2,000 blocks off). */
const CROSSING = { x: 12000, z: 16480 };
const PLACES = {
  savanna: { site: "20f-z20d-s5-savanna", feet: { x: 13419.5, y: 68, z: 17930.5 } },
  jungle: { site: "20f-z20d-s5-jungle", feet: { x: 13104.5, y: 67, z: 17705.5 } }
} as const;
type Place = keyof typeof PLACES;

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const laid = new Set<Place>();

function setArm(place: Place, arm: "line" | "fix"): void {
  legLogsKnobs.leg = arm === "fix" || place === "jungle";
  legLogsKnobs.far = arm === "fix";
}

function logs(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of arena.bot.inventory.items()) if (/_log$/.test(item.name)) out[item.name] = (out[item.name] ?? 0) + item.count;
  return out;
}
const sum = (r: Record<string, number>): number => Object.values(r).reduce((a, b) => a + b, 0);
function carried(): Record<string, number> {
  const c: Record<string, number> = {};
  for (const i of arena.bot.inventory.items()) c[i.name] = (c[i.name] ?? 0) + i.count;
  return c;
}
/** The wood's worth carried, in planks (a log 4, a stick half). */
const woodWorth = (): number => pickaxeWood(carried());
/** The logs the takes took, read off their step lines ("took N <log>"). */
const takenOf = (takes: string[]): number => takes.reduce((n, l) => n + Number(/took (\d+) /.exec(l)?.[1] ?? 0), 0);

before(async () => {
  arena = await openArena("LegLogsBot20f");
  await cmd("difficulty easy");
  setPerception(arena.bot, VANILLA);
  setEndRun(arena.bot, true);
  wayFoodKnobs.hunt = false;
});

after(async () => {
  arena?.body.reflexes.stop();
  legLogsKnobs.leg = true;
  legLogsKnobs.far = true;
  wayFoodKnobs.hunt = true;
  if (arena) {
    setEndRun(arena.bot, false);
    setPerception(arena.bot, OPEN);
    forgetStronghold(arena.bot);
    for (const p of laid) await unloadSite(ow, readSite(PLACES[p].site)).catch(() => undefined);
  }
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The place as the death world had it (laid once, patched back each rep), the bot at the trace's spot, healed, day, the mobs and items gone. */
async function atThePlace(place: Place): Promise<void> {
  const { site, feet } = PLACES[place];
  const SITE = readSite(site);
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await cmd("time set day");
  await cmd("weather clear");
  if (!laid.has(place)) {
    await cmd("effect give {bot} minecraft:slow_falling 60 0 true");
    await ow(`tp {bot} ${feet.x} ${SITE.kept.y1 + 40} ${feet.z}`);
    await eventually(() => Math.hypot(bot.entity.position.x - feet.x, bot.entity.position.z - feet.z) < 1 && !!bot.blockAt(new Vec3(feet.x + 6, feet.y, feet.z + 6)), "the bot over the place, its chunks in", 60000);
    await sleep(1500);
    await laySite(ow, SITE);
    laid.add(place);
    await sleep(2000);
  }
  await ow(`tp {bot} ${feet.x} ${feet.y} ${feet.z}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(feet.x, feet.y, feet.z)) < 1.2, "the bot at the place", 20000);
  const K = SITE.kept;
  await eventually(() => [[K.x0, K.y0, K.z0], [K.x1, K.y1, K.z1], [K.x0, K.y1, K.z1], [K.x1, K.y0, K.z0]].every(([x, y, z]) => !!bot.blockAt(new Vec3(x, y, z))), "the box's chunks at the client", 30000);
  await sleep(500);
  await patchSite(ow, SITE, (p) => bot.blockAt(p), 3, 800);
  await ow(`tp {bot} ${feet.x} ${feet.y} ${feet.z}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(feet.x, feet.y, feet.z)) < 0.8 && bot.entity.onGround, "the bot on its spot", 15000);
  for (const type of ["zombie", "skeleton", "creeper", "spider", "enderman", "witch", "husk", "item", "sheep", "cow", "pig", "chicken", "rabbit"]) await cmd(`execute at {bot} run kill @e[type=${type},distance=..64]`).catch(() => undefined);
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 20 true");
}

/** The run's kit on the leg (its wood: 1 stick), with free slots. */
async function kit(): Promise<void> {
  await cmd("clear {bot}");
  await eventually(() => arena.bot.inventory.items().length === 0, "an empty inventory");
  const items: Array<[string, number]> = [["stone_pickaxe", 1], ["stone_sword", 1], ["ender_eye", 13], ["cooked_beef", 20], ["netherrack", 64], ["stick", 1], ["water_bucket", 1], ["bow", 1], ["arrow", 22]];
  for (const [item, n] of items) await cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => arena.bot.inventory.items().some((i) => i.name === "arrow" && i.count === 22), "the kit", 8000);
  for (const [slot, item] of [["armor.head", "golden_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]]) await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  await sleep(600);
}

async function leg(place: Place, arm: "line" | "fix", rep: number): Promise<Record<string, unknown>> {
  setArm(place, arm);
  await atThePlace(place);
  await kit();
  forgetStronghold(arena.bot);
  presetStrongholdPoint(arena.bot, CROSSING, "the lines", 2);
  const lines: string[] = [];
  const onLine = (line: string): void => {
    lines.push(line);
  };
  arena.bot.on("stronghold_search" as never, onLine as never);
  const start = arena.bot.entity.position.clone();
  const before = sum(logs());
  const woodBefore = woodWorth();
  arena.body.reflexes.start();
  let out: Awaited<ReturnType<typeof arena.body.runProgram>>;
  try {
    out = await arena.body.runProgram(`const r = await mc.findStronghold({maxSeconds:${SECONDS}}); return r;`, { timeoutMs: (SECONDS + 60) * 1000 });
  } finally {
    arena.bot.removeListener("stronghold_search" as never, onLine as never);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
  const pos = arena.bot.entity.position;
  const toward = (p: { x: number; z: number }): number => Math.hypot(p.x - CROSSING.x, p.z - CROSSING.z);
  const takes = lines.filter((l) => l.startsWith("on the way, wood"));
  const has = carried();
  const data = {
    status: out.status,
    error: out.error ? `${out.error.code}: ${out.error.message}`.slice(0, 200) : null,
    logs: logs(),
    gained: sum(logs()) - before,
    taken: takenOf(takes),
    wood: { before: woodBefore, after: woodWorth() },
    table: has.crafting_table ?? 0,
    boat: Object.entries(has).reduce((n, [k, v]) => n + (/_(boat|raft)$/.test(k) ? v : 0), 0),
    takes,
    reflexes: out.events.flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail.slice(0, 120)}`] : [])).slice(0, 12),
    closer: Math.round(toward(start) - toward(pos)),
    seconds: Math.round(out.durationMs / 100) / 10,
    deaths: out.death ? 1 : 0
  };
  console.log(`MEASURE ${TAG} ${arm} ${place} ${rep} ${JSON.stringify(data)}`);
  return data;
}

for (const place of Object.keys(PLACES) as Place[]) {
  test(`${place}: z20d-s5's leg (mc.findStronghold toward the crossing), line against fix`, { skip: !want(place), timeout: REPS * ARMS.length * (SECONDS + 150) * 1000 + 300000 }, async (t) => {
    for (const arm of ARMS) {
      for (let rep = 1; rep <= REPS; rep++) {
        const d = await leg(place, arm, rep);
        t.diagnostic(`${arm} ${rep} ${JSON.stringify(d)}`);
        if (arm === "line" && place === "savanna") assert.equal((d.takes as string[]).length, 0, "the line: the leg takes no logs");
        // jungle, line: no trunk within 12 at the place (the live world round the box may have one further along the leg: measured, not asserted).
        if (arm === "fix") assert.ok((d.taken as number) > 0, `the fix: logs taken on the way (${JSON.stringify(d.takes)})`);
      }
    }
  });
}
