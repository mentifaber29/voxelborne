// Round 16w on the server (docs/phases/16w.md): the movement speed attribute as 1.21.11 sends it (speedAttribute.ts) and the
// rest of 1.21.11's #climbable (blockSpeed.ts CLIMBABLE_ADDED), each part with the knob off (the line) and on (the fix).
//  - speeds: in the arena on stone, under no effect, Speed I and II, Slowness I and II (given by command): walking and
//    sprinting east by the keys; the speed read twice, the client's by its own physics ticks and the server's by the wall clock
//    between two reads (`data get entity ... Pos`), beside the
//    game's (0.98 s / (1 - 0.546) a tick at the attribute's value s, x 1.3 sprinting); the attribute as the bot holds it; the
//    server's corrections (forcedMove) and the gap of the two positions at rest. Line: speedAttributeKnobs.on false.
//  - soulspeed: soul sand, iron boots with Soul Speed III: walking and sprinting (the game: 6.97 and 9.06).
//  - respawn: Slowness II, killed, respawned: when the server sends the new player's movement speed (mineflayer keeps the
//    entity's attributes through a respawn; the client keeps only their base), what the bot holds at the first tick after, the
//    walk (the fix only: the line reads no attribute).
//  - climb: in the arena a column of weeping, twisting and cave vines before a stone wall: forward into the wall (the climb),
//    the keys let go with sneak held (the hold), sneak let go (the slide); client and server. Line: blockSpeedKnobs.vines false.
//  - fall: a fall from 7.1 over the floor into a column of twisting vines 6 high: the health lost, the fastest tick in the vines.
//  - forest: z15f-s6's forest (the fixture 15c-z15f-s6-forest, round 15c's, laid in place in the Nether): (crimson) east by the
//    keys along z 607 into the weeping vines at a fungus's stem; (warped) east by the keys along z 618 through the twisting
//    vines and their hole; (vineclimb) the jump key held in the twisting column at (-2183, 618), then let go; (goto) nav's goTo
//    across the twisting vines (the fixture's lava west of the strip taken out after the lay: layForest). In each the lava guard's own one-tick preview (lavaGuard.ts followWay, the keys the physics gets
//    next) against the tick that follows, every tick (16s's track); the lava ticks; the corrections and the gap at the end.
// SV16W: a comma list of the parts (speeds, soulspeed, respawn, climb, fall, forest), all by default. SV16W_ARMS: line,fix.
// Run: npx tsx tools/coordinator/lockrun.ts 3 "16w speeds" --limit 30 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/speedVines16w.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { blockSpeedKnobs } from "./blockSpeed";
import { followWay, kindsOf, lavaGuardOf, memoWorld, stateLookup, type Keys } from "./lavaGuard";
import { goTo, stopNavigation } from "./nav";
import { serverMovementSpeed, speedAttributeKnobs, type Attribute } from "./speedAttribute";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";

const PARTS = (process.env.SV16W ?? "speeds,soulspeed,respawn,climb,fall,forest").split(",").filter(Boolean);
const ARMS = (process.env.SV16W_ARMS ?? "line,fix").split(",").filter(Boolean) as Array<"line" | "fix">;
const EAST = -Math.PI / 2;
const SOUTH = Math.PI;
const r2 = (v: number): number => Math.round(v * 100) / 100;
const r3 = (v: number): number => Math.round(v * 1000) / 1000;
/** The game's steady speed on ground of friction 0.6 (blocks a second) at the attribute's value s. */
const steady = (s: number): number => (20 * 0.98 * s) / (1 - 0.546);

let arena: Arena;
let corrections = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const over = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const SITE = "15c-z15f-s6-forest";
let laid = false;

before(async () => {
  arena = await openArena("SpeedVines16w");
  arena.bot.on("forcedMove", () => {
    corrections++;
  });
  // Not burning (a fire carried in from an earlier run hurts each second, and the server's motion packet of each hurt stops a
  // walk): waited out.
  const onFire = (): boolean => ((Number((arena.bot.entity as unknown as { metadata?: unknown[] }).metadata?.[0]) || 0) & 1) === 1;
  await eventually(() => !onFire(), "the fire out", 30000);
});

after(async () => {
  speedAttributeKnobs.on = true;
  blockSpeedKnobs.vines = true;
  arena?.bot.clearControlStates();
  if (arena) {
    stopNavigation(arena.bot);
    await arena.cmd("effect clear {bot}").catch(() => undefined);
    if (laid) {
      await arena.cmd("gamerule spawn_mobs true").catch(() => undefined);
      await unloadSite(nether, readSite(SITE)).catch(() => undefined);
      await over("tp {bot} 8200.5 200 8200.5").catch(() => undefined);
      await sleep(1500);
    }
  }
  await arena?.close();
});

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

const attrsOf = (): Record<string, Attribute> => (arena.bot.entity as unknown as { attributes?: Record<string, Attribute> }).attributes ?? {};
/** The movement speed as the bot holds it (the server's), in short: base and modifiers. */
function speedAttrText(): string {
  const a = attrsOf()["generic.movement_speed"] ?? attrsOf()["minecraft:movement_speed"];
  if (!a) return "none sent";
  return `${a.value} [${(a.modifiers ?? []).map((m) => `${m.uuid ?? m.id} ${r3(m.amount ?? 0)} op${m.operation}`).join(", ")}]`;
}

// ---- speeds -----------------------------------------------------------------------------------------------------------------

/** The bot at the arena's west end facing east, the keys let go. */
async function westEnd(top = 0): Promise<void> {
  const bot = arena.bot;
  bot.clearControlStates();
  const o = arena.origin;
  await over(`tp {bot} ${o.x - 10.5} ${o.y + top} ${o.z + 0.5} -90 0`);
  await eventually(() => bot.entity.position.x < o.x - 9.5 && bot.entity.onGround, "the bot at the west end", 8000);
  await bot.look(EAST, 0, true);
  await sleep(400);
}

/** The speed east over `ms` after `settleMs`, the client's and the server's. */
/** The client's moves east tick by tick in the last window (for a row that misses). */
let moves: number[] = [];

async function speedEast(settleMs = 600, ms = 1200): Promise<{ client: number; server: number; atWall: boolean }> {
  const bot = arena.bot;
  await sleep(settleMs);
  // The client's over `ms` by its own physics ticks (20 a second of game time: the wall clock's jitter and the reads' latency
  // left out); the server's by the wall clock from the end of the first read to the end of the second (the reads' latency in it).
  let ticks = 0;
  let lastX = bot.entity.position.x;
  moves = [];
  const onTick = (): void => {
    ticks++;
    moves.push(r3(bot.entity.position.x - lastX));
    lastX = bot.entity.position.x;
  };
  const client = bot._client as unknown as { on: (e: string, f: (p: { entityId?: number; velocity?: unknown }) => void) => void; removeListener: (e: string, f: unknown) => void };
  const onVelocity = (p: { entityId?: number; velocity?: unknown }): void => {
    if (p.entityId === bot.entity?.id) moves.push(`[motion ${JSON.stringify(p.velocity ?? p)}]` as unknown as number);
  };
  client.on("entity_velocity", onVelocity);
  const s0 = (await serverPos()).x;
  const t0 = Date.now();
  const c0 = bot.entity.position.x;
  lastX = c0;
  bot.on("physicsTick", onTick);
  await sleep(ms);
  bot.removeListener("physicsTick", onTick);
  client.removeListener("entity_velocity", onVelocity);
  const c1 = bot.entity.position.x;
  const s1 = (await serverPos()).x;
  const secs = (Date.now() - t0) / 1000;
  // The arena's east wall (the barrier at +13): a run that met it before the second read is no speed.
  const atWall = s1 > arena.origin.x + 12;
  return { client: r2(((c1 - c0) / Math.max(1, ticks)) * 20), server: r2((s1 - s0) / secs), atWall };
}

const EFFECTS: Array<{ name: string; give: string | null; s: number }> = [
  { name: "none", give: null, s: 0.1 },
  { name: "Speed I", give: "minecraft:speed 120 0", s: 0.12 },
  { name: "Speed II", give: "minecraft:speed 120 1", s: 0.14 },
  { name: "Slowness I", give: "minecraft:slowness 120 0", s: 0.085 },
  { name: "Slowness II", give: "minecraft:slowness 120 1", s: 0.07 }
];

/** One run east by the keys: the speeds, the corrections, the gap at rest, the attribute held at the window's end. */
async function runEast(sprint: boolean, top = 0): Promise<{ client: number; server: number; atWall: boolean; corrections: number; gap: number; attr: string }> {
  const bot = arena.bot;
  await westEnd(top);
  const c0 = corrections;
  bot.setControlState("forward", true);
  if (sprint) bot.setControlState("sprint", true);
  const v = await speedEast();
  const attr = speedAttrText();
  bot.clearControlStates();
  const gap = await gapAtRest();
  return { ...v, corrections: corrections - c0, gap, attr };
}

for (const arm of ARMS) {
  test(`16w speeds (${arm}): walking and sprinting under Speed I and II, Slowness I and II`, { skip: !PARTS.includes("speeds"), timeout: 600_000 }, async () => {
    speedAttributeKnobs.on = arm === "fix";
    await arena.reset();
    for (const e of EFFECTS) {
      await arena.cmd("effect clear {bot}");
      if (e.give) await arena.cmd(`effect give {bot} ${e.give} true`);
      await sleep(500);
      for (const sprint of [false, true]) {
        const game = steady(sprint ? e.s * 1.3 : e.s);
        const m = await runEast(sprint);
        const row = `${arm} ${e.name} ${sprint ? "sprinting" : "walking"}: client ${m.client} server ${m.server} game ${r2(game)}${m.atWall ? " (at the wall by the second read)" : ""}; corrections ${m.corrections}; gap at rest ${m.gap}; movement speed held ${m.attr}`;
        console.log(`MEASURE ${row}`);
        if (Math.abs(m.client - (arm === "fix" ? game : steady(sprint ? 0.13 : 0.1))) > 0.15) console.log(`MISS moves a tick: ${moves.join(" ")}`);
        assert.equal(m.corrections, 0, `no correction: ${row}`);
        assert.ok(m.gap < 0.1, `the positions agree at rest: ${row}`);
        const want = arm === "fix" ? game : steady(sprint ? 0.13 : 0.1);
        // The client's by its ticks to the hundredth; the server's by the wall clock between two reads (their latency in it: a
        // tenth of the speed either way).
        assert.ok(Math.abs(m.client - want) <= 0.15 && (m.atWall || Math.abs(m.server - want) <= Math.max(0.45, 0.1 * want)), `${row} (want ${r2(want)})`);
      }
    }
    await arena.cmd("effect clear {bot}");
  });
}

test("16w soulspeed: soul sand with Soul Speed III boots: the factor lifted (16s) and the speed bonus read", { skip: !PARTS.includes("soulspeed"), timeout: 300_000 }, async () => {
  const bot = arena.bot;
  for (const arm of ARMS) {
    speedAttributeKnobs.on = arm === "fix";
    await arena.reset();
    const o = arena.origin;
    await over(`fill ${o.x - 12} ${o.y - 1} ${o.z - 1} ${o.x + 12} ${o.y - 1} ${o.z + 1} minecraft:soul_sand`);
    await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots[enchantments={soul_speed:3}]");
    await eventually(() => bot.inventory.slots[8]?.name === "iron_boots", "the boots on", 5000);
    for (const sprint of [false, true]) {
      const game = steady(sprint ? 0.1615 * 1.3 : 0.1615);
      const m = await runEast(sprint, -0.125);
      const eff = attrsOf().movement_efficiency;
      const row = `${arm} soul speed III on soul sand ${sprint ? "sprinting" : "walking"}: client ${m.client} server ${m.server} game ${r2(game)}${m.atWall ? " (at the wall by the second read)" : ""}; corrections ${m.corrections}; gap ${m.gap}; movement speed held ${m.attr}; efficiency ${JSON.stringify(eff)}`;
      console.log(`MEASURE ${row}`);
      assert.equal(m.corrections, 0, row);
      const want = arm === "fix" ? game : steady(sprint ? 0.13 : 0.1);
      assert.ok(Math.abs(m.client - want) <= 0.15, `${row} (want ${r2(want)})`);
    }
  }
  // The boots off again (a part after this one without a reset would carry their bonus).
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:air");
  await eventually(() => !bot.inventory.slots[8], "the boots off", 5000);
});

test("16w respawn: a Slowness of before the death is gone at the first tick after the respawn (the server's own snapshot)", { skip: !PARTS.includes("respawn"), timeout: 300_000 }, async () => {
  const bot = arena.bot;
  speedAttributeKnobs.on = true;
  for (const rep of [1, 2]) {
    await arena.reset();
    await arena.cmd("effect give {bot} minecraft:slowness 600 1 true");
    await eventually(() => (serverMovementSpeed(attrsOf())?.modifiers.length ?? 0) > 0, "the slowness in the attribute", 5000);
    const before = speedAttrText();
    const deaths0 = Date.now();
    // When the server's own snapshot of the movement speed comes after the respawn packet (the stale modifiers' window), and the
    // first physics tick after the respawn: what the bot held then.
    let respawnAt = 0;
    let snapshotMs: number | null = null;
    let firstTick: string | null = null;
    const client = bot._client as unknown as { on: (e: string, f: (p: { entityId?: number; properties?: Array<{ key: string }> }) => void) => void; removeListener: (e: string, f: unknown) => void };
    const onAttrs = (p: { entityId?: number; properties?: Array<{ key: string }> }): void => {
      if (respawnAt && snapshotMs === null && p.entityId === bot.entity?.id && p.properties?.some((q) => q.key === "generic.movement_speed")) snapshotMs = Date.now() - respawnAt;
    };
    const onTick = (): void => {
      if (respawnAt && firstTick === null) firstTick = `${Date.now() - respawnAt} ms: ${speedAttrText()}`;
    };
    client.on("entity_update_attributes", onAttrs);
    bot.on("physicsTick", onTick);
    const respawned = new Promise<void>((resolve) =>
      bot.once("respawn", () => {
        respawnAt = Date.now();
        resolve();
      })
    );
    await arena.cmd("kill {bot}");
    await respawned;
    await eventually(() => bot.health > 0 && bot.entity.onGround, "respawned and standing", 15000);
    await sleep(1500);
    client.removeListener("entity_update_attributes", onAttrs);
    bot.removeListener("physicsTick", onTick);
    const afterRespawn = speedAttrText();
    const m = await runEast(false);
    const row = `fix rep ${rep} after the respawn (${r2((Date.now() - deaths0) / 1000)} s): held before ${before}; at the first tick after the respawn ${firstTick ?? "none"}; the server's movement speed ${snapshotMs === null ? "not sent" : `sent ${snapshotMs} ms after the respawn packet`}; held after ${afterRespawn}; walking client ${m.client} server ${m.server} (the game 4.32); corrections ${m.corrections}; gap ${m.gap}`;
    console.log(`MEASURE ${row}`);
    assert.ok(firstTick !== null && (firstTick as string).endsWith("[]"), `no modifier held at the first tick: ${row}`);
    assert.ok(Math.abs(m.client - 4.317) <= 0.3, row);
  }
});

// ---- climb and fall in the arena ------------------------------------------------------------------------------------------

/** A column of `kind` vines (o.y .. o.y + 6) at (x, z), hung from a stone block over it or grown from the floor, a wall south. */
async function vineColumn(kind: "weeping" | "twisting" | "cave", x: number, z: number, wall: boolean, height = 7): Promise<void> {
  const o = arena.origin;
  const plant = kind === "cave" ? "minecraft:cave_vines_plant[berries=false]" : `minecraft:${kind}_vines_plant`;
  const head = kind === "cave" ? "minecraft:cave_vines[berries=false,age=25]" : `minecraft:${kind}_vines[age=25]`;
  if (wall) await over(`fill ${x} ${o.y} ${z + 1} ${x} ${o.y + 7} ${z + 1} minecraft:stone`);
  const top = o.y + height - 1;
  if (kind === "twisting") {
    for (let y = o.y; y <= top; y++) await over(`setblock ${x} ${y} ${z} ${y === top ? head : plant}`);
  } else {
    await over(`setblock ${x} ${top + 1} ${z} minecraft:stone`);
    for (let y = top; y >= o.y; y--) await over(`setblock ${x} ${y} ${z} ${y === o.y ? head : plant}`);
  }
  await eventually(() => [o.y, top].every((y) => (arena.bot.blockAt(new Vec3(x, y, z))?.name ?? "").includes(`${kind}_vines`)), `the ${kind} vines at the client`, 5000);
}

for (const arm of ARMS) {
  test(`16w climb (${arm}): weeping, twisting and cave vines against a wall: the climb, the hold, the slide`, { skip: !PARTS.includes("climb"), timeout: 300_000 }, async () => {
    blockSpeedKnobs.vines = arm === "fix";
    const bot = arena.bot;
    await arena.reset();
    const o = arena.origin;
    const kinds = ["weeping", "twisting", "cave"] as const;
    for (const [i, kind] of kinds.entries()) await vineColumn(kind, o.x - 4 + 4 * i, o.z + 2, true);
    for (const [i, kind] of kinds.entries()) {
      const x = o.x - 4 + 4 * i;
      bot.clearControlStates();
      await over(`tp {bot} ${x + 0.5} ${o.y} ${o.z + 2.5} 0 0`);
      await eventually(() => Math.abs(bot.entity.position.x - (x + 0.5)) < 0.1 && bot.entity.onGround, "in the column", 8000);
      await bot.look(SOUTH, 0, true);
      await sleep(300);
      const c0 = corrections;
      // The climb: forward into the wall for 2.5 s.
      const t0 = Date.now();
      let at1: number | null = null;
      let at3: number | null = null;
      bot.setControlState("forward", true);
      while (Date.now() - t0 < 2500) {
        await sleep(25);
        const dy = bot.entity.position.y - o.y;
        if (at1 === null && dy >= 1) at1 = Date.now();
        if (at3 === null && dy >= 3) at3 = Date.now();
      }
      const topY = bot.entity.position.y;
      const climb = at1 !== null && at3 !== null ? r2(2000 / (at3 - at1)) : null;
      // The hold: the keys let go, sneak held, 1.5 s.
      bot.setControlState("forward", false);
      bot.setControlState("sneak", true);
      await sleep(300);
      const h0 = bot.entity.position.y;
      await sleep(1500);
      const h1 = bot.entity.position.y;
      const sHold = (await serverPos()).y;
      // The slide: sneak let go.
      bot.setControlState("sneak", false);
      const s0 = bot.entity.position.y;
      const st = Date.now();
      await sleep(500);
      const slide = r2((s0 - bot.entity.position.y) / ((Date.now() - st) / 1000));
      await eventually(() => bot.entity.onGround, "down again", 8000);
      bot.clearControlStates();
      const gap = await gapAtRest();
      const row = `${arm} ${kind} vines: top ${r2(topY - o.y)} over the floor in 2.5 s, climbing ${climb ?? "-"} b/s (a ladder: 2.35); hold sneaking ${r3(h1 - h0)} in 1.5 s (client at ${r2(h1 - o.y)}, server ${r2(sHold - o.y)}); slide ${slide} b/s (a ladder: 3.0); corrections ${corrections - c0}; gap ${gap}`;
      console.log(`MEASURE ${row}`);
      assert.equal(corrections - c0, 0, row);
      assert.ok(gap < 0.1, row);
      if (arm === "fix") {
        assert.ok(topY - o.y > 3.5, `climbed: ${row}`);
        assert.ok(Math.abs(h1 - h0) < 0.05 && Math.abs(sHold - h1) < 0.1, `held: ${row}`);
        assert.ok(slide > 2 && slide <= 3.2, `slid at a ladder's pace: ${row}`);
      } else assert.ok(topY - o.y < 0.1, `the line: no climb: ${row}`);
    }
  });

  test(`16w fall (${arm}): from 7.1 over the floor into twisting vines 6 high: the hurt, the fastest tick in them`, { skip: !PARTS.includes("fall"), timeout: 300_000 }, async () => {
    blockSpeedKnobs.vines = arm === "fix";
    const bot = arena.bot;
    await arena.reset();
    const o = arena.origin;
    await vineColumn("twisting", o.x, o.z + 4, false, 6);
    let fastest = 0;
    let last = bot.entity.position.y;
    // A tick begun with the feet in the column (the clamp is the tick's start's: the tick that enters it is a fall's).
    const onTick = (): void => {
      const y = bot.entity.position.y;
      if (last < o.y + 6) fastest = Math.max(fastest, last - y);
      last = y;
    };
    await over(`tp {bot} ${o.x + 0.5} ${o.y + 7.1} ${o.z + 4.5} 0 0`);
    const c0 = corrections;
    const h0 = bot.health;
    last = o.y + 7.1;
    bot.on("physicsTick", onTick);
    const t0 = Date.now();
    await eventually(() => bot.entity.onGround && bot.entity.position.y < o.y + 0.1, "landed", 10000);
    const secs = (Date.now() - t0) / 1000;
    await sleep(1000);
    bot.removeListener("physicsTick", onTick);
    const gap = await gapAtRest();
    const row = `${arm} fall 7.1 into twisting vines: landed in ${r2(secs)} s, fastest tick in the vines ${r3(fastest)}, health ${h0} -> ${bot.health}; corrections ${corrections - c0}; gap ${gap}`;
    console.log(`MEASURE ${row}`);
    assert.equal(corrections - c0, 0, row);
    if (arm === "fix") assert.ok(fastest <= 0.1501 && bot.health === h0, `held, unhurt: ${row}`);
  });
}

// ---- forest: z15f-s6's place in the Nether --------------------------------------------------------------------------------

async function layForest(): Promise<void> {
  if (laid) return;
  const bot = arena.bot;
  stopNavigation(bot);
  bot.clearControlStates();
  await arena.cmd("gamerule spawn_mobs false");
  await over("tp {bot} 8200.5 200 8200.5");
  await laySite(nether, readSite(SITE));
  // The lava west of the warped strip is taken out: a fall from over the box's top at (-2194, 619) runs onto the box while it is
  // laid (siteFixture.ts patchSite: the sheet it makes over the top keeps itself) and, opened, spreads east over the floor at
  // y 57 and 58, z 611 to 619: it ran into the strip's start between one run and the next (the goTo's start in lava, "no path",
  // and the bot then burning into the next run's arena: the server's motion packet of each fire hurt stopped its walk). Drained
  // over the box's west half and above it, and a wall of netherrack at x -2191 (y 56 to 64) against the fall's return. The vines
  // are what the drills are for.
  await nether("fill -2191 56 600 -2191 64 640 minecraft:netherrack");
  for (let y = 50; y <= 120; y += 14) await nether(`fill -2214 ${y} 597 -2175 ${Math.min(120, y + 13)} 653 minecraft:air replace minecraft:lava`);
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
  /** Ticks with the feet in a vine cell, and the metres across in them. */
  vineTicks: number;
  vineMetres: number;
  lavaTicks: number;
  lowest: number;
  highest: number;
  previewMiss: number;
  previewTicks: number;
  misses: string[];
  told: number;
  guard: string;
  setAfter: number;
  stop: () => void;
}

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { PlayerState } = require(require.resolve("prismarine-physics", { paths: [require.resolve("mineflayer")] })) as { PlayerState: new (bot: unknown, control: Keys) => Record<string, unknown> };
const INPUTS = ["pos", "vel", "yaw", "pitch", "onGround", "isInWater", "isInLava", "isInWeb", "isCollidedHorizontally", "isCollidedVertically", "jumpTicks", "jumpQueued", "control"];
function inputsOf(state: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of INPUTS) {
    const v = state[f] as unknown;
    out[f] = v instanceof Vec3 || (v && typeof v === "object" && "x" in (v as object)) ? `${(v as Vec3).x},${(v as Vec3).y},${(v as Vec3).z}` : JSON.stringify(v);
  }
  return out;
}

/**
 * 16s's track: after each physics tick (after every listener and the guard's own decision) the guard's preview of the next
 * tick (followWay with the keys the physics gets) is made; the tick that follows is compared with it.
 */
function track(): Track {
  const bot = arena.bot;
  const guard = lavaGuardOf(bot);
  const k = kindsOf(bot.registry);
  const stateAt = stateLookup(bot);
  const sim = bot.physics as unknown as Parameters<typeof followWay>[1];
  const t: Track = { ticks: 0, vineTicks: 0, vineMetres: 0, lavaTicks: 0, lowest: Infinity, highest: -Infinity, previewMiss: 0, previewTicks: 0, misses: [], told: 0, guard: "", setAfter: 0, stop: () => undefined };
  let predicted: Vec3 | null = null;
  let predictedInputs: Record<string, string> | null = null;
  let last = bot.entity.position.clone();
  const physics = bot.physics as unknown as { simulatePlayer: (s: Record<string, unknown>, w: unknown) => unknown };
  const simulate = physics.simulatePlayer;
  let inEmit = false;
  let tickInputs: Record<string, string> | null = null;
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
  const onBlock = (old: { name?: string; position?: Vec3 } | null, now: { name?: string; position?: Vec3 } | null): void => {
    const at = now?.position ?? old?.position;
    if (at && at.distanceTo(bot.entity.position) < 4 && old?.name !== now?.name) told = `${told ? `${told}, ` : ""}${old?.name} -> ${now?.name} at ${at}`;
  };
  bot.on("blockUpdate", onBlock as never);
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
    if (tickResult && tickResult.distanceTo(p) > 1e-9) t.setAfter++;
    const result = tickResult ?? p;
    tickResult = null;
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
    t.highest = Math.max(t.highest, p.y);
    if (/vines/.test(bot.blockAt(p.floored())?.name ?? "")) {
      t.vineTicks++;
      t.vineMetres += Math.hypot(p.x - last.x, p.z - last.z);
    }
    last = p.clone();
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
    const s1 = guard?.stats();
    if (stats0 && s1) t.guard = `the guard's vetoes ${s1.vetoes - stats0.vetoes}, follows ${s1.follows - stats0.follows}, commits ${s1.commits - stats0.commits}; position set after the tick ${t.setAfter}`;
  };
  return t;
}

const trackText = (t: Track): string =>
  `in vines ${t.vineTicks} ticks${t.vineTicks ? ` at ${r2((t.vineMetres / t.vineTicks) * 20)} b/s across` : ""}; y ${r2(t.lowest)}..${r2(t.highest)}; preview miss ${t.previewMiss.toExponential(2)} over ${t.previewTicks} ticks (${t.told} after the server's motion, a hurt or a block's change left out)${t.misses.length ? ` (${t.misses.join(" | ")})` : ""}; ${t.guard}; lava ticks ${t.lavaTicks}`;

/** Holds `keys` until the bot stands still (6 looks of 250 ms) or `ms` passed. */
async function holdKeys(keys: Array<"forward" | "sprint" | "jump">, ms: number): Promise<number> {
  const bot = arena.bot;
  const t0 = Date.now();
  for (const k of keys) bot.setControlState(k, true);
  let lastP = bot.entity.position.clone();
  let still = 0;
  while (Date.now() - t0 < ms && still < 6) {
    await sleep(250);
    still = bot.entity.position.distanceTo(lastP) < 0.05 ? still + 1 : 0;
    lastP = bot.entity.position.clone();
  }
  bot.clearControlStates();
  return (Date.now() - t0) / 1000;
}

test("16w forest: z15f-s6's forest: into the weeping vines at a stem, through the twisting vines, a climb, a goTo", { skip: !PARTS.includes("forest"), timeout: 900_000 }, async () => {
  const bot = arena.bot;
  await layForest();
  for (const arm of ARMS) {
    blockSpeedKnobs.vines = arm === "fix";
    // (crimson) east along z 607.5: a step down, the weeping vines at (-2180, 57..61) before a crimson stem.
    await standAt({ x: -2187.5, y: 58, z: 607.5 }, EAST);
    let c0 = corrections;
    let t = track();
    let secs = await holdKeys(["forward", "sprint"], 6000);
    const topAtStem = bot.entity.position.clone();
    await sleep(1500);
    t.stop();
    let gap = await gapAtRest();
    console.log(`MEASURE ${arm} forest crimson: stopped at (${r2(topAtStem.x)}, ${r2(topAtStem.y)}, ${r2(topAtStem.z)}) after ${r2(secs)} s, then at y ${r2(bot.entity.position.y)}; ${trackText(t)}; corrections ${corrections - c0}; gap ${gap}`);
    assert.equal(t.lavaTicks, 0);
    assert.ok(t.previewMiss < 1e-9, `the guard's preview is the tick (${t.previewMiss})`);
    assert.equal(corrections - c0, 0, "no correction");

    // (warped) east along z 618.5 through the twisting vines (-2183..-2181) and their hole (floor 55 at -2181).
    await standAt({ x: -2187.5, y: 58, z: 618.5 }, EAST);
    c0 = corrections;
    t = track();
    secs = await holdKeys(["forward", "sprint"], 8000);
    t.stop();
    gap = await gapAtRest();
    const end = bot.entity.position;
    console.log(`MEASURE ${arm} forest warped: stopped at (${r2(end.x)}, ${r2(end.y)}, ${r2(end.z)}) after ${r2(secs)} s; ${trackText(t)}; corrections ${corrections - c0}; gap ${gap}`);
    assert.equal(t.lavaTicks, 0);
    assert.ok(t.previewMiss < 1e-9, `the guard's preview is the tick (${t.previewMiss})`);
    assert.equal(corrections - c0, 0, "no correction");

    // (vineclimb) the jump key held in the twisting column at (-2183, 58..68), then let go.
    await standAt({ x: -2182.5, y: 58, z: 618.5 }, EAST);
    c0 = corrections;
    t = track();
    // In the column's cell (-2183): up by the jump key.
    bot.setControlState("jump", true);
    const j0 = Date.now();
    await sleep(5000);
    const top = bot.entity.position.y;
    const sTop = (await serverPos()).y;
    bot.clearControlStates();
    await eventually(() => bot.entity.onGround, "down again", 15000);
    const down = (Date.now() - j0) / 1000 - 5;
    t.stop();
    gap = await gapAtRest();
    console.log(`MEASURE ${arm} forest vineclimb: top ${r2(top)} (server ${r2(sTop)}) after 5 s of the jump key, down in ${r2(down)} s; ${trackText(t)}; corrections ${corrections - c0}; gap ${gap}`);
    assert.equal(t.lavaTicks, 0);
    assert.ok(t.previewMiss < 1e-9, `the guard's preview is the tick (${t.previewMiss})`);
    if (arm === "fix") assert.ok(top > 66, `climbed the column (${top})`);

    // (goto) nav's goTo across the twisting vines.
    await standAt({ x: -2187.5, y: 58, z: 618.5 }, EAST);
    const lavaNear: string[] = [];
    for (let x = -2192; x <= -2180; x++) for (let y = 55; y <= 61; y++) for (let z = 613; z <= 623; z++) if ((bot.blockAt(new Vec3(x, y, z))?.name ?? "") === "lava") lavaNear.push(`${x},${y},${z}`);
    console.log(`MEASURE ${arm} forest goto start: in lava ${(bot.entity as unknown as { isInLava?: boolean }).isInLava}; lava near the strip's west end: ${lavaNear.join(" ") || "none"}`);
    c0 = corrections;
    t = track();
    const g0 = Date.now();
    const outcome = await goTo(arena.body.context(new AbortController().signal), { x: -2173, y: 58, z: 618 }, { range: 0, timeoutMs: 60000 }).then(
      () => "reached",
      (e: Error) => `failed: ${e.message.slice(0, 160)}`
    );
    secs = (Date.now() - g0) / 1000;
    t.stop();
    gap = await gapAtRest();
    const g = bot.entity.position;
    console.log(`MEASURE ${arm} forest goto: ${outcome} in ${r2(secs)} s at (${r2(g.x)}, ${r2(g.y)}, ${r2(g.z)}); ${trackText(t)}; corrections ${corrections - c0}; gap ${gap}`);
    assert.equal(t.lavaTicks, 0);
    assert.ok(t.previewMiss < 1e-9, `the guard's preview is the tick (${t.previewMiss})`);
  }
});
