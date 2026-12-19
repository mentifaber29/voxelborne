// Round wall1 on the server (docs/phases/wall1.md, wallHold.ts strikerInside): Dieter's death of 2026-12-10 (npm run agent,
// runs/2026-12-10_agent_Dieter.jsonl at 1790.9 to 1815.7 s, "slain by Zombie"): flee_group walled him in where he
// stood, and a zombie in his cell struck him four times in three seconds, health 8 to 0, not one blow back. 11m's fight inside
// the walls read only the kinds the walls keep out (melee and axe mobs); a zombie is a plain one.
//
// The drill, in the arena in the sky: a closed room of stone round the bot (inside 7 by 7, 3 high, a ceiling: a pocket shut in
// all round, the flight's "no way out" at once; the ceiling keeps the zombies out of the sun), the death's kit (leather
// leggings, a shield in the off hand, an iron sword, 17 dirt, no food), health 20, easy. Two zombies held where they stand
// (NoAI) in two corners of the room, 4.2 off: the group the flight runs from and the hold reads (within its 6), beyond the
// reach of the fight the flight puts before its walls (3). The flight runs at once as the reaction's body (fleeGroupForTests,
// `plain`: the zombies count, as at night with little armour); once its hold in the walls is under way (wallHoldLeftMs), an
// adult zombie with its AI is summoned into the bot's cell, as Dieter's came into his.
// Measured from the summon for WALL1_WATCH_MS (default 20 s; one MEASURE line a rep): alive, the lowest health, the zombie's
// blows on the bot, the bot's hits on it, the zombie dead or not and when, the walls' lines, the flight's words.
// Arms (WALL1_ARMS, a comma list; default "off,on"): "off", wallHoldKnobs.insidePlain off (the line's rule); "on", the round's.
// WALL1_REPS reps an arm (default 2). Only "on" asserts (alive, the zombie killed); WALL1_ASSERT=0 only measures.
// wall3 (wallsBeside.ts): the hold goes on beside the reflexes once the walls stand (the flight's reaction ends): it is read
// as begun by its state too (heldWallsOf), and the reflexes are started for it (the tick does the hold's fight inside then).
// Run: npm run test:file -- src/body/wallHoldWall1.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { stopHits, watchHits } from "../eval/hits";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { setWallDrops, wallHoldKnobs, wallHoldLeftMs } from "./wallHold";
import { forgetHeldWalls, heldWallsOf } from "./wallsBeside";

const ARMS = (process.env.WALL1_ARMS ?? "off,on").split(",").map((s) => s.trim()).filter((s) => s === "off" || s === "on");
const REPS = Math.max(1, Number(process.env.WALL1_REPS ?? 2));
const WATCH_MS = Number(process.env.WALL1_WATCH_MS ?? 20_000);
const CHECK = process.env.WALL1_ASSERT !== "0";
/** The flight's walls and the hold begun within this long, else the rep says so. */
const HOLD_WITHIN_MS = 30_000;
const r1 = (n: number): number => Math.round(n * 10) / 10;

let arena: Arena;
let deaths = 0;
const knobsWere = { ...wallHoldKnobs };
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("Wall1");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  Object.assign(wallHoldKnobs, knobsWere);
  arena?.bot.clearControlStates();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The room round the bot: stone, inside x and z -3 to 3, y 0 to 2, the ceiling at 3 (the arena's floor at -1 is stone). */
async function room(): Promise<void> {
  const lo = arena.at(-4, -1, -4);
  const hi = arena.at(4, 3, 4);
  await ow(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:stone hollow`);
  const c = arena.at(0, 3, 0);
  await eventually(() => arena.bot.blockAt(new Vec3(c.x, c.y, c.z))?.name === "stone", "the room at the client", 10_000);
}

/** Dieter's kit at the walls: leather leggings, a shield in the off hand, the iron sword in the hand, 17 dirt; no food. */
async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  await arena.cmd("give {bot} minecraft:dirt 17");
  await arena.cmd("give {bot} minecraft:iron_sword 1");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:leather_leggings");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await eventually(() => bot.inventory.items().some((i) => i.name === "dirt" && i.count >= 17) && bot.inventory.slots[45]?.name === "shield", "the kit", 10_000);
  await readyShield(bot).catch(() => false);
  const sword = bot.inventory.items().find((i) => i.name === "iron_sword");
  if (sword) await bot.equip(sword, "hand").catch(() => undefined);
}

for (const arm of ARMS) {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`wall1 ${arm} rep ${rep}: walled in by the group's flight, a zombie in the bot's cell: fought or not, alive or not`, { timeout: 120_000 }, async () => {
      const bot = arena.bot;
      const { fleeGroupForTests } = await import("./reflexes");
      Object.assign(wallHoldKnobs, knobsWere, { insidePlain: arm === "on" });
      deaths = 0;
      await arena.reset();
      await room();
      await kit();
      await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
      await eventually(() => bot.health >= 20, "health full", 8000);
      await arena.cmd("effect clear {bot}");
      for (const [dx, dz] of [[3, 3], [-3, -3]]) {
        const p = arena.at(dx, 0, dz);
        await ow(`summon minecraft:zombie ${p.x + 0.5} ${p.y} ${p.z + 0.5} {NoAI:1b,PersistenceRequired:1b,IsBaby:0b}`);
      }
      await eventually(() => Object.values(bot.entities).filter((e) => e.name === "zombie").length >= 2, "the two held zombies", 8000);
      await sleep(500);

      const t0 = Date.now();
      const walls: string[] = [];
      const onWalls = (what: unknown): void => {
        walls.push(`${r1((Date.now() - t0) / 1000)} ${String(what)}`);
      };
      bot.on("walls" as never, onWalls as never);
      let inCell: number | null = null;
      let summonedAt = 0;
      const blows: number[] = [];
      watchHits(bot, (type, data) => {
        if (type !== "hurt" || !data) return;
        const cause = data.cause as { id?: number; name?: string } | null;
        if (inCell !== null && cause?.id === inCell) blows.push(Date.now() - summonedAt);
      });
      let hitsOnIt = 0;
      const onHurt = (e: { id: number }): void => {
        if (inCell !== null && e.id === inCell) hitsOnIt += 1;
      };
      bot.on("entityHurt" as never, onHurt as never);
      let lowest = bot.health;
      const sample = setInterval(() => {
        lowest = Math.min(lowest, bot.health);
      }, 100);
      const stop = new AbortController();
      let outcome = "";
      const run = fleeGroupForTests(arena.body.context(stop.signal), { plain: true }).then(
        (text) => {
          outcome = text;
        },
        (e: unknown) => {
          outcome = `ended: ${e instanceof Error ? e.message : String(e)}`;
        }
      );
      let holdAt = -1;
      let killedAt = -1;
      try {
        const until = Date.now() + HOLD_WITHIN_MS;
        const holding = (): boolean => wallHoldLeftMs(bot) > 0 || heldWallsOf(bot)?.holding === true;
        while (Date.now() < until && !holding() && (!outcome || heldWallsOf(bot)) && deaths === 0) await sleep(100);
        if (holding()) {
          holdAt = Date.now() - t0;
          // wall3: the hold beside the reflexes: the tick does its work.
          if (heldWallsOf(bot)?.holding) arena.body.reflexes.start();
          const p = bot.entity.position;
          const before = new Set(Object.values(bot.entities).filter((e) => e.name === "zombie").map((e) => e.id));
          await ow(`summon minecraft:zombie ${p.x.toFixed(2)} ${p.y.toFixed(2)} ${p.z.toFixed(2)} {PersistenceRequired:1b,IsBaby:0b,CanPickUpLoot:0b}`);
          await eventually(() => Object.values(bot.entities).some((e) => e.name === "zombie" && !before.has(e.id)), "the zombie in the cell", 5000);
          const zombie = Object.values(bot.entities).find((e) => e.name === "zombie" && !before.has(e.id));
          inCell = zombie?.id ?? null;
          summonedAt = Date.now();
          const watchUntil = summonedAt + WATCH_MS;
          while (Date.now() < watchUntil && deaths === 0 && bot.health > 0) {
            const z = inCell === null ? undefined : bot.entities[inCell];
            if (killedAt < 0 && (!z || z.isValid === false || ((z as unknown as { health?: number }).health ?? 1) <= 0)) killedAt = Date.now() - summonedAt;
            if (killedAt >= 0 && Date.now() - summonedAt > killedAt + 2000) break;
            await sleep(100);
          }
        }
      } finally {
        stop.abort();
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        forgetHeldWalls(bot);
        setWallDrops(bot, null);
        await Promise.race([run, sleep(5000)]);
        clearInterval(sample);
        stopHits(bot);
        bot.removeListener("walls" as never, onWalls as never);
        bot.removeListener("entityHurt" as never, onHurt as never);
      }
      const died = deaths > 0;
      const zombieLeft = inCell !== null && !!bot.entities[inCell] && bot.entities[inCell]?.isValid !== false;
      console.log(
        `MEASURE wall1 arm=${arm} rep=${rep} holdAt=${r1(holdAt / 1000)}s died=${died} lowest=${r1(lowest)} healthEnd=${r1(bot.health)} zombieBlows=${blows.length} [${blows.map((b) => r1(b / 1000)).join(",")}] hitsOnIt=${hitsOnIt} zombieKilledAt=${killedAt < 0 ? "-" : `${r1(killedAt / 1000)}s`} zombieLeft=${zombieLeft} | walls: ${walls.join(" || ")} | outcome: ${outcome.slice(0, 400)}`
      );
      if (died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20_000).catch(() => undefined);
      assert.ok(holdAt >= 0, `the hold in the walls began within ${HOLD_WITHIN_MS / 1000} s (outcome: ${outcome.slice(0, 200)})`);
      if (CHECK && arm === "on") {
        assert.equal(died, false, "alive");
        assert.ok(killedAt >= 0, "the zombie in the cell killed");
      }
    });
  }
}
