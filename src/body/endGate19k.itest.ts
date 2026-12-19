// Round 19k (docs/phases/19k.md) on the server: the End's gate at the end portal (endKit.ts endGateCheck, portal.ts), the owner's
// word of 2026-12-04, line against fix. An end portal built in the arena: 3 by 3 end_portal blocks at the bot's foot level 4 to 6
// south of it, 12 end_portal_frame blocks with their eyes round it (the stronghold's way: the bot steps onto a frame and in), the
// arena's stone under it; the End run on (bowLock.ts setEndRun), the reflexes off; mc.enterPortal() as the model calls it
// (Body.runProgram). The arms (ENDGATE19K_ARM "line", "fix" or "both", default both): endGateKnobs.on false (the line: in with any
// kit) or true. The cases (ENDGATE19K, a comma list, default all; ENDGATE19K_REPS each, default 2):
//   sword   all of the gate's kit but a sword: 2 stone pickaxes, 192 cobblestone, 12 cooked beef, a water bucket;
//   bucket  all but the water bucket (a stone sword, an empty bucket carried);
//   z19a    z19a-s1's kit as mc.enterPortal began (335.3 min): 18 arrows and no bow, 157 of the pillar's blocks, one stone pickaxe
//           of 83 uses, 4 meals, its stone sword and water bucket, its armour and shield worn; a wall of stone bricks 4 north of the
//           bot (the stronghold's, which the kit mines at the portal for the towers, 18n);
// The line: mc.enterPortal() steps in (the_end). The fix: refused (missing_kit, the missing piece named), still in the overworld;
// then the piece given (a stone sword; a water bucket; z19a: a bow and 14 arrows, the owner's 32 with a bow: the arrows' way, and
// with it its 4 meals are enough) and mc.enterPortal() again: in the End. Every rep is printed as ENDGATE19K {...}.
// Needs a running server (MC_SERVER, under lockrun):
//   npx tsx tools/coordinator/lockrun.ts 9 "19k gate" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/endGate19k.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { normalizeDimension } from "../core/worldState";
import type { ProgramResult } from "./body";
import { setEndRun } from "./bowLock";
import { endGateKnobs } from "./endKit";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const CASES = (process.env.ENDGATE19K ?? "sword,bucket,z19a").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.ENDGATE19K_REPS ?? 2);
const ARM = (process.env.ENDGATE19K_ARM ?? "both").trim().toLowerCase();
const ARMS = ARM === "both" ? ["line", "fix"] : [ARM];

let arena: Arena;
const say = (data: Record<string, unknown>): void => console.log(`ENDGATE19K ${JSON.stringify(data)}`);
const dimension = (): string => normalizeDimension(arena.bot.game?.dimension);

before(async () => {
  arena = await openArena("EndGate19k");
  await arena.cmd("difficulty easy");
});

after(async () => {
  setEndRun(arena.bot, false);
  endGateKnobs.on = true;
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  await arena.reset();
  await eventually(() => dimension() === "overworld", "back in the overworld", 10000);
});

function carried(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of arena.bot.inventory.items()) out[item.name] = (out[item.name] ?? 0) + item.count;
  return out;
}

async function give(item: string, n: number): Promise<void> {
  const name = item.replace(/\[.*$/, "");
  const had = carried()[name] ?? 0;
  await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => (carried()[name] ?? 0) >= had + n, `${n} ${item}`, 5000);
}

/** The portal 4 to 6 south of the bot (x -1 to 1), its frames round it facing in, their eyes in. */
async function buildPortal(): Promise<void> {
  const a = arena.at.bind(arena);
  const set = async (dx: number, dz: number, block: string): Promise<void> => {
    const p = a(dx, 0, dz);
    await arena.cmd(`setblock ${p.x} ${p.y} ${p.z} ${block}`);
  };
  for (const dx of [-1, 0, 1]) {
    await set(dx, 3, "minecraft:end_portal_frame[facing=south,eye=true]");
    await set(dx, 7, "minecraft:end_portal_frame[facing=north,eye=true]");
  }
  for (const dz of [4, 5, 6]) {
    await set(-2, dz, "minecraft:end_portal_frame[facing=east,eye=true]");
    await set(2, dz, "minecraft:end_portal_frame[facing=west,eye=true]");
  }
  const lo = a(-1, 0, 4);
  const hi = a(1, 0, 6);
  await arena.cmd(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:end_portal`);
  const portal = arena.bot.registry.blocksByName.end_portal.id;
  await eventually(() => arena.bot.findBlocks({ matching: portal, maxDistance: 16, count: 9 }).length === 9, "the 9 end_portal blocks seen", 5000);
}

/** z19a-s1's inventory at 335.33 min (the trace's state line), the armour and the shield worn, the pickaxe at 83 of 131 uses. */
const Z19A_KIT: Array<[string, number]> = [
  ["stone_pickaxe[damage=48]", 1], ["stone_sword[damage=104]", 1], ["water_bucket", 1], ["cobblestone", 128], ["soul_sand", 19], ["soul_soil", 8], ["stone_bricks", 2], ["arrow", 18],
  ["cooked_porkchop", 4], ["chicken", 1], ["rotten_flesh", 5], ["stick", 34], ["string", 6], ["feather", 9], ["iron_door", 24], ["torch", 23], ["gravel", 16], ["warped_roots", 10],
  ["moss_block", 9], ["warped_nylium", 5], ["oak_door", 4], ["jungle_door", 3], ["leather", 2], ["nether_brick_fence", 2], ["iron_ingot", 1], ["white_dye", 1], ["flint_and_steel", 1],
  ["furnace", 1], ["jungle_boat", 1], ["golden_helmet", 1], ["ender_pearl", 1], ["warped_fungus", 1], ["ender_eye", 1]
];
const WORN: Array<[string, string]> = [["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]];

async function kitFor(name: string): Promise<{ piece: Array<[string, number]>; wants: RegExp }> {
  for (const [slot, item] of WORN) await arena.cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  if (name === "z19a") {
    const lo = arena.at(-6, 0, -4);
    const hi = arena.at(6, 3, -4);
    await arena.cmd(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:stone_bricks`);
    for (const [item, n] of Z19A_KIT) await give(item, n);
    return { piece: [["bow", 1], ["arrow", 14]], wants: /only 4 of 12 meals|none of the 3 ways/ };
  }
  await give("stone_pickaxe", 1);
  await give("stone_pickaxe", 1);
  await give("cobblestone", 192);
  await give("cooked_beef", 12);
  if (name === "sword") {
    await give("water_bucket", 1);
    return { piece: [["stone_sword", 1]], wants: /no sword/ };
  }
  await give("stone_sword", 1);
  await give("bucket", 1);
  return { piece: [["water_bucket", 1]], wants: /no water bucket \(an empty bucket carried\)/ };
}

async function enter(): Promise<{ r: ProgramResult; row: Record<string, unknown> }> {
  const t0 = Date.now();
  const r = await arena.body.runProgram("return await mc.enterPortal();", { timeoutMs: 400_000 });
  await sleep(500);
  const err = r.error as { code?: string; message?: string } | undefined;
  const kit = r.events.filter((e) => e.type === "reflex" && (e as { name?: string }).name === "end_kit").map((e) => String((e as { detail?: string }).detail ?? "").slice(0, 200));
  return { r, row: { status: r.status, dimension: dimension(), error: err ? `${err.code}: ${String(err.message ?? "")}` : null, endKit: kit, s: Math.round((Date.now() - t0) / 100) / 10 } };
}

for (const name of CASES) {
  for (const arm of ARMS) {
    for (let rep = 1; rep <= REPS; rep++) {
      test(`19k the End's gate, ${name}, ${arm} rep ${rep}: ${arm === "line" ? "steps in with the kit short" : "refused, then in once the kit is whole"}`, async () => {
        endGateKnobs.on = arm === "fix";
        setEndRun(arena.bot, true);
        try {
          await buildPortal();
          const { piece, wants } = await kitFor(name);
          const blocksBefore = carried();
          const first = await enter();
          const row: Record<string, unknown> = { case: name, arm, rep, first: first.row, carriedBefore: { stone_bricks: blocksBefore.stone_bricks ?? 0, cobblestone: blocksBefore.cobblestone ?? 0 } };
          if (arm === "line") {
            say(row);
            assert.equal(first.row.dimension, "the_end", `the line steps in: ${JSON.stringify(first.row)}`);
            return;
          }
          assert.equal(first.row.dimension, "overworld", `refused: ${JSON.stringify(first.row)}`);
          assert.equal(first.r.status, "error");
          assert.match(String(first.row.error), /^missing_kit: not into the End without its kit/);
          assert.match(String(first.row.error), wants);
          for (const [item, n] of piece) await give(item, n);
          const second = await enter();
          row.given = piece.map(([item, n]) => `${n} ${item}`).join(", ");
          row.second = second.row;
          say(row);
          assert.equal(second.row.dimension, "the_end", `in once the kit is whole: ${JSON.stringify(second.row)}`);
        } finally {
          setEndRun(arena.bot, false);
          endGateKnobs.on = true;
        }
      });
    }
  }
}
