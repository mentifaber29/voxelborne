// Round 14p on the server (docs/phases/14p.md): z14f-s6's death (the line d64ef2a1, server 6, 160.7 min, "tried to swim in lava
// to escape Hoglin"). In the Nether, an iron helmet, a golden chestplate, iron leggings and boots, a stone sword, a shield with
// 10 uses left, 12 ender pearls, on its own bridges one block wide at y 40 over the lava sea (its top at 31). After the group's
// flight had run it 44 east to the bridge's east end, its model put it up a pillar (mc.pillar(6)); the defend reflex cut that at
// 2 up, the group's flight began on the pillar's top, out of the hoglins' reach, and its leg dropped the bot onto the bridge
// and ran it west into them: three blows, the third threw it off the bridge 13.6 down into the lava. The fixture
// 14p-z14f-s6-bridge (server 6's world copy at the death: the bridges, the pillar of 2 at (1032, 41..42, -140), the lava).
//
// Cases (PERCH14P names them, a comma list, perch by default; PERCH14P_REPS the reps, default 12, line and fix alternating by
// perchHold.ts's knob perchHoldKnobs.group: odd reps the line, even reps the fix; PERCH14P_ARM=line or fix: every rep that arm):
//   perch  the run's: the bot on the pillar's top (1032.5, 43, -139.5) facing west, the run's kit, no program; the four hoglins
//          on the bridge where the model's last look saw them ((1030, -139) 2.9 off, (1023.8, -139.5), (1021.5, -139),
//          (1018.4, -139.1)), awake: they come. PERCH14P_MS (45 s by default), the reflexes alone.
// One MEASURE line a rep: died, the falls into the lava, the ticks in lava, the lowest health, the hoglins' blows that landed,
// the reactions, the hold's lines. Asserted (PERCH14P_ASSERT, default on, the fix's reps only): alive, no fall into the lava.
// Needs a running server (MC_SERVER, under lockrun); the place is laid from the fixture at its own coordinates in the Nether.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import type { Entity } from "prismarine-entity";
import type { Vec3Like } from "../core/worldState";
import { recordFalls, type FallRecord } from "./fallLog";
import { perchHoldKnobs } from "./perchHold";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.PERCH14P ?? "perch").split(",").filter(Boolean);
const REPS = Number(process.env.PERCH14P_REPS ?? 12);
const CHECK = process.env.PERCH14P_ASSERT !== "0";
const ARM = process.env.PERCH14P_ARM ?? "";
const RUN_MS = Number(process.env.PERCH14P_MS ?? 45000);
const TAG = "perch14p";

let arena: Arena;
const h = arenaHelpers(() => arena);
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const r2 = (n: number): number => Math.round(n * 100) / 100;
const falls: FallRecord[] = [];
let deaths = 0;

const SITE = readSite("14p-z14f-s6-bridge");
const BOX = `x=${SITE.kept.x0},y=${SITE.kept.y0},z=${SITE.kept.z0},dx=${SITE.kept.x1 - SITE.kept.x0},dy=${SITE.kept.y1 - SITE.kept.y0 + 20},dz=${SITE.kept.z1 - SITE.kept.z0}`;
/** Ghasts, their fireballs and the forest's own mobs within 100 of the pillar (the open lava sea round it). */
const AROUND = "x=932,y=0,z=-240,dx=200,dy=128,dz=200";
/** The pillar's top: the run's bot at (1032.5, 43.4, -139.5) when the defend cut its mc.pillar(6), 2 up. */
const START = { x: 1032.5, y: 43, z: -139.5 };
/** The hoglins where the model's last look saw them (turn 200's observation, -8.7 s), on the bridge's feet level 41. */
const HOGLINS = [
  { x: 1030.5, y: 41, z: -139.5 },
  { x: 1023.8, y: 41, z: -139.5 },
  { x: 1021.5, y: 41, z: -139.5 },
  { x: 1018.4, y: 41, z: -139.5 }
];
/** The bridge's feet level: how far under it the bot went says where it went. */
const DECK_FEET = 41;

function result(name: string, rep: number, tree: string, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${tree} ${name} ${rep} ${JSON.stringify(data)}`);
}

before(async () => {
  arena = await openArena("PerchBot");
  useArena(arena);
  recordFalls(arena.bot, (fall) => falls.push(fall));
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
});

after(async () => {
  perchHoldKnobs.group = true;
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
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
  arena.bot.clearControlStates();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  await arena.reset();
});

/** z14f-s6's kit as carried at -8.7 s (worn, the shield's 10 uses left, the fresh stone sword and the worn one, its blocks and food). */
async function kit(): Promise<void> {
  for (const [slot, item] of [["head", "iron_helmet"], ["chest", "golden_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield[minecraft:damage=326]");
  await arena.cmd("give {bot} minecraft:stone_sword[minecraft:damage=8] 1");
  await arena.cmd("give {bot} minecraft:stone_sword[minecraft:damage=122] 1");
  await arena.cmd("give {bot} minecraft:stone_pickaxe[minecraft:damage=85] 1");
  await h.give("netherrack", 22);
  await h.give("basalt", 10);
  await h.give("soul_sand", 11);
  await h.give("blackstone", 6);
  await h.give("ender_pearl", 12);
  await h.give("cooked_porkchop", 15);
  await h.give("cooked_beef", 2);
  await h.give("porkchop", 3);
  await h.give("iron_chestplate");
  await h.give("crafting_table");
  await readyShield(arena.bot);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield", "the shield on");
  await eventually(() => arena.bot.inventory.slots[6]?.name === "golden_chestplate", "the armour on");
  await eventually(() => arena.bot.inventory.items().filter((i) => i.name === "stone_sword").length === 2, "the swords");
}

async function heal(): Promise<void> {
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => arena.bot.health >= 19.9 && arena.bot.food >= 20, "full health and food", 5000).catch(() => undefined);
}

let laid = false;

async function toPlace(p: Vec3Like, yaw = 0): Promise<void> {
  const bot = arena.bot;
  const there = (): boolean => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - p.x) < 0.05 && Math.abs(bot.entity.position.z - p.z) < 0.05;
  for (let attempt = 0; attempt < 2 && !there(); attempt++) {
    await arena.cmd(`execute in minecraft:the_nether run tp ${bot.username} ${p.x} ${p.y} ${p.z} ${yaw} 0`);
    await eventually(there, "at the place", 15000).catch(() => undefined);
  }
  await eventually(there, "at the place", 15000);
}

async function layTheBridge(): Promise<void> {
  const t0 = Date.now();
  if (!laid) {
    await laySite((c) => nether(c), SITE);
    laid = true;
  }
  await toPlace(START, 90);
  const set = await patchSite((c) => nether(c), SITE, (p) => arena.bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: patched ${set.join("+")} cells`);
  await nether(`kill @e[type=!minecraft:player,${BOX}]`);
  console.log(`${TAG}: z14f-s6's bridge ready in ${Math.round((Date.now() - t0) / 1000)} s`);
}

interface Watch {
  started: string[];
  ended: string[];
  pillar: string[];
  escape: string[];
  hurts: string[];
  swings: string[];
  lowest: number;
  lavaTicks: number;
  died: boolean;
  falls: string[];
  minHealth: number;
  stop(): void;
}

function watch(): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}s`;
  const where = (): string => `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})`;
  const falls0 = falls.length;
  const deaths0 = deaths;
  let current: string | null = null;
  const w: Watch = { started: [], ended: [], pillar: [], escape: [], hurts: [], swings: [], lowest: bot.entity.position.y, lavaTicks: 0, died: false, falls: [], minHealth: bot.health, stop: () => undefined };
  const onStart = (d: { name: string; why: string }): void => {
    current = d.name;
    w.started.push(`${at()} ${d.name} ${where()}: ${String(d.why).slice(0, 120)}`);
  };
  const onEnd = (d: { name: string; outcome: string }): void => {
    current = null;
    w.ended.push(`${at()} ${d.name} ${where()}: ${String(d.outcome).slice(0, 320)}`);
  };
  const onPillar = (what: string): void => void w.pillar.push(`${at()} ${String(what).slice(0, 200)}`);
  const onEscape = (what: string): void => void w.escape.push(`${at()} ${String(what).slice(0, 200)}`);
  const onSwing = (e: Entity): void => {
    if (e.name !== "hoglin" || !e.position || !bot.entity || e.position.distanceTo(bot.entity.position) > 5) return;
    w.swings.push(`${at()} #${e.id % 1000} from ${r1(e.position.distanceTo(bot.entity.position))} at ${where()} shield ${bot.usingHeldItem ? "up" : "down"} ${current ?? "none"}`);
  };
  let last = bot.health;
  const onHealth = (): void => {
    const lava = !!(bot.entity as typeof bot.entity & { isInLava?: boolean })?.isInLava;
    if (bot.health < last - 0.01 && bot.health > 0 && !lava) w.hurts.push(`${at()} ${r1(last - bot.health)} at ${where()} ${current ?? "none"}`);
    last = bot.health;
    if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
  };
  const onTick = (): void => {
    if (!bot.entity?.position || !String(bot.game.dimension).includes("nether")) return;
    w.lowest = Math.min(w.lowest, bot.entity.position.y);
    if ((bot.entity as typeof bot.entity & { isInLava?: boolean }).isInLava) w.lavaTicks += 1;
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("pillar" as never, onPillar as never);
  bot.on("lava_escape" as never, onEscape as never);
  bot.on("entitySwingArm", onSwing);
  bot.on("health", onHealth);
  bot.on("physicsTick", onTick);
  w.stop = () => {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("pillar" as never, onPillar as never);
    bot.removeListener("lava_escape" as never, onEscape as never);
    bot.removeListener("entitySwingArm", onSwing);
    bot.removeListener("health", onHealth);
    bot.removeListener("physicsTick", onTick);
    w.died = deaths > deaths0;
    w.falls = falls.slice(falls0).filter((f) => f.blocks >= 4).map((f) => `${f.blocks} from (${r1(f.from.x)},${r1(f.from.y)},${r1(f.from.z)}) into ${f.landedIn}`);
  };
  return w;
}

for (const kind of ["perch"] as const) {
  for (let rep = 1; rep <= REPS; rep++) {
    const tree = ARM === "line" || ARM === "fix" ? ARM : rep % 2 === 1 ? "line" : "fix";
    test(`${kind} ${rep} (${tree}): z14f-s6's pillar of 2 on the bridge over the lava, four hoglins coming along it: no fall into the lava`, { skip: !ONLY.includes(kind), timeout: 240_000 }, async () => {
      const bot = arena.bot;
      perchHoldKnobs.group = tree === "fix";
      await kit();
      await layTheBridge();
      await toPlace(START, 90);
      await eventually(() => bot.entity.onGround, "on the pillar's top", 10000);
      await heal();
      await nether(`kill @e[type=!minecraft:player,${BOX}]`);
      const sweepAround = (): void => {
        void nether(`kill @e[type=minecraft:ghast,${AROUND}]`).catch(() => undefined);
        void nether(`kill @e[type=minecraft:fireball,${AROUND}]`).catch(() => undefined);
        void nether(`kill @e[type=minecraft:hoglin,tag=!${TAG},${AROUND}]`).catch(() => undefined);
        void nether(`kill @e[type=!minecraft:player,type=!minecraft:hoglin,type=!minecraft:item,type=!minecraft:ender_pearl,${AROUND}]`).catch(() => undefined);
      };
      sweepAround();
      const sweep = setInterval(sweepAround, 1500);
      const deaths0 = deaths;
      arena.body.reflexes.start();
      let w: Watch | null = null;
      try {
        w = watch();
        for (const p of HOGLINS) await nether(`summon minecraft:hoglin ${p.x} ${p.y} ${p.z} {IsImmuneToZombification:1b,PersistenceRequired:1b,Tags:["${TAG}"],Rotation:[-90f,0f]}`);
        const until = Date.now() + RUN_MS;
        while (Date.now() < until && deaths === deaths0) await sleep(250);
      } finally {
        clearInterval(sweep);
      }
      await sleep(1000);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      w?.stop();
      if (!w) throw new Error("no watch");
      const left = (await nether(`execute if entity @e[type=minecraft:hoglin,tag=${TAG},${BOX}]`).catch(() => "")).match(/Count: (\d+)/)?.[1] ?? "0";
      const p = bot.entity.position;
      result(kind, rep, tree, {
        died: w.died,
        falls: w.falls,
        lavaTicks: w.lavaTicks,
        minHealth: r1(w.minHealth),
        lowestUnder: r1(DECK_FEET - w.lowest),
        blows: w.hurts.length,
        hoglinsLeft: left,
        at: `(${r2(p.x)},${r2(p.y)},${r2(p.z)})`,
        hurts: w.hurts.slice(0, 10),
        swings: w.swings.slice(0, 10),
        started: w.started.slice(0, 8),
        ended: w.ended.slice(0, 8),
        pillar: w.pillar.slice(0, 8),
        escape: w.escape.slice(0, 6)
      });
      await nether(`kill @e[type=!minecraft:player,${BOX}]`);
      if (w.died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
      if (CHECK && tree === "fix") {
        assert.ok(!w.died, "alive");
        assert.ok(!w.falls.some((f) => / into lava$/.test(f)), `no fall into the lava: ${w.falls.join("; ")}`);
      }
    });
  }
}
