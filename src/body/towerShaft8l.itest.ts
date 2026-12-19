// Round 8l on the server: z3a-s1's fall (2026-11-23, on the line 71028ef, 8b's turns of 30 degrees a tick, 45 in a
// jump). mc.goTo({x:-2870, y:80, z:16191}, {range: 3}) towered the pathfinder up its own column through the rock
// (-2870, *, 16190) from the floor of a cave (y 26) to y 46. There a tower step's jump came down again without its
// block (the second miss in that column: at 45 too), the plugin planned again with the bot still in the air, and the
// bot walked (forward, sprint) off its tower's top: the stone on the +x side, it went +z into the shaft open beside its
// tower (-2870, 26..47, 16191), fell 20 to the cave's floor and died (13.9 health).
// The ground is the run's own (testing/fixtures/sites/8l-z3a-shaft.json.gz, read from server 1's world after the
// run, its two columns of cobblestone in it), laid in place (siteFixture.ts laySite); the run's goal and range.
// Cases (SHAFT8L_START, default all three):
//   "top": the bot where the fall began, on its tower's top (feet at 46, x 0.2 off the middle toward the stone, as in
//          the run), the two cells over the head dug, as the ground was left;
//   "low": 5 lower in its column, the rock over it as before the run dug it: 5 tower steps up to that top;
//   "miss": "top", and the first tower place into (-2870, 46, 16190) misses as the run's did: the plugin's
//          bot.placeBlock fails at the top of the jump (the click after the jump's window), the plugin plans again.
// SHAFT8L_REPS (default 2) runs of each. SHAFT8L_HEALTH (11j): the health the walk is at (the run's 13.9: the fall of 20
// kills), the food under 18 (no regeneration); default full. SHAFT8L_LAG_MS: the event loop held that long every 50 ms. The presenter as in
// the run (on) unless MC_COSMETICS says otherwise.
// Asserted: no fall (the feet never more than 1 under where they started); in "top" and "low" no block the bot itself
// placed in this case dug away again (the owner, 2026-11-23: going up, it "sometimes digs the block under himself
// again").
// Recorded: each path the plugin took (its first nodes), its resets and why, every jump that came down where it left,
// each dig (where the feet were, and whether it was a block of its own) and each block of its own (where the feet were
// when it appeared: under its top is a place that came late in the jump), the ticks round a fall. SHAFT8L_OUT: a JSON
// lines file for the record.
// Needs a running server (npm run server:up).
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { goTo, stopNavigation } from "./nav";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";

// The run's presenter (the agent's default); the runner's own default is off.
if (process.env.MC_COSMETICS === undefined) process.env.MC_COSMETICS = "on";

let arena: Arena;
const h = arenaHelpers(() => arena);
const SITE = readSite("8l-z3a-shaft");
const K = SITE.kept;
const STARTS = (process.env.SHAFT8L_START ?? "top,low,miss").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.SHAFT8L_REPS ?? 2));
const HEALTH = Number(process.env.SHAFT8L_HEALTH ?? 20);
const LAG_MS = Number(process.env.SHAFT8L_LAG_MS ?? 0);
const OUT = process.env.SHAFT8L_OUT ?? "";
/** The tower's column (its top block at 45 when the fall began), the shaft open beside it. */
const TOWER = { x: -2870, z: 16190, top: 45 };
const SHAFT = { x: -2870, z: 16191 };
/** The run's own goal and range. */
const GOAL = new Vec3(-2870, 80, 16191);
const RANGE = 3;
/** A case ends this long after its start, or once the feet stand this many over where they began. */
const CASE_MS = 40000;
const CLIMBED = 6;
const ow = (c: string): Promise<string> => h.run(c);
const fmt = (p: { x: number; y: number; z: number }): string => `${p.x.toFixed(1)} ${p.y.toFixed(1)} ${p.z.toFixed(1)}`;

before(async () => {
  if (LAG_MS > 0) {
    setInterval(() => {
      const until = Date.now() + LAG_MS;
      while (Date.now() < until) {
        // busy: the loop held, as the agent's work holds it
      }
    }, 50).unref();
  }
  arena = await openArena("ShaftBot");
  arena.bot.on("error", () => undefined);
}, { timeout: 120000 });

after(async () => {
  await unloadSite(ow, SITE).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await Promise.race([arena?.close(), sleep(10000)]);
  setTimeout(() => process.exit(process.exitCode ?? 0), 15000).unref();
}, { timeout: 60000 });

async function fillOk(lo: Vec3, hi: Vec3, block: string): Promise<void> {
  for (let attempt = 0; attempt < 60; attempt++) {
    const out = await ow(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(out)) return;
    await sleep(100);
  }
  throw new Error(`fill ${block} did not take`);
}

interface Outcome {
  fell: boolean;
  lowest: number;
  highest: number;
  ended: string;
  missed: string | null;
  paths: string[];
  resets: string[];
  misses: string[];
  placed: string[];
  dug: string[];
  /**
   * Blocks the bot placed in this case and dug again (they went), the digs it began of them (vanilla.ts may refuse
   * one), and blocks of its own that appeared with the feet under their top.
   */
  ownDug: string[];
  ownDigCalls: string[];
  late: string[];
  /** vanilla.ts digsTowerFloor's refusals (8l): the plugin's dig of the block under the feet for a tower step into its cell. */
  kept: string[];
  digs: string[];
  ticks: string[];
}

/** One case: the bot at `feet`, the goal as the run's, watched until it ends, falls or has climbed. */
async function runCase(feet: Vec3, missAt: Vec3 | null): Promise<Outcome> {
  const bot = arena.bot;
  await ow(`tp ${bot.username} ${feet.x} ${feet.y} ${feet.z} 0 60`);
  await eventually(() => bot.entity.position.distanceTo(feet) < 0.3 && bot.entity.onGround, "the bot on its tower", 20000);
  await eventually(() => bot.blockAt(new Vec3(SHAFT.x, TOWER.top + 1, SHAFT.z))?.name === "air", "the shaft beside the tower's top", 10000);
  await sleep(2500);
  const out: Outcome = { fell: false, lowest: feet.y, highest: feet.y, ended: "", missed: null, paths: [], resets: [], misses: [], placed: [], dug: [], ownDug: [], ownDigCalls: [], late: [], kept: [], digs: [], ticks: [] };
  const own = new Set<string>();
  const t0 = Date.now();
  const clock = (): string => `${((Date.now() - t0) / 1000).toFixed(2)} s`;
  const feetNow = (): string => `feet ${bot.entity.position.y.toFixed(2)}${bot.entity.onGround ? "" : " in the air"}`;
  const keys = (): string => (["forward", "back", "left", "right", "jump", "sprint", "sneak"] as const).filter((k) => bot.controlState[k]).map((k) => k[0]).join("") || "-";
  let tookOffAt: number | null = null;
  let fallTicks = -1;
  const onTick = (): void => {
    const p = bot.entity.position;
    out.lowest = Math.min(out.lowest, p.y);
    if (bot.entity.onGround) {
      out.highest = Math.max(out.highest, p.y);
      if (tookOffAt !== null && Math.abs(p.y - tookOffAt) < 0.05) out.misses.push(`a jump from ${fmt(p)} came down where it left`);
      tookOffAt = null;
    } else if (tookOffAt === null && bot.entity.velocity.y > 0.3) tookOffAt = Math.round(p.y * 100) / 100;
    out.ticks.push(`${fmt(p)} ${bot.entity.onGround ? "g" : "a"} ${keys()} yaw ${((bot.entity.yaw * 180) / Math.PI).toFixed(0)} pitch ${((bot.entity.pitch * 180) / Math.PI).toFixed(0)}`);
    if (out.ticks.length > 160 && fallTicks < 0) out.ticks.shift();
    if (!out.fell && p.y < feet.y - 3) {
      out.fell = true;
      fallTicks = 0;
    }
    if (fallTicks >= 0) fallTicks++;
  };
  const onPath = (r: { status: string; path: Array<{ x: number; y: number; z: number; toBreak?: unknown[]; toPlace?: unknown[] }> }): void => {
    const nodes = r.path
      .slice(0, 5)
      .map((n) => `${Math.floor(n.x)} ${Math.floor(n.y)} ${Math.floor(n.z)}${n.toBreak?.length ? ` dig${n.toBreak.length}` : ""}${n.toPlace?.length ? ` place${n.toPlace.length}` : ""}`)
      .join(" > ");
    const text = `${r.status}: ${nodes}`;
    const last = out.paths[out.paths.length - 1];
    if (!last || !last.endsWith(text)) out.paths.push(`${bot.entity.onGround ? "" : "(in the air) "}${fmt(bot.entity.position)} ${text}`);
  };
  const onKept = (what: string): void => void out.kept.push(`${what} at ${clock()}, ${feetNow()}`);
  const onReset = (reason: string): void => void out.resets.push(`${reason} at ${fmt(bot.entity.position)}${bot.entity.onGround ? "" : " (in the air)"}`);
  const onBlock = (old: { position: Vec3; name: string } | null, now: { position: Vec3; name: string } | null): void => {
    if (!old || !now || Math.abs(now.position.x - feet.x) > 2.5 || Math.abs(now.position.z - feet.z) > 2.5) return;
    const at = `${now.position.x} ${now.position.y} ${now.position.z}`;
    if (old.name === "air" && now.name !== "air") {
      out.placed.push(`${now.name} ${at}`);
      own.add(at);
      // Appeared with the feet under its top, in its column: the place came after the jump's window (the server takes
      // it and sets the bot on top of it).
      const p = bot.entity.position;
      if (Math.floor(p.x) === now.position.x && Math.floor(p.z) === now.position.z && p.y < now.position.y + 1 - 0.01 && p.y > now.position.y - 0.5) out.late.push(`${at} at ${clock()}, ${feetNow()}`);
    } else if (old.name !== "air" && now.name === "air") {
      out.dug.push(`${old.name} ${at}`);
      if (own.has(at)) out.ownDug.push(`${old.name} ${at} at ${clock()}, ${feetNow()}`);
    }
  };
  // Every dig called (the plugin's and the body's): where the feet were, and whether it is a block of its own.
  const rawDig = bot as unknown as { dig: (block: { position?: Vec3; name?: string } | null, ...rest: unknown[]) => Promise<void> };
  const dig = rawDig.dig;
  rawDig.dig = (block, ...rest) => {
    if (block?.position) {
      const at = `${block.position.x} ${block.position.y} ${block.position.z}`;
      const line = `${block.name ?? "?"} ${at} at ${clock()}, ${feetNow()}`;
      out.digs.push(line);
      if (own.has(at)) out.ownDigCalls.push(line);
    }
    return dig.call(bot, block, ...rest);
  };
  // "miss": the first place into `missAt` fails at the top of its jump, as a click after the jump's window does.
  const raw = bot as unknown as { placeBlock: (ref: { position: Vec3 }, face: Vec3) => Promise<void> };
  const placeBlock = raw.placeBlock;
  if (missAt) {
    raw.placeBlock = async (ref, face) => {
      if (out.missed === null && ref.position.plus(face).equals(missAt)) {
        out.missed = "pending";
        const until = Date.now() + 1500;
        while (Date.now() < until && !bot.entity.onGround && bot.entity.velocity.y > 0) await new Promise<void>((r) => bot.once("physicsTick", () => r()));
        out.missed = `at ${fmt(bot.entity.position)}${bot.entity.onGround ? "" : " (in the air)"}`;
        throw new Error("the place missed (8l: the run's click after the jump's window)");
      }
      return placeBlock.call(bot, ref, face);
    };
  }
  bot.on("physicsTick", onTick);
  bot.on("path_update" as never, onPath as never);
  bot.on("path_reset" as never, onReset as never);
  bot.on("tower_floor_kept" as never, onKept as never);
  bot.on("blockUpdate", onBlock as never);
  const control = new AbortController();
  const began = Date.now();
  let ended: string | null = null;
  const walk = goTo(arena.body.context(control.signal), GOAL, { range: RANGE, timeoutMs: CASE_MS }).then(
    (r) => `goTo ended at ${fmt(r.position)}, ${r.distance.toFixed(1)} off`,
    (e: unknown) => `goTo threw: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300)
  );
  void walk.then((t) => (ended = t));
  try {
    while (ended === null && Date.now() - began < CASE_MS + 5000) {
      if (out.fell && bot.entity.onGround) break;
      if (bot.entity.onGround && bot.entity.position.y >= feet.y + CLIMBED) break;
      await sleep(50);
    }
    out.ended = ended ?? (out.fell ? "fell" : bot.entity.position.y >= feet.y + CLIMBED ? `climbed ${CLIMBED}` : "the case's time");
    control.abort();
    stopNavigation(bot);
    await Promise.race([walk, sleep(5000)]);
    await sleep(500);
  } finally {
    raw.placeBlock = placeBlock;
    rawDig.dig = dig;
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("path_update" as never, onPath as never);
    bot.removeListener("path_reset" as never, onReset as never);
    bot.removeListener("tower_floor_kept" as never, onKept as never);
    bot.removeListener("blockUpdate", onBlock as never);
  }
  return out;
}

/** Where the fall began: x -2869.3 (0.2 off the middle toward the stone on +x), the feet on the top block. */
const TOP = new Vec3(TOWER.x + 0.7, TOWER.top + 1, TOWER.z + 0.5);
const STARTS_AT: Record<string, { feet: Vec3; missAt: Vec3 | null; prepare: () => Promise<void>; what: string }> = {
  top: { feet: TOP, missAt: null, prepare: async () => undefined, what: "from its tower's top (the fall's start)" },
  low: {
    feet: TOP.offset(0, -5, 0),
    missAt: null,
    // The cells over the head as the rock was before the run dug them.
    prepare: async () => {
      await fillOk(new Vec3(TOWER.x, TOWER.top - 4, TOWER.z), new Vec3(TOWER.x, TOWER.top - 3, TOWER.z), "air");
      await fillOk(new Vec3(TOWER.x, TOWER.top - 2, TOWER.z), new Vec3(TOWER.x, TOWER.top + 3, TOWER.z), "stone");
    },
    what: "from 5 under its tower's top"
  },
  miss: { feet: TOP, missAt: new Vec3(TOWER.x, TOWER.top + 1, TOWER.z), prepare: async () => undefined, what: "from its tower's top, the first tower place there missing at the jump's top (the run's)" }
};

for (const name of STARTS.filter((n) => n !== "walkoff")) {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`${name} #${rep}: goTo the run's goal ${STARTS_AT[name]?.what ?? name}; the shaft open beside the tower, no fall`, { timeout: 240000 }, async (t) => {
      const s = STARTS_AT[name];
      assert.ok(s, `no start ${name}`);
      await arena.reset();
      const began = Date.now();
      const sent = await laySite(ow, SITE);
      await ow(`kill @e[type=!minecraft:player,x=${K.x0},y=${K.y0},z=${K.z0},dx=${K.x1 - K.x0},dy=${K.y1 - K.y0 + 30},dz=${K.z1 - K.z0}]`);
      await s.prepare();
      t.diagnostic(`the site laid in ${((Date.now() - began) / 1000).toFixed(1)} s (${sent} commands)`);
      await h.give("stone_pickaxe", 1);
      await h.give("cobblestone", 57);
      if (HEALTH < 20) {
        // 11j: the run's health (13.9: a fall of 20 kills), no regeneration (the food under 18); the resistance after it
        // keeps a fall measured, not died of (the body's guard weighs a fall by the health and the armour, not by effects).
        await arena.cmd("effect give {bot} minecraft:hunger 10 255 true");
        await eventually(() => arena.bot.food <= 17, "food 17", 20000);
        await arena.cmd("effect clear {bot} minecraft:hunger");
        await arena.cmd(`damage {bot} ${(arena.bot.health - HEALTH).toFixed(1)} minecraft:out_of_world`);
        await eventually(() => Math.abs(arena.bot.health - HEALTH) < 0.6, `health ${HEALTH}`, 5000);
        await arena.cmd("effect give {bot} minecraft:resistance 120 4 true");
      } else {
        await arena.cmd("effect give {bot} minecraft:resistance 120 4 true");
        await arena.cmd("effect give {bot} minecraft:saturation 120 0 true");
      }
      const o = await runCase(s.feet, s.missAt);
      t.diagnostic(`${name} #${rep}${LAG_MS ? ` (the loop held ${LAG_MS} ms every 50)` : ""}: ${o.fell ? "FELL" : "no fall"}; feet from ${s.feet.y} to lowest ${o.lowest.toFixed(1)}, highest on the ground ${o.highest.toFixed(1)}; ${o.ended}${o.missed ? `; the place missed ${o.missed}` : ""}`);
      t.diagnostic(`paths: ${o.paths.join(" | ") || "none"}`);
      t.diagnostic(`resets: ${o.resets.join(", ") || "none"}; jumps that came down where they left: ${o.misses.length}${o.misses.length ? ` (${o.misses.join("; ")})` : ""}`);
      t.diagnostic(`placed: ${o.placed.join(", ") || "none"}; dug: ${o.dug.join(", ") || "none"}`);
      t.diagnostic(`blocks of its own dug: ${o.ownDug.length}${o.ownDug.length ? ` (${o.ownDug.join("; ")})` : ""}; digs of them begun: ${o.ownDigCalls.length}${o.ownDigCalls.length ? ` (${o.ownDigCalls.join("; ")})` : ""}; its blocks that appeared with the feet under their top: ${o.late.length}${o.late.length ? ` (${o.late.join("; ")})` : ""}; digs of the block under the feet kept from a tower step: ${o.kept.length}${o.kept.length ? ` (${o.kept.join("; ")})` : ""}`);
      t.diagnostic(`digs: ${o.digs.join("; ") || "none"}`);
      if (OUT) fs.appendFileSync(OUT, `${JSON.stringify({ case: name, rep, lagMs: LAG_MS, fell: o.fell, lowest: o.lowest, highest: o.highest, ended: o.ended, missed: o.missed, misses: o.misses.length, placed: o.placed.length, ownDug: o.ownDug, ownDigCalls: o.ownDigCalls, late: o.late, kept: o.kept, digs: o.digs, resets: o.resets, paths: o.paths })}
`);
      if (o.fell || o.missed) for (const line of o.ticks.slice(o.fell ? -90 : 0, o.fell ? undefined : 60)) t.diagnostic(`  ${line}`);
      if (s.missAt) assert.ok(o.missed && o.missed !== "pending", `the miss was not made (${o.missed ?? "no place into the cell"})`);
      assert.ok(o.lowest >= s.feet.y - 1, `fell: from ${s.feet.y} to ${o.lowest.toFixed(1)} (${o.ended})`);
      if (!s.missAt) assert.deepEqual(o.ownDug, [], `dug blocks of its own on the way up: ${o.ownDug.join("; ")}`);
    });
  }
}

// 11j: "walkoff" (SHAFT8L_START=walkoff): the run's last keys alone, from its tower's top: forward and sprint toward +z into
// the shaft beside it, pressed from a timer every 50 ms for 12 ticks' time (a walk's keys between two ticks), then none.
// At the run's health (SHAFT8L_HEALTH=13.9) the fall of 20 kills: never off the top (the body's guard). Measured: the lowest
// feet. Asserted: no fall.
if (STARTS.includes("walkoff")) {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`walkoff #${rep}: the run's keys from its tower's top toward the shaft at health ${HEALTH}: no fall`, { timeout: 240000 }, async (t) => {
      const bot = arena.bot;
      await arena.reset();
      await laySite(ow, SITE);
      await ow(`kill @e[type=!minecraft:player,x=${K.x0},y=${K.y0},z=${K.z0},dx=${K.x1 - K.x0},dy=${K.y1 - K.y0 + 30},dz=${K.z1 - K.z0}]`);
      await arena.cmd("effect give {bot} minecraft:hunger 10 255 true");
      await eventually(() => bot.food <= 17, "food 17", 20000);
      await arena.cmd("effect clear {bot} minecraft:hunger");
      if (HEALTH < 20) {
        await arena.cmd(`damage {bot} ${(bot.health - HEALTH).toFixed(1)} minecraft:out_of_world`);
        await eventually(() => Math.abs(bot.health - HEALTH) < 0.6, `health ${HEALTH}`, 5000);
      }
      await arena.cmd("effect give {bot} minecraft:resistance 120 4 true");
      await ow(`tp ${bot.username} ${TOP.x} ${TOP.y} ${TOP.z} 0 0`);
      await eventually(() => bot.entity.position.distanceTo(TOP) < 0.3 && bot.entity.onGround, "the bot on its tower", 20000);
      await eventually(() => bot.blockAt(new Vec3(SHAFT.x, TOWER.top + 1, SHAFT.z))?.name === "air", "the shaft beside the tower's top", 10000);
      await sleep(1500);
      let lowest = bot.entity.position.y;
      const onTick = (): void => {
        lowest = Math.min(lowest, bot.entity.position.y);
      };
      const stops: string[] = [];
      const onStop = (w: string): void => void stops.push(String(w).slice(0, 160));
      bot.on("physicsTick", onTick);
      bot.on("lava_guard" as never, onStop as never);
      try {
        const until = Date.now() + 12 * 50;
        while (Date.now() < until) {
          // +z: mineflayer's yaw pi (its forward is (-sin, -cos)).
          await bot.look(Math.PI, 0, true);
          bot.setControlState("forward", true);
          bot.setControlState("sprint", true);
          await sleep(50);
        }
        bot.clearControlStates();
        await sleep(3000);
      } finally {
        bot.removeListener("physicsTick", onTick);
        bot.removeListener("lava_guard" as never, onStop as never);
        bot.clearControlStates();
      }
      const fell = lowest < TOP.y - 3;
      t.diagnostic(`walkoff #${rep} at health ${bot.health.toFixed(1)}: ${fell ? "FELL" : "no fall"}; feet from ${TOP.y} to lowest ${lowest.toFixed(1)}; the guard: ${stops.join(" | ") || "none"}`);
      assert.ok(!fell, `fell: from ${TOP.y} to ${lowest.toFixed(1)}`);
    });
  }
}
