// Round golem1 (docs/phases/golem1.md): mc.fightGolem as a program calls it, the reflexes on, in survival mode (logged).
//  - "own": the bot builds an iron golem of what it carries and kills it, bare and in iron armour;
//  - "wild": a golem nobody built (PlayerCreated 0, as a village's) is killed, bare and in iron armour;
//  - the line: the same with the knob golemPhaseKnobs.letBe off, and in a task without the mode: the reflexes take the body away
//    from the golem at the first blow and cut the program, as in every other task. That is measured, and held for the mode's sake:
//    outside it nothing changed.
// Env: GOLEM1_ONLY (a regular expression on the test's name), GOLEM1_REPS (default 1; the kills only).
// Run: npm run test:file -- src/body/golemFightGolem1.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { IRON_GOLEM } from "../core/taskModes";
import { golemFightKnobs, type FightGolemResult } from "./golemFight";
import { golemsNear } from "./golemBuild";
import { golemPhaseKnobs } from "./golemPhase";
import { healthLost } from "./golemStrike";
import { setTaskModes } from "./taskMode";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

const ONLY = new RegExp(process.env.GOLEM1_ONLY ?? ".");
const REPS = Number(process.env.GOLEM1_REPS ?? "1");

let arena: Arena;
const { run, give, wearIron } = arenaHelpers(() => arena);
before(async () => {
  arena = await openArena("Golem1Fight");
  await run("difficulty easy");
});
after(async () => {
  await arena?.close();
});

const r1 = (n: number): number => Math.round(n * 10) / 10;

interface Case {
  kind: "own" | "wild";
  gear: "bare" | "iron";
  mode: boolean;
  letBe: boolean;
}

async function fight(c: Case, rep: number) {
  const { bot, body, at } = arena;
  await arena.reset();
  await eventually(() => !Object.values(bot.entities).some((e) => e.name === "iron_golem"), "the last golem gone");
  // Ground two deep and more, so that the hole can be dug: the arena's floor is a platform.
  await run(`fill ${Object.values(at(-14, 0, -14)).join(" ")} ${Object.values(at(14, 2, 14)).join(" ")} minecraft:dirt`);
  await arena.cmd(`tp {bot} ${Object.values(at(0, 3, 0)).join(" ")} -90 0`);
  await sleep(500);
  await give("iron_sword");
  await give("iron_shovel");
  if (c.gear === "iron") await wearIron();
  let golem: number | null = null;
  if (c.kind === "own") {
    await give("iron_ingot", 36);
    await give("crafting_table", 1);
    await give("pumpkin", 1);
    await give("shears", 1);
  } else {
    await run(`summon minecraft:iron_golem ${Object.values(at(9, 3, 1)).join(" ")} {PlayerCreated:0b}`);
    await eventually(() => golemsNear(bot).length === 1, "the golem");
    golem = golemsNear(bot)[0].id;
  }
  await sleep(500);
  setTaskModes(bot, c.mode ? [IRON_GOLEM] : []);
  golemPhaseKnobs.letBe = c.letBe;
  let died = false;
  const onDeath = (): void => void (died = true);
  bot.on("death", onDeath);
  const hurt = healthLost(bot);
  body.reflexes.start();
  const began = Date.now();
  try {
    const result = await body.runProgram(`return await mc.fightGolem(${golem === null ? "" : JSON.stringify({ golem })})`, { timeoutMs: 240000 });
    const reflexes = result.events.filter((e) => e.type === "reflex").map((e) => (e as { name: string }).name);
    const alive = golemsNear(bot).length;
    const line = { ...c, rep, gameMode: bot.game.gameMode, difficulty: bot.game.difficulty, status: result.status, error: result.error ?? null, returned: result.value ?? null, reflexes, lost: hurt.lost(), died, seconds: r1((Date.now() - began) / 1000), alive };
    console.log(`MEASURE golem1fight ${JSON.stringify(line)}`);
    assert.equal(bot.game.gameMode, "survival");
    return { result, returned: result.value as FightGolemResult | undefined, died, lost: hurt.lost(), reflexes, alive };
  } finally {
    body.reflexes.stop();
    hurt.stop();
    bot.removeListener("death", onDeath);
    golemPhaseKnobs.letBe = true;
    setTaskModes(bot, []);
    if (died) await sleep(1500);
  }
}

for (const kind of ["own", "wild"] as const) {
  for (const gear of ["bare", "iron"] as const) {
    for (let rep = 1; rep <= REPS; rep++) {
      test(`golem1: in the mode a golem ${kind} is killed, ${gear}, rep ${rep}`, { skip: !ONLY.test(`${kind} ${gear}`) }, async () => {
        const got = await fight({ kind, gear, mode: true, letBe: true }, rep);
        assert.equal(got.result.status, "ok", JSON.stringify(got.result.error));
        assert.equal(got.returned?.killed, true);
        assert.equal(got.returned?.own, kind === "own");
        assert.equal(got.returned?.stand, kind === "own" ? "open" : "hole");
        assert.equal(got.alive, 0);
        assert.equal(got.died, false);
        assert.ok((got.returned?.collected.iron_ingot ?? 0) >= 3, "its iron picked up");
        if (kind === "own") assert.equal(got.lost, 0, "a golem of the bot's own never strikes it");
      });
    }
  }
}

test("golem1: with fight: false the golem is built and lives", { skip: !ONLY.test("build only") }, async () => {
  const { bot, body, at } = arena;
  await arena.reset();
  await eventually(() => !Object.values(bot.entities).some((e) => e.name === "iron_golem"), "the last golem gone");
  setTaskModes(bot, [IRON_GOLEM]);
  await give("iron_block", 4);
  await give("carved_pumpkin", 1);
  body.reflexes.start();
  try {
    const result = await body.runProgram(`return await mc.fightGolem(${JSON.stringify({ at: at(5, 0, 0), fight: false })})`, { timeoutMs: 60000 });
    assert.equal(result.status, "ok", JSON.stringify(result.error));
    const got = result.value as FightGolemResult;
    assert.deepEqual([got.killed, got.own, got.stand], [false, true, null]);
    await sleep(2000);
    assert.deepEqual(golemsNear(bot).map((g) => g.id), [got.golem]);
  } finally {
    body.reflexes.stop();
    setTaskModes(bot, []);
  }
});

/** The ground, a golem nobody built and the bot as in fight(); what golem1b's three cases share. */
async function wildGround(): Promise<number> {
  const { bot, at } = arena;
  await arena.reset();
  await eventually(() => !Object.values(bot.entities).some((e) => e.name === "iron_golem"), "the last golem gone");
  await run(`fill ${Object.values(at(-14, 0, -14)).join(" ")} ${Object.values(at(14, 2, 14)).join(" ")} minecraft:dirt`);
  await arena.cmd(`tp {bot} ${Object.values(at(0, 3, 0)).join(" ")} -90 0`);
  await sleep(500);
  await give("iron_sword");
  await give("iron_shovel");
  await run(`summon minecraft:iron_golem ${Object.values(at(9, 3, 1)).join(" ")} {PlayerCreated:0b}`);
  await eventually(() => golemsNear(bot).length === 1, "the golem");
  await sleep(300);
  setTaskModes(bot, [IRON_GOLEM]);
  return golemsNear(bot)[0].id;
}
const RUN = (golem: number): string => `return await mc.fightGolem(${JSON.stringify({ golem })})`;

for (const near of [false, true]) {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`golem1b: the golem walks up to the hole while it is dug, the way in first ${near ? "on" : "off (the line)"}, rep ${rep}`, { skip: !ONLY.test(`near ${near ? "on" : "off"}`) }, async () => {
      const { bot, body } = arena;
      const golem = await wildGround();
      golemFightKnobs.near = near;
      // The moment the hole's second block is out the golem stands 2 or 3.5 from its middle: the test's hand, for a golem that strolls.
      let moved = false;
      const onDug = (was: { position: { x: number; y: number; z: number } } | null, now: { name: string; position: { x: number; y: number; z: number } }): void => {
        if (moved || now.name !== "air" || now.position.y !== arena.at(0, 1, 0).y) return;
        moved = true;
        void run(`tp @e[type=minecraft:iron_golem,limit=1,sort=nearest,x=${now.position.x},y=${now.position.y},z=${now.position.z},distance=..40] ${now.position.x + (rep % 2 ? 2.5 : 4)} ${now.position.y + 2} ${now.position.z + 0.5}`);
      };
      bot.on("blockUpdate", onDug as never);
      const ticks: string[] = [];
      let t0 = 0;
      const onTick = (): void => {
        const g = golemsNear(bot)[0];
        if (!moved || !g) return;
        t0 ||= Date.now();
        const p = bot.entity.position;
        const c = Object.entries((bot as unknown as { controlState: Record<string, boolean> }).controlState).filter(([, on]) => on).map(([k]) => k[0]).join("");
        ticks.push(`${Date.now() - t0} b ${p.x.toFixed(2)} ${p.y.toFixed(2)} ${p.z.toFixed(2)} g ${g.position.x.toFixed(2)} ${g.position.y.toFixed(2)} ${g.position.z.toFixed(2)} h ${bot.health.toFixed(1)} ${c} ${bot.heldItem?.name ?? "-"}`);
      };
      const onSwing = (e: { id: number }): void => void ticks.push(`   golem hurt/${e.id}`);
      bot.on("entityHurt", onSwing as never);
      if (process.env.GOLEM1_TICKS) bot.on("physicsTick", onTick);
      const hurt = healthLost(bot);
      body.reflexes.start();
      try {
        const result = await body.runProgram(RUN(golem), { timeoutMs: 120000 });
        console.log(`MEASURE golem1near ${JSON.stringify({ near, rep, moved, gameMode: bot.game.gameMode, status: result.status, error: result.error ?? null, lost: hurt.lost(), seconds: (result.value as FightGolemResult | undefined)?.seconds ?? null })}`);
        assert.ok(moved);
        if (near) {
          assert.equal(result.status, "ok", JSON.stringify(result.error));
          assert.equal(hurt.lost(), 0);
        }
      } finally {
        body.reflexes.stop();
        hurt.stop();
        bot.removeListener("blockUpdate", onDug as never);
        bot.removeListener("physicsTick", onTick);
        bot.removeListener("entityHurt", onSwing as never);
        if (process.env.GOLEM1_TICKS) console.log(ticks.slice(0, 160).map((l) => `TICK ${l}`).join("\n"));
        golemFightKnobs.near = true;
        setTaskModes(bot, []);
      }
    });
  }
}

for (const hole of [false, true]) {
  test(`golem1b: come to the hole at low health and cut there, the hole held ${hole ? "on" : "off (the line)"}`, { skip: !ONLY.test(`cut ${hole ? "on" : "off"}`) }, async () => {
    const { bot, body } = arena;
    const golem = await wildGround();
    golemPhaseKnobs.hole = hole;
    const hurt = healthLost(bot);
    let hurtByUs = 0;
    body.reflexes.start();
    try {
      // The first blow of the lure struck: 9 health taken by the test, as the golem's blows did on the slope.
      let done = false;
      const onHit = (e: { id: number }): void => {
        if (done || e.id !== golem) return;
        done = true;
        void run(`damage ${bot.username} 9 minecraft:generic`);
      };
      bot.on("entityHurt", onHit as never);
      const first = await body.runProgram(RUN(golem), { timeoutMs: 13000 });
      bot.removeListener("entityHurt", onHit as never);
      hurtByUs = hurt.lost();
      const reflexes = first.events.filter((e) => e.type === "reflex").map((e) => (e as { name: string }).name);
      const y = bot.entity.position.y;
      await sleep(6000);
      const between = hurt.lost();
      const stayed = Math.abs(bot.entity.position.y - y) < 0.6;
      const second = await body.runProgram(RUN(golem), { timeoutMs: 120000 });
      console.log(`MEASURE golem1cut ${JSON.stringify({ hole, gameMode: bot.game.gameMode, first: first.status, error: first.error ?? null, reflexes, lostFirst: hurtByUs, lostBetween: Math.round((between - hurtByUs) * 10) / 10, stayed, second: second.status, secondError: second.error ?? null, lost: hurt.lost() })}`);
      if (hole) {
        assert.equal(first.status, "timeout", "no reflex cut it");
        assert.equal(stayed, true);
        assert.equal(between, hurtByUs, "not struck in the hole between the calls");
        assert.equal(second.status, "ok", JSON.stringify(second.error));
        assert.equal(hurt.lost(), hurtByUs);
      }
    } finally {
      body.reflexes.stop();
      hurt.stop();
      golemPhaseKnobs.hole = true;
      setTaskModes(bot, []);
    }
  });
}

for (const iron of [false, true]) {
  test(`golem1b: the golem's 36 ingots and the body's chores, kept ${iron ? "on" : "off (the line)"}`, { skip: !ONLY.test(`iron ${iron ? "on" : "off"}`) }, async () => {
    const { bot, body } = arena;
    await arena.reset();
    setTaskModes(bot, [IRON_GOLEM]);
    golemPhaseKnobs.iron = iron;
    for (const [item, n] of [["iron_pickaxe", 1], ["iron_sword", 1], ["crafting_table", 1], ["oak_log", 8], ["iron_ingot", 36]] as const) await give(item, n);
    body.reflexes.start();
    try {
      await sleep(20000);
      const left = bot.inventory.items().filter((i) => i.name === "iron_ingot").reduce((n, i) => n + i.count, 0);
      console.log(`MEASURE golem1iron ${JSON.stringify({ iron, left, carried: bot.inventory.items().map((i) => `${i.name} ${i.count}`) })}`);
      if (iron) assert.equal(left, 36);
      else assert.ok(left < 36);
    } finally {
      body.reflexes.stop();
      golemPhaseKnobs.iron = true;
      setTaskModes(bot, []);
    }
  });
}

for (const [name, mode, letBe] of [
  ["knob off", true, false],
  ["no mode", false, true]
] as const) {
  test(`golem1: the line, ${name}: the reflexes run from the golem that was struck, as ever`, { skip: !ONLY.test(`line ${name}`) }, async () => {
    const got = await fight({ kind: "own", gear: "iron", mode, letBe }, 1);
    assert.equal(got.result.status, "interrupted", JSON.stringify(got.result.error));
    assert.ok(got.reflexes.length > 0);
  });
}
