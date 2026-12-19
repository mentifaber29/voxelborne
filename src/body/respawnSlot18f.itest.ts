// Server test of round 18f (docs/phases/18f.md; respawnSlot.ts): after a death the server and the client hold the same hotbar slot.
// 17e2's open point 3: after a death the 1.21.11 server holds hotbar slot 0 and sends no held slot, mineflayer keeps the slot it
// had, and its setQuickBarSlot sends nothing for the slot it believes it holds: until the client selects another slot the server
// uses slot 0's item. Here, rep by rep with the arms alternating on the same server: the slot 5 held on both sides (the server's
// SelectedItemSlot read by RCON), a death by /kill (the harness's; the bot respawns by itself), the client's and the server's slot
// read again, then slot 0 and slot 5 filled by the harness (a crafting table in 0, the case's item in 5) and the item in 5 used as
// the body does it, bot.equip then the act: `place` a cobblestone on the floor, `eat` a golden apple (edible on a full bar),
// `strike` a still pig with a diamond sword. The line (respawnSlotKnobs.on false): the equip sends nothing, the server uses slot
// 0's crafting table (a table placed, no meal, a blow of 1). The fix: the right item (cobblestone, the apple eaten, a blow of 7).
// `program`: the body's own way through a death: a program (mc.wait) cut by the death, the body's recovery (settled), then the
// next program's mc.place("cobblestone", ...) (its equip sees the cobblestone in hand as the client has it and clicks nothing).
// Run with (server n):
//   npx tsx tools/coordinator/lockrun.ts <n> "18f slot" --limit 30 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/respawnSlot18f.itest.ts
// SLOT18F_REPS (default 4 an arm), SLOT18F_CASES (place,eat,strike,program), SLOT18F_ARMS (line,fix).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { respawnSlotKnobs } from "./respawnSlot";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const REPS = Math.max(1, Number(process.env.SLOT18F_REPS ?? 4));
const CASES = (process.env.SLOT18F_CASES ?? "place,eat,strike,program").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.SLOT18F_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter((s) => s === "line" || s === "fix");

type Case = "place" | "eat" | "strike" | "program";
const ITEM: Record<Case, string> = { place: "cobblestone", eat: "golden_apple", strike: "diamond_sword", program: "cobblestone" };
/** The slot held before the death, and where the case's item is put after it. */
const HELD = 5;

let arena: Arena;

before(async () => {
  arena = await openArena("SlotBot18f");
});

after(async () => {
  respawnSlotKnobs.on = true;
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The server's selected hotbar slot (SelectedItemSlot), or -1 when it cannot be read. */
async function serverSlot(): Promise<number> {
  const out = await arena.cmd("data get entity {bot} SelectedItemSlot");
  const m = /(-?\d+)\s*$/.exec(out.trim());
  return m ? Number(m[1]) : -1;
}

/** The slot held on both sides: the client's selection changed twice, so it is sent whatever the client believed. */
async function holdOnBoth(slot: number): Promise<void> {
  const bot = arena.bot;
  bot.setQuickBarSlot((slot + 1) % 9);
  bot.setQuickBarSlot(slot);
  for (let i = 0; i < 20; i++) {
    if ((await serverSlot()) === slot) return;
    await sleep(100);
  }
  assert.fail(`the server's slot did not become ${slot}`);
}

/** The death in a program (the body's way): mc.wait cut by /kill, the program's result with the death; then the recovery. */
async function dieInProgram(): Promise<string> {
  setTimeout(() => void arena.cmd("kill {bot}"), 1500);
  const result = await arena.body.runProgram("await mc.wait(30000);");
  await arena.body.settled();
  await sleep(500);
  return `the program ${result.status}${result.death ? ", a death" : ", no death"}`;
}

async function dieAndRespawn(): Promise<void> {
  const bot = arena.bot;
  const died = new Promise<void>((resolve) => bot.once("death", () => resolve()));
  const spawned = new Promise<void>((resolve) => bot.once("death", () => {
    bot.once("spawn", () => resolve());
  }));
  await arena.cmd("kill {bot}");
  await died;
  await Promise.race([spawned, sleep(15000)]);
  await eventually(() => bot.health > 0, "alive again", 8000);
  await arena.body.settled();
  await sleep(500);
}

async function put(slot: number, item: string, count = 1): Promise<void> {
  await arena.cmd(`item replace entity {bot} hotbar.${slot} with minecraft:${item} ${count}`);
  await eventually(() => arena.bot.inventory.slots[36 + slot]?.name === item, `${item} in hotbar slot ${slot}`, 4000);
}

/** The block the server has at a cell, among a few names. */
async function serverBlock(p: { x: number; y: number; z: number }, names: string[]): Promise<string> {
  for (const n of names) {
    const out = await arena.cmd(`execute in minecraft:overworld if block ${p.x} ${p.y} ${p.z} minecraft:${n}`);
    if (/passed/i.test(out)) return n;
  }
  return "other";
}

async function countOnServer(item: string): Promise<number> {
  const out = await arena.cmd(`clear {bot} minecraft:${item} 0`);
  const m = /Found (\d+)/.exec(out);
  return m ? Number(m[1]) : 0;
}

interface Rep {
  arm: string;
  clientAfter: number | null;
  serverAfter: number;
  /** What the act did, as the server has it. */
  outcome: string;
  /** The case's item used (the right one). */
  right: boolean;
}

async function act(what: Case): Promise<{ outcome: string; right: boolean }> {
  const bot = arena.bot;
  const item = bot.inventory.slots[36 + HELD];
  assert.equal(item?.name, ITEM[what]);
  if (what === "program") {
    // The body's own place: mc.place takes the block in hand as the client has it (items.ts equipUnlocked), walks and clicks.
    const p = arena.at(2, 0, 0);
    const result = await arena.body.runProgram(`return await mc.place("cobblestone", { x: ${p.x}, y: ${p.y}, z: ${p.z} });`);
    await sleep(600);
    const placed = await serverBlock(p, ["cobblestone", "crafting_table", "air"]);
    const said = result.status === "ok" ? JSON.stringify(result.value).slice(0, 80) : `${result.status}: ${result.error?.message?.slice(0, 80) ?? ""}`;
    return { outcome: `${placed} placed (the program: ${said})`, right: placed === "cobblestone" };
  }
  // The body's way: the item taken in hand by equip (an item in the hotbar: setQuickBarSlot, which sends only a change).
  await bot.equip(item!, "hand");
  if (what === "place") {
    const ref = bot.blockAt(new Vec3(arena.at(2, -1, 0).x, arena.at(2, -1, 0).y, arena.at(2, -1, 0).z))!;
    let error = "";
    await bot.placeBlock(ref, new Vec3(0, 1, 0)).catch((e: unknown) => {
      error = e instanceof Error ? e.message : String(e);
    });
    await sleep(600);
    const placed = await serverBlock(arena.at(2, 0, 0), ["cobblestone", "crafting_table", "air"]);
    return { outcome: `${placed} placed${error ? ` (${error.slice(0, 80)})` : ""}`, right: placed === "cobblestone" };
  }
  if (what === "eat") {
    let error = "";
    await bot.consume().catch((e: unknown) => {
      error = e instanceof Error ? e.message : String(e);
    });
    await sleep(600);
    const left = await countOnServer("golden_apple");
    const effects = await arena.cmd("data get entity {bot} active_effects");
    const absorbed = /absorption/.test(effects);
    return { outcome: `golden apples left ${left}, absorption ${absorbed ? "yes" : "no"}${error ? ` (${error.slice(0, 80)})` : ""}`, right: left === 0 && absorbed };
  }
  // strike: a still pig two east, the blow after the sword's cooldown.
  const spot = arena.at(2, 0, 0);
  await arena.cmd(`execute in minecraft:overworld run summon minecraft:pig ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {NoAI:1b,PersistenceRequired:1b,Health:10f,Tags:["slot18f"]}`);
  await eventually(() => !!bot.nearestEntity((e) => e.name === "pig"), "the pig seen", 4000);
  await sleep(1500);
  const pig = bot.nearestEntity((e) => e.name === "pig")!;
  await bot.lookAt(pig.position.offset(0, 0.45, 0), true);
  let error = "";
  try {
    bot.attack(pig);
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  await sleep(600);
  const out = await arena.cmd("execute in minecraft:overworld run data get entity @e[type=minecraft:pig,tag=slot18f,limit=1] Health");
  const health = Number(out.replace(/^.*entity data: /, "").replace(/f\s*$/, ""));
  const blow = Number.isFinite(health) ? Math.round((10 - health) * 10) / 10 : NaN;
  return { outcome: `a blow of ${blow}${error ? ` (${error.slice(0, 80)})` : ""}`, right: blow >= 6 };
}

describe("18f: the held slot after a death", () => {
  for (const what of CASES as Case[]) {
    test(`${what}: slot 5 before the death, the item in slot 5 used after it`, { timeout: 30 * 60_000 }, async (t) => {
      const reps: Rep[] = [];
      for (let rep = 0; rep < REPS; rep++) {
        for (const arm of ARMS) {
          respawnSlotKnobs.on = arm === "fix";
          await arena.reset();
          await holdOnBoth(HELD);
          const before = `client ${arena.bot.quickBarSlot}, server ${await serverSlot()}`;
          const died = what === "program" ? await dieInProgram() : (await dieAndRespawn(), "/kill");
          const clientAfter = arena.bot.quickBarSlot;
          const serverAfter = await serverSlot();
          await put(0, "crafting_table");
          await put(HELD, ITEM[what], what === "place" ? 8 : 1);
          const { outcome, right } = await act(what);
          const r: Rep = { arm, clientAfter, serverAfter, outcome, right };
          reps.push(r);
          const line = `[18f] ${what} rep ${rep + 1} ${arm}: before the death ${before}; ${died}; after the respawn client ${clientAfter}, server ${serverAfter}; ${outcome}; ${right ? "the right item" : "slot 0's item"} (server's slot at the act ${await serverSlot()})`;
          console.log(line);
          t.diagnostic(line);
        }
      }
      respawnSlotKnobs.on = true;
      for (const arm of ARMS) {
        const of = reps.filter((r) => r.arm === arm);
        const agree = of.filter((r) => r.clientAfter === r.serverAfter).length;
        const right = of.filter((r) => r.right).length;
        const sum = `[18f] ${what} ${arm}: ${of.length} reps; client and server agree after the respawn ${agree}/${of.length}; the right item ${right}/${of.length}`;
        console.log(sum);
        t.diagnostic(sum);
      }
      for (const r of reps.filter((x) => x.arm === "fix")) {
        assert.equal(r.clientAfter, r.serverAfter, `fix: client ${r.clientAfter}, server ${r.serverAfter} after the respawn`);
        assert.ok(r.right, `fix: ${r.outcome}`);
      }
    });
  }
});
