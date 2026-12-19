// Round 10o2 (docs/phases/10o2.md): z10f-s3's fall into the Nether's lava sea at its own place (the fixture
// 10o-z10f-ledge, laid again in place before each rep), with the run's kit: full iron with the golden helmet, a shield on,
// 2 ender pearls, an End run (the 14 pearls kept for the program's throws, pearlsKept.ts). The body comes off the hole's
// rim where the run's did, (-1375.5, 47, 2135.7), 16 down into the lava sea, reflexes on: escape_lava with no footing,
// no wall and no face; the pearl out (lavaPearl.ts) or not; alive after the burning or not.
// PEARL10O2_REPS=n (default 1), PEARL10O2_ASSERT=0 logs only, PEARL10O2_TREE names the tree in the log.
// Needs a running server (npm run server:up); servers in the pool by MC_SERVER. Its world must be z10f-s3's (server 3).
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import type { Vec3Like } from "../core/worldState";
import { setEndRun } from "./bowLock";
import { inventoryCount } from "./items";
import { forgetLavaEscapes } from "./lavaEscape";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite, readSite } from "./testing/siteFixture";

const REPS = Number(process.env.PEARL10O2_REPS ?? 1);
const CHECK = process.env.PEARL10O2_ASSERT !== "0";
const TREE = process.env.PEARL10O2_TREE ?? "fix";

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const at1 = (n: number): number => Math.round(n * 10) / 10;
const fixture = readSite("10o-z10f-ledge");
const K = fixture.kept;
const AREA = `x=${K.x0},y=${K.y0},z=${K.z0},dx=${K.x1 - K.x0},dy=${K.y1 - K.y0 + 20},dz=${K.z1 - K.z0}`;
/** Where z10f-s3 left the floor: over the open column beside the hole's floor, 16 over the lava sea. */
const OFF_THE_RIM: Vec3Like = { x: -1375.5, y: 47, z: 2135.7 };

before(async () => {
  arena = await openArena("LavaPearlBot");
  useArena(arena);
  arena.bot.on("death", () => {
    deaths += 1;
  });
});

after(async () => {
  arena?.body.reflexes.stop();
  setEndRun(arena.bot, false);
  await nether(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  await nether(`forceload remove ${K.x0} ${K.z0} ${K.x1} ${K.z1}`).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  await arena.reset();
  forgetLavaEscapes(arena.bot);
});

async function kit(): Promise<void> {
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await h.give("diamond_sword");
  await h.give("stone_pickaxe", 3);
  await h.give("shield", 3);
  await h.give("netherrack", 64);
  await h.give("cooked_chicken", 11);
  await h.give("water_bucket");
  await h.give("ender_pearl", 2);
  await readyShield(arena.bot);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield", "the shield on");
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`lava sea ${rep}: off the rim into the lava sea with 2 pearls in an End run: out by a pearl, alive`, { timeout: 300_000 }, async () => {
    const bot = arena.bot;
    await laySite((c) => nether(c), fixture);
    await nether(`kill @e[type=!minecraft:player,${AREA}]`);
    await kit();
    setEndRun(bot, true);
    const lines: string[] = [];
    const reactions: string[] = [];
    const hurts: number[] = [];
    let lowest = 20;
    let inLavaAt: number | null = null;
    let outAt: number | null = null;
    let lavaTicks = 0;
    const deaths0 = deaths;
    const onEscape = (what: string): void => void lines.push(what);
    const onReaction = (d: { name: string; why: string }): void => void reactions.push(`${d.name}: ${String(d.why).slice(0, 60)}`);
    const onHealth = (): void => {
      lowest = Math.min(lowest, bot.health);
      hurts.push(at1(bot.health));
    };
    const onTick = (): void => {
      const e = bot.entity as typeof bot.entity & { isInLava?: boolean };
      if (e?.isInLava) {
        lavaTicks += 1;
        inLavaAt ??= Date.now();
        outAt = null;
      } else if (inLavaAt !== null && bot.entity?.onGround) outAt ??= Date.now();
    };
    bot.on("lava_escape" as never, onEscape as never);
    bot.on("reaction_start" as never, onReaction as never);
    bot.on("health", onHealth);
    bot.on("physicsTick", onTick);
    // The throws as the server gets them: the use's rotation (degrees, the game's: pitch up negative) and where the body was.
    const uses: string[] = [];
    const client = bot._client as unknown as { write: (name: string, params: Record<string, unknown>) => void };
    const write = client.write;
    client.write = (name: string, params: Record<string, unknown>): void => {
      if (name === "use_item" && bot.heldItem?.name === "ender_pearl") {
        const r = params.rotation as { x: number; y: number } | undefined;
        const q = bot.entity.position;
        uses.push(`yaw ${r?.x.toFixed(1)} pitch ${r?.y.toFixed(1)} at ${q.x.toFixed(2)},${q.y.toFixed(2)},${q.z.toFixed(2)} v ${bot.entity.velocity.y.toFixed(3)}`);
      }
      write.call(client, name, params);
    };
    const saturation = (bot as unknown as { foodSaturation?: number }).foodSaturation ?? null;
    const t0 = Date.now();
    arena.body.reflexes.start();
    try {
      await nether(`tp ${bot.username} ${OFF_THE_RIM.x} ${OFF_THE_RIM.y} ${OFF_THE_RIM.z} 90 0`);
      // The fall, the lava, the escape, then the burning out (15 s of fire after the lava) and a while.
      const until = Date.now() + 40_000;
      while (Date.now() < until && deaths === deaths0) {
        if (outAt !== null && Date.now() - outAt > 22_000) break;
        await sleep(250);
      }
    } finally {
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      bot.removeListener("lava_escape" as never, onEscape as never);
      bot.removeListener("reaction_start" as never, onReaction as never);
      bot.removeListener("health", onHealth);
      bot.removeListener("physicsTick", onTick);
      client.write = write;
      setEndRun(bot, false);
    }
    const died = deaths > deaths0;
    const p = bot.entity?.position;
    const pearls = inventoryCount(bot, "ender_pearl");
    const thrown = lines.some((l) => /^pearl to /.test(l));
    const outBy = lines.find((l) => /^threw an ender pearl out/.test(l)) ?? null;
    const record = {
      died,
      inLava: inLavaAt !== null,
      lavaSeconds: at1(lavaTicks / 20),
      outAfterSeconds: inLavaAt !== null && outAt !== null && !died ? at1((outAt - inLavaAt) / 1000) : null,
      thrown,
      outBy,
      pearlsLeft: died ? null : pearls,
      lowestHealth: at1(lowest),
      healthEnd: died ? 0 : at1(bot.health),
      at: p && !died ? { x: at1(p.x), y: at1(p.y), z: at1(p.z) } : null,
      saturation,
      seconds: Math.round((Date.now() - t0) / 1000),
      uses,
      lines: lines.slice(0, 8),
      reactions: reactions.slice(0, 8)
    };
    console.log(`PEARL10O2 ${TREE} ${rep} ${JSON.stringify(record)}`);
    if (died) await eventually(() => bot.health > 0, "respawned", 20000).catch(() => undefined);
    if (CHECK) {
      assert.ok(inLavaAt !== null, "in the lava sea, as the run");
      assert.ok(thrown, "a pearl thrown out");
      assert.ok(!died, "alive");
      assert.ok(outAt !== null, "out of the lava, standing");
    }
  });
}
