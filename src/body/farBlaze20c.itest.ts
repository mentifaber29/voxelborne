// Round 20c on the server (docs/phases/20c.md): z20f-s7's death (main 58b554ce, server 7, 195.6 min, "shot by Skeleton" under
// the Wither, a Nether fortress), on its place: the fixture 20c-z20f-s7-fortress (regionSite.ts, read offline from a copy of
// server-data-7/world.z20f-s7-death's DIM-1 region r.-1.1: the fortress's open bridges, y 40 to 75, x -365 to -295, z 915 to 1000),
// laid where it lies in the test server's own Nether (14l's layDiff, the bot on the roof over it meanwhile). The arms
// (BLAZE20C_ARMS, default "line,fix", alternating): "line" the round's knobs off (farBlaze.ts farBlazeKnobs, loneStriker.ts
// loneSkeletonKnobs: the tree 58b554ce), "fix" on, "cover" only farBlazeKnobs.cover on (what the cover does after a hit), "first" the fix with loneSkeletonKnobs.atHand off. The run's kit at 194.9 min (a golden helmet 56 %, iron chestplate 74 %,
// leggings 72 %, boots 68 %, a shield in the off hand 26 % and two more, an iron sword, iron pickaxes, 64 cobbled deepslate, 29
// cobblestone, 63 netherrack, cooked food), food 20, the vanilla perception, the reflexes on.
// Cases (BLAZE20C, a comma list, default "far,wither"; BLAZE20C_REPS the reps of each arm, default 4):
//   far     the run's stand on the east-west bridge (-338.5, 53, 970.3), the bot facing west (the skeleton it had just killed;
//           the blaze 57 degrees off the look, out of the view), a blaze with its AI where the run's fired from (-351.1, 57.6,
//           989.3: 23 off, 5 up); the model's rhythm of the run: mc.wait(8000), 3 s between programs, mc.wait(3000), 2 s between,
//           again; BLAZE20C_MS (default 30 s). Measured: when the blaze was first known (and how), each fireball that came within
//           2 of the bot (first seen how far off, its course, HIT or blocked, the shield then), the hits, the health lost, the
//           lowest, the seconds alight, the seconds standing in the blaze's sight (on the stand, its line clear), the reactions.
//   wither  the flight's moment (195.34 min): the bot at (-325.5, 53, 961.5) on the north-south bridge facing north, health 10.5
//           with the Wither (I, 10 s), a wither skeleton 2.1 north (its AI, a stone sword) and a skeleton 8.1 north (its AI, a
//           bow), as the run's "1 wither_skeleton (nearest 2.1), 1 skeleton (nearest 8.1); weight 1.5 of 1.5"; between programs;
//           25 s or both dead. Measured: died, the lowest health, the wither skeleton killed, its blows (the shield up or down),
//           the arrows that hit, the reactions.
//   witherfar  the same with the wither skeleton 5.5 north (-325.5, 53, 956), 2.6 before the skeleton.
//   The wither cases' food: 20, the saturation drained (BLAZE20C_SATURATION "drain", default) or full ("full").
// One MEASURE line a rep, a SUMMARY line an arm and case at the end. Not asserted (a measurement).
// Run: BLAZE20C=far npx tsx tools/coordinator/lockrun.ts 7 "20c far" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/farBlaze20c.itest.ts
//
// Round 20c2 (docs/phases/20c2.md; farBlaze.ts walkOnKnobs): the arms "20c" (20c's knobs on, walkOnKnobs off: 20c as merged, the
// round's line) and "fix" (all on, 20c2's too; BLAZE20C_LEAD sets walkOnKnobs.leadMs, ms or "inf"); "line" turns 20c2's off too
// (58b554ce). In "far" also measured: the first salvo (the first fireballs that came within 2, none 2 s apart) and its end, the
// seconds stood on the stand in the blaze's sight after it, the time from its end to the bot out of the blaze's sight or 2 off
// the stand ("go on"), the salvos met standing. A new case:
//   walk    a walk past the far blaze: the bot from (-300.5, 53, 971.5) on the east-west bridge facing west, the model's
//           mc.goTo to (-362.5, 53, 971.5) and back, again and again (BLAZE20C_WALK_MS, default 60 s), the blaze with its AI
//           where z20f-s7's fired from (18 south of the bridge's line, 5 up). Measured: each leg's time, way and pace, the
//           shield's raises beside the walk and its time up, each small fireball's end (HIT, blocked, by) with the fix's
//           reading of it at each update (farBlaze.ts walkHitTicks on the walking body, logged in every arm) and how near its
//           course came, the hits, the health lost, the reactions.
//
// Round bows2 (docs/phases/bows2.md, section 4): the wither cases' wither skeleton and skeleton hold their stone sword and bow
// now (summonArmed, read back from the server); 20c measured them bare (SPAWN_HAND=off gives that arm again). Armed, the
// skeleton's arrows mostly hit the wither skeleton in front of it and the two fight each other (bows2's probe), which z20f-s7
// did not see: bare, line 2 of 8 dead, fix 0 of 8; armed, line 0 of 8, fix 0 of 8 (server 4, 4 reps an arm and case).
// Round 20c3 (docs/phases/20c3.md; farBlaze.ts perceivedShotKnobs): the arms "20c2" (20c's and 20c2's knobs on, 20c3's off: main
// as merged, the round's line) and "fix" (all on); "cover" (only 20c's `cover`, the guard's look as on the line: a hit, then the
// cover) against "covereyes" (the same with `coverEyes`: the cover read from the blaze's eyes). BLAZE20C_PERCEPTION "vanilla"
// (default) or "open". Also measured: each level event of a blaze's shot (1018) the client got (how far, how far off the look,
// whether the fix answered it, how near the look came to it in the 1.5 s after), the blaze's shoot sounds as sound effects (none
// expected: the shot is a level event), each take_cover's end (the blaze's eyes and middle seeing the bot or not), the seconds in
// its eyes' sight after the first cover, the hits after it, the shield's time up before the first hit. New cases:
//   behind  the walk east from (-362.5, 53, 971.5) to (-300.5, 53, 971.5), the blaze where z20f-s7's fired from: 58 degrees off
//           the look east at the start (out of the view), behind it from 6 blocks on (its first salvo 3 to 4.5 s into a leg, 20
//           off, 110 to 140 degrees off the look); after each leg the bot and the blaze set back (BLAZE20C_WALK_MS, default 60
//           s); measured as "walk".
//   silent  "far" with a silent blaze (Silent:1b: no sound at all, its shot's level event none): out of the view and not heard.
// Round 20c4 (docs/phases/20c4.md; shotSight.ts shotSightKnobs.raiseAtBlazeSound): the arm "raise" is "fix" with arm A, a blaze's
// shot heard met with the shield raised as the turn toward it begins (20c3 as built); "turn" with arm B, the turn only and the
// shield up once its fireball is seen and would hit (20c2's walk test beside a walk), the default since 20c4 by the measure on
// "behind" (4 reps an arm, the record's section 5); every other arm keeps the default.
// Round 20c6 (docs/phases/20c6.md; the owner's word on bows2's question 1, his Q150): the wither cases rebuilt so that the armed
// mobs do what z20f-s7's did (the wither skeleton after the bot, the skeleton's arrows into the bot, no fight between them).
// 20c's wither cases put the wither skeleton straight between the skeleton and the bot on the north-south bridge, the bot south
// of the crossing: the skeleton's first arrow hit the wither skeleton and the two fought (bows2's probe). The run's places, read
// from the trace (the observation of turn 252 at 195.261 lists every mob with its place; the hurts give the places after):
//   witherrun     the flight's moment (195.344): the bot in the crossing of the two bridges at (-326.0, 53, 959.8) (the defend's
//                 end "now at (-326, 53, 959.8)") facing north, health 10.5 with the Wither (I, 10 s); the wither skeleton 2.1
//                 east-north-east at (-324.1, 53, 958.9) (its blows' places 195.304 (-325.2, 958.4) and 195.351 (-325.4,
//                 959.3); "witherearly" puts it at (-325.4, 959.3) 0.6 s after its blow and 1.9 off at (-324.6, 958.6) after the
//                 bot's first hit); the skeleton 8.1 north up the bridge at (-325.7, 53, 951.7) (at 195.281 (-325.7, 954.9), 8.1
//                 off at the cut: a skeleton backs off within 7.5; "witherearly" has it at (-325.7, 951.6) then); between
//                 programs; BLAZE20C_WITHER_MS (default 25 s) or both dead.
//   witherallied  "witherrun" with the two mobs on one scoreboard team (TEAM_20C6), so that neither turns on the other: an arrow
//                 that hits the wither skeleton still hits it (vanilla's arrow knows no team), but it stays after the bot
//                 (the game's revenge on a hurt leaves an ally be). The run's mobs did not fight each other in its 13 s; with
//                 their AI as it is ("witherrun") an arrow into the wither skeleton turns it on the skeleton in some reps
//                 (the record's section 4), this case holds the run's way for the whole rep. A harness command, nothing of
//                 the bot's: the body reads no team.
//   witherearly   the run's 18 s before the death from their start (195.261, turn 252's observation): the bot at (-325.5, 53,
//                 963.1) facing north on the bridge south of the crossing (its goTo cut there by fight_shooters), health 15.7,
//                 no Wither; the wither skeleton on the bridge's east rail at (-322.5, 54, 953.2), 3 east of the skeleton at
//                 (-325.4, 53, 952.2) (10.4 and 10.9 off); between programs (the model's next call took 6.9 s); 30 s or both
//                 dead (BLAZE20C_EARLY_MS).
// Run: BLAZE20C=witherrun,witherallied,witherearly BLAZE20C_REPS=8 npx tsx tools/coordinator/lockrun.ts 7 "20c6 wither" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/farBlaze20c.itest.ts
// All three with the run's slow healing (BLAZE20C_SATURATION as before). The wither cases now also print each mob's hurt by a mob
// (MOBHURT: the infighting), the places every 0.5 s (POS: the bot, the wither skeleton, the skeleton, their distances, the
// reaction then) and count the arrows into the wither skeleton, the blows on the skeleton, the wither skeleton's blows and the
// skeleton's arrows during a flight (flee_group, flee), the seconds the wither skeleton was within 4 of the bot.
// Round wedge2 (docs/phases/wedge2.md; wedge.ts wedgeKnobs.shieldOnWalk): the arm "nowedge2" is "fix" with wedge2's walk rule
// off (main before wedge2: a shield left up by nobody lowered at a wedge only), wedge2's line; every other arm keeps the default
// (on). Run: BLAZE20C=walk BLAZE20C_ARMS=nowedge2,fix.
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { BLAZE_SHOOT_EVENT, SHOT_HEARD_RANGE, blazeShotAtBot, farBlazeKnobs, perceivedShotKnobs, raiseForWalkHit, salvoAtBot, shotHeard, walkHitTicks, walkOnKnobs, walkingNow } from "./farBlaze";
import { soundName } from "./hearing";
import { shotSightKnobs } from "./shotSight";
import { loneSkeletonKnobs } from "./loneStriker";
import { forgetMobs, howKnown, mobKnown } from "./mobKnown";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield, shotComing, walkShotOf } from "./shield";
import { wedgeKnobs } from "./wedge";
import { onFire } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { eventually, sleep } from "./testing/helpers";
import { readSite, unloadSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

const CASES = (process.env.BLAZE20C ?? "far,wither").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.BLAZE20C_REPS ?? 4));
const ARMS = (process.env.BLAZE20C_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const FAR_MS = Number(process.env.BLAZE20C_MS ?? 30_000);
/** 20c2: the walk case's time, and the fix arm's lead (walkOnKnobs.leadMs; "inf": at its first sight). */
const WALK_MS = Number(process.env.BLAZE20C_WALK_MS ?? 60_000);
/** 20c2: a probe line each 250 ms of the salvo's reading (far), the look at each hurt. */
const PROBE = process.env.BLAZE20C_PROBE === "1";
const LEAD = process.env.BLAZE20C_LEAD === "inf" ? Infinity : Number(process.env.BLAZE20C_LEAD ?? walkOnKnobs.leadMs);
const WITHER_MS = Number(process.env.BLAZE20C_WITHER_MS ?? 25_000);
/**
 * The wither cases' saturation (BLAZE20C_SATURATION): "drain" (default) the run's slow healing, food 20 with its saturation
 * drained (Hunger C for 8 s: 80 exhaustion, the 20 points the saturation effect gave; vanilla's quick heal of a full bar off,
 * as in the trace: 10.5 to 8 to 6.1 with no heal between); "full" the saturation effect's 20 (the quick heal, 1 a half second).
 */
const SATURATION = (process.env.BLAZE20C_SATURATION ?? "drain").trim();
/** 20c3: the perception profile of the reps (BLAZE20C_PERCEPTION: "vanilla", default, or "open"). */
const PERCEPTION = (process.env.BLAZE20C_PERCEPTION ?? "vanilla").trim() === "open" ? OPEN : VANILLA;
/** 20c3: the view's half-angle across (sight.ts: FOV 70 at 16:9). */
const VIEW_HALF_DEG = 51.2;
const TAG = "blaze20c";
const SITE_NAME = "20c-z20f-s7-fortress";

const STAND = { x: -338.5, y: 53, z: 970.3 };
const BLAZE_AT = { x: -351.1, y: 57.6, z: 989.3 };
const BLAZE_EYES = 1.53;
const WITHER_BOT = { x: -325.5, y: 53, z: 961.5 };
const WITHER_AT = { x: -325.5, y: 53, z: 959.4 };
/** "witherfar": the wither skeleton 5.5 off (beyond the at-hand fight's 2.5: the low-health branch's lone stand reads it). */
const WITHER_FAR_AT = { x: -325.5, y: 53, z: 956.0 };
const SKELETON_AT = { x: -325.5, y: 53, z: 953.4 };
/** 20c6 "witherrun": z20f-s7's places at the flight's moment (195.344), read from the trace (the header). */
const RUN_BOT = { x: -326.0, y: 53, z: 959.8 };
const RUN_WITHER_AT = { x: -324.1, y: 53, z: 958.9 };
const RUN_SKELETON_AT = { x: -325.7, y: 53, z: 951.7 };
/** 20c6 "witherearly": the places of turn 252's observation (195.261), health 15.7, no Wither. */
const EARLY_BOT = { x: -325.5, y: 53, z: 963.1 };
const EARLY_WITHER_AT = { x: -322.5, y: 54, z: 953.2 };
const EARLY_SKELETON_AT = { x: -325.4, y: 53, z: 952.2 };
const EARLY_HEALTH = 15.7;
/** 20c6 "witherallied": the scoreboard team the two mobs share. */
const TEAM_20C6 = "blaze20c6";
const EARLY_MS = Number(process.env.BLAZE20C_EARLY_MS ?? 30_000);
/** 20c6: the reactions that are a flight (the wither skeleton's blows and the arrows in them: the run's death). */
const FLIGHTS: ReadonlySet<string> = new Set(["flee_group", "flee"]);
/** 20c6: a coordinate for a command with its decimal point (a whole x or z without one is put in the block's middle). */
const at1 = (n: number): string => (Number.isInteger(n) ? n.toFixed(1) : String(n));
/** 20c2 "walk": the ends of the walk along the east-west bridge (its deck y 52, rails at z 969 and 973). */
const WALK_A = { x: -300.5, y: 53, z: 971.5 };
const WALK_B = { x: -362.5, y: 53, z: 971.5 };
/** 20c3 "behind": the walk east's start (the blaze 58 degrees off the look east, 21 off; the walk's west end). */
const BEHIND_A = { x: -362.5, y: 53, z: 971.5 };

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const r1 = (n: number): number => Math.round(n * 10) / 10;
let deaths = 0;
const knobsWere = { ...farBlazeKnobs };
const skeletonWere = { ...loneSkeletonKnobs };
const walkWere = { ...walkOnKnobs };
const perceivedWere = { ...perceivedShotKnobs };
const shotSightWere = { ...shotSightKnobs };
const wedgeWere = wedgeKnobs.shieldOnWalk;

function applyArm(arm: string): void {
  // wedge2 (docs/phases/wedge2.md): "nowedge2" is the fix with wedge2's walk rule off (its line); every other arm the default.
  wedgeKnobs.shieldOnWalk = arm === "nowedge2" ? false : wedgeWere;
  if (arm === "nowedge2") arm = "fix";
  // 20c4 (docs/phases/20c4.md, shotSight.ts shotSightKnobs.raiseAtBlazeSound): "raise" is the fix with arm A (the shield up at a
  // blaze's shot heard, 20c3 as built), "turn" with arm B (the turn only, the shield once its fireball is seen and would hit:
  // the default); every other arm keeps the default.
  shotSightKnobs.raiseAtBlazeSound = arm === "raise" ? true : arm === "turn" ? false : shotSightWere.raiseAtBlazeSound;
  if (arm === "turn" || arm === "raise") arm = "fix";
  // 20c2: "20c" is 20c as merged (its knobs on, walkOnKnobs off): the line of round 20c2; "fix" with 20c2's knobs on too.
  // 20c3: "20c2" is 20c2 as merged (20c's and 20c2's knobs on, perceivedShotKnobs off): the line of round 20c3; "fix" all on.
  const walkOn = arm === "fix" || arm === "20c2";
  walkOnKnobs.afterSalvo = walkOn;
  walkOnKnobs.hitsOnly = walkOn;
  walkOnKnobs.keepCover = walkOn;
  walkOnKnobs.leadMs = LEAD;
  perceivedShotKnobs.vanilla = arm === "fix";
  // 20c3 "covereyes": "cover" with the cover read from the blaze's eyes (the owner's answer 100).
  perceivedShotKnobs.coverEyes = arm === "fix" || arm === "covereyes";
  const on = arm !== "line";
  // "cover": the line with only `cover` on (the guard's look as on the line: a hit with the shield down, then the cover's turn).
  const cover = arm === "cover" || arm === "covereyes";
  farBlazeKnobs.known = on && !cover;
  farBlazeKnobs.shots = on && !cover;
  farBlazeKnobs.cover = on;
  loneSkeletonKnobs.on = on && !cover;
  // "first": the fix with the skeleton weighing again within 3.5 (loneStriker.ts `atHand` off, the round's first reading).
  loneSkeletonKnobs.atHand = arm !== "first";
}

before(async () => {
  arena = await openArena("FarBlaze20c");
  useArena(arena);
  setPerception(arena.bot, PERCEPTION);
  console.log(`${TAG}: perception ${PERCEPTION.mode}`);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  arena.bot.on("death", () => {
    deaths += 1;
  });
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  Object.assign(farBlazeKnobs, knobsWere);
  Object.assign(loneSkeletonKnobs, skeletonWere);
  Object.assign(walkOnKnobs, walkWere);
  Object.assign(perceivedShotKnobs, perceivedWere);
  Object.assign(shotSightKnobs, shotSightWere);
  if (arena) setPerception(arena.bot, OPEN);
  const site = readSite(SITE_NAME);
  await clearMobs(site).catch(() => undefined);
  await unloadSite(nether, site).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd(`team remove ${TEAM_20C6}`).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function clearMobs(site: SiteFixture): Promise<void> {
  const K = site.kept;
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 48},y=${K.y0 - 24},z=${K.z0 - 48},dx=${K.x1 - K.x0 + 96},dy=${K.y1 - K.y0 + 48},dz=${K.z1 - K.z0 + 96}]`).catch(() => undefined);
}

function stateString(b: { name: string; getProperties?: () => Record<string, unknown> } | null): string | null {
  if (!b) return null;
  const props = Object.entries((b.getProperties?.() ?? {}) as Record<string, unknown>)
    .map(([k, v]) => `${k}=${String(v)}`)
    .sort();
  return `minecraft:${b.name}${props.length ? `[${props.join(",")}]` : ""}`;
}
const liquidOf = (s: string): string | null => (/^minecraft:(lava|water)/.test(s) ? s.replace(/\[.*$/, "") : null);
const fireOf = (s: string | null): boolean => !!s && /^minecraft:(soul_)?fire/.test(s);

/** The fixture's cells the client sees otherwise, set (solids first, liquids last): 14l's and 19e's layDiff. */
async function layDiff(site: SiteFixture): Promise<number> {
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
        const want = site.palette[i];
        const have = stateString(bot.blockAt(new Vec3(x, y, z)) as never);
        if (have === null) throw new Error(`the site is not loaded at the client at ${x},${y},${z}`);
        const same = liquidOf(want) ? liquidOf(want) === liquidOf(have) : want === have || (want === "minecraft:air" && have === "minecraft:cave_air") || (fireOf(want) && (fireOf(have) || have === "minecraft:air")) || (want === "minecraft:air" && fireOf(have));
        if (same) {
          flush();
          continue;
        }
        cells++;
        if (run && run.state === want && run.x1 === x - 1) run.x1 = x;
        else {
          flush();
          run = { x0: x, x1: x, state: want };
        }
      }
    }
    flush();
  }
  let n = 0;
  for (const cmd of [...solids, ...liquids]) {
    await nether(cmd);
    if (++n % 400 === 0) await new Promise((r) => setImmediate(r));
  }
  return cells;
}

let laid = false;
/** The site laid in place once (the bot on the Nether's roof over it meanwhile), then only what a rep changed. */
async function laySite(site: SiteFixture): Promise<void> {
  const bot = arena.bot;
  const K = site.kept;
  const cx = Math.floor((K.x0 + K.x1) / 2);
  const cz = Math.floor((K.z0 + K.z1) / 2);
  await arena.cmd("effect give {bot} minecraft:resistance 600 4 true");
  await arena.cmd("effect give {bot} minecraft:fire_resistance 600 0 true");
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await nether(`tp {bot} ${cx + 0.5} 128 ${cz + 0.5}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.y > 127, "the bot on the Nether's roof", 30000);
  await sleep(laid ? 300 : 1000);
  await eventually(() => !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x0, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x1, K.y0, K.z0)), "the site at the client", 60000);
  const passes: number[] = [];
  for (let pass = 0; pass < 8; pass++) {
    const n = await layDiff(site);
    passes.push(n);
    if (n === 0) break;
    await sleep(1500);
  }
  if (!laid) console.log(`${TAG}: laid ${site.name} (passes ${passes.join(", ")})`);
  laid = true;
  if (passes[passes.length - 1] > 2500) throw new Error(`the place did not settle: ${passes.join(", ")}`);
  await clearMobs(site);
}

function worn(item: string, left?: number): string {
  if (left === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, Math.round(max * (1 - left)))}]`;
}

/** z20f-s7's kit at 194.9 min (its state and equipment records). */
async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item, left] of [["head", "golden_helmet", 0.56], ["chest", "iron_chestplate", 0.74], ["legs", "iron_leggings", 0.72], ["feet", "iron_boots", 0.68]] as Array<[string, string, number]>) await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 0.26)}`);
  const hotbar: Array<[string, number]> = [["iron_sword", 1], ["cooked_chicken", 11], ["iron_pickaxe", 1], ["cobbled_deepslate", 64], ["cobblestone", 29], ["netherrack", 63], ["cooked_beef", 12], ["water_bucket", 1], ["cooked_mutton", 19]];
  for (let i = 0; i < hotbar.length; i++) await arena.cmd(`item replace entity {bot} hotbar.${i} with minecraft:${hotbar[i][0]} ${hotbar[i][1]}`);
  for (const [item, n] of [["shield", 2], ["iron_pickaxe", 2], ["blackstone", 19], ["cooked_porkchop", 4], ["ender_pearl", 3], ["blaze_rod", 1], ["spruce_planks", 56], ["white_wool", 7], ["iron_ingot", 5], ["iron_helmet", 1], ["stick", 6], ["crafting_table", 1], ["furnace", 1], ["spruce_door", 3], ["spruce_boat", 2], ["spruce_log", 1], ["oak_fence", 2], ["coal", 6], ["flint", 8]] as Array<[string, number]>) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.items().some((i) => i.name === "furnace"), "the run's kit", 10000);
  bot.setQuickBarSlot(0);
  await readyShield(bot).catch(() => false);
}

/** Whether the blaze's eyes see the bot's eyes (its fire's line). */
function blazeSeesBot(blaze: Entity | undefined): boolean {
  const bot = arena.bot;
  if (!blaze?.position || !bot.entity) return false;
  const from = blaze.position.offset(0, BLAZE_EYES, 0);
  const to = bot.entity.position.offset(0, 1.62, 0);
  const d = from.distanceTo(to);
  return d < 0.5 || !bot.world.raycast(from, to.minus(from).normalize(), d);
}

/** 20c3: whether the blaze's middle (0.9 over its feet, the line's cover reading) sees the bot's eyes. */
function blazeMiddleSeesBot(blaze: Entity | undefined): boolean {
  const bot = arena.bot;
  if (!blaze?.position || !bot.entity) return false;
  const from = blaze.position.offset(0, (blaze.height ?? 1.8) / 2, 0);
  const to = bot.entity.position.offset(0, 1.62, 0);
  const d = from.distanceTo(to);
  return d < 0.5 || !bot.world.raycast(from, to.minus(from).normalize(), d);
}

interface Out {
  case: string;
  arm: string;
  died: boolean;
  lowest: number;
  /** The health lost in all (every drop of the health summed, the regeneration not set against it). */
  lost: number;
  knownAt: number;
  knownHow: string;
  /** How the blaze was known 0.3 s after the spawn of the first fireball that hit or was blocked ("unknown": not). */
  knownFirst: string;
  /** When the blaze was first noted as shooting at the bot (farBlaze.ts blazeShotAtBot; -1 never: the line). */
  shotNotedAt: number;
  /** When the first fireball hit (-1 none). */
  firstHitAt: number;
  firstShotAt: number;
  hits: number;
  blocked: number;
  hitsUp: number;
  arrows: number;
  witherBlows: number;
  witherBlowsUp: number;
  witherKilled: boolean;
  burningS: number;
  standingInLineS: number;
  shots: string[];
  reactions: string;
  log: string[];
  seconds: number;
  /** 20c2 "far": the first salvo's end (s; -1 none), the seconds stood on the stand in the blaze's sight after it, the time from its end to out of its sight or 2 off the stand (-1: never), the salvos met on the stand. */
  salvoEndAt: number;
  afterSalvoInLineS: number;
  goOnS: number;
  salvosStanding: number;
  /** 20c2 "walk": the legs (time s, way, pace a second, the program's end), the shield's raises beside the walk and its time up (s), the fireballs by end and reading. */
  legs: string[];
  pace: number;
  walkedS: number;
  raises: number;
  upWalkingS: number;
  /** Fireballs that hit or were blocked (they met the body) and those that went by within 3; each with the fix's reading at any update within the lead ("raise") or not. */
  metRaise: number;
  metNoRaise: number;
  byRaise: number;
  byNoRaise: number;
  farByRaise: number;
  /** 20c2: the fireballs that met the body from behind the bot's look at their end (the client's yaw) and of them the hits. */
  metBehind: number;
  hitsBehind: number;
  /** 20c3: the level events of a blaze's shot the client got, those within SHOT_HEARD_RANGE, those out of the view among them, the fix's answer to them (shotHeard). */
  shotEvents: number;
  shotEventsIn32: number;
  heardOutOfView: number;
  heardAnswered: number;
  /** 20c3: shots heard out of the view whose place the look came within 45 degrees of in the 1.5 s after (across). */
  turnedTo: number;
  turns: string[];
  /** 20c3: the blaze's shoot sound as a sound effect (none expected). */
  shootSounds: number;
  /** 20c3 (Q100): each take_cover's end, the blaze's eyes seeing the bot then or not, the seconds in its eyes' sight after the first, the hits after it. */
  coverEnds: string[];
  coverHidden: number;
  coverSeen: number;
  inEyesAfterCoverS: number;
  hitsAfterCover: number;
  /** 20c3: the shield's time up before the first hit (s; to the rep's end if none). */
  upBeforeHitS: number;
  /** 20c6: hurts of a mob by a mob (the infighting), the skeleton's arrows into the wither skeleton, the wither skeleton's blows on the skeleton. */
  mobHurts: number;
  arrowsAtWither: number;
  witherAtSkeleton: number;
  /** 20c6: the wither skeleton's blows and the skeleton's arrows while a flight ran (the run's death: both in the flight). */
  blowsInFlight: number;
  arrowsInFlight: number;
  /** 20c6: the seconds a flight ran, and the seconds the wither skeleton (alive) was within 4 of the bot, in all and in a flight. */
  flightS: number;
  witherNearS: number;
  witherNearFlightS: number;
}

async function runRep(name: string, arm: string, rep: number): Promise<Out> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0 && !!bot.entity, "the respawn", 20000);
  const site = readSite(SITE_NAME);
  await laySite(site);
  await kit();
  // 20c3: "behind" a walk east with the blaze behind, "silent" the far stand with a silent blaze.
  const behind = name === "behind";
  const walk = name === "walk" || behind;
  const silent = name === "silent";
  const far = name === "far" || silent || walk;
  const stand = far && !walk;
  // 20c6: the run's places (witherrun the flight's moment, witherearly 18 s before the death).
  const allied = name === "witherallied";
  const runCase = name === "witherrun" || allied;
  const early = name === "witherearly";
  // 20c6: the rebuilt cases write their places with the decimal point; 20c's own cases keep main's commands (its "witherfar"
  // puts the wither skeleton at z 956.5, the block's middle, 5 off: its runs' "nearest 5").
  const placeAt = runCase || early ? at1 : (n: number): string => String(n);
  const start = behind ? BEHIND_A : walk ? WALK_A : far ? STAND : runCase ? RUN_BOT : early ? EARLY_BOT : WITHER_BOT;
  // 20c2: the fires of the reps before put out (layDiff leaves a fire where the place has air).
  const K = site.kept;
  await nether(`fill ${K.x0} 52 965 ${K.x1} 60 995 minecraft:air replace minecraft:fire`).catch(() => undefined);
  // Minecraft's yaw: 90 faces west, 180 north, -90 east.
  await nether(`tp {bot} ${placeAt(start.x)} ${start.y} ${placeAt(start.z)} ${behind ? -90 : far ? 90 : 180} 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(start.x, start.y, start.z)) < 0.8 && bot.entity.onGround, "the bot in its place", 20000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and food", 8000);
  if (!far && SATURATION === "drain") {
    await arena.cmd("effect give {bot} minecraft:hunger 8 99 true");
    await sleep(8300);
    await arena.cmd("effect clear {bot} minecraft:hunger");
  }
  await clearMobs(site);
  forgetMobs(bot);
  applyArm(arm);
  setPerception(bot, PERCEPTION);
  await sleep(500);
  if (far) await nether(`summon minecraft:blaze ${BLAZE_AT.x} ${BLAZE_AT.y} ${BLAZE_AT.z} {PersistenceRequired:1b${silent ? ",Silent:1b" : ""}}`);
  else {
    // 20c6 "witherearly": the run's 15.7 and no Wither yet (its first blow came 2.6 s later).
    await arena.cmd(`damage {bot} ${early ? r1(20 - EARLY_HEALTH) : 9.5} minecraft:magic`);
    if (!early) await arena.cmd("effect give {bot} minecraft:wither 10 0");
    const at = runCase ? RUN_WITHER_AT : early ? EARLY_WITHER_AT : name === "witherfar" ? WITHER_FAR_AT : WITHER_AT;
    const sk = runCase ? RUN_SKELETON_AT : early ? EARLY_SKELETON_AT : SKELETON_AT;
    await summonArmed(nether, `summon minecraft:wither_skeleton ${placeAt(at.x)} ${at.y} ${placeAt(at.z)} {PersistenceRequired:1b,Rotation:[0f,0f]}`);
    await summonArmed(nether, `summon minecraft:skeleton ${placeAt(sk.x)} ${sk.y} ${placeAt(sk.z)} {PersistenceRequired:1b,Rotation:[0f,0f]}`);
    if (allied) {
      // 20c6: both on one team (no turn on each other), read back.
      await nether(`team add ${TEAM_20C6}`).catch(() => "");
      const joined = [
        await nether(`team join ${TEAM_20C6} @e[type=minecraft:wither_skeleton,x=${at1(at.x)},y=${at.y},z=${at1(at.z)},distance=..3]`),
        await nether(`team join ${TEAM_20C6} @e[type=minecraft:skeleton,x=${at1(sk.x)},y=${sk.y},z=${at1(sk.z)},distance=..3]`)
      ];
      console.log(`${TAG}: ${joined.join("; ")}`);
      if (!joined.every((r) => /^Added (?!\d+ entities)\S.* to team/i.test(r))) throw new Error(`the team: ${joined.join("; ")}`);
    }
  }
  await eventually(() => Object.values(bot.entities).some((e) => e.name === (far ? "blaze" : "wither_skeleton")), "the mob", 5000);
  if (!far) await eventually(() => bot.health < (early ? EARLY_HEALTH + 0.5 : 11), `the case's health (${early ? EARLY_HEALTH : 10.5})`, 5000);
  const blaze = (): Entity | undefined => Object.values(bot.entities).find((e) => e.name === "blaze");
  const wither = Object.values(bot.entities).find((e) => e.name === "wither_skeleton");
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const deaths0 = deaths;
  const health0 = bot.health;
  const out: Out = { case: name, arm, died: false, lowest: bot.health, lost: 0, knownAt: -1, knownHow: "-", knownFirst: "-", shotNotedAt: -1, firstHitAt: -1, firstShotAt: -1, hits: 0, blocked: 0, hitsUp: 0, arrows: 0, witherBlows: 0, witherBlowsUp: 0, witherKilled: false, burningS: 0, standingInLineS: 0, shots: [], reactions: "", log: [], seconds: 0, salvoEndAt: -1, afterSalvoInLineS: 0, goOnS: -1, salvosStanding: 0, legs: [], pace: 0, walkedS: 0, raises: 0, upWalkingS: 0, metRaise: 0, metNoRaise: 0, byRaise: 0, byNoRaise: 0, farByRaise: 0, metBehind: 0, hitsBehind: 0, shotEvents: 0, shotEventsIn32: 0, heardOutOfView: 0, heardAnswered: 0, turnedTo: 0, turns: [], shootSounds: 0, coverEnds: [], coverHidden: 0, coverSeen: 0, inEyesAfterCoverS: 0, hitsAfterCover: 0, upBeforeHitS: 0, mobHurts: 0, arrowsAtWither: 0, witherAtSkeleton: 0, blowsInFlight: 0, arrowsInFlight: 0, flightS: 0, witherNearS: 0, witherNearFlightS: 0 };
  const reactions: Record<string, number> = {};
  const log = (s: string): void => void out.log.push(`${sec().toFixed(2)} ${s}`);
  log(`FOOD ${bot.food} saturation ${r1(bot.foodSaturation)} health ${r1(bot.health)}`);
  let current: string | null = null;
  let upSince = 0;
  let lastBlock = 0;
  // 20c2 "walk": a leg (a program's mc.goTo) under way.
  let legOn = false;
  const near = new Map<number, { first: number; firstAt: number; updates: number; last: Vec3Like; v: Vec3Like | null; known: string; reads: string[]; raise: boolean }>();
  // 20c2: the fix's reading of a fireball against the walking body now (walkHitTicks; in every arm, for the log), ticks or null.
  const readNow = (e: Entity): number | null => {
    const v = e.velocity && Math.hypot(e.velocity.x, e.velocity.y, e.velocity.z) >= 0.05 ? e.velocity : null;
    if (!v || !bot.entity) return null;
    const p = bot.entity.position;
    const w = walkingNow(bot) ? bot.entity.velocity : { x: 0, z: 0 };
    return walkHitTicks(walkShotOf(bot, e, v), { feet: { x: p.x, y: p.y, z: p.z }, vx: w.x, vz: w.z });
  };
  // 20c2 "far": the fireballs that came within 2 (their end), for the first salvo.
  const metEnds: number[] = [];
  const hitBy = new Set<number>();
  const middle = (): Vec3Like => ({ x: bot.entity.position.x, y: bot.entity.position.y + 0.9, z: bot.entity.position.z });
  const dist = (a: Vec3Like, b: Vec3Like): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  const missOf = (p: Vec3Like, v: Vec3Like | null): number => {
    const m = middle();
    const to = { x: m.x - p.x, y: m.y - p.y, z: m.z - p.z };
    if (!v) return dist(p, m);
    const s = Math.hypot(v.x, v.y, v.z);
    if (s < 1e-6) return dist(p, m);
    const along = (to.x * v.x + to.y * v.y + to.z * v.z) / s;
    if (along < -1) return Infinity;
    return Math.sqrt(Math.max(0, dist(p, m) ** 2 - along * along));
  };
  const onMoved = (e: Entity): void => {
    if (e.name !== "small_fireball" || !e.position) return;
    if (out.firstShotAt < 0) out.firstShotAt = r1(sec());
    const n = near.get(e.id);
    const v = e.velocity && Math.hypot(e.velocity.x, e.velocity.y, e.velocity.z) >= 0.05 ? e.velocity.clone() : n ? { x: e.position.x - n.last.x, y: e.position.y - n.last.y, z: e.position.z - n.last.z } : null;
    const k = readNow(e);
    const reading = `${k === null ? "miss" : k}`;
    if (!n) {
      const entry = { first: Date.now(), firstAt: r1(dist(e.position, middle())), updates: 1, last: e.position.clone(), v, known: "?", reads: [reading], raise: raiseForWalkHit(k, LEAD) };
      near.set(e.id, entry);
      // Whether the reflexes know the blaze 0.3 s after its fireball's spawn (a tick after it).
      setTimeout(() => {
        const b = blaze();
        entry.known = (b && howKnown(bot, b)) || "unknown";
      }, 300);
    } else {
      n.last = e.position.clone();
      n.updates += 1;
      if (v) n.v = v;
      n.reads.push(reading);
      if (raiseForWalkHit(k, LEAD)) n.raise = true;
    }
  };
  const onGone = (e: Entity): void => {
    if (e.name !== "small_fireball") return;
    const n = near.get(e.id);
    near.delete(e.id);
    const id = e.id;
    const miss = n ? missOf(n.last, n.v) : Infinity;
    // 20c2 "walk": every fireball that went by within 3 or that the fix's reading raised for, with its readings.
    if (walk && n) {
      const goneWalk = Date.now();
      const shieldWalk = bot.usingHeldItem ? `up ${upSince ? goneWalk - upSince : "?"} ms` : "down";
      // 20c2: from ahead of the bot's look at its end or from behind (its way against the client's yaw then).
      const yaw = bot.entity.yaw;
      const ahead = n.v ? n.v.x * Math.sin(yaw) + n.v.z * Math.cos(yaw) > 0 : true;
      setTimeout(() => {
        const hurt = hitBy.has(id);
        const block = !hurt && lastBlock >= goneWalk - 300;
        if (hurt) out.hits += 1;
        if (hurt && shieldWalk !== "down") out.hitsUp += 1;
        if (block) out.blocked += 1;
        const met = hurt || block;
        if (met && !ahead) out.metBehind += 1;
        if (hurt && !ahead) out.hitsBehind += 1;
        if (met && n.raise) out.metRaise += 1;
        else if (met) out.metNoRaise += 1;
        else if (miss <= 3 && n.raise) out.byRaise += 1;
        else if (miss <= 3) out.byNoRaise += 1;
        else if (n.raise) out.farByRaise += 1;
        if (met || miss <= 3 || n.raise) out.shots.push(`${((goneWalk - t0) / 1000).toFixed(2)} first seen ${n.firstAt} off, ${n.updates} updates, course ${r1(miss)} off at its last, the fix's reading (ticks to the hit, each update) ${n.reads.join(" ")}${n.raise ? " RAISE" : ""}, shield ${shieldWalk}, from ${ahead ? "ahead" : "behind"}, ${walkingNow(bot) ? "walking" : "standing"}, ${current ?? "none"}: ${hurt ? "HIT" : block ? "blocked" : "by"}`);
      }, 300);
      return;
    }
    if (!n || (miss > 2 && !hitBy.has(id))) return;
    const goneAt = Date.now();
    metEnds.push(goneAt);
    const shield = bot.usingHeldItem ? `up ${upSince ? goneAt - upSince : "?"} ms` : "down";
    const state = `${sec().toFixed(2)} first seen ${n.firstAt} off ${((goneAt - n.first) / 1000).toFixed(2)} s before (${n.updates} updates), the blaze ${n.known} 0.3 s after its spawn, course ${r1(miss)} off, shield ${shield}, ${current ?? "none"}`;
    setTimeout(() => {
      const hurt = hitBy.has(id);
      const block = !hurt && lastBlock >= goneAt - 300;
      if (hurt) out.hits += 1;
      if ((hurt || block) && out.knownFirst === "-") out.knownFirst = n.known;
      if (hurt && out.firstHitAt < 0) out.firstHitAt = r1((goneAt - t0) / 1000);
      if (hurt && shield !== "down") out.hitsUp += 1;
      if (block) out.blocked += 1;
      out.shots.push(`${state}: ${hurt ? "HIT" : block ? "blocked" : "by"}`);
    }, 300);
  };
  const onDamage = (p: Record<string, unknown>): void => {
    if (p.entityId !== bot.entity?.id) {
      // 20c6: a mob's hurt (the wither cases): by a mob (the infighting) or by the bot.
      if (far) return;
      const victim = bot.entities[Number(p.entityId)];
      const by = bot.entities[Number(p.sourceCauseId ?? 0) - 1];
      const via = bot.entities[Number(p.sourceDirectId ?? 0) - 1];
      if (!victim) return;
      if (by && by !== bot.entity) {
        out.mobHurts += 1;
        if (victim.name === "wither_skeleton" && by.name === "skeleton") out.arrowsAtWither += 1;
        if (victim.name === "skeleton" && by.name === "wither_skeleton") out.witherAtSkeleton += 1;
      }
      log(`MOBHURT ${victim.name} by ${by === bot.entity ? "the bot" : (by?.name ?? "-")} via ${via === bot.entity ? "the bot" : (via?.name ?? "-")}`);
      return;
    }
    const direct = bot.entities[Number(p.sourceDirectId ?? 0) - 1];
    const cause = bot.entities[Number(p.sourceCauseId ?? 0) - 1];
    // 20c6: the run's death: the wither skeleton's blows and the arrows while a flight ran.
    const inFlight = current !== null && FLIGHTS.has(current);
    if (inFlight && direct?.name === "arrow") out.arrowsInFlight += 1;
    if (inFlight && cause?.name === "wither_skeleton" && direct?.name === "wither_skeleton") out.blowsInFlight += 1;
    if (direct?.name === "small_fireball") hitBy.add(direct.id);
    // 20c3: the hits after the first take_cover's end, and the first hit (any) for the shield's time up before it.
    if (direct?.name === "small_fireball" && coverEndAt) out.hitsAfterCover += 1;
    if (direct?.name === "small_fireball" && !firstHurtAt) firstHurtAt = Date.now();
    if (direct?.name === "arrow") out.arrows += 1;
    if (cause?.name === "wither_skeleton" && direct?.name === "wither_skeleton") {
      out.witherBlows += 1;
      if (bot.usingHeldItem) out.witherBlowsUp += 1;
    }
    const deg = (a: number): number => Math.round((a * 180) / Math.PI);
    const toward = direct?.position && bot.entity ? deg(Math.atan2(-(direct.position.x - bot.entity.position.x), -(direct.position.z - bot.entity.position.z))) : null;
    log(`HURT ${direct?.name ?? "-"} by ${cause?.name ?? "-"} h ${r1(bot.health)} shield ${bot.usingHeldItem ? "up" : "down"} ${current ?? "none"}${PROBE ? ` yaw ${deg(bot.entity.yaw)} toward it ${toward} off hand ${bot.inventory.slots[45]?.name ?? "-"} held ${bot.heldItem?.name ?? "-"}` : ""}`);
  };
  const onSound = (p: Record<string, unknown>): void => {
    const s = soundName(bot, p.sound as never, p.soundId as number | undefined) ?? "";
    // 20c3: a blaze's shoot sound as a sound effect (vanilla plays it from the level event 1018: none expected).
    if (/blaze\.shoot/.test(s)) {
      out.shootSounds += 1;
      log(`SOUND ${s}`);
    }
    if (!/shield\.block/.test(s) || !bot.entity) return;
    if (Math.hypot(Number(p.x) / 8 - bot.entity.position.x, Number(p.z) / 8 - bot.entity.position.z) <= 2) {
      lastBlock = Date.now();
      log("BLOCK (the shield's sound)");
    }
  };
  const onStart = (d: { name: string; why: string }): void => {
    current = d.name;
    reactions[d.name] = (reactions[d.name] ?? 0) + 1;
    log(`START ${d.name} h ${r1(bot.health)}: ${String(d.why).slice(0, 220)}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    current = null;
    log(`END ${d.name}: ${String(d.outcome ?? "").slice(0, 300)}`);
    // 20c3 (Q100): at each take_cover's end, whether the blaze's eyes (and its middle) see the bot.
    if (d.name === "take_cover") {
      const b = blaze();
      const eyes = blazeSeesBot(b);
      if (eyes) out.coverSeen += 1;
      else out.coverHidden += 1;
      out.coverEnds.push(`${sec().toFixed(2)} eyes ${b ? (eyes ? "SEE" : "hidden") : "gone"}, middle ${b ? (blazeMiddleSeesBot(b) ? "sees" : "hidden") : "gone"}, ${b ? r1(b.position.distanceTo(bot.entity.position)) : "-"} off: ${String(d.outcome ?? "").slice(0, 160)}`);
      coverEndAt ||= Date.now();
    }
  };
  let healthWas = bot.health;
  let lostSum = 0;
  const onHealth = (): void => {
    if (bot.health < healthWas) lostSum += healthWas - bot.health;
    healthWas = bot.health;
    if (bot.health > 0) out.lowest = Math.min(out.lowest, bot.health);
  };
  let tickAt = Date.now();
  let probeAt = 0;
  // 20c3: the first take_cover's end, the first hit, the shots heard whose look's turn is followed (1.5 s).
  let coverEndAt = 0;
  let firstHurtAt = 0;
  const deg = (a: number): number => (a * 180) / Math.PI;
  /** Across, how far the point lies off the bot's look (the client's yaw; the sent one at the tick's end). */
  const offLook = (point: Vec3Like): number => {
    const e = bot.entity.position;
    const bearing = Math.atan2(-(point.x - e.x), -(point.z - e.z));
    let d = deg(bearing - bot.entity.yaw) % 360;
    if (d > 180) d -= 360;
    if (d < -180) d += 360;
    return Math.round(Math.abs(d));
  };
  const following: Array<{ t: number; point: Vec3Like; d: number; offAt: number; minOff: number; minAt: number; answered: boolean }> = [];
  const followTurns = (now: number): void => {
    for (let i = following.length - 1; i >= 0; i--) {
      const f = following[i];
      const off = offLook(f.point);
      if (off < f.minOff) {
        f.minOff = off;
        f.minAt = now - f.t;
      }
      if (now - f.t < 1500) continue;
      following.splice(i, 1);
      if (f.offAt > VIEW_HALF_DEG && f.minOff <= 45) out.turnedTo += 1;
      out.turns.push(`${((f.t - t0) / 1000).toFixed(2)} heard ${r1(f.d)} off, ${f.offAt} deg off the look${f.offAt > VIEW_HALF_DEG ? " (out of the view)" : ""}, answered ${f.answered ? "yes" : "no"}, nearest ${f.minOff} deg at ${f.minAt} ms, ${walkingNow(bot) ? "walking" : "standing"}`);
    }
  };
  const onWorldEvent = (p: Record<string, unknown>): void => {
    if (Number(p.effectId) !== BLAZE_SHOOT_EVENT || !bot.entity) return;
    const at = p.location as Vec3Like | undefined;
    if (!at) return;
    const point = { x: at.x + 0.5, y: at.y + 0.5, z: at.z + 0.5 };
    const d = bot.entity.position.offset(0, 1.62, 0).distanceTo(new Vec3(point.x, point.y, point.z));
    const off = offLook(point);
    out.shotEvents += 1;
    log(`SHOT-EVENT ${BLAZE_SHOOT_EVENT} at ${at.x},${at.y},${at.z} ${r1(d)} off, ${off} deg off the look`);
    if (d > SHOT_HEARD_RANGE) return;
    out.shotEventsIn32 += 1;
    if (off > VIEW_HALF_DEG) out.heardOutOfView += 1;
    const f = { t: Date.now(), point, d, offAt: off, minOff: off, minAt: 0, answered: false };
    following.push(f);
    // The fix's answer (farBlaze.ts shotHeard), read once the client's handlers of the packet ran.
    setImmediate(() => {
      f.answered = !!shotHeard(bot);
      if (f.answered) out.heardAnswered += 1;
    });
  };
  const onTick = (): void => {
    if (!bot.entity?.position) return;
    const now = Date.now();
    // 20c3: the look's turn toward the shots heard, read at the tick's end (after the aim's step and the pathfinder's look).
    if (following.length > 0) queueMicrotask(() => followTurns(now));
    if (!firstHurtAt && bot.usingHeldItem) out.upBeforeHitS += (now - tickAt) / 1000;
    // 20c2 "walk": the shield's raises beside the walk (a program's goTo under way) and its time up.
    if (walk && legOn && bot.usingHeldItem) {
      if (!upSince) out.raises += 1;
      out.upWalkingS += (now - tickAt) / 1000;
    }
    tickAt = now;
    // 20c2 PROBE (BLAZE20C_PROBE=1): the salvo's reading each 250 ms while one is open (the fix's conditions read from outside).
    if (PROBE && stand && now - probeAt >= 250) {
      probeAt = now;
      const salvo = salvoAtBot(bot, now);
      if (salvo && salvo.sinceMs <= 6000) {
        const R = arena.body.reflexes as unknown as { trail: Array<{ t: number }>; salvoCoverNow(sealed: boolean, stand: boolean, stoodMs: number): unknown };
        const last = R.trail[R.trail.length - 1];
        const stood = last ? now - last.t : -1;
        const coming = shotComing(bot, true, (e) => mobKnown(bot, e));
        const b = bot.entities[salvo.id];
        const eyes = bot.entity.position.offset(0, 1.62, 0);
        const mid = b?.position ? b.position.offset(0, (b.height ?? 1.8) / 2, 0) : null;
        const sees = (from: Vec3 | null): boolean | null => (from ? !bot.world.raycast(from, eyes.minus(from).normalize(), from.distanceTo(eyes)) : null);
        const sight = `${sees(mid)}/${sees(b?.position ? b.position.offset(0, 1.53, 0) : null)}`;
        const others = Object.values(bot.entities).filter((e) => e !== bot.entity && e.position && e.type === "hostile" && e.position.distanceTo(bot.entity.position) <= 24).map((e) => `${e.name}#${e.id}@${r1(e.position.distanceTo(bot.entity.position))}${mobKnown(bot, e) ? "k" : ""}`).join(",");
        const hb = (arena.body.reflexes as unknown as { handBacks: { recent(id: number, now: number): string[] } }).handBacks.recent(salvo.id, now).join("+");
        log(`SALVO blaze ${b ? `${b.name}#${b.id} ${r1(b.position.distanceTo(bot.entity.position))} sight (middle/eyes) ${sight}` : "gone"} hostiles24 ${others || "-"} handbacks ${hb || "-"}`);
        log(`SALVO since ${salvo.sinceMs} fireballs ${salvo.fireballs} coming ${coming ? `${coming.name} ${r1(coming.position.distanceTo(bot.entity.position))}` : "-"} walking ${walkingNow(bot)} stood ${stood} would ${JSON.stringify(R.salvoCoverNow(false, false, stood))} busy ${(arena.body as unknown as { busy?: boolean }).busy ?? "?"}`);
      }
    }
    if (bot.usingHeldItem && !upSince) upSince = Date.now();
    if (!bot.usingHeldItem) upSince = 0;
  };
  const client = bot._client as unknown as { on(e: string, f: (p: Record<string, unknown>) => void): void; removeListener(e: string, f: (p: Record<string, unknown>) => void): void };
  bot.on("entityMoved", onMoved);
  bot.on("entitySpawn", onMoved);
  bot.on("entityGone", onGone);
  bot.on("physicsTick", onTick);
  bot.on("health", onHealth);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  // wedge2 (docs/phases/wedge2.md): the shield left up by nobody lowered as the walk goes on, in the log (WEDGE2 lines).
  const onWedge2 = (words: unknown): void => log(`WEDGE2 ${String(words)}`);
  bot.on("wedge2" as never, onWedge2 as never);
  client.on("sound_effect", onSound);
  client.on("damage_event", onDamage);
  client.on("world_event", onWorldEvent);
  let over = false;
  arena.body.reflexes.start();
  // The model's rhythm (far): mc.wait(8000), 3 s, mc.wait(3000), 2 s, again; wither: between programs throughout.
  const model = (async (): Promise<void> => {
    if (walk) {
      let i = 0;
      while (!over && deaths === deaths0) {
        // 20c3 "behind": each leg east, the bot and the blaze set back before it.
        if (behind && i > 0) {
          await nether(`tp {bot} ${BEHIND_A.x} ${BEHIND_A.y} ${BEHIND_A.z} -90 0`);
          await nether(`tp @e[type=minecraft:blaze,x=${STAND.x},y=${STAND.y},z=${STAND.z},distance=..80] ${BLAZE_AT.x} ${BLAZE_AT.y} ${BLAZE_AT.z}`);
          await eventually(() => bot.entity.position.distanceTo(new Vec3(BEHIND_A.x, BEHIND_A.y, BEHIND_A.z)) < 0.8 && bot.entity.onGround, "the bot set back", 10000).catch(() => undefined);
          await sleep(300);
          if (over) break;
        }
        const to = behind ? WALK_A : i % 2 === 0 ? WALK_B : WALK_A;
        const from = bot.entity.position.clone();
        const t = Date.now();
        legOn = true;
        const r = await arena.body.runProgram(`await mc.goTo({x: ${to.x}, y: ${to.y}, z: ${to.z}}, {range: 1, timeoutMs: 60000}); return 1;`, { timeoutMs: 70_000 }).catch((error: unknown) => ({ status: "error", error: String(error) }));
        legOn = false;
        const s1 = (Date.now() - t) / 1000;
        const way = from.distanceTo(bot.entity.position);
        const status = (r as { status: string }).status;
        // A leg the rep's end cut is not counted.
        if (!over) {
          out.legs.push(`${r1(s1)} s ${r1(way)} blocks ${r1(way / Math.max(0.1, s1))}/s ${status}`);
          if (status === "ok") {
            out.walkedS += s1;
            out.pace += way;
          }
        }
        log(`LEG ${i} to ${to.x}: ${status} in ${r1(s1)} s, ${r1(way)} blocks`);
        if (over) break;
        await sleep(300);
        i += 1;
      }
      return;
    }
    if (!far) return;
    let i = 0;
    while (!over && deaths === deaths0) {
      const ms = i % 2 === 0 ? 8000 : 3000;
      const r = await arena.body.runProgram(`await mc.wait(${ms}); return mc.observe().health;`, { timeoutMs: 20_000 }).catch((error: unknown) => ({ status: "error", error: String(error) }));
      log(`PROGRAM wait ${ms}: ${(r as { status: string }).status}`);
      if (over) break;
      await sleep(i % 2 === 0 ? 3000 : 2000);
      i += 1;
    }
  })();
  const limit = walk ? WALK_MS : far ? FAR_MS : early ? EARLY_MS : WITHER_MS;
  let posI = 0;
  // 20c2 "far": the first salvo's end (its last fireball within 2 gone, none for 2 s after), read as the rep goes.
  let salvoEnd = 0;
  let wentOn = 0;
  const standVec = new Vec3(STAND.x, STAND.y, STAND.z);
  try {
    while (sec() * 1000 < limit && deaths === deaths0) {
      if (bot.health > 0) out.lowest = Math.min(out.lowest, bot.health);
      const b = blaze();
      if (far && b && out.knownAt < 0) {
        const how = howKnown(bot, b);
        if (how) {
          out.knownAt = r1(sec());
          out.knownHow = how;
        }
      }
      if (far && b && out.shotNotedAt < 0 && blazeShotAtBot(bot, b.id)) out.shotNotedAt = r1(sec());
      if (onFire(bot.entity)) out.burningS += 0.1;
      if (coverEndAt && b && blazeSeesBot(b)) out.inEyesAfterCoverS += 0.1;
      if (stand && b && blazeSeesBot(b) && bot.entity.position.distanceTo(new Vec3(STAND.x, STAND.y, STAND.z)) < 1.5) {
        out.standingInLineS += 0.1;
        if (salvoEnd) out.afterSalvoInLineS += 0.1;
      }
      if (stand && !salvoEnd && metEnds.length > 0 && Date.now() - metEnds[metEnds.length - 1] >= 2000) {
        salvoEnd = metEnds[metEnds.length - 1];
        out.salvoEndAt = r1((salvoEnd - t0) / 1000);
      }
      if (salvoEnd && !wentOn && (!b || !blazeSeesBot(b) || bot.entity.position.distanceTo(standVec) >= 2)) {
        wentOn = Date.now();
        out.goOnS = r1((wentOn - salvoEnd) / 1000);
      }
      if (!far) {
        const w = wither ? bot.entities[wither.id] : undefined;
        const sk = Object.values(bot.entities).find((e) => e.name === "skeleton");
        // 20c6: the seconds a flight ran and the wither skeleton within 4; the places every 0.5 s (POS).
        const me = bot.entity.position;
        const inFlight = current !== null && FLIGHTS.has(current);
        if (inFlight) out.flightS += 0.1;
        if (w && w.position.distanceTo(me) <= 4) {
          out.witherNearS += 0.1;
          if (inFlight) out.witherNearFlightS += 0.1;
        }
        if (posI++ % 5 === 0) {
          const at = (e: Entity | undefined): string => (e ? `${e.position.x.toFixed(1)},${e.position.y.toFixed(0)},${e.position.z.toFixed(1)} d ${e.position.distanceTo(me).toFixed(1)}` : "gone");
          log(`POS bot ${me.x.toFixed(1)},${me.y.toFixed(0)},${me.z.toFixed(1)} h ${r1(bot.health)} shield ${bot.usingHeldItem ? "up" : "down"} wither ${at(w)} skeleton ${at(sk)} ${current ?? "none"}`);
        }
        if (!w && !sk) break;
      }
      await sleep(100);
    }
  } finally {
    over = true;
    out.died = deaths !== deaths0;
    out.seconds = r1(sec());
    out.lost = r1(out.died ? Math.max(lostSum, health0) : lostSum);
    if (out.died) out.lowest = 0;
    out.lowest = r1(out.lowest);
    out.burningS = r1(out.burningS);
    out.standingInLineS = r1(out.standingInLineS);
    out.inEyesAfterCoverS = r1(out.inEyesAfterCoverS);
    out.upBeforeHitS = r1(out.upBeforeHitS);
    out.flightS = r1(out.flightS);
    out.witherNearS = r1(out.witherNearS);
    out.witherNearFlightS = r1(out.witherNearFlightS);
    out.witherKilled = !far && !!wither && !bot.entities[wither.id];
    // 20c2: the salvos met on the stand (fireballs within 2, groups 2 s apart).
    out.salvosStanding = metEnds.filter((t, i) => i === 0 || t - metEnds[i - 1] > 2000).length;
    if (walk) {
      out.pace = r1(out.pace / Math.max(0.1, out.walkedS));
      out.walkedS = r1(out.walkedS);
      out.upWalkingS = r1(out.upWalkingS);
    }
    arena.body.reflexes.stop();
    arena.body.interrupt("the rep's end");
    await Promise.race([model, sleep(15000)]);
    await sleep(400);
    bot.removeListener("entityMoved", onMoved);
    bot.removeListener("entitySpawn", onMoved);
    bot.removeListener("entityGone", onGone);
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("health", onHealth);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("wedge2" as never, onWedge2 as never);
    client.removeListener("sound_effect", onSound);
    client.removeListener("damage_event", onDamage);
    client.removeListener("world_event", onWorldEvent);
    for (const f of following) out.turns.push(`${((f.t - t0) / 1000).toFixed(2)} heard ${r1(f.d)} off, ${f.offAt} deg off the look, answered ${f.answered ? "yes" : "no"}, nearest ${f.minOff} deg at ${f.minAt} ms (the rep's end)`);
  }
  await clearMobs(site);
  out.reactions = Object.entries(reactions)
    .map(([k, v]) => `${k} ${v}`)
    .join(", ");
  const { log: lines, shots, legs, turns, coverEnds, ...rest } = out;
  console.log(`MEASURE ${TAG} ${name} ${arm} ${rep} ${PERCEPTION.mode} ${JSON.stringify(rest)}`);
  for (const s of legs) console.log(`  LEG ${s}`);
  for (const s of turns) console.log(`  TURN ${s}`);
  for (const s of coverEnds) console.log(`  COVER ${s}`);
  for (const s of shots) console.log(`  SHOT ${s}`);
  for (const l of lines) console.log(`  ${l}`);
  return out;
}

test("20c: z20f-s7's far blaze and the lone wither skeleton, the line against the fix", { timeout: 6 * 3600_000 }, async () => {
  console.log(`${TAG}: cases ${CASES.join(",")}, arms ${ARMS.join(",")}, ${REPS} reps, perception ${PERCEPTION.mode}`);
  const all: Out[] = [];
  for (let rep = 1; rep <= REPS; rep++) {
    for (const name of CASES) {
      for (const arm of rep % 2 === 1 ? ARMS : [...ARMS].reverse()) all.push(await runRep(name, arm, rep));
    }
  }
  for (const name of CASES) {
    for (const arm of ARMS) {
      const of = all.filter((o) => o.arm === arm && o.case === name);
      const list = (f: (o: Out) => unknown): string => of.map(f).join("/");
      // 20c3: the shots heard (level events within 32, out of the view, answered by the fix, turned to).
      const heard = `shot events ${list((o) => o.shotEvents)} (within 32 ${list((o) => o.shotEventsIn32)}, out of the view ${list((o) => o.heardOutOfView)}, answered ${list((o) => o.heardAnswered)}, turned to ${list((o) => o.turnedTo)}), shoot sounds ${list((o) => o.shootSounds)}`;
      if (name === "walk" || name === "behind") {
        const sum = (f: (o: Out) => number): number => of.reduce((n, o) => n + f(o), 0);
        console.log(`SUMMARY ${TAG} ${name} ${arm} ${PERCEPTION.mode}: ${heard}`);
        console.log(`SUMMARY ${TAG} ${name} ${arm} ${PERCEPTION.mode}: ${of.length} reps, died ${of.filter((o) => o.died).length}, pace ${list((o) => o.pace)} blocks/s, legs ${list((o) => o.legs.length)}, raises ${list((o) => o.raises)} (up ${list((o) => o.upWalkingS)} s), hits ${list((o) => o.hits)} (up ${list((o) => o.hitsUp)}), blocked ${list((o) => o.blocked)}, met: raised-for ${sum((o) => o.metRaise)} not ${sum((o) => o.metNoRaise)}; by within 3: raised-for ${sum((o) => o.byRaise)} not ${sum((o) => o.byNoRaise)}; far by raised-for ${sum((o) => o.farByRaise)}; met from behind ${sum((o) => o.metBehind)} (hits ${sum((o) => o.hitsBehind)}), lost ${list((o) => o.lost)}, lowest ${list((o) => o.lowest)}, alight ${list((o) => o.burningS)} s`);
        continue;
      }
      // 20c6: the wither cases' mobs (the infighting, the run's blows and arrows in the flight).
      if (name.startsWith("wither")) console.log(`SUMMARY ${TAG} ${name} ${arm} ${PERCEPTION.mode}: mob hurts by mobs ${list((o) => o.mobHurts)} (reps with any ${of.filter((o) => o.mobHurts > 0).length}), arrows into the wither skeleton ${list((o) => o.arrowsAtWither)}, its blows on the skeleton ${list((o) => o.witherAtSkeleton)}, flight ${list((o) => o.flightS)} s, its blows in the flight ${list((o) => o.blowsInFlight)}, arrows in the flight ${list((o) => o.arrowsInFlight)}, the wither skeleton within 4 ${list((o) => o.witherNearS)} s (in the flight ${list((o) => o.witherNearFlightS)} s)`);
      console.log(`SUMMARY ${TAG} ${name} ${arm} ${PERCEPTION.mode}: ${heard}; covers ended out of / in its eyes' sight ${list((o) => `${o.coverHidden}:${o.coverSeen}`)}, in its eyes' sight after the first cover ${list((o) => o.inEyesAfterCoverS)} s, hits after it ${list((o) => o.hitsAfterCover)}, the shield up before the first hit ${list((o) => o.upBeforeHitS)} s`);
      console.log(`SUMMARY ${TAG} ${name} ${arm} ${PERCEPTION.mode}: ${of.length} reps, died ${of.filter((o) => o.died).length}, lowest ${list((o) => o.lowest)}, lost ${list((o) => o.lost)}, known at ${list((o) => `${o.knownAt}${o.knownHow === "-" ? "" : `(${o.knownHow})`}`)}, known as the first that hit or was blocked came ${list((o) => o.knownFirst)}, noted as shooting at ${list((o) => o.shotNotedAt)}, first hit at ${list((o) => o.firstHitAt)}, first shot ${list((o) => o.firstShotAt)}, hits ${list((o) => o.hits)} (shield up ${list((o) => o.hitsUp)}), blocked ${list((o) => o.blocked)}, alight ${list((o) => o.burningS)} s, standing in its line ${list((o) => o.standingInLineS)} s, after the first salvo (ended at ${list((o) => o.salvoEndAt)}) ${list((o) => o.afterSalvoInLineS)} s, went on after ${list((o) => o.goOnS)} s, salvos met standing ${list((o) => o.salvosStanding)}, wither blows ${list((o) => o.witherBlows)} (up ${list((o) => o.witherBlowsUp)}), arrows ${list((o) => o.arrows)}, wither killed ${list((o) => (o.witherKilled ? 1 : 0))}`);
    }
  }
});
