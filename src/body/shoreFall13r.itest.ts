// 13r: the fall into the lava sea at (-6144, -9217). The owner (2026-11-29, translated): "Yes, check this again
// in a round of its own: falling into a lava sea must not happen under any circumstances."
// 13k's drill (fortressCircle13k.itest.ts, server 8, the arm "east-nb", 41 s in): the search's walk to a floor in sight,
// goTo (-6096, 58, -9210) from (-6118, 64, -9215), "fell 32 blocks into lava, from (-6098.5, 58, -9220.5)". The shore there
// (the fixture 13r-z13k-shore, read from server 8 after 13k's arms): a pier of 6 cobblestone at y 56 (x -6104 to -6099,
// z -9221) over a drop of 25 into the lava sea (its top at y 31), left by an earlier arm; the walk's one block placed was
// a cobblestone on the pier's end, (-6099, 57, -9221): the body stood on it (feet 58) and fell from there.
// Here: the fixture laid, that block taken out again (the shore as the walk met it), the bot at the walk's start with the
// drill's kit and no fire resistance, the reflexes off (as the drill), the same walk (fortressSearch.ts searchWalk: the
// search's floor rule, its dig and place costs, the open search's passage cost; SHORE13R_BRIDGES=1: with lava bridges as a
// straight run's walks to the floors have them). Every physics tick kept (the feet, the speed, on the ground, the steering's
// keys and the guard's, the guard's stand-aside), the server's velocities and corrections, the blocks changed near, the
// guard's lines, the walk's placings and digs; a lava touch, a fall of 4 or more, a death. One SHORE13R line of JSON a rep;
// SHORE13R_OUT a directory for the ticks around each fall. SHORE13R_REPS (4), SHORE13R_LABEL; a stop file SHORE13R_STOP
// ends the reps between two.
// Run with: npx tsx tools/coordinator/lockrun.ts 8 13r -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/shoreFall13r.itest.ts
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { searchWalk } from "./fortressSearch";
import { inventoryCount } from "./items";
import { lavaGuardOf } from "./lavaGuard";
import * as nav from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";
import { walkProfile } from "./testing/walkProfile";
import { armed, summonArmed } from "./testing/spawnHand";

/**
 * SHORE13R_CASE=rim: the place of a lava death of this round's own drill (fortressCircle13k with the reflexes on, no fire
 * resistance, "ref3", 133 s: "tried to swim in lava"): the rim of a crimson ledge 25 over the lava sea, (-6071, 57, -9154),
 * the run east over it; the reflexes cut the search for a flight ("flee: no weapon") and a second later the body was in the
 * lava. The fixture 13r-rep3-rim (server 8 after it); the bot at the rim facing east, the walk east as the search's, piglins
 * (no gold on the bot: they strike) set 7 inland; SHORE13R_PIGLINS (2).
 */
const CASE = process.env.SHORE13R_CASE === "rim" ? "rim" : "pier";
const PIGLINS = Number(process.env.SHORE13R_PIGLINS ?? 2);
const SITE = CASE === "rim" ? "13r-rep3-rim" : "13r-z13k-shore";
const REPS = Number(process.env.SHORE13R_REPS ?? 4);
const LABEL = process.env.SHORE13R_LABEL ?? "tree";
const OUT = process.env.SHORE13R_OUT ?? "";
const STOP = process.env.SHORE13R_STOP ?? "";
const BRIDGES = process.env.SHORE13R_BRIDGES === "1";
/** SHORE13R_MOBS=1: the mobs about left (13k's drill killed them only at its arrival, 45 off); SHORE13R_EFFECTS=1: 13k's drill's effects (fire resistance, resistance V, saturation). */
const MOBS = process.env.SHORE13R_MOBS === "1";
const EFFECTS = process.env.SHORE13R_EFFECTS === "1";
/** SHORE13R_PUSH=s: at s seconds into the walk, a blow of 1 from a still zombified piglin set 2 west of the bot (a knock-back east, over the void, as a mob's blow or an arrow gives). */
const PUSH_AT = Number(process.env.SHORE13R_PUSH ?? 0);
/** SHORE13R_REFLEXES=1: the reflexes on (as in a run); SHORE13R_MOB=type@s: that mob summoned on the shore 7 west of the pier's end at s seconds (a hoglin of the crimson forest there). */
const REFLEXES = process.env.SHORE13R_REFLEXES === "1";
const [MOB, MOB_AT_TEXT] = (process.env.SHORE13R_MOB ?? "").split("@");
const MOB_AT = Number(MOB_AT_TEXT ?? 0);
/** SHORE13R_STALE=0: the tower step's jump left held as the plugin leaves it (nav.ts staleJumpKnobs, 13r's fix off); the line's tree has no such knob. */
const staleKnobs = (nav as unknown as { staleJumpKnobs?: { release: boolean } }).staleJumpKnobs;
if (staleKnobs && process.env.SHORE13R_STALE !== undefined) staleKnobs.release = process.env.SHORE13R_STALE !== "0";
/** SHORE13R_ALTERNATE=1: the reps alternate, the fix (odd: the stale jump let go) and the line (even: left held). */
const ALTERNATE = process.env.SHORE13R_ALTERNATE === "1" && !!staleKnobs;
/** The walk's start (the feet's cell at 26.4 s of the arm) and its goal (the floor in sight it was walking to). */
const START = CASE === "rim" ? { x: -6071.5, y: 57, z: -9153.5 } : { x: -6117.5, y: 64, z: -9214.5 };
const GOAL = CASE === "rim" ? { x: -6008, y: 55, z: -9175, floor: "crimson_nylium" } : { x: -6096, y: 58, z: -9210, floor: "nether_wart_block" };
/** The block the fatal walk placed (the pier's end, one up): out again before each rep. */
const PLACED = { x: -6099, y: 57, z: -9221 };

let arena: Arena;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);

before(async () => {
  arena = await openArena("Shore13rBot");
});

after(async () => {
  if (arena) setPerception(arena.bot, OPEN);
  await unloadSite(nether, readSite(SITE)).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.close();
});

interface Tick {
  t: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  g: boolean;
  keys: string;
  real: string;
  except: string | null;
  blocking: boolean;
  lava: boolean;
  pf: string;
}

const on = (k: Record<string, boolean>): string => Object.entries(k).filter(([, v]) => v).map(([c]) => c).join("+") || "-";

describe("13r: the walk at the lava sea's pier, as 13k's drill met it", () => {
  const lines: string[] = [];
  after(() => {
    for (const l of lines) console.log(l);
  });
  for (let rep = 1; rep <= REPS; rep++) {
    test(`rep ${rep}: the walk to (${GOAL.x}, ${GOAL.y}, ${GOAL.z}) from (${START.x}, ${START.y}, ${START.z}) (${LABEL}${BRIDGES ? ", lava bridges" : ""})`, { timeout: 300_000 }, async (t) => {
      if (STOP && fs.existsSync(STOP)) {
        t.skip("the stop file is there");
        return;
      }
      if (ALTERNATE && staleKnobs) staleKnobs.release = rep % 2 === 1;
      const label = ALTERNATE ? (rep % 2 === 1 ? "fix" : "line") : LABEL;
      await arena.reset();
      setPerception(arena.bot, VANILLA);
      const site = readSite(SITE);
      await laySite(nether, site);
      if (CASE === "pier") await nether(`setblock ${PLACED.x} ${PLACED.y} ${PLACED.z} minecraft:air`);
      if (!MOBS) await nether(`kill @e[type=!minecraft:player,x=${START.x},y=${START.y},z=${START.z},distance=..80]`);
      await nether(`tp {bot} ${START.x} ${START.y} ${START.z} 90 0`);
      const bot = arena.bot;
      await eventually(() => String(bot.game.dimension).includes("nether") && Math.hypot(bot.entity.position.x - START.x, bot.entity.position.z - START.z) < 1.5 && bot.entity.onGround, "at the walk's start", 30000);
      await arena.cmd("clear {bot}");
      await arena.cmd("effect clear {bot}");
      await arena.cmd("give {bot} minecraft:iron_pickaxe 1");
      await arena.cmd("give {bot} minecraft:diamond_pickaxe 1");
      await arena.cmd("give {bot} minecraft:cobblestone 64");
      await arena.cmd("give {bot} minecraft:cobblestone 64");
      await eventually(() => inventoryCount(bot, "cobblestone") === 128, "the kit", 10000);
      if (EFFECTS) {
        await arena.cmd("effect give {bot} minecraft:fire_resistance 300 0 true");
        await arena.cmd("effect give {bot} minecraft:resistance 300 4 true");
        await arena.cmd("effect give {bot} minecraft:saturation 300 0 true");
      }
      if (!MOBS) await nether(`kill @e[type=!minecraft:player,x=${START.x},y=${START.y},z=${START.z},distance=..80]`);
      await sleep(1500);
      const guard = lavaGuardOf(bot);
      const t0 = Date.now();
      const ticks: Tick[] = [];
      const notes: string[] = [];
      const note = (s: string): void => void notes.push(`${((Date.now() - t0) / 1000).toFixed(2)} ${s}`);
      const onTick = (): void => {
        const e = bot.entity;
        if (!e) return;
        ticks.push({
          t: Date.now() - t0,
          x: +e.position.x.toFixed(3),
          y: +e.position.y.toFixed(3),
          z: +e.position.z.toFixed(3),
          vx: +e.velocity.x.toFixed(3),
          vy: +e.velocity.y.toFixed(3),
          vz: +e.velocity.z.toFixed(3),
          g: e.onGround,
          keys: on(bot.controlState as unknown as Record<string, boolean>),
          real: guard ? on(guard.real() as unknown as Record<string, boolean>) : "?",
          except: guard?.except() ?? null,
          blocking: !!guard?.blocking(),
          lava: Boolean((e as unknown as { isInLava?: boolean }).isInLava),
          pf: `${bot.pathfinder.isBuilding() ? "B" : ""}${bot.pathfinder.isMining() ? "M" : ""}${bot.pathfinder.isMoving() ? "m" : ""}`
        });
      };
      const onGuard = (s: unknown): void => note(`guard: ${String(s)}`);
      const onHurt = (e: { id?: number }): void => {
        if (e?.id === bot.entity?.id) note(`hurt: health ${bot.health.toFixed(1)}`);
      };
      const mobWatch = setInterval(() => {
        const near = Object.values(bot.entities).filter((e) => e !== bot.entity && e.position && e.position.distanceTo(bot.entity.position) < 16).map((e) => `${e.name} ${e.position.distanceTo(bot.entity.position).toFixed(1)}`);
        if (near.length) note(`near: ${near.join(", ")}`);
      }, 1000);
      const onBridge = (s: unknown): void => note(`lava bridge: ${String(s)}`);
      const onTrail = (s: unknown): void => note(`search: ${String(s)}`);
      const onStale = (s: unknown): void => note(`stale jump: ${String(s)}`);
      const client = (bot as unknown as { _client: { on: (e: string, f: (p: Record<string, unknown>) => void) => void; removeListener: (e: string, f: (p: Record<string, unknown>) => void) => void } })._client;
      const onVelocity = (p: Record<string, unknown>): void => {
        if (p.entityId === bot.entity?.id) note(`server velocity ${JSON.stringify(p.velocity ?? { x: p.velocityX, y: p.velocityY, z: p.velocityZ })}`);
      };
      const onPosition = (p: Record<string, unknown>): void => note(`server position ${JSON.stringify(p).slice(0, 200)}`);
      const onBlock = (oldB: { name?: string; position?: { x: number; y: number; z: number } } | null, newB: { name?: string; position?: { x: number; y: number; z: number } } | null): void => {
        const p = newB?.position ?? oldB?.position;
        if (!p || !bot.entity) return;
        if (Math.abs(p.x - bot.entity.position.x) <= 4 && Math.abs(p.y - bot.entity.position.y) <= 4 && Math.abs(p.z - bot.entity.position.z) <= 4) note(`block ${p.x},${p.y},${p.z}: ${oldB?.name ?? "?"} -> ${newB?.name ?? "?"}`);
      };
      const onPath = (r: { status?: string; path?: Array<{ x: number; y: number; z: number; toPlace?: unknown[]; toBreak?: unknown[] }> }): void => {
        const p = r.path ?? [];
        note(`path ${r.status} ${p.length} moves: ${p.slice(0, 6).map((n) => `${Math.floor(n.x)},${Math.floor(n.y)},${Math.floor(n.z)}${n.toPlace?.length ? "+p" : ""}${n.toBreak?.length ? "+d" : ""}`).join(" ")}`);
      };
      let deathAt: number | null = null;
      const onDeath = (): void => {
        deathAt ??= Date.now() - t0;
      };
      // Who presses jump (and on what): the first stacks of setControlState('jump', true) and of the pathfinder's state.
      const jumpStacks = new Map<string, number>();
      const rawSet = bot.setControlState.bind(bot);
      (bot as unknown as { setControlState: (c: string, v: boolean) => void }).setControlState = (c: string, v: boolean): void => {
        if (c === "jump" && v) {
          const st = (new Error().stack ?? "").split(String.fromCharCode(10)).slice(2, 7).map((l) => l.trim().replace(/^at /, "").replace(/\(.*[\\/]/, "(")).join(" < ");
          jumpStacks.set(st, (jumpStacks.get(st) ?? 0) + 1);
        }
        rawSet(c as never, v);
      };
      const profile = walkProfile(bot);
      bot.on("physicsTick", onTick);
      bot.on("lava_guard" as never, onGuard as never);
      bot.on("lava_bridge" as never, onBridge as never);
      bot.on("fortress_search" as never, onTrail as never);
      bot.on("stale_jump" as never, onStale as never);
      bot.on("blockUpdate", onBlock as never);
      bot.on("path_update" as never, onPath as never);
      bot.on("death", onDeath);
      bot.on("entityHurt", onHurt as never);
      client.on("entity_velocity", onVelocity);
      client.on("position", onPosition);
      let outcome = "";
      const piglinsAt = CASE === "rim" ? setTimeout(() => {
        note(`mob: ${PIGLINS} piglins 7 inland at (-6078, 57, -9154)`);
        void (async () => {
          // bows1 (docs/phases/bows1.md): the crossbow as 1.21.11 reads it (equipment.mainhand: HandItems is read no more, they had none before).
          for (let i = 0; i < PIGLINS; i++) await summonArmed(nether, `summon minecraft:piglin -6077.5 57 ${(-9153.5 + i * 1.5).toFixed(1)} ${armed("piglin", "{IsImmuneToZombification:1b}", "crossbow")}`);
        })().catch((error: unknown) => note(`summon failed: ${String(error)}`));
      }, 2000) : null;
      const pusher = PUSH_AT > 0 ? setTimeout(() => {
        const p = bot.entity.position;
        note(`push: a blow from the west at ${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}`);
        void (async () => {
          // bows2 (docs/phases/bows2.md): armed as a real one and proven, the owner's question 84 (bows1 kept it bare: NoAI, only the source of the drill's own blow (the damage command); its hand plays no part).
          await summonArmed(nether, `summon minecraft:zombified_piglin ${(p.x - 2).toFixed(2)} ${p.y.toFixed(2)} ${p.z.toFixed(2)} {NoAI:1b,Silent:1b,Tags:["pusher13r"]}`);
          await arena.cmd(`damage {bot} 1 minecraft:mob_attack by @e[tag=pusher13r,limit=1]`);
          await nether("kill @e[tag=pusher13r]");
        })().catch((error: unknown) => note(`push failed: ${String(error)}`));
      }, PUSH_AT * 1000) : null;
      const mobber = MOB && MOB_AT > 0 ? setTimeout(() => {
        note(`mob: a ${MOB} on the shore at (-6106, 57, -9220)`);
        void summonArmed(nether, `summon minecraft:${MOB} -6105.5 57 -9219.5`).catch((error: unknown) => note(`summon failed: ${String(error)}`));
      }, MOB_AT * 1000) : null;
      const reactions: string[] = [];
      const onReaction = (d: { name: string }): void => {
        reactions.push(d.name);
        note(`reaction: ${d.name}`);
      };
      bot.on("reaction_start" as never, onReaction as never);
      if (REFLEXES) arena.body.reflexes.start();
      try {
        const r = await searchWalk(arena.body.context(), GOAL, 40_000, true, BRIDGES);
        outcome = r.error ?? "ok";
      } catch (error) {
        outcome = `threw: ${error instanceof Error ? error.message.slice(0, 200) : String(error)}`;
      } finally {
        if (pusher) clearTimeout(pusher);
        if (mobber) clearTimeout(mobber);
        if (piglinsAt) clearTimeout(piglinsAt);
        if (REFLEXES) {
          await sleep(8000);
          arena.body.reflexes.stop();
          await arena.body.reflexes.settled();
        }
        bot.removeListener("reaction_start" as never, onReaction as never);
        await sleep(PUSH_AT > 0 ? 6000 : 1500);
        bot.removeListener("physicsTick", onTick);
        bot.removeListener("lava_guard" as never, onGuard as never);
        bot.removeListener("lava_bridge" as never, onBridge as never);
        bot.removeListener("fortress_search" as never, onTrail as never);
        bot.removeListener("stale_jump" as never, onStale as never);
        bot.removeListener("blockUpdate", onBlock as never);
        bot.removeListener("path_update" as never, onPath as never);
        bot.removeListener("death", onDeath);
        bot.removeListener("entityHurt", onHurt as never);
        clearInterval(mobWatch);
        client.removeListener("entity_velocity", onVelocity);
        client.removeListener("position", onPosition);
        profile.stop();
        (bot as unknown as { setControlState: unknown }).setControlState = rawSet;
        setPerception(bot, OPEN);
      }
      // Falls: from the last tick on the ground to the next on the ground (or the last tick), 4 or more down.
      const falls: Array<{ from: Tick; to: Tick; height: number; index: number }> = [];
      let lastGround: { tick: Tick; index: number } | null = null;
      for (let i = 0; i < ticks.length; i++) {
        const k = ticks[i];
        if (k.g) {
          if (lastGround && lastGround.tick.y - k.y >= 4) falls.push({ from: lastGround.tick, to: k, height: +(lastGround.tick.y - k.y).toFixed(1), index: lastGround.index });
          lastGround = { tick: k, index: i };
        }
      }
      const last = ticks[ticks.length - 1];
      if (lastGround && last && !last.g && lastGround.tick.y - last.y >= 4) falls.push({ from: lastGround.tick, to: last, height: +(lastGround.tick.y - last.y).toFixed(1), index: lastGround.index });
      const record = {
        label,
        case: CASE,
        rep,
        bridges: BRIDGES,
        mobs: MOBS,
        effects: EFFECTS,
        pushAt: PUSH_AT || null,
        reflexes: REFLEXES,
        mob: MOB ? `${MOB}@${MOB_AT}` : null,
        reactions,
        staleRelease: staleKnobs ? staleKnobs.release : "none (the line)",
        hopSeconds: +(ticks.filter((k, i) => i > 0 && !k.g && k.keys.includes("jump") && Math.abs(k.vx) + Math.abs(k.vz) < 0.01).length / 20).toFixed(1),
        staleJumps: notes.filter((n) => n.includes("stale jump")).length,
        hurts: notes.filter((n) => n.includes("hurt:")).length,
        outcome: outcome.slice(0, 220),
        seconds: Math.round((Date.now() - t0) / 1000),
        died: deathAt,
        health: Math.round(bot.health * 10) / 10,
        at: bot.entity ? { x: +bot.entity.position.x.toFixed(1), y: +bot.entity.position.y.toFixed(1), z: +bot.entity.position.z.toFixed(1) } : null,
        lowestY: Math.min(...ticks.map((k) => k.y)),
        falls: falls.map((f) => ({ from: [f.from.x, f.from.y, f.from.z], to: [f.to.x, f.to.y, f.to.z], height: f.height })),
        lavaTicks: ticks.filter((k) => k.lava).length,
        firstLava: ticks.find((k) => k.lava)?.t ?? null,
        guardLines: notes.filter((n) => n.includes("guard:")).length,
        profile: profile.cut().slice(0, 300),
        ticks: ticks.length,
        jumpStacks: [...jumpStacks].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([st, n]) => `${n}x ${st}`)
      };
      const line = `SHORE13R ${JSON.stringify(record)}`;
      lines.push(line);
      console.log(line);
      if (OUT) {
        fs.mkdirSync(OUT, { recursive: true });
        const windows = falls.map((f) => ticks.slice(Math.max(0, f.index - 40), f.index + 60).map((k) => JSON.stringify(k)).join("\n"));
        fs.writeFileSync(path.join(OUT, `shore-${LABEL}${ALTERNATE ? `-${label}` : ""}${BRIDGES ? "-b" : ""}-${rep}.txt`), `${line}\n--- notes\n${notes.join("\n")}\n--- ticks around each fall\n${windows.join("\n=====\n")}\n--- every 5th tick\n${ticks.filter((_, i) => i % 5 === 0).map((k) => JSON.stringify(k)).join("\n")}\n`);
      }
    });
  }
});
