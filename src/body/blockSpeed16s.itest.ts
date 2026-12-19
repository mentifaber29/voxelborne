// Round 16s on the server (docs/phases/16s.md): soul sand's and honey's speed factor as 1.21.11 applies it (blockSpeed.ts),
// each part with the knob off (the line: prismarine-physics applies none for 1.21.11) and on (the fix).
//  - speeds: in the arena, a runway of stone, soul sand, honey block or soul soil; the bot walks, sprints and sprint-jumps
//    east by its keys; its speed read twice, the client's and the server's (`data get entity ... Pos`, what the server took),
//    beside the game's value (blockSpeed.ts: walking 0.098 / (1 - 0.546 f) a tick, sprinting 0.1274 / (1 - 0.546 f));
//    the server's corrections of the bot's position (forcedMove) and the gap of the two positions at rest after each;
//  - soulspeed: soul sand with Soul Speed III boots (the server's movement_efficiency 1: no factor), the attributes as sent;
//  - valley: the soul sand valley over the lava sea where z10c-s2 died (the fixture 10h-z10c-sand, its two shelf cells laid
//    again as 10h does): (row) a straight run east by the keys along z 1821 from the shelf above, soul sand and soil, the
//    speed on each; (rim) a sprint south by the keys down to the death shelf's rim over the lava sea 9 below, the lava
//    guard's stop; (goto) nav's goTo from the shelf above to the death shelf. In each: the lava guard's own one-tick preview
//    (lavaGuard.ts followWay, the keys the physics gets next) against the tick that follows, every tick; the lava ticks;
//    the server's corrections and the gap at the end.
// BS16S: a comma list of the parts (speeds, soulspeed, valley), all by default. BS16S_ARMS: line,fix (default both).
// Run: npx tsx tools/coordinator/lockrun.ts 10 "16s speeds" --limit 20 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/blockSpeed16s.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { blockSpeedKnobs } from "./blockSpeed";
import { followWay, kindsOf, lavaGuardOf, memoWorld, stateLookup, type Keys } from "./lavaGuard";
import { goTo, stopNavigation } from "./nav";
import { speedAttributeKnobs } from "./speedAttribute";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";

const PARTS = (process.env.BS16S ?? "speeds,soulspeed,valley").split(",").filter(Boolean);
const ARMS = (process.env.BS16S_ARMS ?? "line,fix").split(",").filter(Boolean) as Array<"line" | "fix">;
const EAST = -Math.PI / 2;
const SOUTH = Math.PI;
const r2 = (v: number): number => Math.round(v * 100) / 100;
const r3 = (v: number): number => Math.round(v * 1000) / 1000;

let arena: Arena;
let corrections = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);

before(async () => {
  arena = await openArena("BlockSpeed16s");
  arena.bot.on("forcedMove", () => {
    corrections++;
  });
});

after(async () => {
  blockSpeedKnobs.on = true;
  arena?.bot.clearControlStates();
  if (arena && PARTS.includes("valley")) {
    stopNavigation(arena.bot);
    await arena.cmd("gamerule spawn_mobs true").catch(() => undefined);
    await unloadSite(nether, readSite(SITE)).catch(() => undefined);
    await arena.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
    await sleep(1500);
  }
  await arena?.close();
});

const setArm = (arm: "line" | "fix"): void => {
  blockSpeedKnobs.on = arm === "fix";
};

async function serverPos(): Promise<Vec3> {
  const out = await arena.cmd("data get entity {bot} Pos");
  const m = /\[(-?[\d.E-]+)d, (-?[\d.E-]+)d, (-?[\d.E-]+)d\]/.exec(out);
  if (!m) throw new Error(`no position in "${out}"`);
  return new Vec3(Number(m[1]), Number(m[2]), Number(m[3]));
}

/** The client's and the server's position at rest, apart. */
async function gapAtRest(): Promise<number> {
  await sleep(800);
  const s = await serverPos();
  return r3(s.distanceTo(arena.bot.entity.position));
}

// ---- speeds ---------------------------------------------------------------------------------------------------------------

/** The game's speeds (blocks a second): walking and sprinting by the factor; sprint-jumping on prismarine's jump with the factor. */
const GAME: Record<string, Record<string, number>> = {
  stone: { walk: 4.317, sprint: 5.612, "sprint-jump": 7.18 },
  soul_sand: { walk: 2.508, sprint: 3.26, "sprint-jump": 3.19 },
  // Honey's jump factor 0.5 (the game jumps half as high on it; prismarine not: docs/phases/16s.md): no game value for the jumps.
  honey_block: { walk: 2.508, sprint: 3.26, "sprint-jump": NaN },
  soul_soil: { walk: 4.317, sprint: 5.612, "sprint-jump": 7.18 }
};
const MODES: Array<{ name: string; keys: Array<"sprint" | "jump"> }> = [
  { name: "walk", keys: [] },
  { name: "sprint", keys: ["sprint"] },
  { name: "sprint-jump", keys: ["sprint", "jump"] }
];
/** The feet on the runway's top. */
const TOP: Record<string, number> = { soul_sand: -0.125, honey_block: -0.0625 };

/** The bot at the runway's west end facing east, the keys let go. */
async function westEnd(block: string): Promise<void> {
  const bot = arena.bot;
  bot.clearControlStates();
  const o = arena.origin;
  await arena.cmd(`execute in minecraft:overworld run tp {bot} ${o.x - 10.5} ${o.y + (TOP[block] ?? 0)} ${o.z + 0.5} -90 0`);
  await eventually(() => bot.entity.position.x < o.x - 9.5 && bot.entity.onGround, "the bot at the west end", 8000);
  await bot.look(EAST, 0, true);
  await sleep(400);
}

/** The speed east over `ms` after `settleMs`, the client's and the server's. */
async function speedEast(settleMs = 700, ms = 1500): Promise<{ client: number; server: number }> {
  await sleep(settleMs);
  const c0 = arena.bot.entity.position.x;
  const s0 = (await serverPos()).x;
  const t0 = Date.now();
  await sleep(ms);
  const c1 = arena.bot.entity.position.x;
  const s1 = (await serverPos()).x;
  const secs = (Date.now() - t0) / 1000;
  return { client: r2((c1 - c0) / secs), server: r2((s1 - s0) / secs) };
}

for (const arm of ARMS) {
  test(`16s speeds (${arm}): walking, sprinting, sprint-jumping on stone, soul sand, honey, soul soil`, { skip: !PARTS.includes("speeds") }, async () => {
    setArm(arm);
    const bot = arena.bot;
    const rows: string[] = [];
    for (const block of ["stone", "soul_sand", "honey_block", "soul_soil"]) {
      await arena.reset();
      const o = arena.origin;
      if (block !== "stone") assert.match(await arena.cmd(`execute in minecraft:overworld run fill ${o.x - 11} ${o.y - 1} ${o.z - 1} ${o.x + 11} ${o.y - 1} ${o.z + 1} minecraft:${block}`), /Successfully filled/);
      await eventually(() => bot.blockAt(new Vec3(o.x, o.y - 1, o.z))?.name === block, `the runway of ${block}`, 5000);
      for (const mode of MODES) {
        await westEnd(block);
        const c0 = corrections;
        bot.setControlState("forward", true);
        for (const k of mode.keys) bot.setControlState(k, true);
        const v = await speedEast(700, mode.name === "sprint-jump" ? 1600 : 1500);
        bot.clearControlStates();
        const gap = await gapAtRest();
        const game = GAME[block][mode.name];
        const row = `${arm} ${block} ${mode.name}: client ${v.client} server ${v.server} game ${Number.isNaN(game) ? "-" : game}; corrections ${corrections - c0}; gap at rest ${gap}`;
        rows.push(row);
        console.log(`MEASURE ${row}`);
        assert.equal(corrections - c0, 0, `no correction: ${row}`);
        assert.ok(gap < 0.1, `the positions agree at rest: ${row}`);
        if (mode.name === "sprint-jump") continue;
        const want = arm === "fix" ? game : GAME.stone[mode.name];
        assert.ok(Math.abs(v.client - want) <= 0.3 && Math.abs(v.server - want) <= 0.4, `${row} (want ${want})`);
      }
    }
  });
}

test("16s soulspeed: soul sand with Soul Speed III boots: the server's movement_efficiency lifts the factor", { skip: !PARTS.includes("soulspeed") }, async () => {
  const bot = arena.bot;
  for (const arm of ARMS) {
    setArm(arm);
    await arena.reset();
    const o = arena.origin;
    await arena.cmd(`execute in minecraft:overworld run fill ${o.x - 11} ${o.y - 1} ${o.z - 1} ${o.x + 11} ${o.y - 1} ${o.z + 1} minecraft:soul_sand`);
    await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots[enchantments={soul_speed:3}]");
    await eventually(() => bot.inventory.slots[8]?.name === "iron_boots", "the boots on", 5000);
    await westEnd("soul_sand");
    bot.setControlState("forward", true);
    const v = await speedEast(900, 1200);
    const attrs = (bot.entity as unknown as { attributes?: Record<string, { value: number; modifiers: Array<{ uuid: string; amount: number; operation: number }> }> }).attributes ?? {};
    bot.clearControlStates();
    const eff = attrs.movement_efficiency;
    const speedAttr = attrs["generic.movement_speed"] ?? attrs["minecraft:movement_speed"];
    console.log(`MEASURE ${arm} soul speed III on soul sand: client ${v.client} server ${v.server} (the game: factor 1 and movement_speed 0.1615: 6.97); movement_efficiency ${JSON.stringify(eff)}; movement_speed ${JSON.stringify(speedAttr)}; keys ${Object.keys(attrs).join(",")}`);
    // 16w (docs/phases/16w.md): the movement speed attribute reaches the physics now, Soul Speed's bonus with it: the game's 6.97.
    const lifted = speedAttributeKnobs.on ? 6.97 : 4.317;
    if (arm === "fix") assert.ok(Math.abs(v.client - lifted) <= 0.35, `the factor lifted (${v.client}, the game ${lifted})`);
  }
  // 16w: the boots off again: on, the valley's soul sand would give them its bonus and lift its factor (the drill's own place).
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:air");
  await eventually(() => !bot.inventory.slots[8], "the boots off", 5000);
});

// ---- valley ---------------------------------------------------------------------------------------------------------------

const SITE = "10h-z10c-sand";
/** The two cells of z10c-s2's shelf the burst took (10h's SAND.restore). */
const RESTORE = [
  { x: 1887, y: 41, z: 1821 },
  { x: 1887, y: 41, z: 1822 }
];
const FIRES = { x0: 1850, x1: 1917, y0: 30, y1: 66, z0: 1793, z1: 1853 };
let laid = false;

async function layValley(): Promise<void> {
  if (laid) return;
  const bot = arena.bot;
  stopNavigation(bot);
  bot.clearControlStates();
  await arena.cmd("gamerule spawn_mobs false");
  await arena.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5");
  const site = readSite(SITE);
  await laySite(nether, site);
  for (const b of RESTORE) await nether(`setblock ${b.x} ${b.y} ${b.z} minecraft:soul_sand`);
  for (let y = FIRES.y0; y <= FIRES.y1; y += 8) {
    for (const fire of ["fire", "soul_fire"]) await nether(`fill ${FIRES.x0} ${y} ${FIRES.z0} ${FIRES.x1} ${Math.min(FIRES.y1, y + 7)} ${FIRES.z1} minecraft:air replace minecraft:${fire}`);
  }
  laid = true;
}

async function killAbout(): Promise<void> {
  const K = readSite(SITE).kept;
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 48},y=${K.y0 - 8},z=${K.z0 - 48},dx=${K.x1 - K.x0 + 96},dy=${K.y1 - K.y0 + 40},dz=${K.z1 - K.z0 + 96}]`);
}

/** The bot at `at` in the Nether looking `yaw`, the place's chunks in, health and food full. */
async function standAt(at: { x: number; y: number; z: number }, yaw: number): Promise<void> {
  const bot = arena.bot;
  stopNavigation(bot);
  bot.clearControlStates();
  await killAbout();
  const deg = (-yaw * 180) / Math.PI + 180;
  await nether(`tp {bot} ${at.x} ${at.y} ${at.z} ${deg} 0`);
  const K = readSite(SITE).kept;
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.distanceTo(new Vec3(at.x, at.y, at.z)) < 0.1 && bot.entity.onGround, `at (${at.x}, ${at.y}, ${at.z})`, 20000);
  await eventually(() => !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)), "the place's chunks at the client", 30000);
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "health and food full", 8000);
  await bot.look(yaw, 0, true);
  await sleep(500);
}

interface Track {
  ticks: number;
  /** Ground ticks and metres across by the block under the feet. */
  on: Record<string, { ticks: number; metres: number }>;
  lavaTicks: number;
  lowest: number;
  /** The lava guard's one-tick preview against the tick: the largest miss, the ticks compared. */
  previewMiss: number;
  previewTicks: number;
  vetoes: number;
  firstVeto: string | null;
  /** The ticks the preview missed, with what differed in the tick's input from the preview's (the first few). */
  misses: string[];
  /** Ticks after the server moved the bot (its motion packet), it was hurt or a block changed near it: left out of the miss. */
  told: number;
  /** The guard's counts over the track and its keys at its end. */
  guard: string;
  /** Ticks after which a listener set the position (not the physics). */
  setAfter: number;
  /** Ticks by keys, intended>real where the guard changed them. */
  keys: Record<string, number>;
  /** nav's step guard's words, counted. */
  steps: Record<string, number>;
  stop: () => void;
}

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { PlayerState } = require(require.resolve("prismarine-physics", { paths: [require.resolve("mineflayer")] })) as { PlayerState: new (bot: unknown, control: Keys) => Record<string, unknown> };
const INPUTS = ["pos", "vel", "yaw", "pitch", "onGround", "isInWater", "isInLava", "isInWeb", "isCollidedHorizontally", "isCollidedVertically", "jumpTicks", "jumpQueued", "control"];
/** The inputs of a physics state as text, by field. */
function inputsOf(state: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of INPUTS) {
    const v = state[f] as unknown;
    out[f] = v instanceof Vec3 || (v && typeof v === "object" && "x" in (v as object)) ? `${(v as Vec3).x},${(v as Vec3).y},${(v as Vec3).z}` : JSON.stringify(v);
  }
  return out;
}

/**
 * Follows the bot tick by tick: after each physics tick (after every listener and the guard's own decision: the emit wrapped
 * outside the guard's) the guard's preview of the next tick (followWay with the keys the physics gets) is made; the tick that
 * follows is compared with it.
 */
function track(): Track {
  const bot = arena.bot;
  const guard = lavaGuardOf(bot);
  const k = kindsOf(bot.registry);
  const stateAt = stateLookup(bot);
  const sim = bot.physics as unknown as Parameters<typeof followWay>[1];
  const t: Track = { ticks: 0, on: {}, lavaTicks: 0, lowest: Infinity, previewMiss: 0, previewTicks: 0, vetoes: 0, firstVeto: null, misses: [], told: 0, guard: "", setAfter: 0, keys: {}, steps: {}, stop: () => undefined };
  let predicted: Vec3 | null = null;
  let predictedInputs: Record<string, string> | null = null;
  let last = bot.entity.position.clone();
  // The tick's own input: the last simulation outside the tick's event (mineflayer simulates, applies, then emits).
  const physics = bot.physics as unknown as { simulatePlayer: (s: Record<string, unknown>, w: unknown) => unknown };
  const simulate = physics.simulatePlayer;
  let inEmit = false;
  let tickInputs: Record<string, string> | null = null;
  // The server's motion of the bot's own entity between two ticks (an input no preview can know), and its hurts.
  let told: string | null = null;
  const client = bot._client as unknown as { on: (e: string, f: (p: { entityId?: number; velocity?: unknown }) => void) => void; removeListener: (e: string, f: unknown) => void };
  const onVelocity = (p: { entityId?: number; velocity?: unknown }): void => {
    if (p.entityId === bot.entity?.id) told = `the server's motion ${JSON.stringify(p.velocity ?? p)}`;
  };
  client.on("entity_velocity", onVelocity);
  let health = bot.health;
  const onHealth = (): void => {
    if (bot.health < health) told = `${told ? `${told}, ` : ""}hurt ${r2(health - bot.health)}`;
    health = bot.health;
  };
  bot.on("health", onHealth);
  // A block changed near the bot between two ticks (the walk's own digging or placing): the world the preview read is not
  // the tick's.
  const onBlock = (old: { name?: string; position?: Vec3 } | null, now: { name?: string; position?: Vec3 } | null): void => {
    const at = now?.position ?? old?.position;
    if (at && at.distanceTo(bot.entity.position) < 4 && old?.name !== now?.name) told = `${told ? `${told}, ` : ""}${old?.name} -> ${now?.name} at ${at}`;
  };
  bot.on("blockUpdate", onBlock as never);
  // nav's step guard (5j, 7b: a step that would miss its landing): what it said.
  const onStep = (why: string): void => {
    const said = why.replace(/^at [-\d.]+,[-\d.]+,[-\d.]+: /, "");
    t.steps[said] = (t.steps[said] ?? 0) + 1;
  };
  bot.on("step_held" as never, onStep as never);
  const stats0 = guard?.stats();
  let tickResult: Vec3 | null = null;
  physics.simulatePlayer = (s, w) => {
    if (inEmit) return simulate.call(physics, s, w);
    tickInputs = inputsOf(s);
    const out = simulate.call(physics, s, w);
    tickResult = (s.pos as Vec3).clone();
    return out;
  };
  const emit = bot.emit.bind(bot) as (event: string, ...args: unknown[]) => boolean;
  const wrapped = (event: string, ...args: unknown[]): boolean => {
    if (event !== "physicsTick") return emit(event, ...args);
    inEmit = true;
    let out: boolean;
    try {
      out = emit(event, ...args);
    } finally {
      inEmit = false;
    }
    inEmit = true;
    try {
      afterTick();
    } finally {
      inEmit = false;
    }
    return out;
  };
  const afterTick = (): void => {
    const p = bot.entity.position;
    t.ticks++;
    // The tick's own result (a listener of the tick may set the position after it: nav's step onto its block's middle).
    if (tickResult && tickResult.distanceTo(p) > 1e-9) t.setAfter++;
    const result = tickResult ?? p;
    tickResult = null;
    const intended = guard?.intended();
    const real = guard?.real();
    if (intended && real) {
      const k = (x: Keys): string => (["forward", "back", "left", "right", "jump", "sprint", "sneak"] as const).filter((c) => x[c]).map((c) => (c === "sneak" ? "c" : c[0])).join("") || "-";
      const key = k(intended) === k(real) ? k(real) : `${k(intended)}>${k(real)}`;
      t.keys[key] = (t.keys[key] ?? 0) + 1;
    }
    if (predicted) {
      const miss = predicted.distanceTo(result);
      t.previewTicks++;
      if (miss > 1e-9 && told) t.told++;
      else t.previewMiss = Math.max(t.previewMiss, miss);
      if (miss > 1e-9 && t.misses.length < 4) {
        const differ = predictedInputs && tickInputs ? INPUTS.filter((f) => predictedInputs?.[f] !== tickInputs?.[f]).map((f) => `${f} ${predictedInputs?.[f]} -> ${tickInputs?.[f]}`) : ["no inputs"];
        t.misses.push(`tick ${t.ticks} miss ${r3(miss)}: ${differ.join("; ") || "same inputs"}${told ? ` (${told})` : ""}`);
      }
    }
    told = null;
    if ((bot.entity as unknown as { isInLava?: boolean }).isInLava) t.lavaTicks++;
    t.lowest = Math.min(t.lowest, p.y);
    if (bot.entity.onGround) {
      const under = bot.blockAt(p.offset(0, -0.2, 0))?.name ?? "?";
      const e = (t.on[under] ??= { ticks: 0, metres: 0 });
      e.ticks++;
      e.metres += Math.hypot(p.x - last.x, p.z - last.z);
    }
    last = p.clone();
    const blocking = guard?.blocking();
    if (blocking) {
      t.vetoes++;
      t.firstVeto ??= `at (${r2(p.x)}, ${r2(p.y)}, ${r2(p.z)}) ${blocking.harm} ${blocking.cell ? `cell ${blocking.cell}` : ""}`;
    }
    const keys = (guard?.real() ?? { ...bot.controlState }) as Keys;
    const jumpQueued = Boolean((bot as unknown as { jumpQueued?: boolean }).jumpQueued);
    const mine = new PlayerState(bot, { ...keys });
    mine.jumpQueued = jumpQueued;
    predictedInputs = inputsOf(mine);
    const way = followWay(bot, sim, memoWorld(bot), stateAt, k, keys, jumpQueued, 1, "letGo", 1);
    predicted = way.next.pos.clone();
  };
  (bot as unknown as { emit: typeof wrapped }).emit = wrapped;
  t.stop = () => {
    (bot as unknown as { emit: typeof emit }).emit = emit;
    physics.simulatePlayer = simulate;
    client.removeListener("entity_velocity", onVelocity);
    bot.removeListener("health", onHealth);
    bot.removeListener("blockUpdate", onBlock as never);
    bot.removeListener("step_held" as never, onStep as never);
    const s1 = guard?.stats();
    if (stats0 && s1) t.guard = `the guard's vetoes ${s1.vetoes - stats0.vetoes}, follows ${s1.follows - stats0.follows}, commits ${s1.commits - stats0.commits}; keys by ticks ${JSON.stringify(t.keys)}; position set after the tick ${t.setAfter}; the step guard ${JSON.stringify(t.steps)}`;
  };
  return t;
}

const speeds = (t: Track): string =>
  Object.entries(t.on)
    .filter(([, e]) => e.ticks >= 5)
    .map(([b, e]) => `${b} ${r2((e.metres / e.ticks) * 20)} b/s (${e.ticks} ticks)`)
    .join(", ");

test("16s valley: z10c-s2's soul sand valley over the lava sea: a run east, a sprint to the death shelf's rim, a goTo", { skip: !PARTS.includes("valley"), timeout: 900_000 }, async () => {
  const bot = arena.bot;
  await layValley();
  for (const arm of ARMS) {
    setArm(arm);
    // (row) east along z 1821 from the shelf above: soul sand at 43 (9 blocks), down to 37 (8 blocks), soul soil, a step up.
    await standAt({ x: 1857.5, y: 43.875, z: 1821.5 }, EAST);
    let c0 = corrections;
    let t = track();
    const t0 = Date.now();
    bot.setControlState("forward", true);
    bot.setControlState("sprint", true);
    let lastX = bot.entity.position.x;
    let still = 0;
    while (Date.now() - t0 < 12000 && still < 6) {
      await sleep(250);
      still = Math.abs(bot.entity.position.x - lastX) < 0.05 ? still + 1 : 0;
      lastX = bot.entity.position.x;
    }
    bot.clearControlStates();
    t.stop();
    let gap = await gapAtRest();
    console.log(`MEASURE ${arm} valley row: ${speeds(t)}; to x ${r2(bot.entity.position.x)} in ${r2((Date.now() - t0) / 1000 - 0.8)} s; preview miss ${t.previewMiss.toExponential(2)} over ${t.previewTicks} ticks (${t.told} after the server's motion, a hurt or a block's change left out)${t.misses.length ? ` (${t.misses.join(" | ")})` : ""}; ${t.guard}; lava ticks ${t.lavaTicks}; corrections ${corrections - c0}; gap ${gap}`);
    assert.equal(t.lavaTicks, 0);
    assert.ok(t.previewMiss < 1e-9, `the guard's preview is the tick (${t.previewMiss})`);
    assert.equal(corrections - c0, 0, "no correction");
    if (arm === "fix") assert.ok(t.on.soul_sand && (t.on.soul_sand.metres / t.on.soul_sand.ticks) * 20 < 3.6, `the sprint on soul sand at its pace: ${speeds(t)}`);

    // (rim) south from (1886.5, 44.875, 1818.5) down the shelf (43, 41, 40) toward the hole at z 1822 over the lava sea.
    await standAt({ x: 1886.5, y: 44.875, z: 1818.5 }, SOUTH);
    c0 = corrections;
    t = track();
    bot.setControlState("forward", true);
    bot.setControlState("sprint", true);
    await sleep(5000);
    const held = lavaGuardOf(bot)?.blocking();
    bot.clearControlStates();
    t.stop();
    gap = await gapAtRest();
    const at = bot.entity.position;
    console.log(`MEASURE ${arm} valley rim: stopped at (${r2(at.x)}, ${r2(at.y)}, ${r2(at.z)}), the hole's edge z 1822 (the box's front ${r2(at.z + 0.3)}); held at the end ${held ? held.harm : "no"}; ${t.guard}; first veto ${t.firstVeto ?? "none"}, ${t.vetoes} ticks; ${speeds(t)}; lowest ${r2(t.lowest)}; preview miss ${t.previewMiss.toExponential(2)} over ${t.previewTicks} ticks (${t.told} after the server's motion, a hurt or a block's change left out)${t.misses.length ? ` (${t.misses.join(" | ")})` : ""}; lava ticks ${t.lavaTicks}; corrections ${corrections - c0}; gap ${gap}`);
    assert.equal(t.lavaTicks, 0, "no lava");
    assert.ok(t.lowest > 39, `no fall into the hole (lowest ${t.lowest})`);
    assert.ok(t.previewMiss < 1e-9, `the guard's preview is the tick (${t.previewMiss})`);

    // (goto) nav's goTo from the shelf above to z10c-s2's death shelf.
    await standAt({ x: 1857.5, y: 43.875, z: 1821.5 }, EAST);
    c0 = corrections;
    t = track();
    const g0 = Date.now();
    const outcome = await goTo(arena.body.context(new AbortController().signal), { x: 1887, y: 42, z: 1821 }, { range: 0, timeoutMs: 60000 }).then(
      () => "reached",
      (e: Error) => `failed: ${e.message.slice(0, 160)}`
    );
    const secs = (Date.now() - g0) / 1000;
    t.stop();
    gap = await gapAtRest();
    const end = bot.entity.position;
    console.log(`MEASURE ${arm} valley goto: ${outcome} in ${r2(secs)} s at (${r2(end.x)}, ${r2(end.y)}, ${r2(end.z)}); ${speeds(t)}; lowest ${r2(t.lowest)}; preview miss ${t.previewMiss.toExponential(2)} over ${t.previewTicks} ticks (${t.told} after the server's motion, a hurt or a block's change left out)${t.misses.length ? ` (${t.misses.join(" | ")})` : ""}; vetoes ${t.vetoes}; ${t.guard}; lava ticks ${t.lavaTicks}; corrections ${corrections - c0}; gap ${gap}`);
    assert.equal(t.lavaTicks, 0, "no lava");
    assert.ok(t.previewMiss < 1e-9, `the guard's preview is the tick (${t.previewMiss})`);
  }
});
