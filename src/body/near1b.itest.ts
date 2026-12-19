// Round near1b on the server (docs/phases/near1.md, section 6): near1 in a real warped forest, not the sky box. The owner asked
// (2026-12-16) whether the behaviour was checked in a real forest. The place: tobycm9's run 13 (the run the owner watched), its
// forest at (-135..-65, 42..84, -250..-180) in the Nether (trace 5500 to 5700 s), read from the run's recording
// (fixtures/sites/near1b-tobycm9-13-forest, replaySite.ts at 200 s of its piece) and patched into the test world's
// own Nether where it lay. Its south-east floor: nylium slopes from 52 to 62, netherrack steps of 5 to 8, stems, lava pools.
// The bot at (-85.5, 55, -198.5) with near1's kit, the vanilla profile, the reflexes on, mc.pearlHunt as the model calls it;
// four calm endermen on the real floor: one 6 off on the slope, two 1.4 apart 11 off up the slope, one on a netherrack step
// 8 above the floor 4 off (no way up on foot). Until all four are dead or NEAR1B_MS (150 s); the line (NEAR1=off) and the fix.
// NEAR1B_ARMS "line,fix", NEAR1B_REPS 1, NEAR1B_ASSERT=0: no asserts (the fix: no death, at least three killed).
// Run: npm run test:file -- src/body/near1b.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { forgetAnger } from "./angerLeft";
import { resetEndermanWatch } from "./endermen";
import { forgetSearch } from "./fortressSearch";
import { forgetLavaBridgePause } from "./lavaBridge";
import { forgetRoom } from "./makeRoom";
import { nearKnobs, nearKnobsOf } from "./nearEnderman";
import { forgetPearlHunt, type PearlHuntResult } from "./pearlHunt";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { setRoomAdvisor } from "./roomChoice";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { patchSite, readSite, unloadSite } from "./testing/siteFixture";
import { resetWarpedForest } from "./warpedForest";

const ARMS = (process.env.NEAR1B_ARMS ?? "line,fix").split(",").filter(Boolean) as Array<"line" | "fix">;
const REPS = Number(process.env.NEAR1B_REPS ?? 1);
const HUNT_MS = Number(process.env.NEAR1B_MS ?? 150_000);
const CHECK = process.env.NEAR1B_ASSERT !== "0";
const TAG = "near1b";

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const SITE = readSite("near1b-tobycm9-13-forest");
const K = SITE.kept;
const SEL = `x=${K.x0 - 32},y=${K.y0 - 24},z=${K.z0 - 32},dx=${K.x1 - K.x0 + 64},dy=${K.y1 - K.y0 + 48},dz=${K.z1 - K.z0 + 64}`;
const START = { x: -85.5, y: 55, z: -198.5 };
/** The real floor's cells (the block the enderman stands on is one under): read off the fixture. */
const ENDERMEN: Array<{ name: string; at: Vec3Like }> = [
  { name: "slope 6", at: { x: -92, y: 56, z: -200 } },
  { name: "pair a", at: { x: -82, y: 57, z: -189 } },
  { name: "pair b", at: { x: -81, y: 58, z: -188 } },
  { name: "step", at: { x: -89, y: 63, z: -196 } }
];
const r1 = (n: number): number => Math.round(n * 10) / 10;

before(async () => {
  arena = await openArena("NearWood");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  Object.assign(nearKnobs, nearKnobsOf("on"));
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await nether(`kill @e[type=!minecraft:player,${SEL}]`).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await unloadSite((c) => nether(c), SITE).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  setPerception(arena.bot, OPEN);
  setRoomAdvisor(arena.bot, null);
  await arena.reset();
  forgetPearlHunt(arena.bot);
  forgetSearch(arena.bot);
  resetWarpedForest(arena.bot);
  resetEndermanWatch(arena.bot);
  forgetRoom(arena.bot);
  forgetLavaBridgePause(arena.bot);
  forgetAnger(arena.bot);
});

async function toPlace(p: Vec3Like): Promise<void> {
  const bot = arena.bot;
  await nether(`tp ${bot.username} ${p.x} ${p.y} ${p.z} 0 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - p.x) < 0.1 && Math.abs(bot.entity.position.z - p.z) < 0.1, "at the place", 30000);
}

/** The forest laid where it lay (every cell that differs set), its biome, nothing alive in it, nothing lying. */
async function layForest(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:resistance 120 4 true");
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`).catch(() => undefined);
  await toPlace({ x: Math.floor((K.x0 + K.x1) / 2) + 0.5, y: 128, z: Math.floor((K.z0 + K.z1) / 2) + 0.5 });
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z)) && !!bot.blockAt(new Vec3(x, K.y1, z))), "the place's chunks at the client", 60000);
  await sleep(800);
  const set = await patchSite((c) => nether(c), SITE, (p) => bot.blockAt(p), 4, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: patched ${set.join("+")} cells`);
  await nether(`fillbiome ${K.x0} ${K.y0} ${K.z0} ${K.x1} ${K.y1} ${K.z1} minecraft:warped_forest`).catch(() => undefined);
  await nether(`kill @e[type=!minecraft:player,${SEL}]`).catch(() => undefined);
}

async function toStart(): Promise<void> {
  const bot = arena.bot;
  await toPlace(START);
  await eventually(() => bot.entity.onGround && bot.blockAt(bot.entity.position.offset(0, -1, 0))?.name === "warped_nylium", "on the forest's floor", 20000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await sleep(800);
}

async function kit(): Promise<void> {
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await h.give("diamond_sword");
  await h.give("iron_pickaxe");
  await h.give("shield", 3);
  await h.give("cooked_beef", 24);
  await h.give("cobblestone", 48);
  await h.give("oak_log", 8);
  await readyShield(arena.bot);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield", "the shield on");
}

let summons = 0;
async function summonEnderman(p: Vec3Like): Promise<Entity> {
  const bot = arena.bot;
  const before = new Set(Object.values(bot.entities).filter((e) => e.name === "enderman").map((e) => e.id));
  await nether(`summon minecraft:enderman ${p.x + 0.5} ${p.y} ${p.z + 0.5} {PersistenceRequired:1b,Tags:["${TAG}","${TAG}_${++summons}"]}`);
  let found: Entity | undefined;
  await eventually(() => !!(found = Object.values(bot.entities).find((e) => e.name === "enderman" && !before.has(e.id) && e.position && e.position.distanceTo(new Vec3(p.x + 0.5, p.y, p.z + 0.5)) < 4)), "the enderman at the client", 10000);
  return found!;
}

function creepy(bot: Bot, e: Entity): boolean {
  const keys = (bot.registry.entitiesByName as Record<string, { metadataKeys?: string[] } | undefined>).enderman?.metadataKeys;
  const i = keys ? keys.indexOf("creepy") : -1;
  return i >= 0 && (e.metadata as unknown[] | undefined)?.[i] === true;
}

/** The Nether's own mobs swept from the place; endermen not the test's sent into the void. */
async function sweep(): Promise<void> {
  await nether(`kill @e[type=!minecraft:player,type=!minecraft:item,type=!minecraft:enderman,type=!#minecraft:boat,${SEL}]`).catch(() => undefined);
  await nether(`execute as @e[type=minecraft:enderman,tag=!${TAG},${SEL}] at @s run tp @s ~ -100 ~`).catch(() => undefined);
}

for (const arm of ARMS) {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`forest ${arm} ${rep}: four calm endermen on run 13's real forest floor (a slope, a pair, a step)`, { timeout: HUNT_MS + 240_000 }, async () => {
      const bot = arena.bot;
      Object.assign(nearKnobs, nearKnobsOf(arm === "line" ? "off" : "on"));
      await layForest();
      await nether(`kill @e[type=minecraft:enderman,tag=${TAG},${SEL}]`).catch(() => undefined);
      await toStart();
      await kit();
      setPerception(bot, VANILLA);
      const es = [] as Entity[];
      for (const e of ENDERMEN) es.push(await summonEnderman(e.at));
      const ids = es.map((e) => e.id);
      const name = new Map(ids.map((id, i) => [id, ENDERMEN[i].name]));
      // Watch: anger, death, the hunt's lines and fights, the health.
      const t0 = Date.now();
      const sec = (): number => r1((Date.now() - t0) / 1000);
      const diedAt = new Map<number, number>();
      const angryAt = new Map<number, number>();
      const lines: string[] = [];
      const fights: Array<Record<string, unknown>> = [];
      let lowest = bot.health;
      const deathsBefore = deaths;
      const tick = setInterval(() => {
        for (const id of ids) {
          const e = bot.entities[id];
          if (!e) diedAt.has(id) || diedAt.set(id, sec());
          else if (!angryAt.has(id) && creepy(bot, e)) angryAt.set(id, sec());
        }
      }, 100);
      const onLine = (l: string): void => void (lines.length < 300 && lines.push(`${sec()}s ${l}`));
      const onWatch = (d: Record<string, unknown>): void => void (d.hunt && fights.push({ t: sec(), who: name.get(Number(d.target)) ?? d.target, d: d.distance, killed: d.killed, stared: d.stared, walked: d.walked ?? false, s: d.seconds, left: d.left ?? null, stopped: d.stopped ?? null }));
      const onHealth = (): void => void (lowest = Math.min(lowest, bot.health));
      bot.on("pearl_hunt" as never, onLine as never);
      bot.on("enderman_watch" as never, onWatch as never);
      bot.on("health", onHealth);
      const sweeper = setInterval(() => void sweep(), 3000);
      let allDeadAt = 0;
      const ender = setInterval(() => {
        if (ids.some((id) => bot.entities[id])) return;
        allDeadAt ||= Date.now();
        if (Date.now() - allDeadAt >= 8000) arena.body.interrupt("near1b: the endermen dead");
      }, 250);
      const cuts: string[] = [];
      let calls = 0;
      arena.body.reflexes.start();
      try {
        while (Date.now() - t0 < HUNT_MS && deaths === deathsBefore && ids.some((id) => bot.entities[id])) {
          calls += 1;
          const left = HUNT_MS - (Date.now() - t0);
          const r = await arena.body.runProgram(`return await mc.pearlHunt({ pearls: 64, minutes: ${r1(Math.max(0.5, left / 60_000))} });`, { timeoutMs: Math.min(600_000, left + 5000) });
          if (r.status === "ok" && (r.value as PearlHuntResult | undefined)?.stoppedBecause !== "time") break;
          if (r.status !== "ok") cuts.push(`${sec()}s ${r.status}: ${r.error ? r.error.message.slice(0, 120) : ""}`);
          await sleep(500);
        }
      } finally {
        clearInterval(tick);
        clearInterval(sweeper);
        clearInterval(ender);
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        bot.removeListener("pearl_hunt" as never, onLine as never);
        bot.removeListener("enderman_watch" as never, onWatch as never);
        bot.removeListener("health", onHealth);
      }
      const died = deaths !== deathsBefore;
      const killed = ids.filter((id) => diedAt.has(id)).length;
      const data = {
        killed,
        died,
        lowest: r1(lowest),
        pearls: bot.inventory.items().filter((i) => i.name === "ender_pearl").reduce((n, i) => n + i.count, 0),
        diedAt: Object.fromEntries(ids.map((id) => [name.get(id), diedAt.get(id) ?? null])),
        angryAt: Object.fromEntries(ids.map((id) => [name.get(id), angryAt.get(id) ?? null])),
        fights,
        held: [...new Set(lines.filter((l) => /held:|step off|toward a lone|on to the forest|walk stopped/.test(l)).map((l) => l.replace(/^[0-9.]+s /, "").replace(/-?[0-9.]+/g, "N")))].slice(0, 10),
        calls,
        cuts: cuts.slice(0, 4)
      };
      console.log(`RESULT forest ${arm} ${rep}: ${JSON.stringify(data)}`);
      if (CHECK && arm === "fix") {
        assert.equal(died, false, "no death");
        assert.ok(killed >= 3, `at least three of four killed: ${JSON.stringify(data.diedAt)}`);
      }
    });
  }
}
