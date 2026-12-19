// Round 20d3 on the server (docs/phases/20d3.md): the owner's 108 of 2026-12-05, the bridges and the strip's seals spare 20d2's
// Nether reserve of the overworld's stone (the last 11 cobblestone, kept for spare stone pickaxes); the blaze cage may still take
// it (netherrack burns after a fireball). Three cases, in the Nether, each rep with the bot's kit given anew:
//  - bridge: a sealed box in the Nether's sky (20d2's, 9f's quiet box) with an 8 wide channel of lava across it, no way round;
//            the kit 16 cobblestone and 16 netherrack (a tie: the line's most carried kind is the list's first, cobblestone), an
//            iron pickaxe, no iron ingots (the reserve holds: pickaxePlan.ts cobbleSpare); goTo across (walkLegs' lava bridge).
//            Fire resistance, as lavaBridge.itest.ts: a fall into the lava shows as a failure, not as a death.
//  - seal:   15b2's block of netherrack with six lava sources by the strip's stair and tunnel (fixture 15b2-lava-wall, laid anew
//            each rep); the gold watch's strip (stripMineNetherGold: 45 nuggets, only netherrack, east). The kit 11 cobblestone
//            and COBBLE20D3_SEAL_RACK netherrack (default 0: what the strip digs is its netherrack), iron armour, an iron
//            pickaxe. Two starts (COBBLE20D3_SEAL_STARTS, default "rock,top"):
//            top:  the bot on the block's top at (3002.5, 141, 3006.5), netherGold.ts's call (4 down, 90 s): the stair first.
//            rock: the bot in a pocket at the tunnel's level, (3006.5, 137, 3006.5), 3 west of the lava beside the tunnel's
//                  feet (4 down's stair dug already: down 0, 45 s): the first seals come while few blocks are dug.
//  - cage:   the bisect fortress's far spawner (blazeCage.itest.ts's quiet build: spawners off), mc.blazeCage({minutes: 0.1,
//            rods: 1}); the kit 11 cobblestone and 64 netherrack: the cage takes its cobblestone first in both arms.
// Arms (COBBLE20D3_ARMS, default "line,fix", turned every other rep): line cobbleKeepKnobs.bridge and .seal off (20d2's line:
// the most carried kind), fix both on. 20d2's own knob (cobbleKeepKnobs.nether) stays on in both. COBBLE20D3_REPS (default 3),
// COBBLE20D3_CASES (default "bridge,seal,cage").
// Run: npx tsx tools/coordinator/lockrun.ts 9 "20d3 cobble" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/cobbleKeep20d3.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { cobbleKeepKnobs } from "./pickaxePlan";
import { forgetLavaBridgePause, lavaBridgeEvents } from "./lavaBridge";
import { goTo, stopNavigation } from "./nav";
import { stripMineNetherGold } from "./stripMine";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";
import { placeOf, resetArena, toWorld } from "../eval/arena/ground";
import { SPAWNERS } from "../eval/arena/knobs";

let arena: Arena;
const ARMS = (process.env.COBBLE20D3_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter((s) => s === "line" || s === "fix");
const REPS = Math.max(1, Number(process.env.COBBLE20D3_REPS ?? 3));
const CASES = (process.env.COBBLE20D3_CASES ?? "bridge,seal,cage").split(",").map((s) => s.trim());
const SEAL_RACK = Math.max(0, Number(process.env.COBBLE20D3_SEAL_RACK ?? 0));
const SEAL_STARTS = (process.env.COBBLE20D3_SEAL_STARTS ?? "rock,top").split(",").map((s) => s.trim()).filter((s) => s === "rock" || s === "top");
const knobsWere = { ...cobbleKeepKnobs };
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const results: string[] = [];

/** The bridge's box in the Nether's sky: its floor netherrack at y 99 (feet 100), the lava channel x +3 to +10 under the floor. */
const BR = { x: 8400, y: 100, z: 8400 };
const CHANNEL = { x0: BR.x + 3, x1: BR.x + 10 };
/** 15b2's place: the bot on the block's top, facing east. */
const SEAL_SITE = "15b2-lava-wall";
const SEAL_AT: Record<string, { at: { x: number; y: number; z: number }; down: number; seconds: number; air: Array<[number, number, number]> }> = {
  top: { at: { x: 3002.5, y: 141, z: 3006.5 }, down: 4, seconds: 90, air: [] },
  rock: { at: { x: 3006.5, y: 137, z: 3006.5 }, down: 0, seconds: 45, air: [[3006, 137, 3006], [3006, 138, 3006]] }
};
/** The fortress arena's far spawner and the foot of its stairs (blazeCage.itest.ts's). */
const place = placeOf("copy");
const FAR = toWorld(SPAWNERS[1], place);
const FAR_FOOT = { x: FAR.x - 5 + 0.5, y: 60, z: FAR.z + 0.5 };

before(async () => {
  arena = await openArena("Cobble20d3");
  await arena.cmd("difficulty easy");
});

after(async () => {
  Object.assign(cobbleKeepKnobs, knobsWere);
  for (const r of results) console.log(`COBBLE20D3 ${r}`);
  arena?.body.reflexes.stop();
  await nether(`forceload remove ${BR.x - 8} ${BR.z - 8} ${BR.x + 24} ${BR.z + 8}`).catch(() => undefined);
  if (CASES.includes("seal")) await unloadSite(nether, readSite(SEAL_SITE)).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  stopNavigation(arena.bot);
  arena.bot.clearControlStates();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
});

function carried(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of arena.bot.inventory.items()) out[item.name] = (out[item.name] ?? 0) + item.count;
  return out;
}

function arm(name: string): void {
  cobbleKeepKnobs.bridge = name === "fix" ? "on" : "off";
  cobbleKeepKnobs.seal = name === "fix" ? "on" : "off";
}

/** The kit: armour (a golden helmet in the Nether), then the items given, each waited for. */
async function kit(items: Array<[string, number]>, iron = false): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", iron ? "iron_chestplate" : "air"], ["legs", iron ? "iron_leggings" : "air"], ["feet", iron ? "iron_boots" : "air"]] as Array<[string, string]>) await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  for (const [item, n] of items) {
    let left = n;
    while (left > 0) {
      const k = Math.min(64, left);
      await arena.cmd(`give {bot} minecraft:${item} ${k}`);
      left -= k;
    }
    await eventually(() => (carried()[item] ?? 0) >= n, `${n} ${item}`, 5000);
  }
  bot.setQuickBarSlot(0);
  await sleep(600);
}

const used = (from: Record<string, number>, to: Record<string, number>, n: string): number => (from[n] ?? 0) - (to[n] ?? 0);

/** The bridge's box laid anew: a barrier shell, air, the netherrack floor, the channel's lava a block under the floor's level. */
async function intoBridgeBox(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("gamerule spawn_mobs false");
  await nether(`forceload add ${BR.x - 8} ${BR.z - 8} ${BR.x + 24} ${BR.z + 8}`);
  for (let i = 0; i < 50; i++) {
    const r = await nether(`fill ${BR.x - 8} ${BR.y - 5} ${BR.z - 7} ${BR.x + 24} ${BR.y + 8} ${BR.z + 7} minecraft:barrier outline`);
    if (/^Successfully filled|^No blocks were filled/.test(r)) break;
    await sleep(200);
  }
  await nether(`fill ${BR.x - 7} ${BR.y - 4} ${BR.z - 6} ${BR.x + 23} ${BR.y + 7} ${BR.z + 6} minecraft:air`);
  await nether(`fill ${BR.x - 7} ${BR.y - 4} ${BR.z - 6} ${BR.x + 23} ${BR.y - 1} ${BR.z + 6} minecraft:netherrack`);
  await nether(`fill ${CHANNEL.x0} ${BR.y - 1} ${BR.z - 6} ${CHANNEL.x1} ${BR.y - 1} ${BR.z + 6} minecraft:air`);
  await nether(`fill ${CHANNEL.x0} ${BR.y - 2} ${BR.z - 6} ${CHANNEL.x1} ${BR.y - 2} ${BR.z + 6} minecraft:lava`);
  await nether(`kill @e[type=!minecraft:player,x=${BR.x - 9},y=${BR.y - 6},z=${BR.z - 8},dx=34,dy=16,dz=16]`);
  await nether(`tp {bot} ${BR.x + 0.5} ${BR.y} ${BR.z + 0.5} -90 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.distanceTo(new Vec3(BR.x + 0.5, BR.y, BR.z + 0.5)) < 1 && bot.entity.onGround, "in the bridge's box", 30000);
  await eventually(() => bot.blockAt(new Vec3(CHANNEL.x1, BR.y - 2, BR.z))?.name === "lava", "the channel at the client", 15000);
  forgetLavaBridgePause(bot);
}

/** The blocks standing over the channel (the bridge), by name. */
function bridged(): Record<string, number> {
  const out: Record<string, number> = {};
  for (let x = CHANNEL.x0; x <= CHANNEL.x1; x++) {
    for (let z = BR.z - 6; z <= BR.z + 6; z++) {
      const b = arena.bot.blockAt(new Vec3(x, BR.y - 1, z));
      if (b && b.boundingBox === "block") out[b.name] = (out[b.name] ?? 0) + 1;
    }
  }
  return out;
}

const turned = (rep: number): string[] => (rep % 2 === 1 ? ARMS : [...ARMS].reverse());

if (CASES.includes("bridge")) {
  for (let rep = 1; rep <= REPS; rep++) {
    for (const a of turned(rep)) {
      test(`20d3 bridge ${a} #${rep}: an 8 wide lava channel in the Nether, 16 cobblestone and 16 netherrack: the fix bridges with netherrack, the 11 kept`, { timeout: 300_000 }, async (t) => {
        const bot = arena.bot;
        arm(a);
        await intoBridgeBox();
        await kit([["cobblestone", 16], ["netherrack", 16], ["iron_pickaxe", 1], ["cooked_beef", 8]]);
        await arena.cmd("effect give {bot} minecraft:fire_resistance 300 0 true");
        await arena.cmd("effect give {bot} minecraft:instant_health 1 5 true");
        await sleep(500);
        const was = carried();
        const cursor = lavaBridgeEvents(bot).length;
        let inLava = 0;
        const timer = setInterval(() => {
          if (bot.blockAt(bot.entity.position)?.name === "lava") inLava++;
        }, 50);
        const t0 = Date.now();
        const outcome = await goTo(arena.body.context(), { x: BR.x + 16.5, y: BR.y, z: BR.z + 0.5 }, { range: 1, timeoutMs: 120_000 }).then(
          () => "ok",
          (e: unknown) => `error: ${e instanceof Error ? e.message.slice(0, 200) : String(e)}`
        );
        clearInterval(timer);
        await sleep(600);
        const end = carried();
        const across = bot.entity.position.x > CHANNEL.x1 + 1;
        const line = `bridge ${a} #${rep}: ${outcome} in ${((Date.now() - t0) / 1000).toFixed(1)} s; across ${across}; over the lava ${JSON.stringify(bridged())}; used cobblestone ${used(was, end, "cobblestone")}, netherrack ${used(was, end, "netherrack")}; cobblestone ${was.cobblestone ?? 0} -> ${end.cobblestone ?? 0}; in lava ${inLava} samples; bridge: ${lavaBridgeEvents(bot).slice(cursor).join(" | ").slice(0, 400)}`;
        results.push(line);
        t.diagnostic(line);
        assert.ok(across, line);
        if (a === "fix") assert.ok((end.cobblestone ?? 0) >= 11, line);
      });
    }
  }
}

for (const start of CASES.includes("seal") ? SEAL_STARTS : []) {
  const S = SEAL_AT[start];
  for (let rep = 1; rep <= REPS; rep++) {
    for (const a of turned(rep)) {
      test(`20d3 seal ${start} ${a} #${rep}: the gold watch's strip at 15b2's lava wall with 11 cobblestone: the fix seals with netherrack, the 11 kept`, { timeout: 600_000 }, async (t) => {
        const bot = arena.bot;
        arm(a);
        await arena.cmd("gamerule spawn_mobs false");
        const site = readSite(SEAL_SITE);
        const K = site.kept;
        await laySite(nether, site);
        for (const [x, y, z] of S.air) await nether(`setblock ${x} ${y} ${z} minecraft:air`);
        await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 16},y=${K.y0 - 16},z=${K.z0 - 16},dx=${K.x1 - K.x0 + 32},dy=${K.y1 - K.y0 + 32},dz=${K.z1 - K.z0 + 32}]`);
        await nether(`tp {bot} ${S.at.x} ${S.at.y} ${S.at.z} -90 30`);
        await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.distanceTo(new Vec3(S.at.x, S.at.y, S.at.z)) < 0.8 && bot.entity.onGround, "the bot at its start", 30000);
        await eventually(() => bot.blockAt(new Vec3(3016, 137, 3006))?.name === "nether_gold_ore" && bot.blockAt(new Vec3(3005, 139, 3007))?.name === "lava", "the place at the client", 30000);
        await bot.look(-Math.PI / 2, 0, true).catch(() => undefined);
        await kit([["cobblestone", 11], ...(SEAL_RACK > 0 ? [["netherrack", SEAL_RACK] as [string, number]] : []), ["iron_pickaxe", 1], ["iron_sword", 1], ["cooked_beef", 16]], true);
        await arena.cmd("effect clear {bot}");
        await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
        await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
        await eventually(() => bot.health >= 20, "full health", 8000);
        let lavaTicks = 0;
        let lowest = bot.health;
        let died = false;
        const onDeath = (): void => {
          died = true;
        };
        const onTick = (): void => {
          if ((bot.entity as unknown as { isInLava?: boolean }).isInLava) lavaTicks += 1;
          if (bot.health > 0) lowest = Math.min(lowest, bot.health);
        };
        bot.on("death", onDeath);
        bot.on("physicsTick", onTick);
        // The fills as they go in: the block, where, when, and the cobblestone and netherrack carried then.
        const fills: string[] = [];
        const onBlock = (old: { name: string } | null, now: { name: string; position: Vec3 } | null): void => {
          if (!now || (now.name !== "cobblestone" && now.name !== "netherrack") || (old && old.name === now.name)) return;
          const p = now.position;
          if (p.x < K.x0 || p.x > K.x1 || p.y < K.y0 || p.y > K.y1 || p.z < K.z0 || p.z > K.z1) return;
          const c = carried();
          fills.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${now.name === "cobblestone" ? "C" : "N"}@${p.x},${p.y},${p.z} (${old?.name ?? "?"}; c${c.cobblestone ?? 0} n${c.netherrack ?? 0})`);
        };
        bot.world.on("blockUpdate", onBlock as never);
        const was = carried();
        const t0 = Date.now();
        let summary = "";
        try {
          const r = await stripMineNetherGold(arena.body.context(), { nuggets: 45, down: S.down, rackOnly: true }, S.seconds, "east");
          summary = `${r.stoppedBecause}; sealed ${JSON.stringify(r.sealed ?? {})}; dug ${r.dug}; tunnel ${r.tunnel.length}; met ${(r.met ?? []).join(" / ").slice(0, 300)}`;
        } catch (error) {
          summary = `error: ${error instanceof Error ? error.message.slice(0, 200) : String(error)}`;
        } finally {
          bot.removeListener("death", onDeath);
          bot.removeListener("physicsTick", onTick);
          bot.world.removeListener("blockUpdate", onBlock as never);
        }
        await sleep(600);
        const end = carried();
        const line = `seal ${start} ${a} #${rep}: ${summary} (${((Date.now() - t0) / 1000).toFixed(1)} s); cobblestone ${was.cobblestone ?? 0} -> ${end.cobblestone ?? 0}; netherrack ${was.netherrack ?? 0} -> ${end.netherrack ?? 0}; gold_nugget ${end.gold_nugget ?? 0}; lowest ${lowest.toFixed(1)}; in lava ${lavaTicks} ticks; ${died ? "DIED" : "alive"}; fills ${fills.length}: ${fills.slice(0, 24).join(" | ")}`;
        results.push(line);
        t.diagnostic(line);
        assert.equal(died, false, line);
        if (a === "fix") assert.equal(end.cobblestone ?? 0, 11, line);
      });
    }
  }
}

if (CASES.includes("cage")) {
  for (let rep = 1; rep <= REPS; rep++) {
    for (const a of turned(rep)) {
      test(`20d3 cage ${a} #${rep}: the blaze cage with 11 cobblestone and 64 netherrack: both arms take the cobblestone`, { timeout: 600_000 }, async (t) => {
        const bot = arena.bot;
        arm(a);
        await arena.reset();
        await resetArena(arena.cmd, place, "off");
        await nether(`forceload add ${Math.floor(FAR_FOOT.x) - 24} ${Math.floor(FAR_FOOT.z) - 24} ${Math.floor(FAR_FOOT.x) + 24} ${Math.floor(FAR_FOOT.z) + 24}`);
        await nether(`tp ${bot.username} ${FAR_FOOT.x} ${FAR_FOOT.y} ${FAR_FOOT.z} 90 0`);
        await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.distanceTo(new Vec3(FAR_FOOT.x, FAR_FOOT.y, FAR_FOOT.z)) < 1 && bot.entity.onGround, "the bot at the spawner's foot", 30000);
        await eventually(() => bot.blockAt(new Vec3(FAR.x, FAR.y, FAR.z))?.name === "spawner", "the fortress at the client", 15000);
        await kit([["iron_sword", 1], ["shield", 3], ["iron_pickaxe", 1], ["bow", 1], ["arrow", 64], ["cooked_beef", 24], ["cobblestone", 11], ["netherrack", 64]], true);
        await readyShield(bot);
        await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
        await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
        await sleep(500);
        arena.body.reflexes.start();
        const was = carried();
        const out = await arena.body.runProgram(`return await mc.blazeCage(${JSON.stringify({ minutes: 0.1, rods: 1 })});`, { timeoutMs: 590_000 });
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        const value = (out.value ?? {}) as Record<string, unknown>;
        const end = carried();
        const line = `cage ${a} #${rep}: ${out.status}${out.status === "ok" ? ` ready ${String(value.ready)}, height ${String(value.height)}` : ` ${String((out.error as { message?: string } | undefined)?.message ?? out.error).slice(0, 200)}`}; used cobblestone ${used(was, end, "cobblestone")}, netherrack ${used(was, end, "netherrack")}; cobblestone ${was.cobblestone ?? 0} -> ${end.cobblestone ?? 0}`;
        results.push(line);
        t.diagnostic(line);
        assert.equal(out.status, "ok", line);
        assert.equal(value.ready, true, line);
        assert.equal(end.cobblestone ?? 0, 0, line);
      });
    }
  }
}
