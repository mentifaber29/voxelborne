// Round 14k2 on the server (docs/phases/14k2.md): the climb away from an armed wither skeleton (5f's climb_away, 5l's pillar,
// 14k's four up) begun nearer than about 6, line against fix (witherClimb.ts witherClimbKnobs.coming). bows1 (docs/phases/bows1.md
// section 4) armed survival.itest.ts's two wither climbs: bare-handed 0 of 20 dead, armed 7 of 20; the climb reached its top only
// begun with the wither skeleton about 6 off.
//
// The setting is survival.itest.ts's: the arena in the sky, midnight, an iron sword, an iron pickaxe, 8 cobblestone, no armour,
// no shield (W14K2_KIT=full: iron armour and a shield in the off hand besides, the fortress kit 12x's lone stand reads), health
// about 7, a live wither skeleton with its spawn's stone sword (bows1's armed()). The cases, where the climb's look falls:
//  - "test": as survival.itest.ts did it before 14k2: summoned 6 off, hurt to 7, the hit "by" it at once (inside the half second
//    after the hurt, so the server drops it: the bot never learns who hit it), the bot facing south (the wither skeleton east, out
//    of view), the reflexes right after: the wither skeleton is known only once its steps are heard as it walks in;
//  - "stand<d>" (stand60, stand45): summoned <d> off with its AI off, the bot looking at it, hit by it at full health (it
//    counts: known by its hit), set back on its spot after the hit's push (1.4 blocks), hurt to 7 (generic), the reflexes
//    started, its AI set going as they first answer: the answer begins with it standing <d> off (a live one summoned so walks in
//    about 1.5 s after its summon, before the hurt and the hit are over); it comes about a second later (its target and path);
//  - "walk<d>" (walk45, walk60, walk75): summoned 9.5 off, health 20 and the reflexes on while the bot watches it come; as it
//    passes <d> + 0.6 the bot is hurt to 7 (generic): the low-health look falls with it about <d> off and coming at the bot.
// One MEASURE line a rep: the arm, dead, the lowest health, the highest feet over the floor on the ground, on top (4 up), the first
// reaction and the wither skeleton's distance in its words, the climb's start (s, its distance then), the blows on the bot (time,
// the feet over the floor, by whom, its distance, the reaction then, health), the reactions' words. W14K2_LOG=1: a line every 100
// ms besides (the feet, health, its distance, the reaction, how the reflexes know it).
// Arms: "line" (witherClimbKnobs both off), "flee" (`coming` only: no climb from one coming within 6, the line's other answers),
// "fix" (both: the flight, then the climb at its end where it has gained 6).
// Env: W14K2_CASES (default stand60,stand45,walk45), W14K2_ARMS (default line,fix: run one after the other in each rep, the order
// turned every other rep), W14K2_REPS (default 1), W14K2_MS (a rep's time, default 20 s), W14K2_KIT (bare or full), W14K2_SAT (arena or
// little: no saturation left, a point of health back every 4 s as in a run after a fight).
// Run: MC_SERVER=10 npx tsx tools/coordinator/lockrun.ts 10 "14k2 drill" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/witherClimb14k2.itest.ts
import { after, before, beforeEach, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { howKnown } from "./mobKnown";
import { noteNightFlights } from "./nightBelow";
import { nearbyEntities } from "./observe";
import { reactingOf } from "./reacting";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { armed, summonArmed } from "./testing/spawnHand";
import { recentHits } from "./threats";
import { witherClimbKnobs } from "./witherClimb";

let arena: Arena;
const h = arenaHelpers(() => arena);
const CASES = (process.env.W14K2_CASES ?? "stand60,stand45,walk45").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.W14K2_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.W14K2_REPS ?? 1);
const REP_MS = Number(process.env.W14K2_MS ?? 20000);
const KIT = process.env.W14K2_KIT === "full" ? "full" : "bare";
/** W14K2_SAT=little: no saturation left (survival.itest.ts's littleSaturation: a point back every 4 s, a run's low health), else the arena's (2 a second). */
const SAT = process.env.W14K2_SAT === "little" ? "little" : "arena";
const LOG = process.env.W14K2_LOG === "1";
const r1 = (v: number): number => Math.round(v * 10) / 10;

before(async () => {
  arena = await openArena("Climb14k2Bot");
});

after(async () => {
  witherClimbKnobs.coming = true;
  witherClimbKnobs.afterFlight = true;
  arena?.body.reflexes.stop();
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
  // A wither skeleton of a rep the bot died in can stay in the client's list after the reset's kill (the death's respawn): gone.
  for (const e of Object.values(arena.bot.entities)) if (e.name === "wither_skeleton") delete arena.bot.entities[e.id];
  // The flights of the reps before do not count for 7q's night rule (nightBelow.ts go_below: three in 3 min at night): each rep alone.
  noteNightFlights(arena.bot, []);
});

/** Health down to about `to` through the server (survival.itest.ts's). */
async function hurtTo(to: number): Promise<void> {
  await arena.cmd(`damage {bot} ${Math.max(1, Math.round(arena.bot.health - to))} minecraft:generic`);
  await eventually(() => arena.bot.health <= to + 0.5, `health ${to}`);
}

function flatOff(e: Entity | undefined): number {
  if (!e?.position || !arena.bot.entity) return Infinity;
  const p = arena.bot.entity.position;
  return Math.hypot(e.position.x - p.x, e.position.z - p.z);
}

async function oneRep(kase: string, arm: string, rep: number): Promise<void> {
  witherClimbKnobs.coming = arm !== "line";
  witherClimbKnobs.afterFlight = arm === "fix";
  await h.give("iron_sword");
  await h.give("iron_pickaxe");
  await h.give("cobblestone", 8);
  if (KIT === "full") {
    await h.wearIron();
    await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
    await eventually(() => arena.bot.inventory.slots[45]?.name === "shield", "the shield in the off hand");
  }
  await h.run("time set midnight");
  if (SAT === "little") {
    await arena.cmd("effect give {bot} minecraft:hunger 3 255 true");
    await sleep(3200);
  }
  const walkAt = /^walk(\d+)$/.exec(kase) ? Number(/^walk(\d+)$/.exec(kase)?.[1]) / 10 : null;
  const standAt = /^stand(\d+)$/.exec(kase) ? Number(/^stand(\d+)$/.exec(kase)?.[1]) / 10 : null;
  const off = walkAt !== null ? 9.5 : standAt ?? 6;
  const spot = arena.at(0, 0, 0);
  // "stand<d>": summoned with its AI off (still its stone sword), set free as the reflexes start: the climb's look while it stands.
  const frozen = standAt !== null;
  // A whole number in a command is set to the block's middle (+0.5): 4.5 off was 5 (14k2); with its decimals it stays.
  await summonArmed(h.run, `summon minecraft:wither_skeleton ${(spot.x + 0.5 + off).toFixed(2)} ${spot.y} ${spot.z + 0.5} ${armed("wither_skeleton", frozen ? "{PersistenceRequired:1b,NoAI:1b}" : "{PersistenceRequired:1b}")}`);
  await eventually(() => nearbyEntities(arena.bot, { name: "wither_skeleton", maxDistance: 20 }).length === 1, "the wither skeleton");
  const wither = arena.bot.entities[nearbyEntities(arena.bot, { name: "wither_skeleton", maxDistance: 20 })[0].id];
  const look = (): Promise<void> => arena.bot.lookAt(wither.position.offset(0, 1.6, 0), true);
  const floor = arena.origin.y;
  const cursor = arena.body.events.cursor();
  let started = Date.now();
  const blows: string[] = [];
  const onHurt = (entity: Entity, source?: Entity): void => {
    if (entity !== arena.bot.entity || !source) return;
    blows.push(`${((Date.now() - started) / 1000).toFixed(2)}s y+${r1(arena.bot.entity.position.y - floor)} by ${source.name ?? "?"} ${r1(flatOff(wither))} off in ${reactingOf(arena.bot) ?? "none"} h${r1(arena.bot.health)}`);
  };
  if (walkAt === null) {
    if (kase === "test") {
      // As before 14k2: the hit "by" it at once, inside the half second after the hurt (dropped by the server).
      await hurtTo(7);
      await arena.cmd(`damage {bot} 1 minecraft:mob_attack by @e[type=minecraft:wither_skeleton,limit=1,sort=nearest]`);
    } else {
      // The hit by it first (it counts at full health), as the client got it, its source named.
      await look();
      await arena.cmd(`damage {bot} 1 minecraft:mob_attack by @e[type=minecraft:wither_skeleton,limit=1,sort=nearest]`);
      await eventually(() => recentHits(arena.bot, 3000).some((x) => x.name === "wither_skeleton"), "the hit by it");
      // Its push carried the bot about 1.4 away (to 7.4 from 6): once it lands, back on its spot, <d> off, looking at it.
      await sleep(800);
      await arena.cmd(`tp {bot} ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5}`);
      await eventually(() => arena.bot.entity.onGround && Math.abs(flatOff(wither) - off) < 0.2, "back on its spot", 5000).catch((error: unknown) => {
        const b = arena.bot.entity.position;
        console.log(`SPOT not back: bot ${r1(b.x - spot.x)}, ${r1(b.y - spot.y)}, ${r1(b.z - spot.z)} ground ${arena.bot.entity.onGround}; it ${r1(wither.position.x - spot.x)}, ${r1(wither.position.y - spot.y)}, ${r1(wither.position.z - spot.z)}; off ${r1(flatOff(wither))}`);
        throw error;
      });
      await look();
      // Then the hurt (no source, no push), the reflexes right after: the hit is still within mobKnown's 3 s.
      await hurtTo(7);
    }
    arena.bot.on("entityHurt", onHurt);
    started = Date.now();
    arena.body.reflexes.start();
    if (frozen) {
      // Its AI set going as the reflexes first answer (the fix's second look a tick after the line's first): both arms begin
      // their answer with it standing <d> off (it comes about a second later).
      const until = Date.now() + 3000;
      while (reactingOf(arena.bot) === null && Date.now() < until) await sleep(10);
      await h.run(`data merge entity @e[type=minecraft:wither_skeleton,x=${arena.origin.x},y=${arena.origin.y},z=${arena.origin.z},distance=..20,limit=1] {NoAI:0b}`);
    }
  } else {
    // Health 20 and the reflexes on while it comes (nothing answers a mob that far at full health); hurt as it passes walkAt + 0.6.
    arena.bot.on("entityHurt", onHurt);
    arena.body.reflexes.start();
    const deadline = Date.now() + 15000;
    while (flatOff(wither) > walkAt + 0.6 && Date.now() < deadline) {
      await look();
      await sleep(25);
    }
    started = Date.now();
    await arena.cmd(`damage {bot} ${Math.round(arena.bot.health - 7)} minecraft:generic`);
  }
  let lowest = arena.bot.health;
  let highest = 0;
  let climbStart: string | null = null;
  const lines: string[] = [];
  let lastLog = -1000;
  try {
    while (Date.now() - started < REP_MS && arena.bot.health > 0) {
      const t = Date.now() - started;
      lowest = Math.min(lowest, arena.bot.health);
      if (arena.bot.entity.onGround) highest = Math.max(highest, arena.bot.entity.position.y - floor);
      const now = reactingOf(arena.bot);
      if (now === "climb_away" && climbStart === null) climbStart = `${(t / 1000).toFixed(2)}s ${r1(flatOff(wither))} off`;
      if (LOG && t - lastLog >= 100) {
        lastLog = t;
        const p = arena.bot.entity.position;
        lines.push(`${(t / 1000).toFixed(2)} y+${(p.y - floor).toFixed(2)}${arena.bot.entity.onGround ? "g" : "a"} h${r1(arena.bot.health)} w${r1(flatOff(wither))}${wither.position ? ` wy+${r1(wither.position.y - floor)}` : ""} ${now ?? "-"} k=${howKnown(arena.bot, wither) ?? "-"}`);
      }
      await sleep(20);
    }
    lowest = Math.min(lowest, arena.bot.health);
  } finally {
    arena.bot.removeListener("entityHurt", onHurt);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
  const events = arena.body.events.since(cursor);
  const dead = !(arena.bot.health > 0) || events.some((e) => e.type === "death");
  const reactions = events.flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
  const first = reactions[0] ?? "none";
  const firstOff = /wither_skeleton ([\d.]+) blocks away/.exec(first)?.[1] ?? "-";
  const witherBlows = blows.filter((b) => b.includes("by wither_skeleton")).length;
  if (LOG) console.log(`TIMELINE ${kase} ${arm} ${rep}\n${lines.join("\n")}`);
  console.log(
    `MEASURE 14k2 kit=${KIT} sat=${SAT} case=${kase} arm=${arm} rep=${rep} dead=${dead ? 1 : 0} lowest=${r1(lowest)} highest=${r1(highest)} top=${highest >= 3.9 ? 1 : 0} first=${first.split(":")[0]}@${firstOff} climb=${climbStart ?? "none"} witherBlows=${witherBlows} blows=[${blows.join("; ")}] reactions=[${reactions.join(" | ")}]`
  );
  if (dead) await sleep(1500);
}

for (let rep = 1; rep <= REPS; rep++) {
  for (const kase of CASES) {
    const arms = rep % 2 === 0 ? [...ARMS].reverse() : ARMS;
    for (const arm of arms) {
      test(`14k2 wither climb: ${kase} ${arm} rep ${rep}`, { timeout: REP_MS + 90000 }, async () => {
        await oneRep(kase, arm, rep);
      });
    }
  }
}
