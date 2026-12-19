// Round wall3 on the server (docs/phases/wall3.md; wallsBeside.ts, wallHold.ts wallDropsAt): tobyclara1 run 13 (2026-12-11, VM
// 13, "Toby was slain by Wither Skeleton" in a Nether fortress at (71, 64, -184)). Three wither skeletons, the group's flight
// found no way on ("a pocket of 1 cells shut in all round") and walled the bot in where it stood, the west side over a drop (5
// blocks placed); its hold in the walls ended at once (the hold read the eight cells solid), "3 still near"; the model's next
// program (mc.wait 4 s, then mc.findSpawner) walked: its first slice dug the north wall, a skeleton came into the cell, the walls
// went up again round it (knocked out three times, back into the skeleton's cell each time), dead 18.6 s after the first walls.
//
// The drill, in the arena in the sky, wall1's way (a first drill with the flight under the reflexes on a fortress bridge went
// a different way each rep: the flight's legs, its fights, a fall from the rim in a jump): a closed room of stone (inside x -6
// to 3 and z -3 to 3, 3 high, its floor a platform 3 high over the arena's, the ceiling over it), a pit three deep across the
// room west of the bot's cell (x -5 to -1: the walls' west side over a drop, as run 13's; a shaft one wide was no drop, its far
// wall in reach: the walls set a base block against it and closed that side), lava on the pit's floor (a pit of air was walked
// into), run 13's kit (iron armour, a golden
// helmet, a shield in the off hand, a stone sword, 40 netherrack, porkchops), health 20, easy, vanilla perception. Two wither
// skeletons held where they stand (NoAI) in two corners, 4.2 off: the group the flight runs from and the hold reads, beyond the
// reach of the fight the flight puts before its walls. The flight runs at once as the reaction's body (fleeGroupForTests: the
// pocket is "no way out" at once, the walls where it stands). Once it has ended: the reflexes started, two wither skeletons with
// their AI summoned at the room's east side (they walk to the walls), and the model's program queued as run 13's was (written
// during the flight): mc.wait 4 s, then a walk to the room's east corner through the walls; again after a cut or a failure (3
// at most, 4 s of the model's turn between), then its rhythm: a program (mc.wait 6 s), 4 s of the model's turn, again.
// Arms (WALL3_ARMS, a comma list; default "line,fix"): "line", wall3's knobs off (wallDropKnobs.on false: the hold reads the
// eight cells; knockKnobs.answer "back"; 27b's helper under the edge off, as before it); "fix", the round's (the drop side
// counted, the hold beside the reflexes, `near`) with 27b's helper as it is set.
// WALL3_REPS reps an arm (default 2), WALL3_MS the watch after the flight (default 60 s), WALL3_LOG a file for the event log.
// Measured per rep (one MEASURE line): alive, the lowest health, the skeletons' blows (shield up or down), the walls after the
// flight, when the bot left them or they opened and how, the walls opened by a program while a skeleton was within 6, the hold
// beside the reflexes (from, to), the reactions that began in it, the walks' start and outcome, the hold's words.
// Only "fix" asserts (alive; no wall opened by a program while a skeleton stood within 6; the walk not begun while the hold was
// under way); WALL3_ASSERT=0 only measures.
// Run: npm run test:file -- src/body/wallsBesideWall3.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";
import { setWallDrops, wallDropKnobs } from "./wallHold";
import { edgeWallKnobs, knockKnobs } from "./walls";
import { forgetHeldWalls, heldWallsOf } from "./wallsBeside";

const ARMS = (process.env.WALL3_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter((s) => s === "line" || s === "fix");
const REPS = Math.max(1, Number(process.env.WALL3_REPS ?? 2));
const WATCH_MS = Number(process.env.WALL3_MS ?? 60_000);
const LOG = process.env.WALL3_LOG ?? "";
const CHECK = process.env.WALL3_ASSERT !== "0";
const TAG = "w3";
const PROGRAM_MS = 6000;
const MODEL_TURN_MS = 4000;
/** The walk east tried at most this often (again after a cut or a failure). */
const WALKS = 3;
/** The room's floor (the platform's top) and the bot's feet over the arena's floor. */
const FLOOR = 2;
const FEET = FLOOR + 1;

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

let arena: Arena;
let deaths = 0;
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const knobsWere = { drops: { ...wallDropKnobs }, knock: { ...knockKnobs }, edge: { ...edgeWallKnobs } };

before(async () => {
  arena = await openArena("Wall3");
  setPerception(arena.bot, VANILLA);
  arena.bot.on("death", () => {
    deaths += 1;
  });
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  if (LOG) {
    logFile = LOG;
    fs.appendFileSync(logFile, "");
  }
});

after(async () => {
  Object.assign(wallDropKnobs, knobsWere.drops);
  Object.assign(knockKnobs, knobsWere.knock);
  Object.assign(edgeWallKnobs, knobsWere.edge);
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The bot's cell, and its eight wall cells. */
const CELL = (): P => arena.at(0, FEET, 0);
const wallCells = (): P[] => {
  const c = CELL();
  return [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ].flatMap(([dx, dz]) => [0, 1].map((dy) => ({ x: c.x + dx, y: c.y + dy, z: c.z + dz })));
};

/** The room on its platform, the pit west of the bot's cell. */
async function room(): Promise<void> {
  const f = async (a: [number, number, number], b: [number, number, number], block: string, how = ""): Promise<void> => {
    const lo = arena.at(...a);
    const hi = arena.at(...b);
    await ow(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} ${block}${how ? ` ${how}` : ""}`);
  };
  // The platform (its top the room's floor) and the room's shell over it: inside x -6 to 3, z -3 to 3, y FEET to FEET + 2.
  await f([-7, 0, -4], [4, FLOOR, 4], "minecraft:stone");
  await f([-7, FLOOR, -4], [4, FEET + 3, 4], "minecraft:stone", "hollow");
  // The pit: x -5 to -1 across the room, the platform taken out down to the arena's floor (a drop of three), its far side out
  // of reach of a click from the bot's cell.
  await f([-5, 0, -3], [-1, FLOOR, 3], "minecraft:air");
  // Lava on its floor: no walk goes down (a pit of air three deep was walked into by the flight, its walls set at the bottom).
  await f([-5, 0, -3], [-1, 0, 3], "minecraft:lava");
  const top = arena.at(0, FEET + 3, 0);
  const shaft = arena.at(-1, 0, 0);
  await eventually(() => arena.bot.blockAt(new Vec3(top.x, top.y, top.z))?.name === "stone" && arena.bot.blockAt(new Vec3(shaft.x, shaft.y, shaft.z))?.name === "lava", "the room at the client", 10_000);
}

/** Run 13's kit at the flight: iron armour, a golden helmet, a shield in the off hand, a stone sword, 40 netherrack, food. */
async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await arena.cmd("item replace entity {bot} hotbar.0 with minecraft:stone_sword");
  await arena.cmd("item replace entity {bot} hotbar.1 with minecraft:stone_pickaxe");
  await arena.cmd("item replace entity {bot} hotbar.7 with minecraft:netherrack 40");
  await arena.cmd("item replace entity {bot} hotbar.5 with minecraft:cooked_porkchop 12");
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.items().some((i) => i.name === "netherrack" && i.count >= 40), "the kit", 10_000);
  bot.setQuickBarSlot(0);
  await readyShield(bot).catch(() => false);
}

async function skeleton(dx: number, dz: number, name: string, ai: boolean): Promise<void> {
  const p = arena.at(dx, FEET, dz);
  const out = await summonArmed(ow, `summon minecraft:wither_skeleton ${p.x + 0.5} ${p.y} ${p.z + 0.5} {${ai ? "" : "NoAI:1b,"}PersistenceRequired:1b,Tags:["${TAG}","${TAG}${name}"],equipment:{mainhand:{id:"minecraft:stone_sword",count:1}}}`);
  if (!/Summoned/.test(out)) throw new Error(out);
}

for (const arm of ARMS) {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`wall3 ${arm} rep ${rep}: walled in at a drop by the group's flight, two wither skeletons coming to the walls, the model's walk queued`, { timeout: WATCH_MS + 120_000 }, async () => {
      const bot = arena.bot;
      const { fleeGroupForTests } = await import("./reflexes");
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      bot.clearControlStates();
      if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20_000);
      forgetHeldWalls(bot);
      setWallDrops(bot, null);
      walledCells(bot).length = 0;
      placedBlocks(bot).length = 0;
      forgetCaution(bot);
      Object.assign(wallDropKnobs, { on: arm === "fix" });
      Object.assign(knockKnobs, { answer: arm === "fix" ? "near" : "back" });
      // 27b (the coordinator's review): the line arm is the line before wall3, so no helper under the lava pit's edge either
      // (with it the eight cells close and the line's hold keeps the body in them past the test's time).
      Object.assign(edgeWallKnobs, { helper: arm === "fix" ? knobsWere.edge.helper : false });
      deaths = 0;
      await arena.reset();
      await room();
      await kit();
      const start = CELL();
      await ow(`tp {bot} ${start.x + 0.5} ${start.y} ${start.z + 0.5} -90 0`);
      await eventually(() => bot.entity.position.distanceTo(new Vec3(start.x + 0.5, start.y, start.z + 0.5)) < 0.4 && bot.entity.onGround, "the bot in its cell", 10_000);
      await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
      await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
      await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and food", 8000);
      await arena.cmd("effect clear {bot}");
      await skeleton(3, 3, "N0", false);
      await skeleton(3, -3, "N1", false);
      await eventually(() => Object.values(bot.entities).filter((e) => e.name === "wither_skeleton").length >= 2, "the two held skeletons", 8000);
      await sleep(500);

      const t0 = Date.now();
      const sec = (): number => (Date.now() - t0) / 1000;
      const where = (): string => fmt(bot.entity.position);
      const solid = (p: P): boolean => bot.blockAt(new Vec3(p.x, p.y, p.z))?.boundingBox === "block";
      const standing = (): number => wallCells().filter(solid).length;
      const inCell = (): boolean => {
        const p = bot.entity.position;
        const c = CELL();
        return Math.floor(p.x) === c.x && Math.floor(p.z) === c.z && p.y > c.y - 0.5 && p.y < c.y + 1.5;
      };
      const doing = (): string => arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-");
      const skeletonsNear = (): number => Object.values(bot.entities).filter((m) => m !== bot.entity && m.name === "wither_skeleton" && m.position && m.position.distanceTo(bot.entity.position) <= 6).length;
      const started: string[] = [];
      const ended: string[] = [];
      const words: string[] = [];
      const besideReactions: string[] = [];
      const programs: string[] = [];
      let holdOn = false;
      let holdFrom: number | null = null;
      let holdTo: number | null = null;
      let walkBeganInHold = 0;
      let leftAt: number | null = null;
      let leftHow = "";
      let openedByProgramNear = 0;
      let lowest = bot.health;
      let blowsUp = 0;
      let blowsDown = 0;
      let lastStanding = -1;
      let watching = false;
      const onStart = (d: { name: string; why: string }): void => {
        started.push(`${sec().toFixed(1)} ${d.name}: ${d.why.slice(0, 100)}`);
        if (holdOn) besideReactions.push(`${sec().toFixed(1)} ${d.name}`);
        log(`${sec().toFixed(2)} START ${d.name} at ${where()} h${r1(bot.health)}: ${d.why}`);
      };
      const onEnd = (d: { name: string; outcome?: string }): void => {
        const text = String(d.outcome ?? "");
        ended.push(`${sec().toFixed(1)} ${d.name}: ${text.slice(0, 300)}`);
        log(`${sec().toFixed(2)} END ${d.name} at ${where()} h${r1(bot.health)}: ${text}`);
      };
      const onWalls = (what: unknown): void => log(`${sec().toFixed(2)} WALLS ${String(what)}`);
      const onProgram = (code: unknown): void => {
        const text = String(code);
        programs.push(`${sec().toFixed(1)}${holdOn ? " (in the hold)" : ""} ${text.slice(0, 40)}`);
        if (holdOn && text.includes("goTo")) walkBeganInHold += 1;
        log(`${sec().toFixed(2)} PROGRAM ${text.slice(0, 120)}`);
      };
      const onHealth = (): void => {
        if (bot.health > 0) lowest = Math.min(lowest, bot.health);
      };
      const onDamage = (p: { entityId: number; sourceTypeId: number; sourceCauseId?: number }): void => {
        if (p.entityId !== bot.entity?.id) return;
        const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
        if (cause?.name !== "wither_skeleton") return;
        if (bot.usingHeldItem) blowsUp += 1;
        else blowsDown += 1;
        log(`${sec().toFixed(2)} BLOW shield ${bot.usingHeldItem ? "up" : "down"} at ${where()} from ${cause.position ? fmt(cause.position) : "?"} walls ${standing()}/8 ${doing()}`);
      };
      let ticks = 0;
      const onTick = (): void => {
        ticks += 1;
        const e = bot.entity;
        if (!e?.position || bot.health <= 0) return;
        const now = standing();
        const held = heldWallsOf(bot)?.holding === true;
        if (held && !holdOn) {
          holdOn = true;
          holdFrom = sec();
        } else if (!held && holdOn) {
          holdOn = false;
          holdTo = sec();
        }
        if (watching && leftAt === null) {
          if (!inCell()) {
            leftAt = sec();
            leftHow = `out of its cell at ${where()}, ${now}/8 standing, ${doing()}`;
          } else if (lastStanding >= 0 && now < lastStanding) {
            leftAt = sec();
            leftHow = `a wall opened (${wallCells().filter((w) => !solid(w)).map(fmt).join(" ")}), ${doing()}`;
          }
        }
        if (watching && lastStanding >= 0 && now < lastStanding && arena.body.busy && arena.body.reflexes.reacting === null && skeletonsNear() > 0) openedByProgramNear += 1;
        if (watching) lastStanding = now;
        if (!logFile || ticks % 10 !== 0) return;
        const mobs = Object.values(bot.entities).filter((m) => m !== e && m.name === "wither_skeleton" && m.position).map((m) => `W${m.id % 1000}@${fmt(m.position)}`).join(" ");
        log(`${sec().toFixed(2)} T ${where()} h${r1(bot.health)} f${bot.food} walls ${now}/8${held ? " HOLD" : ""}${bot.usingHeldItem ? " USE" : ""} ${doing()} | ${mobs}`);
      };
      const host = arena.body as unknown as { addEvent(name: string, detail: string): void };
      const addWas = host.addEvent;
      host.addEvent = (n: string, d: string): void => {
        if (words.length < 12) words.push(`${sec().toFixed(1)} ${n}: ${d}`);
        log(`${sec().toFixed(2)} WORDS ${n}: ${d}`);
        addWas.call(arena.body, n, d);
      };
      bot.on("reaction_start" as never, onStart as never);
      bot.on("reaction_end" as never, onEnd as never);
      bot.on("walls" as never, onWalls as never);
      bot.on("program_start" as never, onProgram as never);
      bot.on("health", onHealth);
      bot.on("physicsTick", onTick);
      bot._client.on("damage_event", onDamage);
      log(`==== wall3 ${arm} rep ${rep} at ${where()} health ${r1(bot.health)} (drops ${wallDropKnobs.on}, knock ${knockKnobs.answer})`);
      let over = false;
      let walk = "";
      let flight = "";
      let wallsAfter = -1;
      const model = { done: Promise.resolve() };
      try {
        // The flight as the reaction's body: the pocket is no way out, the walls where it stands.
        const stop = new AbortController();
        flight = await fleeGroupForTests(arena.body.context(stop.signal), {}).catch((e: unknown) => `ended: ${e instanceof Error ? e.message : String(e)}`);
        wallsAfter = standing();
        log(`${sec().toFixed(2)} FLIGHT ${flight}`);
        if (deaths === 0) {
          watching = true;
          lastStanding = standing();
          arena.body.reflexes.start();
          await skeleton(3, 1, "A0", true);
          await skeleton(3, -1, "A1", true);
          const corner = arena.at(3, FEET, 3);
          model.done = (async (): Promise<void> => {
            for (let n = 0; n < WALKS && !over && deaths === 0; n++) {
              if (n > 0) await sleep(MODEL_TURN_MS);
              const queued = sec();
              const code = `${n === 0 ? "await mc.wait(4000); " : ""}const r = await mc.goTo({x: ${corner.x}, y: ${corner.y}, z: ${corner.z}}, {range: 1}); return r;`;
              const res = (await arena.body.runProgram(code, { timeoutMs: 60_000 }).catch((e: unknown) => ({ status: "threw", error: String(e) }))) as unknown as { status?: string; error?: unknown; events?: Array<{ name?: string; detail?: string }> };
              const heldWords = (res.events ?? []).find((e) => e.name === "walls_hold")?.detail ?? "";
              const one = `queued ${queued.toFixed(1)}, ended ${sec().toFixed(1)}: ${res.status ?? "?"} ${JSON.stringify(res.error ?? "").slice(0, 140)}${heldWords ? ` | its walls_hold event: ${heldWords.slice(0, 300)}` : ""}`;
              walk += `${walk ? " || " : ""}${one}`;
              log(`${sec().toFixed(2)} MODEL ${one}`);
              if (res.status === "ok") break;
            }
            while (!over && deaths === 0) {
              await sleep(MODEL_TURN_MS);
              if (over || deaths !== 0) break;
              await arena.body.runProgram(`await mc.wait(${PROGRAM_MS}); return "waited";`, { timeoutMs: 60_000 }).catch(() => undefined);
            }
          })();
          const until = Date.now() + WATCH_MS;
          while (Date.now() < until && deaths === 0) await sleep(100);
        }
      } finally {
        over = true;
        // The reflexes stopped first: a program waiting for the hold goes on then (body.ts heldWallsWait), and is cut below.
        arena.body.reflexes.stop();
        host.addEvent = addWas;
        bot.removeListener("reaction_start" as never, onStart as never);
        bot.removeListener("reaction_end" as never, onEnd as never);
        bot.removeListener("walls" as never, onWalls as never);
        bot.removeListener("program_start" as never, onProgram as never);
        bot.removeListener("health", onHealth);
        bot.removeListener("physicsTick", onTick);
        bot._client.removeListener("damage_event", onDamage);
      }
      const died = deaths !== 0;
      await sleep(500);
      arena.body.interrupt("the test's watch is over");
      await arena.body.reflexes.settled();
      bot.clearControlStates();
      await Promise.race([model.done, sleep(15_000)]);
      arena.body.interrupt("the test's watch is over");
      await ow(`kill @e[type=minecraft:wither_skeleton,tag=${TAG}]`).catch(() => undefined);
      forgetHeldWalls(bot);
      setWallDrops(bot, null);
      if (died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20_000).catch(() => undefined);
      const lines = [
        `MEASURE wall3 ${arm} rep ${rep}: ${died ? "DIED" : `alive at ${r1(bot.health)}`}, lowest ${died ? 0 : r1(lowest)}, blows ${blowsUp + blowsDown} (up ${blowsUp}, down ${blowsDown}), walls after the flight ${wallsAfter}/8, left ${leftAt ?? "-"}${leftHow ? ` (${leftHow})` : ""}, walls opened by a program with a skeleton within 6: ${openedByProgramNear}, hold beside ${holdFrom ?? "-"} to ${holdTo ?? "-"} s, walks begun in the hold ${walkBeganInHold}, reactions in the hold ${besideReactions.length} [${besideReactions.slice(0, 10).join(", ")}], ${r1(sec())} s, at ${where()}`,
        `  the flight: ${flight.slice(0, 600)}`,
        `  the walks: ${walk}`,
        `  programs: ${programs.slice(0, 12).join(" | ")}`,
        `  started: ${started.slice(0, 14).join(" | ")}`,
        `  ended: ${ended.slice(0, 10).join(" | ")}`,
        `  words: ${words.join(" | ")}`
      ];
      for (const l of lines) {
        console.log(l);
        log(l);
      }
      if (CHECK && arm === "fix") {
        assert.equal(died, false, "alive");
        assert.equal(openedByProgramNear, 0, "no wall opened by a program while a skeleton stood within 6");
        assert.equal(walkBeganInHold, 0, "no walk begun while the hold was under way");
      }
    });
  }
}
