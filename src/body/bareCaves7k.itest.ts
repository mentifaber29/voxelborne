// Round 7k on the server: no cave while bare (the coordinator's decision under the owner's "caution by gear",
// docs/phases/7k.md). The cave of caves.itest's cue, built in a body of stone (81 by 33 by 81 at y 0 to 32 at 12000,
// 12000, as caves.itest's; the world's own caves there filled; dark): a closed room at the top (its floor's top at y 25, round x 20, z 40)
// and a corridor 5 wide and 4 high lower down (y 18 to 21, its floor's top at 17) on the square 8 to 12 out from the
// room's middle, so that mc.digDown north from the room breaks into the corridor's side after 8 steps and steps in.
//  1. bare (no armour, no shield), two skeletons in the corridor in sight of the opening (no AI: the seal alone is
//     measured), the reflexes off: the cue says the cave is left alone and the opening is sealed (the bot one step back
//     up its stair, no skeleton in sight from there), mc.exploreCave is refused (missing_kit, what to make first), and
//     the next mc.digDown goes on away from the cave;
//  2. the same with two skeletons that move and shoot, the reflexes on: alive, no exploreCave (a measure: the reflexes
//     may cut the stair before the cue, and the defend reflex may walk into the corridor);
//  3. 7p: a shield carried and no armour: bare all the same (z1v-s8 and z1w-s4 died in caves so): the cue says what to
//     wear, mc.exploreCave refuses;
//  4. 9d (7p's case raised): full gear (an iron chestplate, leggings and boots and a shield: 18): the cue names the
//     cave first for what is looked for, mc.exploreCave goes through the corridor to its iron (7p's chestplate and boots
//     and a shield, 13, are refused since: caveGear9d.itest.ts);
//  5. 9d: part armour (an iron chestplate and helmet, 8 points), no shield: refused since 9d (it explored before);
//  6. 8s (the owner: danger spots in caves are not avoided specially, mobs move): a call cut by a flight from a group
//     leaves no part; the trace says where and by what, and a call there again explores (in full gear since 9d).
// 13n2 (the owner's word, 2026-11-29: "stop digDown before a cave"): out of full gear (cases 1 to 3) the model's digDown no
// longer breaks into the corridor: its stair stops before the step that would, in the cave rule's words, so case 1 has no
// opening to seal and no cue (the corridor's wall at z 33 stays rock; the next digDown goes on down to 12 as before), case
// 3's words come from the stop, and case 2's stair stays out of the corridor. The room the stair begins in is no cave it
// breaks into (descend.ts: the start's open space, bareCave.ts openRegion).
// Natural spawning off (spawn_mobs false, set back after). Needs a running server (MC_SERVER, under lockrun).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { Vec3 } from "vec3";
import type { Entity } from "prismarine-entity";
import { airTrailOf } from "./airPocket";
import { caveMapOf, forgetCave, forgetCaveCues, type ExploreCaveResult } from "./caves";
import { inventoryCount } from "./items";
import { OPEN, VANILLA, setPerception } from "./perception";
import { entityInSight } from "./sight";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

let arena: Arena;
/** The box's corner: relative (0, 0, 0). */
// caves.itest's place.
const B = { x: 12000, y: 0, z: 12000 };
const SIZE = { x: 80, y: 32, z: 80 };

const run = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("BareCaveBot");
  setPerception(arena.bot, VANILLA);
  await arena.cmd("gamerule spawn_mobs false");
  await run(`forceload add ${B.x - 8} ${B.z - 8} ${B.x + SIZE.x + 8} ${B.z + SIZE.z + 8}`);
});

after(async () => {
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await run("forceload remove all").catch(() => undefined);
  if (arena) {
    arena.body.reflexes.stop();
    setPerception(arena.bot, OPEN);
    await arena.cmd(`execute in minecraft:overworld run tp {bot} ${arena.origin.x + 0.5} ${arena.origin.y} ${arena.origin.z + 0.5}`).catch(() => undefined);
    await sleep(1500);
    await arena.close();
  }
});

/** A fill in the box's frame, sliced to the command's limit. */
async function fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string): Promise<void> {
  const per = Math.max(1, Math.floor(32768 / ((y1 - y0 + 1) * (z1 - z0 + 1))));
  for (let x = x0; x <= x1; x += per) {
    for (let attempt = 0; ; attempt++) {
      const out = await run(`fill ${B.x + x} ${B.y + y0} ${B.z + z0} ${B.x + Math.min(x1, x + per - 1)} ${B.y + y1} ${B.z + z1} minecraft:${block}`);
      if (/^Successfully filled|^No blocks were filled/.test(out)) break;
      if (attempt > 40) throw new Error(`fill answered "${out}"`);
      await sleep(250);
    }
  }
}
const set = (x: number, y: number, z: number, block: string): Promise<string> => run(`setblock ${B.x + x} ${B.y + y} ${B.z + z} minecraft:${block}`);
const nameAt = (x: number, y: number, z: number): string | undefined => arena.bot.blockAt(new Vec3(B.x + x, B.y + y, B.z + z))?.name;

/** The body of stone (the entities in it killed), the room and the corridor; `iron`: two iron ore in the corridor's south wall. */
async function theCave(iron = false): Promise<void> {
  await fill(0, 0, 0, SIZE.x, SIZE.y, SIZE.z, "stone");
  await run(`kill @e[type=!minecraft:player,x=${B.x - 4},y=${B.y - 4},z=${B.z - 4},dx=${SIZE.x + 8},dy=${SIZE.y + 8},dz=${SIZE.z + 8}]`);
  await fill(17, 26, 37, 23, 29, 43, "air");
  await fill(8, 18, 28, 32, 21, 52, "air");
  await fill(13, 18, 33, 27, 21, 47, "stone");
  if (iron) {
    await set(20, 19, 53, "iron_ore");
    await set(20, 20, 53, "iron_ore");
  }
}

/**
 * In the room, the kit: a stone pickaxe and sword, food, torches, `extra` (a shield, armour), and 32 cobblestone unless
 * `blocks` is false. The explore tests go without (6q's kit): with a block carried mc.mine's walk to an ore in the
 * corridor's wall dived from the surface ("unreachable: diving to (...): no way across the water to its column"; the
 * sea lies over the body of stone, and swim.ts's underSeaBed takes the ore's column for one under a sea bed).
 */
async function inTheRoom(extra: Array<[string, number]> = [], blocks = true): Promise<void> {
  const bot = arena.bot;
  await run(`tp {bot} ${B.x + 20.5} ${B.y + 26} ${B.z + 40.5} 180 0`);
  await eventually(() => Math.abs(bot.entity.position.y - B.y - 26) < 0.2 && bot.entity.onGround, "in the room", 20000);
  // The cave at the client (its chunks come with the bot).
  await eventually(() => nameAt(20, 27, 40) === "air" && nameAt(20, 19, 30) === "air" && nameAt(20, 19, 40) === "stone", "the cave at the client", 20000);
  await arena.cmd("clear {bot}");
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  for (const [item, n] of [["stone_pickaxe", 1], ["stone_sword", 1], ...(blocks ? [["cobblestone", 32]] : []), ["cooked_beef", 8], ["torch", 8], ...extra] as Array<[string, number]>) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => inventoryCount(bot, "cobblestone") >= (blocks ? 32 : 0) && inventoryCount(bot, "cooked_beef") >= 8, "the kit", 10000);
  forgetCave(bot);
  forgetCaveCues(bot);
  // The way it came is the stair from here on (an earlier test's walk in the same cave is no way back of this one).
  airTrailOf(bot).length = 0;
  await sleep(2500);
}

/** Two skeletons with bows in the corridor's north part, in sight of where the stair breaks in; `still`: no AI. */
async function skeletons(still: boolean): Promise<void> {
  for (const x of [11, 29]) await summonArmed(run, `summon minecraft:skeleton ${B.x + x + 0.5} ${B.y + 18} ${B.z + 29.5} {PersistenceRequired:1b${still ? ",NoAI:1b" : ""},equipment:{mainhand:{id:"minecraft:bow",count:1}}}`);
  await eventually(() => skeletonsNow().length === 2, "the skeletons", 8000);
}
const skeletonsNow = (): Entity[] => Object.values(arena.bot.entities).filter((e) => e.name === "skeleton" && (e as { health?: number }).health !== 0);
const inSightNow = (): number => skeletonsNow().filter((e) => entityInSight(arena.bot, e)).length;

/** A program's mc.exploreCave with the call's trail, and its result said in full. */
async function explore(code: string): Promise<{ out: Awaited<ReturnType<Arena["body"]["runProgram"]>>; v: ExploreCaveResult | undefined; said: string }> {
  const trail: string[] = [];
  const t0 = Date.now();
  const onTrail = (l: unknown): void => {
    trail.push(`${((Date.now() - t0) / 1000).toFixed(0)} ${String(l)}`);
  };
  arena.bot.on("cave_explore" as never, onTrail as never);
  try {
    const out = await arena.body.runProgram(code, { timeoutMs: 200000 });
    const v = out.value as ExploreCaveResult | undefined;
    const said = v
      ? `${v.stoppedBecause}; short ${JSON.stringify(v.short)}; got ${JSON.stringify(v.got)}; ${v.seconds} s, walked ${v.walked}, stands ${v.stands}, new cells ${v.newCells}, known ${v.known}, frontier ${v.frontier}, hurt ${v.hurt}; left ${JSON.stringify(v.left ?? [])}; at ${rel()}\n  ${trail.join("\n  ")}`
      : `${out.status}: ${JSON.stringify(out.error)}\n  ${trail.join("\n  ")}`;
    return { out, v, said };
  } finally {
    arena.bot.removeListener("cave_explore" as never, onTrail as never);
  }
}

const caveLine = (events: ReadonlyArray<{ type: string; name?: string; detail?: string }>): string | undefined => events.find((e) => e.type === "reflex" && e.name === "cave")?.detail;
const rel = (): string => {
  const p = arena.bot.entity.position;
  return `(${(p.x - B.x).toFixed(1)}, ${(p.y - B.y).toFixed(1)}, ${(p.z - B.z).toFixed(1)})`;
};

describe("no cave while bare (7k)", () => {
  test("bare, two skeletons in sight where digDown breaks in: the opening sealed, the cave left alone, exploreCave refused, the mining goes on", async () => {
    await theCave();
    await inTheRoom();
    await skeletons(true);
    const trail: string[] = [];
    const onTrail = (l: unknown): void => {
      trail.push(String(l));
    };
    arena.bot.on("cave_explore" as never, onTrail as never);
    try {
      const t0 = Date.now();
      const out = await arena.body.runProgram(`return await mc.digDown(${B.y + 18}, { direction: "north" });`, { timeoutMs: 120000 });
      const cue = caveLine(out.events);
      console.log(`BARE SEAL: ${out.status} in ${((Date.now() - t0) / 1000).toFixed(1)} s, at ${rel()}; skeletons in sight ${inSightNow()}; cue ${JSON.stringify(cue ?? null)}; trail ${JSON.stringify(trail)}`);
      console.log(`  cells (20, 18..21, 32): ${[18, 19, 20, 21].map((y) => nameAt(20, y, 32)).join(", ")}`);
      assert.equal(out.status, "ok", JSON.stringify(out.error));
      // 13n2 (the owner's word, 2026-11-29: "stop digDown before a cave"): out of full gear the stair stops before the step
      // that would open into the corridor, so there is no opening to seal and no cue: the step's cells stay rock.
      assert.match((out.value as { stoppedBecause?: string } | undefined)?.stoppedBecause ?? "", /^the stair stopped at y \d+ before an open cave .* its next step north, .*: not into a cave out of full gear: 0 of 18 points/);
      assert.doesNotMatch(cue ?? "", /mc\.exploreCave\(\{ want/, "the call not offered");
      assert.equal(inSightNow(), 0, "no skeleton in sight from the stair");
      for (const y of [19, 20, 21]) assert.equal(nameAt(20, y, 33), "stone", `the corridor's wall at y ${y} not opened`);
      // The call refused, saying what to make first.
      const refused = await arena.body.runProgram("return await mc.exploreCave({ want: { iron: 4 } });", { timeoutMs: 30000 });
      console.log(`BARE REFUSED: ${refused.status}; ${JSON.stringify(refused.error)}`);
      assert.equal(refused.status, "error");
      assert.equal((refused.error as { code?: string } | undefined)?.code, "missing_kit");
      assert.match((refused.error as { message?: string } | undefined)?.message ?? "", /^not into a cave without full gear .*out of full gear: 0 of 18 points .*an iron chestplate \(8 iron\)/);
      // Mining goes on, away from the cave (the cue's direction, else south).
      // 13n2: the stop has no cue and no direction, and stops rather than turns (south is the way back up the stair, which
      // turns it north, to the corridor again): the model's next way, east along the corridor's inner wall and down.
      const away = /direction: "(north|south|east|west)"/.exec(cue ?? "")?.[1] ?? "east";
      const on = await arena.body.runProgram(`return await mc.digDown(${B.y + 12}, { direction: "${away}" });`, { timeoutMs: 120000 });
      console.log(`BARE ON: ${on.status}, ${away}, at ${rel()}; skeletons in sight ${inSightNow()}; ${JSON.stringify(on.value ?? on.error).slice(0, 300)}`);
      assert.equal(on.status, "ok", JSON.stringify(on.error));
      assert.ok(arena.bot.entity.position.y <= B.y + 12.5, `down to 12: ${rel()}`);
      assert.ok(arena.bot.health > 0, "alive");
    } finally {
      arena.bot.removeListener("cave_explore" as never, onTrail as never);
    }
  });

  test("bare, two skeletons that move and shoot, the reflexes on: digDown into the corridor, alive; no exploreCave", async () => {
    await theCave();
    await inTheRoom();
    await skeletons(false);
    const started: string[] = [];
    const onStart = (data: { name: string; why: string }): void => {
      started.push(`${data.name}: ${data.why.slice(0, 120)}`);
    };
    let died = false;
    const onDeath = (): void => {
      died = true;
    };
    arena.bot.on("reaction_start" as never, onStart as never);
    arena.bot.on("death", onDeath);
    arena.body.reflexes.start();
    const outcomes: string[] = [];
    try {
      const out = await arena.body.runProgram(`return await mc.digDown(${B.y + 18}, { direction: "north" });`, { timeoutMs: 120000 });
      outcomes.push(`digDown: ${out.status}; cue ${JSON.stringify(caveLine(out.events) ?? null)}`);
      await sleep(3000);
      await eventually(() => arena.body.reflexes.reacting === null || died, "the reaction over", 60000).catch(() => undefined);
      if (!died) {
        const on = await arena.body.runProgram(`return await mc.digDown(${B.y + 12}, { direction: "south" });`, { timeoutMs: 120000 });
        outcomes.push(`digDown on: ${on.status}; cue ${JSON.stringify(caveLine(on.events) ?? null)}; ${JSON.stringify(on.error ?? null).slice(0, 200)}`);
        await eventually(() => arena.body.reflexes.reacting === null || died, "the reaction over", 60000).catch(() => undefined);
      }
    } finally {
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      arena.bot.removeListener("reaction_start" as never, onStart as never);
      arena.bot.removeListener("death", onDeath);
    }
    console.log(`BARE LIVE: ${died ? "DIED" : `alive at ${Math.round(arena.bot.health)}`}, at ${rel()}; cells (20, 19..21, 32): ${[19, 20, 21].map((y) => nameAt(20, y, 32)).join(", ")}; skeletons in sight ${inSightNow()}\n  ${outcomes.join("\n  ")}\n  reactions ${JSON.stringify(started)}`);
    assert.ok(!died && arena.bot.health > 0, "alive");
    assert.ok(!caveMapOf(arena.bot), "no exploreCave memory: the cave was not explored");
  });

  test("7p: a shield carried and no armour: bare all the same, the cue says what to wear, and mc.exploreCave refuses", async () => {
    await theCave(true);
    await inTheRoom([["shield", 1]], false);
    const out = await arena.body.runProgram(`return await mc.digDown(${B.y + 18}, { direction: "north" });`, { timeoutMs: 120000 });
    const cue = caveLine(out.events);
    console.log(`SHIELD ONLY CUE: ${out.status}, at ${rel()}; ${JSON.stringify(cue ?? null)}`);
    assert.equal(out.status, "ok", JSON.stringify(out.error));
    // 13n2: out of full gear the stair stops before the corridor (no cue: nothing opened); its words say what is missing.
    assert.match((out.value as { stoppedBecause?: string } | undefined)?.stoppedBecause ?? "", /^the stair stopped at y \d+ before an open cave .*: not into a cave out of full gear: 5 of 18 points/);
    assert.doesNotMatch(cue ?? "", /mc\.exploreCave\(\{ want/, "the call not offered");
    const refused = await arena.body.runProgram("return await mc.exploreCave({ want: { iron: 2 } });", { timeoutMs: 30000 });
    console.log(`SHIELD ONLY REFUSED: ${refused.status}; ${JSON.stringify(refused.error)}`);
    assert.equal(refused.status, "error");
    assert.equal((refused.error as { code?: string } | undefined)?.code, "missing_kit");
    assert.match((refused.error as { message?: string } | undefined)?.message ?? "", /^not into a cave without full gear .*out of full gear: 5 of 18 points/);
    assert.ok(!caveMapOf(arena.bot), "no exploreCave memory: the cave was not explored");
  });

  test("9d: full gear (an iron chestplate, leggings and boots and a shield): the cue names the cave first, and mc.exploreCave goes through the corridor to its iron", async () => {
    await theCave(true);
    await inTheRoom([["shield", 1]], false);
    await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
    await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
    await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
    await eventually(() => arena.bot.inventory.slots[6]?.name === "iron_chestplate" && arena.bot.inventory.slots[7]?.name === "iron_leggings" && arena.bot.inventory.slots[8]?.name === "iron_boots", "the armour on");
    const out = await arena.body.runProgram(`return await mc.digDown(${B.y + 18}, { direction: "north" });`, { timeoutMs: 120000 });
    const cue = caveLine(out.events);
    console.log(`SHIELD CUE: ${out.status}, at ${rel()}; ${JSON.stringify(cue ?? null)}`);
    assert.equal(out.status, "ok", JSON.stringify(out.error));
    assert.match(cue ?? "", /^a cave opened here \(in sight: \d+ free cells[^)]*\)\. In full gear a cave is the better way to ore and lava than digging on .*mc\.exploreCave\(\{ want: \{ iron: 20 \} \}\) for iron/);
    // The stair's cobblestone out of the inventory (see inTheRoom: with a block carried mc.mine's walk dives from the surface here).
    await arena.cmd("clear {bot} minecraft:cobblestone");
    await eventually(() => inventoryCount(arena.bot, "cobblestone") === 0, "no cobblestone", 5000);
    const { out: r, v, said } = await explore("return await mc.exploreCave({ want: { iron: 2 }, maxSeconds: 180 });");
    console.log(`SHIELD EXPLORE: ${r.status}; ${said}\n  the ore: ${nameAt(20, 19, 53)}, ${nameAt(20, 20, 53)}`);
    assert.equal(r.status, "ok", JSON.stringify(r.error));
    assert.deepEqual(v?.short, [], v?.stoppedBecause);
    assert.ok(inventoryCount(arena.bot, "raw_iron") >= 2, "the iron carried");
  });

  test("9d: part armour (an iron chestplate and helmet, 8 points), no shield: refused since 9d (it explored before)", async () => {
    await theCave(true);
    await inTheRoom([], false);
    await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
    await arena.cmd("item replace entity {bot} armor.head with minecraft:iron_helmet");
    await eventually(() => arena.bot.inventory.slots[6]?.name === "iron_chestplate" && arena.bot.inventory.slots[5]?.name === "iron_helmet", "the armour on");
    // Into the corridor's north part directly.
    await run(`tp {bot} ${B.x + 20.5} ${B.y + 18} ${B.z + 30.5} 180 0`);
    await eventually(() => Math.abs(arena.bot.entity.position.y - B.y - 18) < 0.2 && arena.bot.entity.onGround, "in the corridor", 20000);
    await sleep(1500);
    const { out: r, v, said } = await explore("return await mc.exploreCave({ want: { iron: 2 }, maxSeconds: 180 });");
    console.log(`PART EXPLORE: ${r.status}; ${said}\n  the ore: ${nameAt(20, 19, 53)}, ${nameAt(20, 20, 53)}`);
    assert.equal(r.status, "error", `${r.status}: ${v?.stoppedBecause}`);
    assert.equal((r.error as { code?: string } | undefined)?.code, "missing_kit");
    assert.match((r.error as { message?: string } | undefined)?.message ?? "", /^not into a cave without full gear .*out of full gear: 8 of 18 points .*a shield \(1 iron, 6 planks\) and iron leggings \(7 iron\) make it 18/);
    assert.equal(nameAt(20, 19, 53), "iron_ore", "the ore left");
  });

  test("8s: a call cut by a flight from a group leaves no part: the trace says where and by what, the next call there explores", async () => {
    // 8s: the corridor's iron, for the call made again to go to; no cobblestone, as the explore tests above (6q's kit).
    await theCave(true);
    await inTheRoom([["shield", 1]], false);
    // 9d: full gear for the caves (7p's chestplate and boots with the shield are 13: refused since).
    await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
    await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
    await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
    await eventually(() => arena.bot.inventory.slots[6]?.name === "iron_chestplate" && arena.bot.inventory.slots[7]?.name === "iron_leggings" && arena.bot.inventory.slots[8]?.name === "iron_boots", "the armour on");
    await run(`tp {bot} ${B.x + 20.5} ${B.y + 18} ${B.z + 30.5} 180 0`);
    await eventually(() => Math.abs(arena.bot.entity.position.y - B.y - 18) < 0.2 && arena.bot.entity.onGround, "in the corridor", 20000);
    await sleep(1500);
    const cutTrail: string[] = [];
    const onTrail = (l: unknown): void => {
      cutTrail.push(String(l));
    };
    arena.bot.on("cave_explore" as never, onTrail as never);
    let cut: Awaited<ReturnType<Arena["body"]["runProgram"]>>;
    try {
      const running = arena.body.runProgram("return await mc.exploreCave({ want: { iron: 20 }, maxSeconds: 120 });", { timeoutMs: 140000 });
      await sleep(4000);
      assert.ok(arena.body.interrupt("reflex flee_group: 3 skeleton (nearest 8); weight 3 of 3 (the test's)"), "the program interrupted");
      cut = await running;
    } finally {
      arena.bot.removeListener("cave_explore" as never, onTrail as never);
    }
    console.log(`CUT: ${cut.status}; map ${caveMapOf(arena.bot) ? "kept" : "none"}\n  ${cutTrail.join("\n  ")}`);
    assert.equal(cut.status, "interrupted");
    assert.ok(cutTrail.some((l) => /^cut by danger at -?\d+,-?\d+,-?\d+ \(the bot at -?\d+,-?\d+,-?\d+\): flee_group/.test(l)), "where and by what, said");
    assert.ok(!cutTrail.some((l) => /left alone/.test(l)), "no part left alone");
    // The same place, at once: the call goes on exploring (the cave remembered), to the corridor's iron.
    const { out: again, v, said } = await explore("return await mc.exploreCave({ want: { iron: 2 }, maxSeconds: 120 });");
    console.log(`AGAIN: ${again.status}; ${said}`);
    assert.equal(again.status, "ok", JSON.stringify(again.error));
    assert.doesNotMatch(v?.stoppedBecause ?? "", /refused/, "not refused");
    assert.deepEqual(v?.short, [], v?.stoppedBecause);
    assert.ok(inventoryCount(arena.bot, "raw_iron") >= 2, "the iron carried");
  });
});
