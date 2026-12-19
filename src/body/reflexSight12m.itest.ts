// Round 12m's drill (docs/phases/12m.md): the reflexes and a mob near the bot, seen, behind a wall, behind the bot, lit. The
// owner (2026-11-27): a mob near but behind a wall triggers no reflex, in either profile; one in sight does as before. The
// file imports nothing of round 12m, so the same file measures the line (a tree of the line with this file copied in) and
// the round. REFLEX12M_ASSERT=1 adds the round's assertions. One MEASURE line a case, profile and rep.
//
// Cases (the bot at the arena's centre facing east, the mob 4 east unless said; the mobs NoAI, so they stay where they are
// put; the zombies with fire resistance in the day):
// - creeper-wall: a stone wall one thick and 3 high 2 east (5 wide); the creeper behind it. The bot "works" there: a program
//   that walks back to its spot and waits 3 s, again and again for CASE_MS (12e's stronghold arm: the search went back to
//   the same creeper 77 times). Counted: the flights from the creeper.
// - creeper-open: no wall, the creeper in front. Counted: the flight and how soon.
// - creeper-lit-behind: no wall, the creeper 3 west (behind the bot), its fuse lit at once; iron armour and a shield.
//   Counted: the reaction (creeper_blast), health lost, death.
// - zombie-wall: the wall, a zombie behind it, the bot unarmed (no weapon: the flight from one within 6), working as in
//   creeper-wall. Counted: the flights from it, and the round's turns toward its groans (sound_turn).
// - zombie-sight: no wall, the zombie in front, unarmed. Counted: the flight.
// - zombie-heard-behind: no wall, a zombie 5 west (behind the bot), the bot armed (a stone sword: no flight, and the defend
//   only within 3.5), no program, 14 s. Counted: the turns toward its groans, and where the body looks at the end (the
//   angle off the zombie: within 51 it is on the screen).
// Run: MC_SERVER=<n> npx tsx --test src/body/reflexSight12m.itest.ts (REFLEX12M_CASES=creeper-wall,..., REFLEX12M_PROFILES=vanilla,open, REFLEX12M_REPS=1).
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { OPEN, VANILLA, setPerception } from "./perception";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

let arena: Arena;
const h = arenaHelpers(() => arena);
const ASSERT = (process.env.REFLEX12M_ASSERT ?? "").trim() === "1";
const REPS = Number(process.env.REFLEX12M_REPS ?? 1);
const CASE_MS = Number(process.env.REFLEX12M_CASE_MS ?? 40000);
const TREE = process.env.REFLEX12M_TREE ?? "fix";
const ALL = ["creeper-wall", "creeper-open", "creeper-lit-behind", "zombie-wall", "zombie-sight", "zombie-heard-behind"] as const;
type Case = (typeof ALL)[number];
const CASES = ((process.env.REFLEX12M_CASES ?? "").trim() ? (process.env.REFLEX12M_CASES as string).split(",").map((c) => c.trim()) : [...ALL]) as Case[];
const PROFILES = ((process.env.REFLEX12M_PROFILES ?? "").trim() ? (process.env.REFLEX12M_PROFILES as string).split(",").map((c) => c.trim()) : ["vanilla", "open"]) as Array<"vanilla" | "open">;

before(async () => {
  arena = await openArena("Sight12mBot");
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
});

interface Measure {
  tree: string;
  case: Case;
  profile: string;
  rep: number;
  ms: number;
  /** Reactions started, by name, with the mob's name in their why. */
  reactions: Record<string, number>;
  /** The flights (flee, flee_group) whose why names the mob. */
  flights: number;
  firstReactionMs: number | null;
  firstReaction: string | null;
  soundTurns: number;
  soundTurnLines: string[];
  lost: number;
  died: boolean;
  programs: number;
  whys: string[];
  lookOff: number | null;
}

async function oneCase(c: Case, profile: "vanilla" | "open", rep: number): Promise<Measure> {
  const { bot } = arena;
  const o = arena.origin;
  const mob = c.startsWith("creeper") ? "creeper" : "zombie";
  setPerception(bot, profile === "vanilla" ? VANILLA : OPEN);
  const wall = c === "creeper-wall" || c === "zombie-wall";
  if (wall) {
    await h.fill({ x: o.x + 2, y: o.y, z: o.z - 2 }, { x: o.x + 2, y: o.y + 2, z: o.z + 2 }, "stone");
    await eventually(() => bot.blockAt(new Vec3(o.x + 2, o.y + 1, o.z))?.name === "stone", "the wall at the client", 5000);
  }
  if (c === "creeper-lit-behind") {
    await h.wearIron();
    await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
    await eventually(() => bot.inventory.slots[45]?.name === "shield", "the shield in the off hand");
  }
  // Facing east (the game's yaw -90).
  await h.run(`tp {bot} ${o.x + 0.5} ${o.y} ${o.z + 0.5} -90 0`.replace("{bot}", bot.username));
  await sleep(600);
  if (c === "zombie-heard-behind") await h.give("stone_sword");
  const at = c === "creeper-lit-behind" ? { x: o.x - 2.5, z: o.z + 0.5 } : c === "zombie-heard-behind" ? { x: o.x - 4.5, z: o.z + 0.5 } : { x: o.x + 4.5, z: o.z + 0.5 };
  const extra = c === "creeper-lit-behind" ? ",ignited:1b" : "";
  await summonArmed(h.run, `summon minecraft:${mob} ${at.x} ${o.y} ${at.z} {NoAI:1b,PersistenceRequired:1b${extra}}`);
  if (mob === "zombie") await h.run(`effect give @e[type=minecraft:zombie,distance=..30,x=${o.x},y=${o.y},z=${o.z}] minecraft:fire_resistance infinite 0 true`);
  await eventually(() => Object.values(bot.entities).some((e) => e.name === mob), `the ${mob} at the client`, 5000);

  const reactions: Record<string, number> = {};
  const whys: string[] = [];
  let flights = 0;
  let firstReactionMs: number | null = null;
  let firstReaction: string | null = null;
  const t0 = Date.now();
  const onStart = (data: { name: string; why: string }): void => {
    if (!data.why.includes(mob)) return;
    reactions[data.name] = (reactions[data.name] ?? 0) + 1;
    if (whys.length < 6) whys.push(`${data.name}: ${data.why}`.slice(0, 160));
    if (data.name === "flee" || data.name === "flee_group") flights += 1;
    if (firstReactionMs === null) {
      firstReactionMs = Date.now() - t0;
      firstReaction = data.name;
    }
  };
  const soundTurnLines: string[] = [];
  let soundTurns = 0;
  const onTurn = (line: unknown): void => {
    if (String(line).startsWith("turning")) soundTurns += 1;
    if (soundTurnLines.length < 4) soundTurnLines.push(String(line).slice(0, 140));
  };
  let died = false;
  const onDeath = (): void => {
    died = true;
  };
  const health0 = bot.health;
  let minHealth = bot.health;
  const onHealth = (): void => {
    minHealth = Math.min(minHealth, bot.health);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("sound_turn" as never, onTurn as never);
  bot.once("death", onDeath);
  bot.on("health", onHealth);
  let programs = 0;
  try {
    arena.body.reflexes.start();
    if (c === "creeper-wall" || c === "zombie-wall") {
      // The bot works where it stands: back to its spot and a wait, again and again (the model's next program after a cut).
      while (Date.now() - t0 < CASE_MS && !died) {
        programs += 1;
        await arena.body
          .runProgram(`await mc.goTo({ x: ${o.x}, y: ${o.y}, z: ${o.z} }, { range: 1, timeoutMs: 12000 }); await mc.wait(3000); return 1;`, { timeoutMs: 16000 })
          .catch(() => undefined);
        await sleep(200);
      }
    } else if (c === "zombie-heard-behind") {
      while (Date.now() - t0 < 14000 && !died) await sleep(100);
    } else {
      const until = Date.now() + (c === "creeper-lit-behind" ? 6000 : 5000);
      while (Date.now() < until && !died && firstReactionMs === null) await sleep(50);
      // A reaction begun: its first seconds, then the case ends.
      if (firstReactionMs !== null) await sleep(1500);
    }
  } finally {
    arena.body.reflexes.stop();
    await Promise.race([arena.body.reflexes.settled(), sleep(5000)]);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("sound_turn" as never, onTurn as never);
    bot.removeListener("death", onDeath);
    bot.removeListener("health", onHealth);
    setPerception(bot, OPEN);
  }
  // The body's look against the mob at the end: the angle off it across (mineflayer's yaw: forward (-sin, -cos)).
  const target = Object.values(bot.entities).find((e) => e.name === mob);
  let lookOff: number | null = null;
  if (target?.position) {
    const dx = target.position.x - bot.entity.position.x;
    const dz = target.position.z - bot.entity.position.z;
    const fx = -Math.sin(bot.entity.yaw);
    const fz = -Math.cos(bot.entity.yaw);
    lookOff = Math.round((Math.acos(Math.max(-1, Math.min(1, (dx * fx + dz * fz) / Math.hypot(dx, dz)))) * 180) / Math.PI);
  }
  const m: Measure = { tree: TREE, case: c, profile, rep, ms: Date.now() - t0, reactions, flights, firstReactionMs, firstReaction, soundTurns, soundTurnLines, lost: Math.round((health0 - minHealth) * 10) / 10, died, programs, whys, lookOff };
  console.log(`MEASURE ${JSON.stringify(m)}`);
  return m;
}

for (const profile of PROFILES) {
  for (const c of CASES) {
    test(`12m ${c} (${profile})`, { timeout: CASE_MS + 90000 }, async () => {
      for (let rep = 1; rep <= REPS; rep++) {
        if (rep > 1) {
          arena.body.reflexes.stop();
          await arena.body.reflexes.settled();
          await arena.reset();
        }
        const m = await oneCase(c, profile, rep);
        if (!ASSERT) continue;
        if (c === "creeper-wall") assert.equal(m.flights, 0, `no flight from a creeper behind a wall: ${JSON.stringify(m.whys)}`);
        if (c === "zombie-wall") assert.equal(m.flights, 0, `no flight from a zombie behind a wall: ${JSON.stringify(m.whys)}`);
        if (c === "creeper-open" || c === "zombie-sight") assert.equal(m.firstReaction, "flee", `the flight from one in sight: ${JSON.stringify(m)}`);
        if (c === "creeper-lit-behind") assert.equal(m.firstReaction, "creeper_blast", `a lit creeper behind the bot met: ${JSON.stringify(m)}`);
        if (c === "zombie-heard-behind") assert.ok(m.soundTurns >= 1 && m.lookOff !== null && m.lookOff <= 51, `turned toward the zombie heard behind: ${JSON.stringify(m)}`);
        assert.equal(m.died, false, "alive");
      }
    });
  }
}
