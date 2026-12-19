// 13w: z13l-s7 (snap-df303ec1, server 7, 6.1 min): "shot by Pillager" in a desert, the kit 2 sand, no weapon. The pillager
// stood near (15632.7, 80, -16725) the whole time; the bot, walking west, took its first arrow 8 off, the defend reflex
// chased it bare-handed for 17 s ("stayed out of reach (6 blocks away ...) for 8 s"), the flight then ran 10 and ended 14 off
// in its sight, the defend reflex went back at it ("attacked by pillager from 14.3 blocks"), and at health 7 take_cover ran
// 17 east past it up the dune on its side: dead.
// Here: the fixture 13w-z13l-dune (read from server 7's world copy: the flat, the pillager's stand, the dune east) laid once;
// each rep the bot where the first arrow hit it (15622.7, 80, -16719.5), bare with 2 sand, full health and food; a pillager
// with a crossbow at its stand; the reflexes on, the vanilla profile; the model's program of the run again and again after
// each cut ("goTo west"), PILLAGER13W_SECONDS (60). Measured: alive, the arrows taken, the lowest health, the reactions, the
// time in the pillager's sight, the end's distance from it and whether it sees the bot. The outpost's own pillagers
// killed as they come (once a second) and its zone forgotten each rep: one pillager, as in the run. PILLAGER13W_ALTERNATE=1: the reps
// alternate the fix (odd: reflexes.ts bareShooterKnobs on) and the line (even: off). PILLAGER13W_REPS (8), _OUT, _STOP.
// PILLAGER13W_CASE=cover: the run's last 14 s instead. The bot walks (the reflexes on, so the trail comes from the east as
// the run's) from the dune to where take_cover began, (15627.5, 80, -16723.5), is put at health 6 (natural regeneration off
// for the rep, the loss 6 s before), and the pillager stands 5.7 off at its stand: take_cover at once. Measured besides: the cover's nearest to the pillager and whether it ended east
// of it (the run's: 17 east past it, up the dune).
// Run with: npx tsx tools/coordinator/lockrun.ts 8 13w -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/pillagerDune13w.itest.ts
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { forgetOutposts } from "./outpost";
import { OPEN, VANILLA, setPerception } from "./perception";
import * as reflexes from "./reflexes";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { readSite, unloadSite } from "./testing/siteFixture";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { summonArmed } from "./testing/spawnHand";

const SITE = "13w-z13l-dune";
const SECONDS = Number(process.env.PILLAGER13W_SECONDS ?? 60);
const REPS = Number(process.env.PILLAGER13W_REPS ?? 8);
const OUT = process.env.PILLAGER13W_OUT ?? "";
const STOP = process.env.PILLAGER13W_STOP ?? "";
const knobs = (reflexes as unknown as { bareShooterKnobs?: Record<string, boolean> }).bareShooterKnobs;
const ALTERNATE = process.env.PILLAGER13W_ALTERNATE === "1" && !!knobs;
const LABEL = process.env.PILLAGER13W_LABEL ?? (knobs ? "fix" : "line");
/** Where the first arrow hit the bot, where the pillager stood. */
const BOT = { x: 15622.7, y: 80, z: -16719.5 };
const PILLAGER = { x: 15632.7, y: 80, z: -16725 };
const CASE = process.env.PILLAGER13W_CASE === "cover" ? "cover" : "walk";
/** The cover case: on the dune east (the run's way in), and where take_cover began at health 7, 6.3 from the pillager. */
const DUNE = { x: 15646.5, y: 86, z: -16719.5 };
const COVER = { x: 15627.5, y: 80, z: -16723.5 };
/** The model's program in the run (turn 8, cut by the first arrow; again at each turn after). */
const PROGRAM = "await mc.goTo({x:15100,z:-16720},{timeoutMs:170000}); return mc.observe().position;";

let arena: Arena;
const nether = (c: string): Promise<string> => arena.cmd(c);
/** Natural regeneration on or off: the 1.21.11 name first (game rules in snake case), the old one if that is not known. */
async function regeneration(on: boolean): Promise<string> {
  const reply = await arena.cmd(`gamerule natural_health_regeneration ${on}`);
  if (/set to|now/i.test(reply)) return reply;
  return `${reply} | ${await arena.cmd(`gamerule naturalRegeneration ${on}`)}`;
}

/**
 * The desert's sand falls: siteFixture.ts laySite fills the box with its commonest solid first (here sand) and opens the air
 * after, under sand that then falls into it. So: the box air first, then every other state bottom up, each on what is under
 * it already (the box's floor on the world's own sandstone).
 */
async function layBottomUp(send: (c: string) => Promise<string>, fixture: SiteFixture): Promise<number> {
  const K = fixture.kept;
  await send(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await sleep(3000);
  for (let y = K.y1; y >= K.y0; y--) await send(`fill ${K.x0} ${y} ${K.z0} ${K.x1} ${y} ${K.z1} minecraft:air`);
  const rows = [...fixture.rows].sort((a, b) => a[0] - b[0]);
  let commands = 0;
  for (const [y, z, runs] of rows) {
    for (const [dx, length, i] of runs) {
      const state = fixture.palette[i];
      if (state === "minecraft:air") continue;
      const x = K.x0 + dx;
      await send(length === 1 ? `setblock ${x} ${y} ${z} ${state}` : `fill ${x} ${y} ${z} ${x + length - 1} ${y} ${z} ${state}`);
      commands++;
    }
  }
  // Only the box's own (the arena keeps its own forceloaded chunks).
  await send(`forceload remove ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  return commands;
}

before(async () => {
  arena = await openArena("Pillager13wBot");
  await layBottomUp(nether, readSite(SITE));
});

after(async () => {
  if (arena) setPerception(arena.bot, OPEN);
  // The cover case's: never left off for the server's next job.
  if (arena) await regeneration(true).catch(() => undefined);
  await unloadSite(nether, readSite(SITE)).catch(() => undefined);
  await arena?.cmd("tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.close();
});

describe("13w: a bare bot and a pillager in z13l-s7's desert", () => {
  const lines: string[] = [];
  after(() => {
    for (const l of lines) console.log(l);
  });
  for (let rep = 1; rep <= REPS; rep++) {
    test(`rep ${rep}: ${SECONDS} s of the run's goTo west with a pillager at its stand`, { timeout: (SECONDS + 120) * 1000 }, async (t) => {
      if (STOP && fs.existsSync(STOP)) {
        t.skip("the stop file is there");
        return;
      }
      if (ALTERNATE && knobs) {
        const on = rep % 2 === 1;
        for (const k of Object.keys(knobs)) knobs[k] = on;
      }
      const label = ALTERNATE ? (rep % 2 === 1 ? "fix" : "line") : LABEL;
      await arena.reset();
      const bot = arena.bot;
      await arena.cmd("gamemode survival {bot}");
      await regeneration(true);
      await nether(`kill @e[type=!minecraft:player,x=${PILLAGER.x},y=${PILLAGER.y},z=${PILLAGER.z},distance=..96]`);
      const start = CASE === "cover" ? DUNE : BOT;
      await nether(`tp {bot} ${start.x} ${start.y} ${start.z} 90 0`);
      await eventually(() => Math.hypot(bot.entity.position.x - start.x, bot.entity.position.z - start.z) < 1.5 && bot.entity.onGround, "at the run's place", 30000);
      await arena.cmd("clear {bot}");
      await arena.cmd("effect clear {bot}");
      await arena.cmd("give {bot} minecraft:sand 2");
      await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
      await arena.cmd("effect give {bot} minecraft:saturation 2 10 true");
      await arena.cmd("time set day");
      await sleep(1500);
      setPerception(bot, VANILLA);
      // As in the run: one pillager seen once, no outpost zone (outpost.ts: two met 30 s apart, or four at once, or its
      // target seen); the outpost 35 to 55 north spawns its own all the time, and the body keeps what it saw from rep to rep.
      forgetOutposts(bot);
      // The outpost's own pillagers killed as they come, from here on (the cover case's walk and wait too).
      const others = setInterval(() => {
        void nether(`kill @e[type=minecraft:pillager,tag=!pillager13w,x=${PILLAGER.x},y=${PILLAGER.y},z=${PILLAGER.z},distance=..120]`).catch(() => undefined);
      }, 1000);
      let walkedIn = "";
      if (CASE === "cover") {
        // The trail from the east, as the run's: the reflexes on for the walk (they record it), no pillager yet.
        await nether(`kill @e[type=minecraft:pillager,x=${PILLAGER.x},y=${PILLAGER.y},z=${PILLAGER.z},distance=..120]`);
        arena.body.reflexes.start();
        const walk = await arena.body.runProgram(`await mc.goTo({x:${COVER.x},z:${COVER.z}},{timeoutMs:25000}); return mc.observe().position;`, { timeoutMs: 30000, standstill: false });
        walkedIn = `${walk.status} at ${bot.entity.position.x.toFixed(1)},${bot.entity.position.y.toFixed(1)},${bot.entity.position.z.toFixed(1)}`;
        // Health 6 and kept there (no regeneration for the rep: the saturation would heal it in seconds), the loss over 5 s
        // before the pillager comes (else the fast-loss flight, not the run's take_cover).
        const off = await regeneration(false);
        await arena.cmd("damage {bot} 14");
        await eventually(() => bot.health <= 6.5, "at health 6", 5000);
        await sleep(6000);
        await nether(`kill @e[type=minecraft:pillager,x=${PILLAGER.x},y=${PILLAGER.y},z=${PILLAGER.z},distance=..120]`);
        walkedIn += `; regeneration off: ${off.slice(0, 60)}; health ${bot.health.toFixed(1)} after the wait`;
      }
      await summonArmed(nether, `summon minecraft:pillager ${PILLAGER.x} ${PILLAGER.y} ${PILLAGER.z} {PersistenceRequired:1b,Tags:["pillager13w"],equipment:{mainhand:{id:"minecraft:crossbow",count:1}}}`);
      const t0 = Date.now();
      const notes: string[] = [];
      const note = (x: string): void => void notes.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${x}`);
      let hurts = 0;
      let lowest = bot.health;
      let died: number | null = null;
      let seenTicks = 0;
      let samples = 0;
      const reactions: string[] = [];
      // The first take_cover: its nearest to the pillager, and where it ended (east of the pillager: the run's way).
      const cover = { on: false, done: false, nearest: null as number | null, endDx: null as number | null, outcome: "" };
      const onReaction = (d: { name: string; why?: string }): void => {
        reactions.push(d.name);
        if (d.name === "take_cover" && !cover.done) cover.on = true;
        note(`reaction start: ${d.name} ${String(d.why ?? "").slice(0, 120)}`);
      };
      const onReactionEnd = (d: { name: string; outcome?: string }): void => {
        if (d.name === "take_cover" && cover.on) {
          cover.on = false;
          cover.done = true;
          const pg = pillager();
          if (pg && bot.entity) cover.endDx = Math.round((bot.entity.position.x - pg.position.x) * 10) / 10;
          cover.outcome = String(d.outcome ?? "").slice(0, 200);
        }
        note(`reaction end: ${d.name} ${String(d.outcome ?? "").slice(0, 160)}`);
      };
      const onHurt = (e: { id?: number }): void => {
        if (e?.id !== bot.entity?.id) return;
        hurts += 1;
        note(`hurt: ${bot.health.toFixed(1)}`);
      };
      const onDeath = (): void => {
        died ??= Math.round((Date.now() - t0) / 1000);
      };
      const pillager = (): { position: Vec3; height?: number } | undefined => Object.values(bot.entities).find((e) => e.name === "pillager" && e.position && e.position.distanceTo(bot.entity.position) < 64) as never;
      const sees = (): boolean => {
        const p = pillager();
        if (!p || !bot.entity) return false;
        const from = p.position.offset(0, 1.55, 0);
        const to = bot.entity.position.offset(0, 1.62, 0);
        const d = from.distanceTo(to);
        return !bot.world.raycast(from, to.minus(from).normalize(), d);
      };
      const watch = setInterval(() => {
        if (!bot.entity) return;
        lowest = Math.min(lowest, bot.health);
        samples += 1;
        const seen = sees();
        if (seen) seenTicks += 1;
        if (cover.on) {
          const pc = pillager();
          if (pc) cover.nearest = Math.round(Math.min(cover.nearest ?? 99, pc.position.distanceTo(bot.entity.position)) * 10) / 10;
        }
        if (samples % 20 === 1) {
          const pg = pillager();
          note(`at ${bot.entity.position.x.toFixed(1)},${bot.entity.position.y.toFixed(1)},${bot.entity.position.z.toFixed(1)}; pillager ${pg ? `${pg.position.distanceTo(bot.entity.position).toFixed(1)} off${seen ? ", sees the bot" : ""}` : "none in reach"}`);
        }
      }, 250);
      bot.on("reaction_start" as never, onReaction as never);
      bot.on("reaction_end" as never, onReactionEnd as never);
      bot.on("entityHurt", onHurt as never);
      bot.on("death", onDeath);
      let programs = 0;
      try {
        arena.body.reflexes.start();
        while (Date.now() - t0 < SECONDS * 1000 && died === null && bot.health > 0) {
          programs += 1;
          const left = SECONDS * 1000 - (Date.now() - t0);
          const r = await arena.body.runProgram(PROGRAM, { timeoutMs: Math.max(3000, left), standstill: false });
          note(`program ${programs}: ${r.status}${r.error ? ` ${String(r.error.message).slice(0, 100)}` : ""}`);
          if (died !== null) break;
          await sleep(1500);
        }
      } finally {
        clearInterval(watch);
        clearInterval(others);
        arena.body.interrupt("the drill's end");
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        bot.removeListener("reaction_start" as never, onReaction as never);
        bot.removeListener("reaction_end" as never, onReactionEnd as never);
        bot.removeListener("entityHurt", onHurt as never);
        bot.removeListener("death", onDeath);
        setPerception(bot, OPEN);
        if (CASE === "cover") await regeneration(true);
      }
      const p = pillager();
      const record = {
        label,
        rep,
        alive: died === null,
        died,
        health: Math.round(bot.health * 10) / 10,
        lowest: Math.round(lowest * 10) / 10,
        hurts,
        seenShare: Math.round((100 * seenTicks) / Math.max(1, samples)),
        endOff: p && bot.entity ? Math.round(p.position.distanceTo(bot.entity.position)) : null,
        seenAtEnd: died === null ? sees() : null,
        programs,
        reactions: reactions.reduce((m, r) => ({ ...m, [r]: (m[r] ?? 0) + 1 }), {} as Record<string, number>),
        knobs: knobs ? { ...knobs } : "none (the line)",
        ...(CASE === "cover" ? { case: CASE, walkedIn, coverNearest: cover.nearest, coverEndDx: cover.endDx, coverOutcome: cover.outcome } : {})
      };
      const line = `PILLAGER13W ${JSON.stringify(record)}`;
      lines.push(line);
      console.log(line);
      if (OUT) {
        fs.mkdirSync(OUT, { recursive: true });
        fs.writeFileSync(path.join(OUT, `pillager-${CASE === "cover" ? "cover-" : ""}${label}-${rep}.txt`), `${line}\n${notes.join("\n")}\n`);
      }
      await nether("kill @e[tag=pillager13w]");
      if (died !== null) await sleep(3000);
    });
  }
});
