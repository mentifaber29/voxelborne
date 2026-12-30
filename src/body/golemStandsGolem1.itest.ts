// Round golem1 (docs/phases/golem1.md): the stands an iron golem can be fought from, measured. The owner, 2026-12-28 (translated): "a block built
// into the wall and fought from there so that it does not hit him, or 3 blocks up and fought from there", "this has to be tested".
// One golem a case, the bot in survival mode (logged) with an iron sword, no reflexes, no effect on it. Each case is one MEASURE
// line; read the lines, not the green. The stands:
//  - "open":   level ground, the body's ordinary fight (mc.attack): the baseline;
//  - "pillar": the bot on three blocks on level ground;
//  - "step":   the same with a ring of blocks one high round the pillar (what a golem that gets one block up can do);
//  - "niche":  the bot in a wall, one block of the wall between it and the golem, open one high at its head;
//  - "deep":   the same with the way in left open, one wide and two high;
//  - "hole":   the bot in a hole one wide and two deep in level ground;
//  - "rim":    the same with three of the eight columns round it one block higher (a slope).
// The golems: "own": built by the bot's own hands (golemBuild.ts) and struck; "wild": summoned with PlayerCreated 0, as a
// village's is, and made angry by one blow of the bot's, which is then set on its stand by the test: the stand is
// measured and not the way to it.
// The armour: "bare" and "iron" (four pieces).
// Env: GOLEM1_STANDS, GOLEM1_KINDS, GOLEM1_GEAR (comma lists), GOLEM1_REPS (default 1).
// Run: GOLEM1_REPS=3 npm run test:file -- src/body/golemStandsGolem1.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { IRON_GOLEM } from "../core/taskModes";
import type { Vec3Like } from "../core/worldState";
import { buildGolem, golemsNear } from "./golemBuild";
import { healthLost, strikeFrom, type StrikeEnd } from "./golemStrike";
import { inventoryCount } from "./items";
import { setTaskModes } from "./taskMode";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

const list = (name: string, all: string): string[] => (process.env[name] ?? all).split(",").map((s) => s.trim()).filter(Boolean);
const STANDS = list("GOLEM1_STANDS", "open,pillar,step,niche,deep,hole,rim");
const KINDS = list("GOLEM1_KINDS", "own,wild");
const GEAR = list("GOLEM1_GEAR", "bare,iron");
const REPS = Number(process.env.GOLEM1_REPS ?? "1");

let arena: Arena;
const { run, give, wearIron } = arenaHelpers(() => arena);
before(async () => {
  arena = await openArena("Golem1Stand");
  setTaskModes(arena.bot, [IRON_GOLEM]);
  await run("difficulty easy");
});
after(async () => {
  await arena?.close();
});

const r2 = (n: number): number => Math.round(n * 100) / 100;
const xyz = (p: Vec3Like): string => `${p.x} ${p.y} ${p.z}`;
const box = async (a: Vec3Like, b: Vec3Like, block: string): Promise<void> => void (await run(`fill ${xyz(a)} ${xyz(b)} minecraft:${block}`));

/** Lays the stand; where the bot stands and where the golem begins (a wild one's place; an own one is built on `ground`). */
async function lay(stand: string): Promise<{ bot: Vec3Like; golem: Vec3Like; ground: Vec3Like }> {
  const { at } = arena;
  if (stand === "pillar" || stand === "step") {
    if (stand === "step") {
      await box(at(-3, 0, -3), at(3, 0, 3), "stone");
      await box(at(-1, 0, -1), at(1, 0, 1), "stone");
    }
    await box(at(0, 0, 0), at(0, 2, 0), "stone");
    return { bot: at(0, 3, 0), golem: at(6, 0, 0), ground: at(6, 0, 0) };
  }
  if (stand === "niche" || stand === "deep") {
    // The wall fills x -4 to -1, 4 high; the bot's cell at x -2, the block before it at x -1.
    await box(at(-4, 0, -12), at(-1, 3, 12), "stone");
    await box(at(-2, 0, 0), at(-2, 1, 0), "air");
    await box(at(-1, stand === "niche" ? 1 : 0, 0), at(-1, 1, 0), "air");
    return { bot: at(-2, 0, 0), golem: at(5, 0, 0), ground: at(5, 0, 0) };
  }
  if (stand === "hole" || stand === "rim") {
    await box(at(-12, 0, -12), at(12, 1, 12), "stone");
    // The slope is on the golem's side, one row of it: the way to the rim leads over it.
    if (stand === "rim") await box(at(1, 2, -1), at(1, 2, 1), "stone");
    await box(at(0, 0, 0), at(0, 1, 0), "air");
    return { bot: at(0, 0, 0), golem: at(6, 2, 0), ground: at(6, 2, 0) };
  }
  return { bot: at(0, 0, 0), golem: at(5, 0, 0), ground: at(5, 0, 0) };
}

async function teleport(to: Vec3Like): Promise<void> {
  await arena.cmd(`tp {bot} ${to.x + 0.5} ${to.y} ${to.z + 0.5} -90 0`);
  await eventually(() => arena.bot.entity.position.distanceTo(new Vec3(to.x + 0.5, to.y, to.z + 0.5)) < 0.05, "the bot at its stand");
}

for (const stand of STANDS) {
  for (const kind of KINDS) {
    for (const gear of GEAR) {
      for (let rep = 1; rep <= REPS; rep++) {
        test(`golem1 ${stand}, a golem ${kind}, ${gear}, rep ${rep}`, async () => {
          const { bot, body } = arena;
          await arena.reset();
          // The last case's golem out of the client's view too: a cell it lies in takes no block.
          await eventually(() => !Object.values(bot.entities).some((e) => e.name === "iron_golem"), "the last golem gone");
          const site = await lay(stand);
          await sleep(300);
          await give("iron_sword");
          if (gear === "iron") await wearIron();
          let died = false;
          const onDeath = (): void => void (died = true);
          bot.on("death", onDeath);
          const ctx = body.context();
          let id: number;
          if (kind === "own") {
            await teleport({ ...site.ground, x: site.ground.x - 3 });
            await give("iron_block", 4);
            await give("carved_pumpkin", 1);
            id = (await buildGolem(ctx, { at: site.ground })).id;
          } else {
            await run(`summon minecraft:iron_golem ${site.golem.x + 0.5} ${site.golem.y} ${site.golem.z + 0.5} {PlayerCreated:0b}`);
            await eventually(() => golemsNear(bot).length === 1, "the golem");
            id = golemsNear(bot)[0].id;
          }
          const golem = bot.entities[id];
          const flag = /: (\d)b/.exec(await run("data get entity @e[type=minecraft:iron_golem,limit=1] PlayerCreated"))?.[1];
          // Angry at the bot by a blow of the bot's own, from as far as a player reaches; then the bot is set on its stand, at full
          // health (a hurt dealt by the command /damage in the bot's name made no golem move).
          const g = golem.position;
          await teleport({ x: Math.floor(g.x) - 3, y: Math.round(g.y), z: Math.floor(g.z) });
          const first = await strikeFrom(ctx, golem, { maxMs: 4000, awayMs: 4000, blows: 1 });
          await teleport(site.bot);
          await run(`effect give ${bot.username} minecraft:instant_health 1 4 true`);
          await eventually(() => bot.health === 20, "full health at the stand");
          let nearest = Infinity;
          let highest = -Infinity;
          let farOff = 0;
          const from = { ...site.bot };
          const watch = setInterval(() => {
            const e = bot.entities[id];
            if (!e) return;
            nearest = Math.min(nearest, Math.hypot(e.position.x - bot.entity.position.x, e.position.z - bot.entity.position.z));
            highest = Math.max(highest, e.position.y - site.golem.y);
            farOff = Math.max(farOff, Math.hypot(bot.entity.position.x - from.x - 0.5, bot.entity.position.z - from.z - 0.5));
          }, 50);
          const hurt = healthLost(bot);
          const began = Date.now();
          let end: StrikeEnd | { how: string };
          if (stand === "open") {
            const result = await body.runProgram(`return await mc.attack(${id}, { timeoutMs: 45000 })`, { timeoutMs: 50000 });
            end = { how: result.status === "ok" ? "dead" : `${result.status} ${JSON.stringify(result.error ?? null).slice(0, 160)}` };
          } else end = await strikeFrom(ctx, golem, { maxMs: 45000, awayMs: 15000 }).catch((e: unknown) => ({ how: String(e).slice(0, 160) }));
          clearInterval(watch);
          hurt.stop();
          bot.removeListener("death", onDeath);
          console.log(
            `MEASURE golem1 ${JSON.stringify({ stand, kind, gear, rep, gameMode: bot.game.gameMode, difficulty: bot.game.difficulty, playerCreated: flag, angered: first.blows === 1, ...end, seconds: r2((Date.now() - began) / 1000), lost: hurt.lost(), died, nearest: r2(nearest), golemUp: r2(highest), botMoved: r2(farOff), iron: inventoryCount(bot, "iron_ingot") })}`
          );
          if (died) {
            await sleep(1500);
          }
          assert.equal(bot.game.gameMode, "survival");
        });
      }
    }
  }
}
