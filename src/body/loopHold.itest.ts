// Round 6t: the event loop held 16.3 s in 6q's cv1 before-arm (cv1 3, server 4, origin -14848,-3072), and the
// server dropped the bot ("EvalBot lost connection: Timed out"). The run's last program was a loop of 30 rounds
// of mc.findBlocks("*iron_ore") and mc.mine(the nearest), each mine "unreachable" about 540 ms after the last,
// and the loop never let go between them (calls.ts loopTurn). The place is laid here from the region file the
// run left (fixtures/sites/6t-cv1-hold.json.gz, server 4's r.-30.-7.mca read offline), where the world generated
// it (the pool's worlds share the seed: the sea over it is the generator's), the bot where the run's stood with
// its kit, and the run's program again; a 10 ms timer measures the longest hold.
// Run with: npx tsx tools/coordinator/lockrun.ts <1|2> 6t -- npx tsx --test --test-concurrency=1 src/body/loopHold.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { parsePerception, setPerception } from "./perception";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";

let arena: Arena;
let difficulty = "easy";
const run = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("LoopHoldBot");
  difficulty = /is (\w+)/.exec(await arena.cmd("difficulty"))?.[1]?.toLowerCase() ?? "easy";
  // The cave's own mobs out of it: the hold is the thing measured.
  await arena.cmd("difficulty peaceful");
});

after(async () => {
  await arena?.cmd(`difficulty ${difficulty}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The run's last program, as it was (turn 31 of the before-arm), with the time of each round. */
const PROGRAM = (rounds: number): string => `let mined=0; const times=[]; const finds=[];
for(let round=0;round<${rounds} && (mc.inventory().raw_iron??0)<20;round++){
  const t0=Date.now();
  const ores=mc.findBlocks("*iron_ore",{maxDistance:128,count:100});
  finds.push(Date.now()-t0);
  if(!ores.length){log("no visible iron after",round,"rounds");break;}
  const target=ores[0];
  try{const r=await mc.mine(target.position);mined+=r.vein?.mined?.length??1;times.push(Date.now()-t0);log("mined",target.position,r.collected);}
  catch(e){times.push(Date.now()-t0);if(["not_found","unreachable","stuck"].includes(e.code)){if(round<2)log("skip",target.position,e.code,e.message.slice(0,160));continue;}throw e;}
}
return {mined,times,finds};`;

test("cv1 3's loop of mc.mine at the run's place: the event loop is let go between the calls", async (t) => {
  const site = readSite("6t-cv1-hold");
  const K = site.kept;
  const laid = Date.now();
  const commands = await laySite(run, site);
  await run(`kill @e[type=!minecraft:player,x=${K.x0},y=${K.y0},z=${K.z0},dx=${K.x1 - K.x0},dy=${K.y1 - K.y0},dz=${K.z1 - K.z0}]`);
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  // The run's kit at the end (the stone pickaxe, 308 cobblestone and the rest).
  for (const [item, n] of [["stone_pickaxe", 1], ["stone_sword", 1], ["stone_axe", 1], ["cobblestone", 64], ["cobblestone", 64], ["torch", 8], ["oak_log", 5], ["cooked_beef", 15], ["raw_iron", 5]] as Array<[string, number]>) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  const start = { x: -15063.7, y: 30, z: -3111.5 };
  await run(`tp {bot} ${start.x} ${start.y} ${start.z}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(start.x, start.y, start.z)) < 1 && !!bot.blockAt(new Vec3(-15066, 29, -3105)), "at the run's place, loaded", 30000);
  await eventually(() => bot.entity.onGround, "on the ground", 10000);
  // The run's profile: vanilla (blocks and entities only in sight).
  setPerception(bot, parsePerception("vanilla"));
  await sleep(2000);
  t.diagnostic(`laid in ${Math.round((Date.now() - laid) / 1000)} s (${commands} commands); at ${bot.entity.position}; the ore: ${bot.blockAt(new Vec3(-15066, 29, -3105))?.name}`);

  let last = Date.now();
  let worst = 0;
  const gaps: number[] = [];
  const timer = setInterval(() => {
    const now = Date.now();
    const gap = now - last;
    last = now;
    if (gap > 200) gaps.push(gap);
    worst = Math.max(worst, gap);
  }, 10);
  const t0 = Date.now();
  let result: unknown;
  try {
    result = await arena.body.runProgram(PROGRAM(30), { timeoutMs: 150000 });
  } finally {
    // The gap up to now too: a loop held the whole program long never lets the timer fire.
    worst = Math.max(worst, Date.now() - last);
    clearInterval(timer);
  }
  const seconds = (Date.now() - t0) / 1000;
  t.diagnostic(`${seconds.toFixed(1)} s; the longest hold ${worst} ms; holds over 200 ms: ${JSON.stringify(gaps)}`);
  t.diagnostic(JSON.stringify(result).slice(0, 2500));
  await unloadSite(run, site);
  // One call's hold at most, never the loop's: before the fix the loop's every round in one.
  assert.ok(worst < 1500, `the event loop held ${worst} ms`);
});
