// Round chk2 on the server: 7h's pillar out of a zombie's reach (pillarUp.ts pillarOutOfReach) in lookAudit8b's hall two high,
// the ceiling over the head dug first, the bot set 0.295 off the middle of its cell, as the arena's reset left it before
// lookAudit8b's pillarUp7h and pillarUp7hKnock (the reset's teleport reached the client before the cleared pillar's blocks
// did, and 8e's push out of a wall slid the bot 0.295 east; the reset takes 0.3 as the middle). Its box reached into the
// next column, whose ceiling stayed, and each jump rose 0.20. The fix (pillar.ts pillarKnobs.centreUnderCeiling): a step
// into the middle of the cell before the jump, as a player does. Cases: plain (the zombie 4 off), knock (at hand, the blow
// in the jump); offsets east (0.295, 0) and corner (0.27, 0.27). PILLARCHK2_ARMS (default "line,fix", each rep both, in
// turn), PILLARCHK2_REPS (default 4), PILLARCHK2 (cases, default all). Asserts: every rep of the fix up.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { pillarKnobs } from "./pillar";
import { pillarOutOfReach } from "./pillarUp";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

const REPS = Number(process.env.PILLARCHK2_REPS ?? 4);
const ARMS = (process.env.PILLARCHK2_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const ONLY = (process.env.PILLARCHK2 ?? "").split(",").map((s) => s.trim()).filter(Boolean);
interface Case {
  name: string;
  knock: boolean;
  off: [number, number];
}
const ALL_CASES: Case[] = [
  { name: "plain-east", knock: false, off: [0.295, 0] },
  { name: "knock-east", knock: true, off: [0.295, 0] },
  { name: "plain-corner", knock: false, off: [0.27, 0.27] },
  { name: "knock-corner", knock: true, off: [0.27, 0.27] }
];
const CASES = ALL_CASES.filter((c) => ONLY.length === 0 || ONLY.includes(c.name));

let arena: Arena;
const h = arenaHelpers(() => arena);

before(async () => {
  arena = await openArena("PillarChk2");
  arena.bot.on("error", () => undefined);
});
after(async () => {
  pillarKnobs.centreUnderCeiling = true;
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

test("chk2: 7h's pillar in a hall two high from 0.295 off the middle of the cell", { timeout: REPS * CASES.length * ARMS.length * 60000 + 60000 }, async (t) => {
  const ups: Record<string, number> = {};
  const runs: Record<string, number> = {};
  const fixMisses: string[] = [];
  for (let rep = 0; rep < REPS; rep++) {
    for (const c of CASES) {
      for (const arm of ARMS) {
        pillarKnobs.centreUnderCeiling = arm !== "line";
        arena.bot.clearControlStates();
        if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
        await arena.reset();
        const o = arena.origin;
        await h.run(`fill ${o.x - 8} ${o.y + 2} ${o.z - 8} ${o.x + 8} ${o.y + 4} ${o.z + 8} minecraft:stone`);
        await h.give("stone_sword", 1);
        await h.give("stone_pickaxe", 1);
        await h.give("cobblestone", 16);
        await arena.cmd("effect give {bot} minecraft:resistance 60 4 true");
        const x = o.x + 0.5 + c.off[0];
        const z = o.z + 0.5 + c.off[1];
        await h.run(`tp ${arena.bot.username} ${x} ${o.y} ${z} 180 0`);
        await eventually(() => Math.abs(arena.bot.entity.position.x - x) < 0.005 && Math.abs(arena.bot.entity.position.z - z) < 0.005 && arena.bot.entity.onGround, "the bot off the middle");
        const out = await summonArmed(h.run, `summon minecraft:zombie ${o.x + (c.knock ? 1.5 : 4.5)} ${o.y} ${o.z + 0.5} {PersistenceRequired:1b,NoAI:1b,Silent:1b,CanPickUpLoot:0b}`);
        assert.match(out, /Summoned/, out);
        await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "zombie"), "the zombie seen");
        await sleep(1000);
        const p0 = arena.bot.entity.position;
        const start = `(${(p0.x - o.x - 0.5).toFixed(3)}, ${(p0.z - o.z - 0.5).toFixed(3)})`;
        let r: { up: boolean; text: string };
        try {
          r = await pillarOutOfReach(arena.body.context(AbortSignal.timeout(40000)), { holdMs: 1500 });
        } catch (error) {
          r = { up: false, text: `error: ${error instanceof Error ? error.message : String(error)}` };
        }
        await h.run("kill @e[type=minecraft:zombie]");
        const key = `${c.name} ${arm}`;
        runs[key] = (runs[key] ?? 0) + 1;
        if (r.up) ups[key] = (ups[key] ?? 0) + 1;
        else if (arm !== "line") fixMisses.push(`${key} rep ${rep + 1}: ${r.text}`);
        t.diagnostic(`rep ${rep + 1} ${key}: ${r.up ? "UP" : "MISS"} from ${start}: ${r.text.slice(0, 200)}`);
      }
    }
  }
  t.diagnostic(`SUMMARY ${Object.keys(runs).map((k) => `${k} ${ups[k] ?? 0}/${runs[k]}`).join(", ")}`);
  assert.deepEqual(fixMisses, []);
});
