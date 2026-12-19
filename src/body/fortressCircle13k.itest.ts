// 13k: the fortress search that circled in one place. z11z-s3 (line c3278ab) spent about 95 minutes in the Nether and saw
// no fortress; its whole stay lay within 200 by 200 blocks (x -2311 to -2109, z 491 to 695), the last 30 minutes' 23 calls
// of mc.findFortress({ maxSeconds: 110 }) within 120 by 160: legs planned at 640 to 1,760 turned after 0 to 110 at dead
// ends, the model taking "back to the last open place" at nearly each. Here, from z11z-s3's own arrival column (-2235,
// 549) on this server's copy of the seed (or STARTS), the run's calls for a fixed time, the same file on the line's tree
// and the fix's: how far it got from the start, the box its way covered, the 16-by-16 cells walked, a fortress found.
// CIRCLE13K_MODEL=1: the brain's navigator with the real model (z11z-s3's decisions were the model's); otherwise the rule.
// CIRCLE13K_SECONDS (default 600), CIRCLE13K_STARTS ("x,z;x,z"), CIRCLE13K_LABEL, CIRCLE13K_OUT (a directory for the
// trails). Printed: one CIRCLE13K line of JSON per start.
// Also (the owner's question of 2026-11-28: round a lava lake, or a short bridge over it): each walk's blocks placed and dug
// (testing/walkProfile.ts, cut at each walk's trail line), the lava bridges built and refused (the bot's lava_bridge
// lines), the straight runs' hops by how they went (over lava, a tower, a tunnel, a walk, nowhere), the blocks carried
// (lavaBridge.ts BRIDGE_BLOCKS) at the start, the least and the end. CIRCLE13K_VANTAGE_BRIDGES=0: a straight run's walks
// to the floors in sight with no lava bridge (fortressSearch.ts runKnobs, the tree before the owner's word); the line's
// tree has no such knob. CIRCLE13K_DIRECTION: the first call's direction.
// Run with: npx tsx tools/coordinator/lockrun.ts 6 13k -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/fortressCircle13k.itest.ts
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { loadBrainConfig } from "../brain/config";
import { OpenAiClient } from "../brain/llm/openaiClient";
import { ModelNavigator } from "../brain/navigator";
import { arriveAsByPortal, parseLocate } from "../eval/setup";
import * as search from "./fortressSearch";
import { findFortress, forgetSearch, type FindFortressResult } from "./fortressSearch";
import { BRIDGE_BLOCKS } from "./lavaBridge";
import { walkProfile } from "./testing/walkProfile";
import { inventoryCount } from "./items";
import { lavaGuardOf } from "./lavaGuard";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setSearchNavigator } from "./searchChoice";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

let arena: Arena;
const SECONDS = Number(process.env.CIRCLE13K_SECONDS ?? 600);
const MODEL = process.env.CIRCLE13K_MODEL === "1";
const LABEL = process.env.CIRCLE13K_LABEL ?? (MODEL ? "model" : "rule");
const OUT = process.env.CIRCLE13K_OUT ?? "";
const VANTAGE_BRIDGES = process.env.CIRCLE13K_VANTAGE_BRIDGES;
/** The first call's direction ("east": the lava sea's way at (-6144, -9217) as the first tree and the reach test took it). */
const DIRECTION = process.env.CIRCLE13K_DIRECTION;
/**
 * 13r: CIRCLE13K_REFLEXES=1: the reflexes on, as in a run, each call a program (cut by a reaction, the next at once);
 * CIRCLE13K_FIRE=0: no fire resistance and no resistance (a lava touch burns, a fall hurts); the lava touches, the deaths
 * and the falls of 4 or more counted. 13k's arms ran with neither (the reflexes off, both effects on).
 */
const REFLEXES = process.env.CIRCLE13K_REFLEXES === "1";
const FIRE = process.env.CIRCLE13K_FIRE !== "0";
/** 13r: CIRCLE13K_TICKS=1: every physics tick kept (the last 30 s), the reactions, the guard's lines, the server's velocities, the hurts, the mobs near; at the first lava touch the window round it to OUT (<label>_lava.txt). */
const TICKS = process.env.CIRCLE13K_TICKS === "1";
const knobs = (search as unknown as { runKnobs?: { vantageBridges: boolean } }).runKnobs;
if (knobs && VANTAGE_BRIDGES !== undefined) knobs.vantageBridges = VANTAGE_BRIDGES !== "0";
const carried = (bot: Arena["bot"]): number => bot.inventory.items().filter((i) => BRIDGE_BLOCKS.includes(i.name)).reduce((n, i) => n + i.count, 0);
const STARTS = (process.env.CIRCLE13K_STARTS ?? "-2235,549").split(";").filter(Boolean).map((s) => {
  const [x, z] = s.split(",").map(Number);
  return { x, z };
});

before(async () => {
  arena = await openArena("Circle13kBot");
  setPerception(arena.bot, VANILLA);
});

after(async () => {
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(2000);
  await arena?.close();
});

/** The kit as 9a's drill: a pickaxe and blocks, the harm kept off (the search's geometry measured, not its fights). */
async function kit(): Promise<void> {
  await arena.cmd("clear {bot}");
  if (FIRE) {
    await arena.cmd(`effect give {bot} minecraft:fire_resistance ${SECONDS + 180} 0 true`);
    await arena.cmd(`effect give {bot} minecraft:resistance ${SECONDS + 180} 4 true`);
  } else await arena.cmd("effect clear {bot}");
  await arena.cmd(`effect give {bot} minecraft:saturation ${SECONDS + 180} 0 true`);
  await arena.cmd("give {bot} minecraft:iron_pickaxe 1");
  await arena.cmd("give {bot} minecraft:diamond_pickaxe 1");
  await arena.cmd("give {bot} minecraft:cobblestone 64");
  await arena.cmd("give {bot} minecraft:cobblestone 64");
  await eventually(() => inventoryCount(arena.bot, "cobblestone") === 128, "the kit", 10000);
}

const cellOf = (x: number, z: number): string => `${Math.floor(x / 16)},${Math.floor(z / 16)}`;

describe("13k: the fortress search from z11z-s3's place, the run's calls", () => {
  const lines: string[] = [];
  after(() => {
    for (const l of lines) console.log(l);
  });
  for (const column of STARTS) {
    test(`from ${column.x},${column.z}: ${SECONDS} s of findFortress({ maxSeconds: 110 }) (${LABEL})`, { timeout: (SECONDS + 600) * 1000 }, async () => {
      await arena.reset();
      await arena.cmd("effect give {bot} minecraft:resistance 60 4 true");
      await arena.cmd("effect give {bot} minecraft:fire_resistance 60 0 true");
      const why = await arriveAsByPortal(arena.bot, (c) => arena.cmd(c), column);
      assert.equal(why, null, `the arrival by ${column.x},${column.z}`);
      await kit();
      const bot = arena.bot;
      const start = bot.entity.position.clone();
      const located = parseLocate(await arena.cmd(`execute in minecraft:the_nether positioned ${Math.floor(start.x)} 64 ${Math.floor(start.z)} run locate structure minecraft:fortress`));
      const nearest = located ? Math.round(Math.hypot(located.x - start.x, located.z - start.z)) : null;
      await arena.cmd(`execute in minecraft:the_nether run kill @e[type=!minecraft:player,distance=..48,x=${Math.floor(start.x)},y=${Math.floor(start.y)},z=${Math.floor(start.z)}]`);
      forgetSearch(bot);
      await sleep(3000);
      const t0 = Date.now();
      const cells = new Set<string>([cellOf(start.x, start.z)]);
      const box = { x0: start.x, x1: start.x, z0: start.z, z1: start.z };
      let farthest = 0;
      const atMinute: number[] = [];
      const harm = { lavaSamples: 0, firstLava: null as number | null, deaths: 0, falls: [] as number[], fallTop: null as number | null };
      const onDeath = (): void => void (harm.deaths += 1);
      bot.on("death", onDeath);
      // 13r: the ticks and what happened round them (CIRCLE13K_TICKS).
      const ring: string[] = [];
      const notes: string[] = [];
      let lavaAt: number | null = null;
      const stamp = (): string => ((Date.now() - t0) / 1000).toFixed(2);
      const note = (x: string): void => {
        notes.push(`${stamp()} ${x}`);
        if (notes.length > 600) notes.shift();
      };
      const guardOf = lavaGuardOf(bot);
      const keysOn = (k: Record<string, boolean>): string => Object.entries(k).filter(([, v]) => v).map(([c]) => c).join("+") || "-";
      const onTickRec = (): void => {
        const e = bot.entity;
        if (!e) return;
        const inLava = (e as unknown as { isInLava?: boolean }).isInLava === true;
        ring.push(`${stamp()} ${e.position.x.toFixed(2)},${e.position.y.toFixed(2)},${e.position.z.toFixed(2)} v ${e.velocity.x.toFixed(3)},${e.velocity.y.toFixed(3)},${e.velocity.z.toFixed(3)} ${e.onGround ? "G" : "-"} ${keysOn(bot.controlState as unknown as Record<string, boolean>)} / ${guardOf ? keysOn(guardOf.real() as unknown as Record<string, boolean>) : "?"} ${guardOf?.except() ?? ""}${guardOf?.blocking() ? " B" : ""}${inLava ? " LAVA" : ""}`);
        if (lavaAt === null && ring.length > 600) ring.shift();
        if (inLava && lavaAt === null) lavaAt = ring.length - 1;
      };
      const onReactionRec = (d: { name: string }): void => note(`reaction start: ${d.name}`);
      const onReactionEnd = (d: { name: string; outcome?: string }): void => note(`reaction end: ${d.name} ${String(d.outcome ?? "").slice(0, 120)}`);
      const onGuardRec = (x: unknown): void => note(`guard: ${String(x)}`);
      const onHurtRec = (e: { id?: number }): void => {
        if (e?.id === bot.entity?.id) note(`hurt: ${bot.health.toFixed(1)}`);
      };
      const clientRec = (bot as unknown as { _client: { on: (e: string, f: (p: Record<string, unknown>) => void) => void; removeListener: (e: string, f: (p: Record<string, unknown>) => void) => void } })._client;
      const onVelRec = (p: Record<string, unknown>): void => {
        if (p.entityId === bot.entity?.id) note(`server velocity ${JSON.stringify(p.velocity ?? { x: p.velocityX, y: p.velocityY, z: p.velocityZ })}`);
      };
      const mobRec = setInterval(() => {
        if (!bot.entity) return;
        const near = Object.values(bot.entities).filter((e) => e !== bot.entity && e.position && e.position.distanceTo(bot.entity.position) < 12 && e.type !== "object" && e.type !== "orb").map((e) => `${e.name} ${e.position.distanceTo(bot.entity.position).toFixed(1)}`);
        if (near.length) note(`near: ${near.join(", ")}`);
      }, 1000);
      if (TICKS) {
        bot.on("physicsTick", onTickRec);
        bot.on("reaction_start" as never, onReactionRec as never);
        bot.on("reaction_end" as never, onReactionEnd as never);
        bot.on("lava_guard" as never, onGuardRec as never);
        bot.on("entityHurt", onHurtRec as never);
        clientRec.on("entity_velocity", onVelRec);
      } else clearInterval(mobRec);
      const sampler = setInterval(() => {
        if (!bot.entity || bot.health <= 0) return;
        const p = bot.entity.position;
        if ((bot.entity as unknown as { isInLava?: boolean }).isInLava) {
          harm.lavaSamples += 1;
          harm.firstLava ??= Math.round((Date.now() - t0) / 1000);
        }
        if (!bot.entity.onGround) harm.fallTop = Math.max(harm.fallTop ?? p.y, p.y);
        else {
          if (harm.fallTop !== null && harm.fallTop - p.y >= 4) harm.falls.push(Math.round(harm.fallTop - p.y));
          harm.fallTop = null;
        }
        farthest = Math.max(farthest, Math.hypot(p.x - start.x, p.z - start.z));
        box.x0 = Math.min(box.x0, p.x);
        box.x1 = Math.max(box.x1, p.x);
        box.z0 = Math.min(box.z0, p.z);
        box.z1 = Math.max(box.z1, p.z);
        cells.add(cellOf(p.x, p.z));
        blocks.least = Math.min(blocks.least, carried(bot));
        const minute = Math.floor((Date.now() - t0) / 60_000);
        if (atMinute.length <= minute) atMinute.push(Math.round(Math.hypot(p.x - start.x, p.z - start.z)));
      }, 500);
      const trail: string[] = [];
      // Each walk's account: its kind (the trail line's first words), placed and dug (the profile cut there), the lava
      // bridges built in it; the hops' outcome from the search's own line after them ("the hop on ...").
      const profile = walkProfile(bot);
      const walks: Array<{ kind: string; placed: number; dug: number; bridged: number; text: string }> = [];
      const hops: Array<{ on: number; rise: number; placed: number; dug: number; bridged: number; refused: string[]; how: string }> = [];
      let bridgeLines: string[] = [];
      const allBridges: string[] = [];
      const blocks = { start: carried(bot), least: carried(bot), end: 0 };
      const onBridge = (what: string): void => {
        bridgeLines.push(String(what));
        allBridges.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${String(what).slice(0, 200)}`);
      };
      bot.on("lava_bridge" as never, onBridge as never);
      const onTrail = (...a: unknown[]): void => {
        const text = String(a[0]);
        trail.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${text}`);
        const kind = /^(walk|through|tunnel|bridge) to /.exec(text)?.[1] ?? (/^pillar of /.test(text) ? "pillar" : null);
        if (kind) {
          const cut = profile.cut();
          const placed = Number(/placed (\d+) in/.exec(cut)?.[1] ?? 0);
          const dug = Number(/dug (\d+)/.exec(cut)?.[1] ?? 0);
          const bridged = bridgeLines.reduce((n, l) => n + Number(/^bridging (\d+) over lava/.exec(l)?.[1] ?? 0), 0);
          walks.push({ kind, placed, dug, bridged, text: bridgeLines.filter((l) => /not now:|no bridge:|bridging|given up/.test(l)).map((l) => l.slice(0, 120)).join(" | ") });
          trail.push(`      [${kind}: placed ${placed}, dug ${dug}${bridged ? `, bridged ${bridged} over lava` : ""}; carried ${carried(bot)}${bridgeLines.length ? `; ${bridgeLines.map((l) => l.slice(0, 140)).join(" | ")}` : ""}]`);
          bridgeLines = [];
        }
        const hop = /^the hop on [\w-]+: (-?\d+) on, (up|down) (\d+)/.exec(text);
        if (hop) {
          const w = walks[walks.length - 1];
          const on = Number(hop[1]);
          const rise = (hop[2] === "up" ? 1 : -1) * Number(hop[3]);
          const refused = (w?.text ?? "").split(" | ").filter((l) => /not now:|no bridge:/.test(l));
          const how = on < 8 ? "nowhere" : (w?.bridged ?? 0) > 0 ? "over lava" : (w?.placed ?? 0) >= 3 && rise >= 3 ? "tower" : (w?.dug ?? 0) >= 3 ? "tunnel" : "walk";
          hops.push({ on, rise, placed: w?.placed ?? 0, dug: w?.dug ?? 0, bridged: w?.bridged ?? 0, refused, how });
        }
      };
      bot.on("fortress_search" as never, onTrail as never);
      const cost = { decisions: 0, inputTokens: 0, outputTokens: 0 };
      const stop = new AbortController();
      if (MODEL) {
        const config = loadBrainConfig();
        const llm = new OpenAiClient({ apiKey: config.apiKey, model: config.model, ...(config.reasoningEffort ? { reasoningEffort: config.reasoningEffort } : {}) });
        setSearchNavigator(bot, new ModelNavigator({ llm, signal: stop.signal, count: (usage) => {
          cost.decisions += 1;
          cost.inputTokens += usage.inputTokens;
          cost.outputTokens += usage.outputTokens;
        }, trace: () => undefined }));
      }
      const results: Array<Partial<FindFortressResult> & { error?: string }> = [];
      let found: FindFortressResult | null = null;
      if (REFLEXES) arena.body.reflexes.start();
      try {
        while ((Date.now() - t0) / 1000 < SECONDS - 15 && harm.deaths === 0) {
          const left = SECONDS - (Date.now() - t0) / 1000;
          try {
            const options = { maxSeconds: Math.max(10, Math.min(110, Math.floor(left))), ...(DIRECTION && results.length === 0 ? { direction: DIRECTION } : {}) };
            let r: FindFortressResult;
            if (REFLEXES) {
              const p = await arena.body.runProgram(`return await mc.findFortress(${JSON.stringify(options)});`, { timeoutMs: options.maxSeconds * 1000 + 15000, standstill: false });
              if (p.status !== "ok") {
                results.push({ error: `${p.status}: ${String(p.error?.message ?? "").slice(0, 120)}` });
                if (bot.health <= 0 || harm.deaths > 0) break;
                await sleep(1500);
                continue;
              }
              r = p.value as FindFortressResult;
            } else r = await findFortress(arena.body.context(), options);
            results.push(r);
            if (r.found) {
              found = r;
              break;
            }
          } catch (error) {
            results.push({ error: error instanceof Error ? error.message.slice(0, 160) : String(error) });
            await sleep(1000);
          }
        }
      } finally {
        clearInterval(sampler);
        bot.removeListener("death", onDeath);
        clearInterval(mobRec);
        if (TICKS) {
          bot.removeListener("physicsTick", onTickRec);
          bot.removeListener("reaction_start" as never, onReactionRec as never);
          bot.removeListener("reaction_end" as never, onReactionEnd as never);
          bot.removeListener("lava_guard" as never, onGuardRec as never);
          bot.removeListener("entityHurt", onHurtRec as never);
          clientRec.removeListener("entity_velocity", onVelRec);
          if (OUT && lavaAt !== null) {
            fs.mkdirSync(OUT, { recursive: true });
            const from = Math.max(0, lavaAt - 300);
            fs.writeFileSync(path.join(OUT, `${LABEL}_${column.x}_${column.z}_lava.txt`), `--- notes\n${notes.join("\n")}\n--- ticks (the first lava touch at line ${lavaAt - from + 1})\n${ring.slice(from, lavaAt + 100).join("\n")}\n`);
          }
        }
        if (REFLEXES) {
          arena.body.reflexes.stop();
          await arena.body.reflexes.settled();
        }
        stop.abort();
        setSearchNavigator(bot, null);
        bot.removeListener("fortress_search" as never, onTrail as never);
        bot.removeListener("lava_bridge" as never, onBridge as never);
        profile.stop();
      }
      blocks.end = carried(bot);
      const count = (list: Array<{ how: string }>, how: string): number => list.filter((h) => h.how === how).length;
      const sum = <T,>(list: T[], f: (t: T) => number): number => list.reduce((n, t) => n + f(t), 0);
      const vantage = walks.filter((w) => w.kind === "walk");
      const p = bot.entity.position;
      const record = {
        label: LABEL,
        start: column,
        at: { x: Math.floor(start.x), y: Math.floor(start.y), z: Math.floor(start.z) },
        nearestFortress: nearest,
        seconds: Math.round((Date.now() - t0) / 1000),
        found: found ? { block: found.block, at: found.at, distance: found.distance } : null,
        farthest: Math.round(farthest),
        end: Math.round(Math.hypot(p.x - start.x, p.z - start.z)),
        box: `${Math.round(box.x1 - box.x0)} by ${Math.round(box.z1 - box.z0)}`,
        cells: cells.size,
        offByMinute: atMinute,
        walked: results.reduce((n, r) => n + (r.walked ?? 0), 0),
        calls: results.length,
        turns: trail.filter((l) => / turns after /.test(l)).length,
        backs: trail.filter((l) => /to the area R /.test(l)).length,
        runs: trail.filter((l) => /a straight run /.test(l)).length,
        runEnds: trail.filter((l) => /the straight run .* ends after/.test(l)).map((l) => l.replace(/^[\d.]+ /, "").slice(0, 120)),
        decisions: trail.reduce((n, l) => n + Number(/decisions (\d+) \(/.exec(l)?.[1] ?? 0), 0),
        vantageBridges: knobs ? knobs.vantageBridges : "none (the line)",
        reflexes: REFLEXES,
        fireResistance: FIRE,
        harm: { lavaSamples: harm.lavaSamples, firstLava: harm.firstLava, deaths: harm.deaths, falls: harm.falls },
        hops: { n: hops.length, overLava: count(hops, "over lava"), tower: count(hops, "tower"), tunnel: count(hops, "tunnel"), walk: count(hops, "walk"), nowhere: count(hops, "nowhere"), placed: sum(hops, (h) => h.placed), dug: sum(hops, (h) => h.dug), bridged: sum(hops, (h) => h.bridged), refused: hops.flatMap((h) => h.refused).slice(0, 4) },
        walksToFloors: { n: vantage.length, overLava: vantage.filter((w) => w.bridged > 0).length, placed: sum(vantage, (w) => w.placed), dug: sum(vantage, (w) => w.dug), bridged: sum(vantage, (w) => w.bridged) },
        pillars: { n: walks.filter((w) => w.kind === "pillar").length, placed: sum(walks.filter((w) => w.kind === "pillar"), (w) => w.placed) },
        lavaBridges: { built: allBridges.filter((l) => / bridging \d+ over lava/.test(l)).length, blocks: allBridges.reduce((n, l) => n + Number(/ bridging (\d+) over lava/.exec(l)?.[1] ?? 0), 0), givenUp: allBridges.filter((l) => / bridge given up/.test(l)).length, refused: allBridges.filter((l) => /not now:|no bridge:/.test(l)).length },
        blocks,
        ...(MODEL ? { cost } : {}),
        ends: results.map((r) => (r.error ? `error ${r.error.slice(0, 60)}` : `${r.found ? "found" : r.stoppedBecause} ${r.seconds} s ${r.walked}`))
      };
      const line = `CIRCLE13K ${JSON.stringify(record)}`;
      lines.push(line);
      console.log(line);
      if (OUT) {
        fs.mkdirSync(OUT, { recursive: true });
        fs.writeFileSync(path.join(OUT, `${LABEL}_${column.x}_${column.z}.trail.txt`), `${line}\n${trail.join("\n")}\n--- lava_bridge\n${allBridges.join("\n")}\n`);
      }
    });
  }
});
