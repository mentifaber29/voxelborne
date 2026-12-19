// Server test of round hog1 (docs/phases/hog1.md): tobycm5's run 55 (vb-tobycm5-55-toby, 2026-12-14, the code a555372c, vanilla
// perception), pinned from 174.7 min to its end at 180.0. On the top of the pearl hunt's look-out pillar (five netherrack on a
// shelf at y 45, the lava sea 20 under its east side) with a hoglin on the cliff's ledge at the top's level, three blocks of air
// between them: the hoglin stood at its ledge's end 3.1 off and never struck; the defend reflex held the shield toward it with the
// sword in reach and held back by 13d's rule (rimFence.ts holdForTheBlow) for a blow that could not come, 16 times "it still
// lives after 0 hits"; every program of the model's was cut within 0.13 s.
// The place: the fixture hog1-tobycm5-55-pillar (the pillar, the cliff and its ledge, the shelf, the lava sea), read from the
// run's recording at 175.0 min (replaySite.ts), laid at its own coordinates in the Nether inside a shell of barriers (the test
// world's own Nether round it kept out). The run's kit, the bot on the pillar's top where it stood, the hoglin summoned where the
// run first saw it (7.8 off, on the cliff's foot south-west), its AI on; a program (mc.wait) again 3 s after each time it ends
// (the model's next turn), the reflexes on.
//   - line (hoglinGapKnobs.strike off: a555372c): the hoglin lives to the drill's end, no hit, defend again and again;
//   - fix: the sword by the quiet rule, the hoglin killed from the top, the program runs.
// Each in two starts: "coming" as in the run (the reflexes on as the hoglin comes: off_the_rim first, then the defends), and
// "stood" (the reflexes on once it stands at its ledge's end: the defend from the first tick, the run's 27).
// HOG1_REPS (default 2), HOG1_CASES (a comma list of line, fix, line-stood, fix-stood; all by default), HOG1_MS (a rep's watch,
// default 75000).
// Each rep's line "MEASURE hog1 <line|fix> rep <n>: ..." is the A/B's row.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { hoglinGapKnobs } from "./hoglinGap";
import { inventoryCount } from "./items";
import { OPEN, VANILLA, setPerception } from "./perception";
import { inHoglinReach } from "./rimFence";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, unloadSite } from "./testing/siteFixture";

const REPS = Number(process.env.HOG1_REPS ?? 2);
const ONLY = (process.env.HOG1_CASES ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const WATCH_MS = Number(process.env.HOG1_MS ?? 75000);
const SITE = readSite("hog1-tobycm5-55-pillar");
const K = SITE.kept;
const TAG = "hog1";

/** The run's stand on the pillar's top (its observations from 175.0 min on). */
const TOP = { x: -917.7, y: 51, z: 735.6 };
/** Where the run first saw the hoglin (off_the_rim's start at 174.66 min: 7.8 off, coming). */
const HOGLIN_FROM = { x: -924.1, y: 50, z: 739.1 };
/**
 * The run's inventory at 175.9 min (its observation), the worn armour and the shield in the off hand apart: one slot free, as
 * there.
 */
const RUN_KIT: Array<[string, number]> = [
  ["netherrack", 602], ["gold_nugget", 25], ["coal", 24], ["cooked_beef", 19], ["cooked_porkchop", 12], ["blaze_rod", 9], ["basalt", 5], ["cobblestone", 5],
  ["feather", 5], ["oak_door", 3], ["flint", 2], ["iron_ingot", 2], ["oak_boat", 2], ["oak_log", 2], ["oak_planks", 2], ["stick", 2], ["cobbled_deepslate", 1],
  ["crafting_table", 1], ["crimson_roots", 1], ["golden_helmet", 1], ["iron_helmet", 1], ["iron_sword", 1], ["leather", 1], ["stone_pickaxe", 1], ["water_bucket", 1]
];

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
let laid = false;
const strikeWas = hoglinGapKnobs.strike;
const r1 = (n: number): number => Math.round(n * 10) / 10;

before(async () => {
  arena = await openArena("Hog1Bot");
  await cmd("difficulty easy");
  setPerception(arena.bot, VANILLA);
});

after(async () => {
  hoglinGapKnobs.strike = strikeWas;
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await nether(`kill @e[type=!minecraft:player,x=${TOP.x},y=${TOP.y},z=${TOP.z},distance=..64]`).catch(() => undefined);
  if (laid) await unloadSite(nether, SITE).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function kit(): Promise<void> {
  const bot = arena.bot;
  await cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [slot, item] of [["armor.head", "golden_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]]) {
    await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  }
  for (const [item, n] of RUN_KIT) await cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => RUN_KIT.every(([item, n]) => inventoryCount(bot, item) >= n) && bot.inventory.slots[45]?.name === "shield", "the kit", 8000);
  // As the hunt's walk had it: the pickaxe in the hand (the defend takes the sword itself).
  const held = bot.inventory.items().find((i) => i.name === "stone_pickaxe");
  if (held) await bot.equip(held, "hand").catch(() => undefined);
}

async function fresh(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  await sleep(500);
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 20 true");
}

async function toTop(): Promise<void> {
  const bot = arena.bot;
  await nether(`tp {bot} ${TOP.x} ${TOP.y} ${TOP.z} 90 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.hypot(bot.entity.position.x - TOP.x, bot.entity.position.z - TOP.z) < 0.05 && !!bot.blockAt(new Vec3(-918, 50, 735)), "on the pillar's top", 30000);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.y - TOP.y) < 0.01, "standing on it", 10000);
}

/** The place as the fixture has it: laid once (the shell of barriers round it), patched before each rep; nothing alive in it. */
async function lay(): Promise<void> {
  const bot = arena.bot;
  if (!laid) {
    const t0 = Date.now();
    await laySite(nether, SITE);
    await nether(`fill ${K.x0 - 1} ${K.y0 - 1} ${K.z0 - 1} ${K.x1 + 1} ${K.y1 + 1} ${K.z1 + 1} minecraft:barrier outline`);
    laid = true;
    console.log(`${TAG}: laid the pillar's place in ${Math.round((Date.now() - t0) / 1000)} s`);
  }
  await nether(`kill @e[type=!minecraft:player,x=${TOP.x},y=${TOP.y},z=${TOP.z},distance=..64]`);
  await toTop();
  await sleep(1500);
  const set = await patchSite(nether, SITE, (p) => bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: patched ${set.join("+")} cells`);
  await nether(`kill @e[type=!minecraft:player,x=${TOP.x},y=${TOP.y},z=${TOP.z},distance=..64]`);
  await toTop();
}

interface Watched {
  alive: boolean;
  /** Seconds until the hoglin first stood within the defend's 3.5 of the bot and out of its own reach; null: never. */
  came: number | null;
  /** Seconds until the hoglin was dead; null: it lives. */
  killed: number | null;
  /** The bot's blows that hurt it (the server's hurt animation of it). */
  hits: number;
  /** The hoglin's blows on the bot (a loss of health with it within 5). */
  blows: number;
  defends: number;
  /** Defends that ended with the hoglin alive and no hit. */
  noHit: number;
  reactions: string[];
  programs: number;
  /** The longest a program had the body, ms. */
  longest: number;
  /** The longest a program that began after the hoglin stood there had the body, ms (one still running at the end counted). */
  after: number;
  lowest: number;
  /** Until the hoglin died (or the end): the farthest the bot came from its stand across, and its lowest y. */
  off: number;
  minY: number;
  /** The trace's lines of the rule (rim_fence: "the sword not held"). */
  said: number;
  hoglinAt: string;
  seconds: number;
}

/**
 * The reflexes on (`stood`: only once the hoglin stands at its ledge's end), the hoglin summoned, the program run again 3 s after
 * each time it ends: `ms` long, to a death, or 12 s past the kill.
 */
async function watch(ms: number, stood: boolean): Promise<Watched> {
  const bot = arena.bot;
  const t0 = Date.now();
  const s = (): number => r1((Date.now() - t0) / 1000);
  const w: Watched = { alive: true, came: null, killed: null, hits: 0, blows: 0, defends: 0, noHit: 0, reactions: [], programs: 0, longest: 0, after: 0, lowest: bot.health, off: 0, minY: bot.entity.position.y, said: 0, hoglinAt: "", seconds: 0 };
  const hoglin = (): { id: number; position: Vec3 } | null => {
    const e = Object.values(bot.entities)
      .filter((x) => x.name === "hoglin" && x.position && x.isValid !== false)
      .sort((a, b) => a.position.distanceTo(bot.entity.position) - b.position.distanceTo(bot.entity.position))[0];
    return e ? { id: e.id, position: e.position } : null;
  };
  let died = false;
  const onDeath = (): void => {
    died = true;
  };
  const onStart = (r: { name: string; why: string }): void => {
    if (r.name === "defend") w.defends++;
    if (w.reactions.length < 40) w.reactions.push(`${s()} ${r.name}: ${String(r.why).slice(0, 110)}`);
  };
  const onEnd = (r: { name: string; outcome: string }): void => {
    if (r.name === "defend" && /still lives after 0 hits|out of reach after 0 hits/.test(String(r.outcome))) w.noHit++;
    if (w.reactions.length < 40) w.reactions.push(`${s()}   -> ${String(r.outcome).slice(0, 170)}`);
  };
  let programAt = 0;
  const onProgramStart = (): void => {
    programAt = Date.now();
  };
  const onProgramEnd = (d: { status: string; ms: number }): void => {
    w.programs++;
    w.longest = Math.max(w.longest, d.ms);
    if (w.came !== null && programAt - t0 >= w.came * 1000) w.after = Math.max(w.after, d.ms);
    programAt = 0;
  };
  const onHurt = (e: { name?: string }): void => {
    if (e?.name === "hoglin") w.hits++;
  };
  const onRim = (what: string): void => {
    if (/the sword not held/.test(String(what))) w.said++;
  };
  let last = bot.health;
  const onHealth = (): void => {
    const g = hoglin();
    if (bot.health < last - 0.01 && bot.health > 0 && g && g.position.distanceTo(bot.entity.position) < 5) w.blows++;
    last = bot.health;
  };
  bot.once("death", onDeath);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("program_start" as never, onProgramStart as never);
  bot.on("program_end" as never, onProgramEnd as never);
  bot.on("entityHurt", onHurt as never);
  bot.on("rim_fence" as never, onRim as never);
  bot.on("health", onHealth);
  let ended = true;
  let nextAt = 0;
  let seen = false;
  let sweptAt = 0;
  try {
    if (!stood) arena.body.reflexes.start();
    await nether(`summon minecraft:hoglin ${HOGLIN_FROM.x} ${HOGLIN_FROM.y} ${HOGLIN_FROM.z} {PersistenceRequired:1b,IsImmuneToZombification:1b,Tags:["${TAG}"]}`);
    if (stood) {
      // The reflexes on only once it stands at its ledge's end (2 s there, out of its reach): the defend from the first tick.
      // It may take its time to see the bot from the cliff's foot (once 27 s, once more than 30).
      let since = 0;
      await eventually(() => {
        const g = hoglin();
        const there = !!g && g.position.distanceTo(bot.entity.position) <= 3.5 && !inHoglinReach(g.position, bot.entity.position);
        since = there ? since || Date.now() : 0;
        return since > 0 && Date.now() - since > 2000;
      }, "the hoglin standing at its ledge's end", 90000);
      arena.body.reflexes.start();
    }
    const start = (): void => {
      ended = false;
      const left = Math.max(2000, ms - (Date.now() - t0));
      void arena.body.runProgram(`await mc.wait(${Math.min(20000, left)}); return "waited";`, { timeoutMs: left + 5000 }).then(
        () => {
          ended = true;
        },
        () => {
          ended = true;
        }
      );
    };
    start();
    while (Date.now() - t0 < ms && !died) {
      const now = Date.now();
      const me = bot.entity.position;
      const g = hoglin();
      if (g) {
        seen = true;
        w.hoglinAt = `(${r1(g.position.x)}, ${r1(g.position.y)}, ${r1(g.position.z)}) ${r1(g.position.distanceTo(me))} off`;
        if (w.came === null && g.position.distanceTo(me) <= 3.5 && !inHoglinReach(g.position, me)) w.came = s();
      } else if (seen && w.killed === null) w.killed = s();
      if (w.killed === null) {
        w.off = Math.max(w.off, Math.hypot(me.x - TOP.x, me.z - TOP.z));
        w.minY = Math.min(w.minY, me.y);
      }
      if (bot.health > 0) w.lowest = Math.min(w.lowest, bot.health);
      if (w.killed !== null && s() - w.killed > 12) break;
      if (ended && nextAt === 0) nextAt = now + 3000;
      if (ended && nextAt > 0 && now >= nextAt) {
        nextAt = 0;
        start();
      }
      // The test world's own Nether mobs kept out of the drill (a ghast's fireball from outside is not the case).
      if (now - sweptAt > 3000) {
        sweptAt = now;
        await nether(`kill @e[type=!minecraft:player,type=!minecraft:hoglin,type=!minecraft:item,type=!minecraft:experience_orb,x=${TOP.x},y=${TOP.y},z=${TOP.z},distance=..96]`).catch(() => undefined);
      }
      await sleep(100);
    }
  } finally {
    bot.removeListener("death", onDeath);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    // A program still running at the end has had the body since it began.
    if (programAt > 0 && w.came !== null && programAt - t0 >= w.came * 1000) w.after = Math.max(w.after, Date.now() - programAt);
    bot.removeListener("program_start" as never, onProgramStart as never);
    bot.removeListener("program_end" as never, onProgramEnd as never);
    bot.removeListener("entityHurt", onHurt as never);
    bot.removeListener("rim_fence" as never, onRim as never);
    bot.removeListener("health", onHealth);
    arena.body.reflexes.stop();
    arena.body.interrupt("the drill's end");
    await arena.body.reflexes.settled().catch(() => undefined);
    for (const end = Date.now() + 5000; !ended && Date.now() < end; ) await sleep(100);
    bot.clearControlStates();
    await nether(`kill @e[type=minecraft:hoglin,tag=${TAG}]`).catch(() => undefined);
  }
  w.alive = !died && bot.health > 0;
  w.seconds = s();
  return w;
}

async function rep(label: "line" | "fix", n: number, stood = false): Promise<Watched> {
  hoglinGapKnobs.strike = label === "fix";
  const name = stood ? `${label}-stood` : label;
  await fresh();
  await lay();
  await kit();
  await fresh();
  await toTop();
  const w = await watch(WATCH_MS, stood);
  console.log(
    `MEASURE ${TAG} ${name} rep ${n}: ${w.alive ? "alive" : "DEAD"} came ${w.came ?? "never"} killed ${w.killed ?? "no"} hits ${w.hits} blows on the bot ${w.blows} defends ${w.defends} (no hit ${w.noHit}) programs ${w.programs} longest ${w.longest} ms, after it stood there ${w.after} ms; lowest health ${r1(w.lowest)} off the stand ${r1(w.off)} min y ${r1(w.minY)} said ${w.said} hoglin ${w.hoglinAt} in ${w.seconds} s`
  );
  for (const line of w.reactions) console.log(`  ${name} ${n}: ${line}`);
  return w;
}

/** The line's row: the hoglin lives unhurt, the bot unhurt on its top, no program with the body once the hoglin stood there. */
function lineHolds(w: Watched): void {
  assert.ok(w.alive, "alive");
  assert.notEqual(w.came, null, "the case came about: the hoglin stood within 3.5 of the bot, out of its reach");
  assert.equal(w.blows, 0, "the hoglin never struck");
  assert.equal(w.killed, null, "the line: the hoglin lives");
  assert.equal(w.hits, 0, "the line: no hit");
  assert.ok(w.after < 2000, `the line: no program had the body once it stood there (${w.after} ms)`);
  assert.ok(w.minY >= TOP.y - 0.01 && w.off < 0.8, `on the pillar's top (off ${r1(w.off)}, min y ${r1(w.minY)})`);
}

/** The fix's row: the hoglin killed from the top, the bot unhurt there, a program with the body after. */
function fixHolds(w: Watched): void {
  assert.ok(w.alive, "alive");
  assert.notEqual(w.came, null, "the case came about: the hoglin stood within 3.5 of the bot, out of its reach");
  assert.equal(w.blows, 0, "the hoglin never struck");
  assert.notEqual(w.killed, null, "the hoglin killed");
  assert.ok(w.said >= 1, "the trace says the rule");
  assert.ok(w.after >= 4000, `a program had the body after (${w.after} ms)`);
  assert.ok(w.minY >= TOP.y - 0.01 && w.off < 0.8, `on the pillar's top until the kill (off ${r1(w.off)}, min y ${r1(w.minY)})`);
}

describe("hog1: on the look-out pillar's top, a hoglin across three blocks of air", () => {
  for (let n = 1; n <= REPS; n++) {
    test(`line ${n}: the sword held for a blow that cannot come: the hoglin lives, no hit`, { skip: !want("line"), timeout: WATCH_MS + 240_000 }, async () => {
      lineHolds(await rep("line", n));
    });
    test(`fix ${n}: the hoglin is killed from the pillar's top, the program runs`, { skip: !want("fix"), timeout: WATCH_MS + 240_000 }, async () => {
      fixHolds(await rep("fix", n));
    });
    test(`line-stood ${n}: the hoglin standing there, the defend from the first tick: the hoglin lives, no hit`, { skip: !want("line-stood"), timeout: WATCH_MS + 330_000 }, async () => {
      const w = await rep("line", n, true);
      lineHolds(w);
      assert.ok(w.defends >= 2, `the line: defend again and again (${w.defends})`);
    });
    test(`fix-stood ${n}: the hoglin standing there, the defend kills it from the pillar's top`, { skip: !want("fix-stood"), timeout: WATCH_MS + 330_000 }, async () => {
      const w = await rep("fix", n, true);
      fixHolds(w);
      assert.ok(w.defends >= 1, "the defend's fight");
    });
  }
});
