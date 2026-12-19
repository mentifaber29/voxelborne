// Round gap1 on the server (docs/phases/gap1.md; handOver.ts). tobycm1 run 42 (code 23a2a30e, the cloud's batch of 2026-12-13):
// the defend reflex fought piglins with the shield for its 20 s and ended "it still lives after 3 hits", the piglins at hand
// (1.6); the model's mc.wait(20000), asked for during the fight, started the same millisecond with the shield down, two piglin
// hits came in it (13.8 to 11.3 to 8.8), and flee_group began only 0.8 s after the defend's end.
//
// Case "defend" (GAP1_CASES, a comma list): the arena; the bot in iron with an iron sword and a shield in the off hand; one
// piglin with a golden sword and 200 health (it lives through the defend's 20 s) 4 off, set on the bot. GAP1_PROGRAM_MS (default
// 14000) into the first defend the program mc.wait(20000) is asked for (the run's queued wait; the settle limit's 20 s counted
// from there). Watched until 8 s after the first defend's end.
// One MEASURE line a rep: the first defend's end and outcome, the program's start (ms after that end; null: not before the
// next reaction), the next reaction's start (ms), the shield at the end and at the next start, the hurts between the end and the
// next start with the shield then, the hand_over lines, the reactions.
// GAP1_REPS (default 4) reps, odd ones the line (every gapKnobs off), even ones the fix. GAP1_ASSERT (default on), the fix's reps:
// the defend's end ("still lives" or "out of reach") handed over, no program before a next reaction within the hold
// (HANDOVER_HOLD_MS), no hurt with the shield down before the next reaction, the shield still up at its start (a defend).
// Run with: npm run test:file -- src/body/gap1.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { gapKnobs, HANDOVER_HOLD_MS } from "./handOver";
import { readyShield } from "./shield";
import { usedHand, usingItem } from "./useSlow";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.GAP1_CASES ?? "defend").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.GAP1_REPS ?? 4);
const CHECK = process.env.GAP1_ASSERT !== "0";
const PROGRAM_MS = Number(process.env.GAP1_PROGRAM_MS ?? 14000);
const TAG = "gap1";

let arena: Arena;
const h = arenaHelpers(() => arena);
const r1 = (v: number): number => Math.round(v * 10) / 10;

function setKnobs(on: boolean): void {
  for (const k of Object.keys(gapKnobs) as Array<keyof typeof gapKnobs>) gapKnobs[k] = on;
}

before(async () => {
  arena = await openArena("GapBot");
});

after(async () => {
  setKnobs(true);
  arena?.body.reflexes.stop();
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  arena.bot.clearControlStates();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  await arena.reset();
});

/** run 42's kit as far as the fight goes: iron, an iron sword, a shield in the off hand. */
async function kit(): Promise<void> {
  for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await h.give("iron_sword");
  await h.give("cooked_beef", 8);
  await h.give("shield", 1);
  await readyShield(arena.bot);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield", "the shield on");
  await eventually(() => arena.bot.inventory.slots[6]?.name === "iron_chestplate", "the armour on");
}

interface Seen {
  t: number;
  what: string;
}

for (let rep = 1; rep <= REPS; rep++) {
  const tree = rep % 2 === 1 ? "line" : "fix";
  test(`defend ${rep} (${tree}): a defend that ends with the piglin at hand hands over at once (tobycm1 run 42)`, { skip: !ONLY.includes("defend"), timeout: 120_000 }, async () => {
    const bot = arena.bot;
    setKnobs(tree === "fix");
    await kit();
    await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
    const t0 = Date.now();
    const at = (): number => Date.now() - t0;
    const shieldUp = (): boolean => usingItem(bot) && usedHand(bot) === "off";
    const starts: Array<Seen & { name: string; shield: boolean }> = [];
    const ends: Array<Seen & { name: string }> = [];
    const programs: Array<{ t: number; off: string }> = [];
    const hurts: Array<Seen & { shield: boolean }> = [];
    const handOvers: Seen[] = [];
    let last = bot.health;
    const onStart = (d: { name: string; why: string }): void => void starts.push({ t: at(), name: d.name, what: String(d.why).slice(0, 120), shield: shieldUp() });
    const piglinOff = (): string => {
      const p = Object.values(bot.entities).find((e) => e.name === "piglin" && e.position);
      return p && bot.entity ? `, the piglin ${r1(p.position.distanceTo(bot.entity.position))} off` : "";
    };
    const onEnd = (d: { name: string; outcome: string }): void => void ends.push({ t: at(), name: d.name, what: `${String(d.outcome).slice(0, 160)}${piglinOff()}` });
    const onProgram = (): void => void programs.push({ t: at(), off: piglinOff() });
    const onHandOver = (what: string): void => void handOvers.push({ t: at(), what: String(what) });
    const onHealth = (): void => {
      if (bot.health < last - 0.01) hurts.push({ t: at(), what: `${r1(last)} to ${r1(bot.health)}`, shield: shieldUp() });
      last = bot.health;
    };
    bot.on("reaction_start" as never, onStart as never);
    bot.on("reaction_end" as never, onEnd as never);
    bot.on("program_start" as never, onProgram as never);
    bot.on("hand_over" as never, onHandOver as never);
    bot.on("health", onHealth);
    let program: Promise<unknown> | null = null;
    try {
      arena.body.reflexes.start();
      const o = arena.origin;
      await summonArmed(arena.cmd, `execute in minecraft:overworld run summon minecraft:piglin ${o.x + 4.5} ${o.y} ${o.z + 0.5} {PersistenceRequired:1b,CanPickUpLoot:0b,IsImmuneToZombification:1b,Health:200f,attributes:[{id:"minecraft:max_health",base:200.0}],equipment:{mainhand:{id:"minecraft:golden_sword",count:1}},Tags:["${TAG}"]}`, "golden_sword");
      await eventually(() => starts.some((s) => s.name === "defend"), "the defend began", 20000);
      const defendAt = starts.find((s) => s.name === "defend")!.t;
      await eventually(() => at() >= defendAt + PROGRAM_MS || ends.length > 0, "the program's time", PROGRAM_MS + 5000);
      program = arena.body.runProgram("await mc.wait(20000); return 1;", { timeoutMs: 30000 }).catch((e: unknown) => String(e));
      await eventually(() => ends.length > 0, "the first reaction's end", 30000);
      const firstEnd = ends[0].t;
      await eventually(() => at() >= firstEnd + 8000, "8 s after it", 12000).catch(() => undefined);
    } finally {
      // The piglin first: a program that waited for the reflexes starts as they stop, and would stand beside it with none.
      await arena.cmd(`kill @e[tag=${TAG}]`).catch(() => undefined);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      const body = arena.body as unknown as { interrupt(reason: string): boolean };
      let over = program === null;
      void program?.finally(() => {
        over = true;
      });
      for (let i = 0; i < 100 && !over; i++) {
        if (arena.body.busy) body.interrupt("the drill's end");
        await sleep(100);
      }
      await program;
      bot.removeListener("reaction_start" as never, onStart as never);
      bot.removeListener("reaction_end" as never, onEnd as never);
      bot.removeListener("program_start" as never, onProgram as never);
      bot.removeListener("hand_over" as never, onHandOver as never);
      bot.removeListener("health", onHealth);
      setKnobs(true);
    }
    const end = ends[0];
    const next = starts.find((s) => s.t >= end.t);
    const progSeen = programs.find((x) => x.t >= end.t - 5) ?? null;
    const prog = progSeen?.t ?? null;
    const gap = hurts.filter((x) => x.t >= end.t && (!next || x.t < next.t));
    const data = {
      firstEnd: `${end.name}: ${end.what}`,
      endAtS: r1(end.t / 1000),
      programMs: prog === null ? null : prog - end.t,
      programBeforeNext: prog !== null && (!next || prog < next.t),
      programWith: progSeen?.off.replace(/^, /, "") ?? null,
      nextMs: next ? next.t - end.t : null,
      next: next ? `${next.name}: ${next.what}` : null,
      shieldAtNext: next?.shield ?? null,
      hurtsInGap: gap.map((x) => `+${x.t - end.t}ms ${x.what} shield ${x.shield ? "up" : "down"}`),
      hurtsDownAfterEnd: hurts.filter((x) => x.t >= end.t && x.t < end.t + 8000 && !x.shield).length,
      handOvers: handOvers.slice(0, 4).map((x) => `+${x.t - end.t}ms ${x.what}`),
      reactions: starts.slice(0, 8).map((s) => `${r1(s.t / 1000)}s ${s.name}${s.shield ? " (shield up)" : ""}`),
      ended: ends.slice(0, 6).map((e) => `${r1(e.t / 1000)}s ${e.name}: ${e.what.slice(0, 80)}`),
      minHealth: r1(Math.min(20, ...hurts.map((x) => Number(x.what.split(" to ")[1])))),
      died: bot.health <= 0
    };
    console.log(`MEASURE ${TAG} ${tree} defend ${rep} ${JSON.stringify(data)}`);
    if (CHECK && tree === "fix") {
      assert.ok(/still lives|out of reach/.test(end.what), `the defend ended by its own rule: ${end.what}`);
      assert.ok(handOvers.some((x) => x.t >= end.t - 5), "handed over");
      // The program waits while a striker is within HANDOVER_NEAR; one the last blow put beyond it is no threat (it goes on).
      if (next && next.t - end.t <= HANDOVER_HOLD_MS) assert.equal(data.programBeforeNext, false, `no program before a next reaction within the hold: ${data.programWith}`);
      assert.equal(gap.filter((x) => !x.shield).length, 0, `no hurt with the shield down before it: ${data.hurtsInGap.join("; ")}`);
      if (next?.name === "defend") assert.equal(next.shield, true, "the shield still up at the next defend's start");
    }
  });
}
