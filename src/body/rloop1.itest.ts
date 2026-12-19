// Server test of round rloop1 (docs/phases/rloop1.md, reactionLock.ts): the net under a reaction that begins again and again
// with nothing changed, at the two loops it was made for and at a repeat that is wanted.
//   - "fight": in the arena with full iron, a shield and a sword, two zombies at a time, each replaced when it dies, for 150 s
//     with the net on: the defends follow each other back to back in one place and land their hits. No finding.
//   - "long-fight": one zombie of 1024 health (some 170 blows of an iron sword) that neither moves nor strikes (NoAI), three blocks off, for 150 s with the net
//     on: the same reaction at the same mob in the same place, the bot's health and inventory the same, and the only change the
//     blows it deals. No finding (the count of the blows dealt, vanilla.ts's hit).
//   - "head": tobycm5's run 10 as head2.itest.ts lays it (the bank's overhang, the boat's landing under it), head2's two rules
//     off (digWatchKnobs.stillStart, headTopKnobs.boatTopNext: the code a555372c), free_head again and again at 8 s each;
//   - "hog": tobycm5's run 55 as hog1.itest.ts lays it (the look-out pillar, the hoglin across three blocks of air), hog1's rule
//     off (hoglinGapKnobs.strike), defend again and again at 20 s each.
//   Each of the two with the net only watching (RLOOP1=watch: the line; the finding is in the trace and the loop goes on to the
//   drill's end) and on (the reaction waits from its end on, the body says "loop_hold" once, the next programs are not cut).
//   "hog-on" then hurts the bot by command at 170 s (one point): the hold is over at that tick and defend begins again.
// A program again 3 s after each time it ends (the model's next turn), the reflexes on.
// RLOOP1_CASES (a comma list of fight, long-fight, head-watch, head-on, hog-watch, hog-on; all by default).
// Each case's line "MEASURE rloop1 <case>: ..." is the A/B's row.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { stateOf } from "./boatDrop";
import { digWatchKnobs } from "./digWatch";
import { hoglinGapKnobs } from "./hoglinGap";
import { inventoryCount } from "./items";
import { OPEN, VANILLA, setPerception } from "./perception";
import { LOCK_RULES, lockKnobs, type LockMode } from "./reactionLock";
import { inHoglinReach } from "./rimFence";
import { headTopKnobs } from "./suffocation";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.RLOOP1_CASES ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const TAG = "rloop1";
const r1 = (n: number): number => Math.round(n * 10) / 10;

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const modeWas = lockKnobs.mode;
const strikeWas = hoglinGapKnobs.strike;
const stillWas = digWatchKnobs.stillStart;
const topWas = headTopKnobs.boatTopNext;

// The bank of head2.itest.ts.
const BANK = readSite("head2-tobycm5-10-bank");
const BANK_START = { x: -298.9, y: 63, z: 16.9 };
const GRASS = new Vec3(-325, 64, 22);
const WALK = `return await mc.goTo({x:-326,y:77,z:33},{range:3,timeoutMs:90000});`;
const BANK_KIT: Array<[string, number]> = [
  ["cobblestone", 191], ["cooked_porkchop", 9], ["gravel", 7], ["cooked_beef", 6], ["cooked_rabbit", 6], ["stick", 5], ["iron_ingot", 4], ["raw_copper", 3],
  ["shield", 2], ["spruce_door", 3], ["spruce_log", 3], ["spruce_planks", 3], ["beef", 2], ["bone", 2], ["flint", 2], ["rabbit", 2], ["arrow", 1],
  ["cooked_mutton", 1], ["crafting_table", 1], ["feather", 1], ["furnace", 1], ["iron_pickaxe", 1], ["rabbit_hide", 1], ["stone_axe", 1], ["stone_sword", 1],
  ["white_wool", 1], ["spruce_boat", 1]
];
let bankLaid = false;

// The pillar of hog1.itest.ts.
const PILLAR = readSite("hog1-tobycm5-55-pillar");
const K = PILLAR.kept;
const TOP = { x: -917.7, y: 51, z: 735.6 };
const HOGLIN_FROM = { x: -924.1, y: 50, z: 739.1 };
const PILLAR_KIT: Array<[string, number]> = [
  ["netherrack", 602], ["gold_nugget", 25], ["coal", 24], ["cooked_beef", 19], ["cooked_porkchop", 12], ["blaze_rod", 9], ["basalt", 5], ["cobblestone", 5],
  ["feather", 5], ["oak_door", 3], ["flint", 2], ["iron_ingot", 2], ["oak_boat", 2], ["oak_log", 2], ["oak_planks", 2], ["stick", 2], ["cobbled_deepslate", 1],
  ["crafting_table", 1], ["crimson_roots", 1], ["golden_helmet", 1], ["iron_helmet", 1], ["iron_sword", 1], ["leather", 1], ["stone_pickaxe", 1], ["water_bucket", 1]
];
let pillarLaid = false;

before(async () => {
  arena = await openArena("Rloop1Bot");
  await cmd("difficulty easy");
  await cmd("tick unfreeze");
});

after(async () => {
  lockKnobs.mode = modeWas;
  hoglinGapKnobs.strike = strikeWas;
  digWatchKnobs.stillStart = stillWas;
  headTopKnobs.boatTopNext = topWas;
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena?.bot && !arena.bot.physicsEnabled) arena.bot.physicsEnabled = true;
  if (arena) setPerception(arena.bot, OPEN);
  await cmd("time set day").catch(() => undefined);
  await nether(`kill @e[type=!minecraft:player,x=${TOP.x},y=${TOP.y},z=${TOP.z},distance=..64]`).catch(() => undefined);
  if (pillarLaid) await unloadSite(nether, PILLAR).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  if (bankLaid) await unloadSite(ow, BANK).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function fresh(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  stateOf(bot).onBoat = false;
  bot.physicsEnabled = true;
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  await sleep(500);
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 20 true");
}

async function give(worn: Array<[string, string]>, kit: Array<[string, number]>, hand: string): Promise<void> {
  const bot = arena.bot;
  await cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [slot, item] of worn) await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  for (const [item, n] of kit) await cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => kit.every(([item, n]) => inventoryCount(bot, item) >= n), "the kit", 8000);
  const held = bot.inventory.items().find((i) => i.name === hand);
  if (held) await bot.equip(held, "hand").catch(() => undefined);
}

interface Seen {
  alive: boolean;
  /** Each start of a reaction: seconds into the drill and its name; and each end. */
  starts: Array<{ s: number; name: string }>;
  ends: Array<{ s: number; name: string }>;
  /** The trace's findings ("reaction_lock"). */
  findings: Array<{ s: number; mode: string; name: string; starts: number; seconds: number; held: boolean; endsBefore: number }>;
  /** The ends of holds ("reaction_lock_end"). */
  lifts: Array<{ s: number; name: string; why: string }>;
  /** The body's "loop_hold" events of the watch (their words begin with the reaction's name and "began"). */
  said: string[];
  /** Each program: when it began, how long it had the body, how it ended ("running" at the drill's end). */
  programs: Array<{ s: number; ms: number; status: string }>;
  blows: number;
  kills: number;
  lowest: number;
  lines: string[];
  /** Each program's own end as the model would read it: its status and its error. */
  results: string[];
  seconds: number;
}

/**
 * The reflexes on and `program` run, again 3 s after each time it ends, `ms` long or to a death. `each` is called ten times a
 * second (a drill's own upkeep); `startWhen`: the reflexes on only once it holds.
 */
async function drill(program: string, ms: number, opts: { each?: (s: number) => Promise<void> | void; startWhen?: () => Promise<void>; programMs?: number } = {}): Promise<Seen> {
  const bot = arena.bot;
  const seen: Seen = { alive: true, starts: [], ends: [], findings: [], lifts: [], said: [], programs: [], blows: 0, kills: 0, lowest: bot.health, lines: [], results: [], seconds: 0 };
  let t0 = Date.now();
  const s = (): number => r1((Date.now() - t0) / 1000);
  let died = false;
  const onDeath = (): void => {
    died = true;
  };
  const onStart = (r: { name: string; why: string }): void => {
    seen.starts.push({ s: s(), name: r.name });
    if (seen.lines.length < 60) seen.lines.push(`${s()} ${r.name}: ${String(r.why).slice(0, 110)}`);
  };
  const onEnd = (r: { name: string; outcome: string }): void => {
    seen.ends.push({ s: s(), name: r.name });
    if (seen.lines.length < 60) seen.lines.push(`${s()}   -> ${String(r.outcome).slice(0, 150)}`);
  };
  const onLock = (r: { mode: string; name: string; starts: number; seconds: number; held: boolean }): void => {
    seen.findings.push({ s: s(), mode: r.mode, name: r.name, starts: r.starts, seconds: r.seconds, held: r.held, endsBefore: seen.ends.length });
    seen.lines.push(`${s()} REACTION_LOCK ${JSON.stringify(r).slice(0, 300)}`);
  };
  const onLift = (r: { name: string; why: string }): void => {
    seen.lifts.push({ s: s(), name: r.name, why: r.why });
    seen.lines.push(`${s()} REACTION_LOCK_END ${r.name}: ${r.why}`);
  };
  let programAt = 0;
  const onProgramStart = (): void => {
    programAt = Date.now();
  };
  const onProgramEnd = (d: { status: string; ms: number }): void => {
    seen.programs.push({ s: r1((programAt - t0) / 1000), ms: d.ms, status: d.status });
    programAt = 0;
  };
  let last = bot.health;
  const onHealth = (): void => {
    if (bot.health < last - 0.01 && bot.health > 0) seen.blows++;
    last = bot.health;
  };
  const onDead = (e: { name?: string }): void => {
    if (e?.name === "zombie" || e?.name === "hoglin") seen.kills++;
  };
  bot.once("death", onDeath);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("reaction_lock" as never, onLock as never);
  bot.on("reaction_lock_end" as never, onLift as never);
  bot.on("program_start" as never, onProgramStart as never);
  bot.on("program_end" as never, onProgramEnd as never);
  bot.on("health", onHealth);
  bot.on("entityDead", onDead as never);
  const cursor = arena.body.events.cursor();
  let ended = true;
  let nextAt = 0;
  try {
    if (opts.startWhen) await opts.startWhen();
    t0 = Date.now();
    arena.body.reflexes.start();
    const start = (): void => {
      ended = false;
      const left = Math.max(2000, ms - (Date.now() - t0));
      void arena.body.runProgram(program, { timeoutMs: opts.programMs ?? left + 5000 }).then(
        (r) => {
          seen.results.push(`${s()} ${r.status}${r.error ? `: ${JSON.stringify(r.error).slice(0, 260)}` : ""}`);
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
      if (bot.health > 0) seen.lowest = Math.min(seen.lowest, bot.health);
      if (ended && nextAt === 0) nextAt = now + 3000;
      if (ended && nextAt > 0 && now >= nextAt) {
        nextAt = 0;
        start();
      }
      await opts.each?.(s());
      await sleep(100);
    }
  } finally {
    bot.removeListener("death", onDeath);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("reaction_lock" as never, onLock as never);
    bot.removeListener("reaction_lock_end" as never, onLift as never);
    // A program still running at the end has had the body since it began.
    if (programAt > 0) seen.programs.push({ s: r1((programAt - t0) / 1000), ms: Date.now() - programAt, status: "running" });
    bot.removeListener("program_start" as never, onProgramStart as never);
    bot.removeListener("program_end" as never, onProgramEnd as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("entityDead", onDead as never);
    arena.body.reflexes.stop();
    arena.body.interrupt("the drill's end");
    await arena.body.reflexes.settled().catch(() => undefined);
    for (const end = Date.now() + 8000; !ended && Date.now() < end; ) await sleep(100);
    bot.clearControlStates();
  }
  seen.said = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" && e.name === "loop_hold" && / began \d+ times in /.test(e.detail) ? [e.detail] : []));
  seen.alive = !died && bot.health > 0;
  seen.seconds = s();
  return seen;
}

/** The programs that began at or after `from` seconds: the longest one had the body, and how many a reflex cut. */
function programsFrom(seen: Seen, from: number): { longest: number; cut: number; count: number; each: string } {
  const later = seen.programs.filter((p) => p.s >= from);
  return { longest: Math.max(0, ...later.map((p) => p.ms)), cut: later.filter((p) => p.status === "interrupted").length, count: later.length, each: later.map((p) => `${p.status} ${p.ms} ms`).join(", ") };
}

/**
 * When the first finding's hold began to act: the end of the run in which it was made (that run is not cut, and it cut the
 * program before it as every run did). Null without a finding.
 */
function holdFrom(seen: Seen): number | null {
  const f = seen.findings[0];
  if (!f) return null;
  return seen.ends.slice(f.endsBefore).find((e) => e.name === f.name)?.s ?? seen.seconds;
}

function say(name: string, seen: Seen, of: string): void {
  const f = seen.findings[0];
  const from = holdFrom(seen);
  const after = from !== null ? programsFrom(seen, from) : null;
  const begun = seen.starts.filter((x) => x.name === of);
  console.log(
    `MEASURE ${TAG} ${name}: ${seen.alive ? "alive" : "DEAD"} ${of} begun ${begun.length} (after the finding ${f ? begun.filter((x) => x.s > f.s).length : "-"}) findings ${seen.findings.length}${f ? ` first at ${f.s} s (${f.starts} starts in ${f.seconds} s, held ${f.held})` : ""} lifts ${seen.lifts.length} said ${seen.said.length} programs ${seen.programs.length}, longest ${Math.max(0, ...seen.programs.map((p) => p.ms))} ms${after ? `, from that run's end (${from} s) on ${after.count} (cut ${after.cut}), longest ${after.longest} ms [${after.each}]` : ""}; hurts ${seen.blows} kills ${seen.kills} lowest health ${r1(seen.lowest)} in ${seen.seconds} s`
  );
  for (const line of seen.lines) console.log(`  ${name}: ${line}`);
  for (const line of seen.said) console.log(`  ${name} said: ${line}`);
  if (from !== null) for (const line of seen.results.filter((x) => Number(x.split(" ")[0]) >= from)) console.log(`  ${name} program: ${line}`);
}

// ---- the fight: a wanted repeat ----

async function fight(): Promise<Seen> {
  const bot = arena.bot;
  await fresh();
  await arena.reset();
  setPerception(bot, OPEN);
  await cmd("time set 18000");
  await give([["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]], [["iron_sword", 1], ["cooked_beef", 16]], "iron_sword");
  const zombies = (): number => Object.values(bot.entities).filter((e) => e.name === "zombie" && e.isValid !== false && e.position.distanceTo(bot.entity.position) < 40).length;
  let summoned = 0;
  let askedAt = 0;
  const seen = await drill(`await mc.wait(20000); return "waited";`, 150_000, {
    each: async () => {
      // Two at a time, the next from a corner when one is dead (a second for the server to show it).
      if (zombies() >= 2 || Date.now() - askedAt < 1500) return;
      askedAt = Date.now();
      const corner = [[9, 9], [-9, 9], [9, -9], [-9, -9]][summoned % 4];
      const p = arena.at(corner[0], 0, corner[1]);
      summoned++;
      await ow(`summon minecraft:zombie ${p.x + 0.5} ${p.y} ${p.z + 0.5} {PersistenceRequired:1b,Tags:["${TAG}"]}`);
    }
  });
  await ow(`kill @e[type=minecraft:zombie,tag=${TAG}]`).catch(() => undefined);
  await cmd("time set day");
  console.log(`${TAG} fight: ${summoned} zombies summoned`);
  return seen;
}

async function longFight(): Promise<Seen & { hits: number }> {
  const bot = arena.bot;
  await fresh();
  await arena.reset();
  setPerception(bot, OPEN);
  await give([["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]], [["iron_sword", 1], ["cooked_beef", 16]], "iron_sword");
  const p = arena.at(3, 0, 0);
  await ow(`summon minecraft:zombie ${p.x + 0.5} ${p.y} ${p.z + 0.5} {NoAI:1b,PersistenceRequired:1b,attributes:[{id:"minecraft:max_health",base:1024.0d}],Health:1024.0f,Tags:["${TAG}"]}`);
  await eventually(() => Object.values(bot.entities).some((e) => e.name === "zombie"), "the zombie", 8000);
  let hits = 0;
  const onHurt = (e: { name?: string }): void => {
    if (e?.name === "zombie") hits++;
  };
  bot.on("entityHurt", onHurt as never);
  try {
    const seen = await drill(`await mc.wait(20000); return "waited";`, 150_000);
    return { ...seen, hits };
  } finally {
    bot.removeListener("entityHurt", onHurt as never);
    await ow(`kill @e[type=minecraft:zombie,tag=${TAG}]`).catch(() => undefined);
  }
}

// ---- the head in the bank's overhang (head2.itest.ts) ----

async function layBank(): Promise<void> {
  const bot = arena.bot;
  setPerception(bot, VANILLA);
  await cmd("effect give {bot} minecraft:slow_falling 60 0 true");
  await ow(`tp {bot} ${GRASS.x + 0.5} ${BANK.kept.y1 + 30} ${GRASS.z + 0.5}`);
  await eventually(() => Math.hypot(bot.entity.position.x - GRASS.x, bot.entity.position.z - GRASS.z) < 2 && !!bot.blockAt(new Vec3(BANK_START.x, 62, BANK_START.z)), "the bot over the bank, its chunks in", 30000);
  await sleep(1500);
  await laySite(ow, BANK);
  bankLaid = true;
  for (const type of ["item", "spruce_boat", "oak_boat", "zombie", "skeleton", "creeper", "spider", "drowned", "squid", "glow_squid", "salmon", "cod", "enderman", "witch", "slime"]) {
    await ow(`kill @e[type=${type},x=${GRASS.x},y=63,z=${GRASS.z},distance=..64]`).catch(() => undefined);
  }
  await cmd("time set 1000");
  await ow(`tp {bot} ${BANK_START.x} ${BANK_START.y} ${BANK_START.z} 100 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(BANK_START.x, BANK_START.y, BANK_START.z)) < 1 && bot.blockAt(GRASS)?.name === "grass_block", "the bot at the water's edge, the bank laid", 15000);
  await cmd("effect clear {bot} minecraft:slow_falling");
}

async function head(mode: LockMode, ms: number): Promise<Seen> {
  await fresh();
  await layBank();
  await give([["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]], BANK_KIT, "stone_sword");
  await sleep(1000);
  digWatchKnobs.stillStart = false;
  headTopKnobs.boatTopNext = false;
  lockKnobs.mode = mode;
  try {
    return await drill(WALK, ms, { programMs: 95_000 });
  } finally {
    digWatchKnobs.stillStart = stillWas;
    headTopKnobs.boatTopNext = topWas;
    lockKnobs.mode = modeWas;
  }
}

// ---- the hoglin across the gap (hog1.itest.ts) ----

async function toTop(): Promise<void> {
  const bot = arena.bot;
  await nether(`tp {bot} ${TOP.x} ${TOP.y} ${TOP.z} 90 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.hypot(bot.entity.position.x - TOP.x, bot.entity.position.z - TOP.z) < 0.05 && !!bot.blockAt(new Vec3(-918, 50, 735)), "on the pillar's top", 30000);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.y - TOP.y) < 0.01, "standing on it", 10000);
}

async function layPillar(): Promise<void> {
  const bot = arena.bot;
  setPerception(bot, VANILLA);
  if (!pillarLaid) {
    await laySite(nether, PILLAR);
    await nether(`fill ${K.x0 - 1} ${K.y0 - 1} ${K.z0 - 1} ${K.x1 + 1} ${K.y1 + 1} ${K.z1 + 1} minecraft:barrier outline`);
    pillarLaid = true;
  }
  await nether(`kill @e[type=!minecraft:player,x=${TOP.x},y=${TOP.y},z=${TOP.z},distance=..64]`);
  await toTop();
  await sleep(1500);
  await patchSite(nether, PILLAR, (p) => bot.blockAt(p), 3, 1500);
  await nether(`kill @e[type=!minecraft:player,x=${TOP.x},y=${TOP.y},z=${TOP.z},distance=..64]`);
  await toTop();
}

async function hog(mode: LockMode, ms: number, hurtAt: number | null = null): Promise<Seen & { off: number; minY: number; hoglinMoved: number; hurtAt: number | null }> {
  const bot = arena.bot;
  await fresh();
  await layPillar();
  await give([["armor.head", "golden_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]], PILLAR_KIT, "stone_pickaxe");
  await eventually(() => bot.inventory.slots[45]?.name === "shield", "the shield", 8000);
  await fresh();
  await toTop();
  hoglinGapKnobs.strike = false;
  lockKnobs.mode = mode;
  const hoglin = (): Vec3 | null =>
    Object.values(bot.entities)
      .filter((x) => x.name === "hoglin" && x.position && x.isValid !== false)
      .sort((a, b) => a.position.distanceTo(bot.entity.position) - b.position.distanceTo(bot.entity.position))[0]?.position ?? null;
  let off = 0;
  let minY = TOP.y;
  let stoodAt: Vec3 | null = null;
  let hoglinMoved = 0;
  let sweptAt = 0;
  let hurtDone: number | null = null;
  try {
    const seen = await drill(`await mc.wait(20000); return "waited";`, ms, {
      startWhen: async () => {
        await nether(`summon minecraft:hoglin ${HOGLIN_FROM.x} ${HOGLIN_FROM.y} ${HOGLIN_FROM.z} {PersistenceRequired:1b,IsImmuneToZombification:1b,Tags:["${TAG}"]}`);
        // The reflexes on only once it stands at its ledge's end (2 s there, out of its reach), as hog1's "stood".
        let since = 0;
        await eventually(() => {
          const g = hoglin();
          const there = !!g && g.distanceTo(bot.entity.position) <= 3.5 && !inHoglinReach(g, bot.entity.position);
          since = there ? since || Date.now() : 0;
          return since > 0 && Date.now() - since > 2000;
        }, "the hoglin standing at its ledge's end", 120000);
        stoodAt = hoglin()?.clone() ?? null;
      },
      each: async (sec) => {
        // The danger acts: one point of hurt by command, whatever holds. The command in the bot's own dimension: from the
        // console's (the overworld) the health goes down and the server sends no damage_event to the bot (seen: the count stayed).
        if (hurtAt !== null && hurtDone === null && sec >= hurtAt) {
          hurtDone = sec;
          await nether("damage {bot} 1 minecraft:generic");
        }
        const me = bot.entity.position;
        off = Math.max(off, Math.hypot(me.x - TOP.x, me.z - TOP.z));
        minY = Math.min(minY, me.y);
        const g = hoglin();
        if (g && stoodAt) hoglinMoved = Math.max(hoglinMoved, Math.max(Math.abs(g.x - stoodAt.x), Math.abs(g.y - stoodAt.y), Math.abs(g.z - stoodAt.z)));
        // The test world's own Nether mobs kept out of the drill.
        if (Date.now() - sweptAt > 3000) {
          sweptAt = Date.now();
          await nether(`kill @e[type=!minecraft:player,type=!minecraft:hoglin,type=!minecraft:item,type=!minecraft:experience_orb,x=${TOP.x},y=${TOP.y},z=${TOP.z},distance=..96]`).catch(() => undefined);
        }
      }
    });
    return { ...seen, off, minY, hoglinMoved, hurtAt: hurtDone };
  } finally {
    hoglinGapKnobs.strike = strikeWas;
    lockKnobs.mode = modeWas;
    await nether(`kill @e[type=minecraft:hoglin,tag=${TAG}]`).catch(() => undefined);
  }
}

describe("rloop1: a reaction that begins again and again with nothing changed", () => {
  test("fight: two zombies at a time for 150 s, the net on: the defends land their hits, nothing is found", { skip: !want("fight"), timeout: 400_000 }, async () => {
    lockKnobs.mode = "on";
    let seen: Seen;
    try {
      seen = await fight();
    } finally {
      lockKnobs.mode = modeWas;
    }
    say("fight", seen, "defend");
    assert.ok(seen.alive, "alive");
    assert.ok(seen.starts.length >= 5, `the reactions followed each other (${seen.starts.length})`);
    assert.ok(seen.kills >= 3, `the fight landed its hits (${seen.kills} kills)`);
    assert.equal(seen.findings.length, 0, "no finding");
    assert.equal(seen.said.length, 0, "nothing said");
  });

  test("long-fight: one zombie of 1024 health that stands, struck for 150 s, the net on: only the blows dealt change, nothing is found", { skip: !want("long-fight"), timeout: 400_000 }, async () => {
    lockKnobs.mode = "on";
    let seen: Seen & { hits: number };
    try {
      seen = await longFight();
    } finally {
      lockKnobs.mode = modeWas;
    }
    say("long-fight", seen, "defend");
    console.log(`${TAG} long-fight: ${seen.hits} hits on the zombie`);
    const defends = seen.starts.filter((x) => x.name === "defend");
    assert.ok(seen.alive, "alive");
    assert.equal(seen.blows, 0, "the zombie never struck");
    assert.ok(defends.length >= 5 && defends[defends.length - 1].s - defends[0].s >= LOCK_RULES.spanMs / 1000, `the defends followed each other for longer than the rule's time (${defends.length})`);
    assert.ok(seen.hits >= 20, `the fight landed its hits (${seen.hits})`);
    assert.equal(seen.findings.length, 0, "no finding");
    assert.equal(seen.said.length, 0, "nothing said");
  });

  test("head-watch: on the boat's top with head2 off and the net only watching: free_head to the end, found in the trace", { skip: !want("head-watch"), timeout: 600_000 }, async () => {
    const seen = await head("watch", 170_000);
    say("head-watch", seen, "free_head");
    const heads = seen.starts.filter((x) => x.name === "free_head");
    assert.ok(seen.alive, "alive");
    assert.ok(seen.findings.length >= 1, "the watch found it");
    assert.deepEqual({ name: seen.findings[0].name, mode: seen.findings[0].mode, held: seen.findings[0].held }, { name: "free_head", mode: "watch", held: false });
    assert.ok(seen.findings[0].seconds >= LOCK_RULES.spanMs / 1000, "after the rule's time");
    assert.ok(heads.filter((x) => x.s > seen.findings[0].s).length >= 3, "the line: free_head goes on after the finding");
    assert.equal(seen.said.length, 0, "nothing said to the model");
    assert.equal(arena.bot.physicsEnabled, false, "the line: held on the boat's top at the end");
  });

  test("head-on: the same with the net on: free_head waits after the finding, said once, the programs are not cut", { skip: !want("head-on"), timeout: 600_000 }, async () => {
    const seen = await head("on", 200_000);
    say("head-on", seen, "free_head");
    const heads = seen.starts.filter((x) => x.name === "free_head");
    assert.ok(seen.alive, "alive");
    assert.equal(seen.findings.length, 1, "found once");
    assert.deepEqual({ name: seen.findings[0].name, mode: seen.findings[0].mode, held: seen.findings[0].held }, { name: "free_head", mode: "on", held: true });
    assert.equal(heads.filter((x) => x.s > seen.findings[0].s).length, 0, "free_head does not begin again");
    assert.equal(seen.said.length, 1, "said once");
    assert.match(seen.said[0], /^free_head began \d+ times in \d+ s at \(-324, 63, 22\)/);
    const later = programsFrom(seen, holdFrom(seen) ?? 0);
    const p = arena.bot.entity.position;
    console.log(`${TAG} head-on: at the end at (${r1(p.x)}, ${r1(p.y)}, ${r1(p.z)}), physics ${arena.bot.physicsEnabled ? "on" : "off"}`);
    assert.ok(later.count >= 1, "a program began after the finding's run");
    assert.equal(later.cut, 0, "no program cut by a reflex after the finding's run");
    assert.ok(later.longest >= 10_000, `a program had the body (${later.longest} ms)`);
  });

  test("hog-watch: the hoglin across the gap with hog1 off and the net only watching: defend to the end, found in the trace", { skip: !want("hog-watch"), timeout: 700_000 }, async () => {
    const seen = await hog("watch", 160_000);
    say("hog-watch", seen, "defend");
    console.log(`${TAG} hog-watch: off the stand ${r1(seen.off)} min y ${r1(seen.minY)} hoglin moved ${r1(seen.hoglinMoved)}`);
    const defends = seen.starts.filter((x) => x.name === "defend");
    assert.ok(seen.alive, "alive");
    assert.equal(seen.blows, 0, "the hoglin never struck");
    assert.equal(seen.kills, 0, "the line: the hoglin lives");
    assert.ok(seen.findings.length >= 1, "the watch found it");
    assert.deepEqual({ name: seen.findings[0].name, mode: seen.findings[0].mode, held: seen.findings[0].held }, { name: "defend", mode: "watch", held: false });
    assert.ok(defends.filter((x) => x.s > seen.findings[0].s).length >= 1, "the line: defend goes on after the finding");
    assert.ok(Math.max(0, ...seen.programs.map((p) => p.ms)) < 2000, "the line: no program had the body");
    assert.equal(seen.said.length, 0, "nothing said to the model");
  });

  test("hog-on: the same with the net on: defend waits after the finding, said once, a program has the body; a hurt ends the hold at once", { skip: !want("hog-on"), timeout: 700_000 }, async () => {
    const seen = await hog("on", 200_000, 170);
    say("hog-on", seen, "defend");
    console.log(`${TAG} hog-on: off the stand ${r1(seen.off)} min y ${r1(seen.minY)} hoglin moved ${r1(seen.hoglinMoved)}`);
    assert.ok(seen.alive, "alive");
    assert.equal(seen.blows, 1, "the hoglin never struck: the one hurt is the command's");
    assert.ok(seen.findings.length >= 1, "found");
    assert.deepEqual({ name: seen.findings[0].name, mode: seen.findings[0].mode, held: seen.findings[0].held }, { name: "defend", mode: "on", held: true });
    assert.ok(seen.said.length >= 1, "said");
    assert.match(seen.said[0], /^defend began \d+ times in \d+ s at \(-918, 51, 736\)/);
    const later = programsFrom(seen, holdFrom(seen) ?? 0);
    assert.ok(later.longest >= 15_000, `a program had the body after the finding (${later.longest} ms)`);
    assert.ok(seen.minY >= TOP.y - 0.01 && seen.off < 0.8, `on the pillar's top (off ${r1(seen.off)}, min y ${r1(seen.minY)})`);
    // The hurt: no defend between the finding's run and it, the hold over at that tick, defend again within a second and a half.
    const hurt = seen.hurtAt ?? 0;
    const defends = seen.starts.filter((x) => x.name === "defend");
    assert.equal(defends.filter((x) => x.s > seen.findings[0].s && x.s < hurt).length, 0, "defend waits until the hurt");
    // The defend begins at once, under the hit's own reason ("attacked by hoglin": another key, never held) or the held one;
    // the held one's hold is over the next time it is asked.
    assert.ok(defends.some((x) => x.s >= hurt && x.s - hurt < 1.5), "defend begins again at once");
    assert.equal(seen.lifts.length, 1, "the hold ended once");
    assert.deepEqual({ name: seen.lifts[0].name, why: seen.lifts[0].why }, { name: "defend", why: "the bot was hurt" });
    assert.ok(seen.lifts[0].s >= hurt && seen.lifts[0].s - hurt < 25, `by the next time it is asked (${r1(seen.lifts[0].s - hurt)} s after the hurt)`);
  });
});
