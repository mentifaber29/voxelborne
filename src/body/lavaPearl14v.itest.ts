// Round 14v on the server (docs/phases/14v.md): z14f-s6's pearl out of the lava (the line d64ef2a1, server 6, 160.7 min, "tried
// to swim in lava to escape Hoglin"). A hoglin's blow threw the bot off its bridge 13.6 down into the Nether's lava sea at
// (1024.1, 30.3, -141.9); escape_lava threw a pearl at once, "pearl to (1045, 36, -155) ..., 24.9 off (at a rim) (a throw that
// may miss), 21 ticks, pitch 24.7 from the eyes at y 30.64"; it came down at (1044.0, 35.7, -153.5), over the lava beside the
// ledge, the body fell 5.5 back in, and at health 3 no second pearl: dead. The fixture 14p-z14f-s6-bridge (server 6's world
// copy at the death: the bridges, the lava sea, the islet beside the bridge, the forest's edge), laid in place in the Nether.
//
// Cases (PEARL14V names them, a comma list, sea by default; PEARL14V_REPS the reps, default 16, line and fix alternating by
// lavaPearl.ts's knob pearlAimKnobs.spread: odd reps the line, even reps the fix; PEARL14V_ARM=line or fix: every rep that arm):
//   sea  the run's: the bot put into the lava where the run's fall left it, the feet at (1024.1, 29, -141.9) (escape_lava's
//        "at (1024, 29, -142)"), the run's kit (12 pearls), health 17 (the run's 16.9 as it came into the lava), no program,
//        the reflexes alone, until 18 s after the first pearl's teleport, a death, or 40 s.
//   fall the run's fall: the bot let go 13.6 over the lava sea at the same place, (1024.1, 43.9, -141.9), as the blow's throw
//        left it (the fall's record: from y 42 off the bridge, 13.6 down into the lava at (1024.1, 30.3, -141.9)); it comes
//        into the lava falling and sinks, and the escape begins as the run's did. The rest as `sea`.
// One MEASURE line a rep: the first pearl's line and where it set the body down, whether the body was on a landing then and
// stayed out of the lava (landed), fell back into the lava after it (fellBack), the pearls thrown, died, the lowest health,
// the seconds in lava. Asserted (PEARL14V_ASSERT, default on, the fix's reps only): a pearl thrown, landed, not fallen back,
// alive. Every mob, ghast and fireball within 100 swept every 1.5 s.
// Needs a running server (MC_SERVER, under lockrun); the place is laid from the fixture at its own coordinates in the Nether.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { forgetLavaEscapes } from "./lavaEscape";
import { pearlAimKnobs } from "./lavaPearl";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.PEARL14V ?? "sea").split(",").filter(Boolean);
const REPS = Number(process.env.PEARL14V_REPS ?? 16);
const CHECK = process.env.PEARL14V_ASSERT !== "0";
const ARM = process.env.PEARL14V_ARM ?? "";
const TAG = "pearl14v";

let arena: Arena;
const h = arenaHelpers(() => arena);
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const r2 = (n: number): number => Math.round(n * 100) / 100;
let deaths = 0;

const SITE = readSite("14p-z14f-s6-bridge");
const BOX = `x=${SITE.kept.x0},y=${SITE.kept.y0},z=${SITE.kept.z0},dx=${SITE.kept.x1 - SITE.kept.x0},dy=${SITE.kept.y1 - SITE.kept.y0 + 20},dz=${SITE.kept.z1 - SITE.kept.z0}`;
/** Ghasts, their fireballs and every other mob within 100 of the place (the open lava sea round it). */
const AROUND = "x=924,y=0,z=-242,dx=200,dy=128,dz=200";
/** Where the patch is read from: the pillar's top on the bridge (14p's start), the place in sight. */
const ON_THE_BRIDGE = { x: 1032.5, y: 43, z: -139.5 };
/** The run's body in the lava when escape_lava began: "at (1024, 29, -142)", the eyes at y 30.64 when it threw. */
const IN_THE_LAVA = { x: 1024.1, y: 29, z: -141.9 };
/** The run's fall: 13.6 over where it came into the lava at y 30.3. */
const OVER_THE_LAVA = { x: 1024.1, y: 43.9, z: -141.9 };
/** The run's health as it came into the lava (16.9 at the first lava hurt). */
const HEALTH = 17;
/** After the first pearl's teleport, watched this long for a fall back into the lava and the burning out. */
const AFTER_MS = 18_000;
const MAX_MS = 40_000;

function result(name: string, rep: number, tree: string, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${tree} ${name} ${rep} ${JSON.stringify(data)}`);
}

before(async () => {
  arena = await openArena("PearlSeaBot");
  useArena(arena);
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
});

after(async () => {
  pearlAimKnobs.spread = true;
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
  forgetLavaEscapes(arena.bot);
});

/** z14f-s6's kit as carried at the fall (14p's drill's: worn, the shield's 10 uses left, the swords, its blocks, 12 pearls, food). */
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
  await eventually(() => arena.bot.inventory.items().some((i) => i.name === "ender_pearl" && i.count === 12), "the pearls");
}

let laid = false;

async function toPlace(p: { x: number; y: number; z: number }, yaw = 0): Promise<void> {
  const bot = arena.bot;
  const there = (): boolean => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - p.x) < 0.05 && Math.abs(bot.entity.position.z - p.z) < 0.05;
  for (let attempt = 0; attempt < 2 && !there(); attempt++) {
    await arena.cmd(`execute in minecraft:the_nether run tp ${bot.username} ${p.x} ${p.y} ${p.z} ${yaw} 0`);
    await eventually(there, "at the place", 15000).catch(() => undefined);
  }
  await eventually(there, "at the place", 15000);
}

async function layTheSea(): Promise<void> {
  const t0 = Date.now();
  if (!laid) {
    await laySite((c) => nether(c), SITE);
    laid = true;
  }
  await toPlace(ON_THE_BRIDGE, 90);
  const set = await patchSite((c) => nether(c), SITE, (p) => arena.bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: patched ${set.join("+")} cells`);
  await nether(`kill @e[type=!minecraft:player,${BOX}]`);
  console.log(`${TAG}: z14f-s6's lava sea ready in ${Math.round((Date.now() - t0) / 1000)} s`);
}

for (const kind of ["sea", "fall"] as const) {
  for (let rep = 1; rep <= REPS; rep++) {
    const tree = ARM === "line" || ARM === "fix" ? ARM : rep % 2 === 1 ? "line" : "fix";
    test(`${kind} ${rep} (${tree}): z14f-s6's ${kind === "fall" ? "fall 13.6 into" : "body put into"} the lava sea, 12 pearls: the pearl lands the body on a landing, no fall back`, { skip: !ONLY.includes(kind), timeout: 240_000 }, async () => {
      const bot = arena.bot;
      pearlAimKnobs.spread = tree === "fix";
      await kit();
      await layTheSea();
      await eventually(() => bot.entity.onGround, "on the bridge", 10000);
      await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
      await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
      await eventually(() => bot.health >= 19.9 && bot.food >= 20, "full health and food", 5000).catch(() => undefined);
      await sleep(600);
      await arena.cmd(`damage {bot} ${20 - HEALTH} minecraft:out_of_world`);
      await eventually(() => Math.abs(bot.health - HEALTH) < 0.6, `health ${HEALTH}`, 5000).catch(() => undefined);
      const startHealth = bot.health;
      await nether(`kill @e[type=!minecraft:player,${BOX}]`);
      const sweepAround = (): void => {
        void nether(`kill @e[type=!minecraft:player,type=!minecraft:item,type=!minecraft:ender_pearl,${AROUND}]`).catch(() => undefined);
      };
      sweepAround();
      const sweep = setInterval(sweepAround, 1500);
      const deaths0 = deaths;
      const lines: string[] = [];
      const reactions: string[] = [];
      let minHealth = bot.health;
      let lavaTicks = 0;
      let lavaAfter = 0;
      let firstLanding: string | null = null;
      let landedAt: number | null = null;
      let onLanding: boolean | null = null;
      const t0 = Date.now();
      const at = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}s`;
      const where = (): string => `(${r2(bot.entity.position.x)},${r2(bot.entity.position.y)},${r2(bot.entity.position.z)})`;
      const onEscape = (what: string): void => {
        lines.push(`${at()} ${String(what).slice(0, 260)}`);
        if (landedAt === null && /^threw an ender pearl out/.test(what)) {
          landedAt = Date.now();
          firstLanding = `${at()} ${where()}`;
        }
      };
      const onStart = (d: { name: string; why: string }): void => void reactions.push(`${at()} ${d.name} ${where()}: ${String(d.why).slice(0, 80)}`);
      const onHealth = (): void => {
        if (bot.health > 0) minHealth = Math.min(minHealth, bot.health);
      };
      const onTick = (): void => {
        const e = bot.entity as typeof bot.entity & { isInLava?: boolean };
        if (!e?.position || !String(bot.game.dimension).includes("nether")) return;
        if (e.isInLava) {
          lavaTicks += 1;
          if (landedAt !== null) lavaAfter += 1;
        }
        // On a landing: on the ground, out of the lava, within the first 2 s after the teleport.
        if (landedAt !== null && onLanding === null && Date.now() - landedAt > 150 && Date.now() - landedAt < 2000 && e.onGround && !e.isInLava) onLanding = true;
      };
      bot.on("lava_escape" as never, onEscape as never);
      bot.on("reaction_start" as never, onStart as never);
      bot.on("health", onHealth);
      bot.on("physicsTick", onTick);
      try {
        arena.body.reflexes.start();
        const put = kind === "fall" ? OVER_THE_LAVA : IN_THE_LAVA;
        await arena.cmd(`execute in minecraft:the_nether run tp ${bot.username} ${put.x} ${put.y} ${put.z} 120 0`);
        while (Date.now() - t0 < MAX_MS && deaths === deaths0) {
          if (landedAt !== null && Date.now() - landedAt > AFTER_MS) break;
          await sleep(250);
        }
      } finally {
        clearInterval(sweep);
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        bot.removeListener("lava_escape" as never, onEscape as never);
        bot.removeListener("reaction_start" as never, onStart as never);
        bot.removeListener("health", onHealth);
        bot.removeListener("physicsTick", onTick);
      }
      const died = deaths > deaths0;
      const thrown = lines.filter((l) => / pearl to /.test(l));
      const landed = landedAt !== null && onLanding === true && lavaAfter === 0;
      result(kind, rep, tree, {
        died,
        thrown: thrown.length,
        landed,
        fellBack: lavaAfter > 0,
        onLanding: onLanding === true,
        firstLanding,
        startHealth: r1(startHealth),
        minHealth: died ? 0 : r1(minHealth),
        lavaSeconds: r1(lavaTicks / 20),
        at: died ? null : where(),
        first: thrown[0] ?? null,
        lines: lines.slice(0, 8),
        reactions: reactions.slice(0, 8)
      });
      await nether(`kill @e[type=!minecraft:player,${BOX}]`);
      if (died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
      if (CHECK && tree === "fix") {
        assert.ok(thrown.length > 0, "a pearl thrown");
        assert.ok(landed, `landed on a landing, out of the lava: ${firstLanding}`);
        assert.ok(!died, "alive");
      }
    });
  }
}
