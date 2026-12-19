// 19k2, built in round 20g (docs/phases/20g.md, "The owner's word on 19k's questions"), on the server: the End's gate at the end
// portal with the owner's answer of 2026-12-04, line against fix. The portal as in endGate19k.itest.ts: 3 by 3
// end_portal blocks at the bot's foot level 4 to 6 south of it, 12 framed eyes round it, the End run on, the reflexes off,
// mc.enterPortal() as the model calls it (Body.runProgram), the armour and a shield worn. 19k's gate is on in both arms; the arms
// (ENDGATE19K2_ARM "line", "fix" or "both", default both) are endGateKnobs.onePickaxe and endGateKnobs.kitArrows off (the line,
// 19k's gate and 14d's kit) or on. The cases (ENDGATE19K2, a comma list, default all; ENDGATE19K2_REPS each, default 2):
//   arrows    the arrows' way and no pickaxe: a bow, 32 arrows, 4 cooked beef, a stone sword, a water bucket (nothing to make a
//             pickaxe of). The line steps in; the fix refuses (no pickaxe), then a stone pickaxe given, in.
//   arrows20  20 arrows and a bow, one stone pickaxe, 160 cobblestone, 12 cooked beef, a stone sword, a water bucket, a wall of
//             stone bricks 4 north of the bot (the stronghold's). The line's kit mines no brick (any arrow with a bow) and the
//             gate refuses (none of the 3 ways); the fix's kit mines the 32 bricks short of 192 and the gate lets it in (what
//             the count leaves short is given and it goes again, 19k's open point 3).
// Every rep is printed as ENDGATE19K2 {...}.
// Needs a running server (MC_SERVER, under lockrun):
//   npx tsx tools/coordinator/lockrun.ts 9 "20g gate" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/endGate19k2.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { normalizeDimension } from "../core/worldState";
import type { ProgramResult } from "./body";
import { setEndRun } from "./bowLock";
import { endGateKnobs } from "./endKit";
import { PILLAR_BLOCKS } from "./pillar";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const CASES = (process.env.ENDGATE19K2 ?? "arrows,arrows20").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.ENDGATE19K2_REPS ?? 2);
const ARM = (process.env.ENDGATE19K2_ARM ?? "both").trim().toLowerCase();
const ARMS = ARM === "both" ? ["line", "fix"] : [ARM];

let arena: Arena;
const say = (data: Record<string, unknown>): void => console.log(`ENDGATE19K2 ${JSON.stringify(data)}`);
const dimension = (): string => normalizeDimension(arena.bot.game?.dimension);
const knobs = (on: boolean): void => {
  endGateKnobs.on = true;
  endGateKnobs.onePickaxe = on;
  endGateKnobs.kitArrows = on;
};

before(async () => {
  arena = await openArena("EndGate19k2");
  await arena.cmd("difficulty easy");
});

after(async () => {
  setEndRun(arena.bot, false);
  knobs(true);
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
const blocksCarried = (): number => PILLAR_BLOCKS.reduce((n, name) => n + (carried()[name] ?? 0), 0);

async function give(item: string, n: number): Promise<void> {
  const name = item.replace(/\[.*$/, "");
  const had = carried()[name] ?? 0;
  for (let left = n; left > 0; left -= 64) await arena.cmd(`give {bot} minecraft:${item} ${Math.min(64, left)}`);
  await eventually(() => (carried()[name] ?? 0) >= had + n, `${n} ${item}`, 5000);
}

/** The portal 4 to 6 south of the bot (x -1 to 1), its frames round it facing in, their eyes in (endGate19k.itest.ts's). */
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

const WORN: Array<[string, string]> = [["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]];

async function kitFor(name: string): Promise<void> {
  for (const [slot, item] of WORN) await arena.cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  await give("stone_sword", 1);
  await give("water_bucket", 1);
  await give("bow", 1);
  if (name === "arrows") {
    await give("arrow", 32);
    await give("cooked_beef", 4);
    return;
  }
  const lo = arena.at(-6, 0, -4);
  const hi = arena.at(6, 3, -4);
  // old5 (docs/phases/old5.md): the wall's fill read and the wall waited for at the client, as the arena's own fills are
  // (testing/arena.ts: a fill can answer "not loaded" and take nothing). Unread, the fix reps were red 5 times of 5 (twice
  // under load, three times alone on one test server) with the wall not there: air at its cells at the client before
  // mc.enterPortal, the kit's collect "no more within 16 blocks", the gate's missing_kit; with the reply read and the wall
  // seen, every fix rep since mined its 32.
  const wall = `fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:stone_bricks`;
  let reply = "";
  for (let i = 0; i < 50 && !/^Successfully filled|^No blocks were filled/.test(reply); i++) {
    if (i > 0) await sleep(100);
    reply = await arena.cmd(wall);
  }
  assert.match(reply, /^Successfully filled|^No blocks were filled/, `the wall of stone bricks: ${reply}`);
  const bricks = arena.bot.registry.blocksByName.stone_bricks.id;
  await eventually(() => arena.bot.findBlocks({ matching: bricks, maxDistance: 16, count: 52 }).length === 52, "the wall's 52 stone bricks seen", 5000);
  await give("arrow", 20);
  await give("stone_pickaxe", 1);
  await give("cobblestone", 160);
  await give("cooked_beef", 12);
}

async function enter(): Promise<{ r: ProgramResult; row: Record<string, unknown> }> {
  const t0 = Date.now();
  const r = await arena.body.runProgram("return await mc.enterPortal();", { timeoutMs: 400_000 });
  await sleep(500);
  const err = r.error as { code?: string; message?: string } | undefined;
  const kit = r.events.filter((e) => e.type === "reflex" && (e as { name?: string }).name === "end_kit").map((e) => String((e as { detail?: string }).detail ?? "").slice(0, 200));
  return { r, row: { status: r.status, dimension: dimension(), error: err ? `${err.code}: ${String(err.message ?? "").slice(0, 600)}` : null, endKit: kit, blocks: blocksCarried(), s: Math.round((Date.now() - t0) / 100) / 10 } };
}

const mined = (row: Record<string, unknown>): number => {
  const line = (row.endKit as string[]).find((l) => /stone bricks mined for the towers/.test(l));
  return line ? Number(line.match(/: (\d+) stone bricks mined/)?.[1] ?? 0) : 0;
};

for (const name of CASES) {
  for (const arm of ARMS) {
    for (let rep = 1; rep <= REPS; rep++) {
      test(`19k2 the End's gate, ${name}, ${arm} rep ${rep}`, async () => {
        knobs(arm === "fix");
        setEndRun(arena.bot, true);
        try {
          await buildPortal();
          await kitFor(name);
          const before = blocksCarried();
          const first = await enter();
          const row: Record<string, unknown> = { case: name, arm, rep, blocksBefore: before, first: first.row, bricksMined: mined(first.row) };
          if (name === "arrows") {
            if (arm === "line") {
              say(row);
              assert.equal(first.row.dimension, "the_end", `19k's gate lets the arrows' way in with no pickaxe: ${JSON.stringify(first.row)}`);
              return;
            }
            assert.equal(first.row.dimension, "overworld", `refused: ${JSON.stringify(first.row)}`);
            assert.match(String(first.row.error), /^missing_kit: not into the End without its kit .*: no pickaxe of stone or better/);
            await give("stone_pickaxe", 1);
            const second = await enter();
            row.given = "1 stone_pickaxe";
            row.second = second.row;
            say(row);
            assert.equal(second.row.dimension, "the_end", `in with the one pickaxe: ${JSON.stringify(second.row)}`);
            return;
          }
          // arrows20
          if (arm === "line") {
            say(row);
            assert.equal(mined(first.row), 0, "14d's kit: 20 arrows and a bow, no bricks");
            assert.equal(first.row.dimension, "overworld");
            assert.match(String(first.row.error), /none of the 3 ways to the crystals/);
            return;
          }
          assert.ok(mined(first.row) > 0, `the kit mines bricks under 32 arrows: ${JSON.stringify(first.row)}`);
          if (first.row.dimension !== "the_end") {
            // What the kit's count left short (19k's open point 3): given, and in again.
            const short = Math.max(0, 192 - blocksCarried());
            assert.match(String(first.row.error), /none of the 3 ways/);
            if (short > 0) await give("cobblestone", short);
            const second = await enter();
            row.given = `${short} cobblestone`;
            row.second = second.row;
            say(row);
            assert.equal(second.row.dimension, "the_end", `in with 192 blocks: ${JSON.stringify(second.row)}`);
            return;
          }
          say(row);
        } finally {
          setEndRun(arena.bot, false);
          knobs(true);
        }
      });
    }
  }
}
