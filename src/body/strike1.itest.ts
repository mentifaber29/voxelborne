// Round strike1 on the server (docs/phases/strike1.md): tobycm1's runs 25 and 56, fights in which the bot struck nothing for
// seconds. Each drill runs with the round's knobs off (the line) and on (the fix). An arm "stop" has the kept dig stop and the
// gate's front on but guarded's entry off, to tell the two changes of run 25 apart. The place is a tunnel one wide and two high in
// a stone mass hung in the sky. Its roof shades the zombies, so none burns. The bot faces east from the tunnel's closed west end.
// Drills (STRIKE1_DRILLS, default all):
//  - "turn" (run 25, 1349.2 s, as it was). The bot holds its stone pickaxe and stands under the tunnel's stone roof, and the
//    model's program mc.pillar(20) runs, after one dig of the wall beside it (a bot of a run has dug before). The pillar's first
//    dig is the block over the head. A zombie stands still at hand (NoAI), and the reflexes are started and ticked a microtask
//    after that dig's call, so the defend's takeover lands while guarded waits and the dig's look still turns up. Knob
//    digStopKnobs.kept.
//  - "entry" (run 25's second way in). The same, but the pickaxe comes from the inventory's main part. When its equip begins, a
//    zombie (AI on) is summoned 2 east, and the equip is held until the reflexes interrupt the program. So the takeover lands in
//    the equip's await, before guarded is entered. Knobs guardedKnobs.cancelAtEntry and digStopKnobs.kept.
//  - "front" (run 56, 1190.6 to 1200.1 s). The bot has a shield and a stone sword. Two zombies (AI on), summoned 1 and 2 east, come
//    at it. The defend's fights are called at the far one, as the defend calls them: the shield fight (shield.ts
//    fightMeleeWithShield, case "shield") and the fight with no shield (combat.ts attack, case "sword"). Knob fightLookKnobs.front.
// The bot is kept unhurt (Resistance V), and the zombies are plain (summoned with NBT, so no gear and no baby). Counted for each
// rep:
//  - the attack packets the bot wrote, by target, and the blows that hurt (damage_event caused by the bot), by mob;
//  - the first blow's time from the fight's start (for "entry", the defend's start);
//  - the longest stretch with no blow while a zombie lived;
//  - the gate's counts (fightLookReport) and the strike lines (strikeLog.ts);
//  - for "turn" and "entry": whether the dig over the head went on in the defend (ticks with the bot's dig going, the roof dug).
// Env: STRIKE1_DRILLS, STRIKE1_ARMS (default "line,fix"; "line,stop,fix" for all three), STRIKE1_REPS (default 2), STRIKE1_MS (a
// fight's time, default 10 s), STRIKE1_LOG (a file for the lines), STRIKE1_STACKS (each dig's caller into the log).
// Run: STRIKE1_REPS=3 npm run test:file -- src/body/strike1.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test, type TestContext } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { Body } from "./body";
import { attack } from "./combat";
import { guardedKnobs } from "./context";
import { digStopKnobs } from "./digStop";
import { fightLookKnobs, fightLookReport, type FightLookReport } from "./fightLook";
import { fightMeleeWithShield, readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

const ALL = ["entry", "turn", "front"];
const DRILLS = (process.env.STRIKE1_DRILLS ?? ALL.join(",")).split(",").map((s) => s.trim()).filter(Boolean);
type Arm = "line" | "stop" | "fix";
const ARMS = (process.env.STRIKE1_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean) as Arm[];
const REPS = Math.max(1, Number(process.env.STRIKE1_REPS ?? 2));
const MS = Number(process.env.STRIKE1_MS ?? 10_000);
const LOG = process.env.STRIKE1_LOG ?? "";
const TAG = "s1";

let arena: Arena;
const h = arenaHelpers(() => arena);
const C = { x: 8900, y: 100, z: 8620 };
const at = (dx: number, dy: number, dz: number): Vec3Like => ({ x: C.x + dx, y: C.y + dy, z: C.z + dz });
const knobsWere = { entry: guardedKnobs.cancelAtEntry, stop: digStopKnobs.kept, front: fightLookKnobs.front };
const log = (line: string): void => {
  if (LOG) fs.appendFileSync(LOG, `${line}\n`);
};

before(async () => {
  arena = await openArena("Strike_1");
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  await h.run(`forceload add ${C.x - 8} ${C.z - 8} ${C.x + 16} ${C.z + 8}`);
  if (LOG) fs.writeFileSync(LOG, "");
});

after(async () => {
  guardedKnobs.cancelAtEntry = knobsWere.entry;
  digStopKnobs.kept = knobsWere.stop;
  fightLookKnobs.front = knobsWere.front;
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await arena?.cmd(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await h.fill(at(-3, 0, -3), at(10, 6, 3), "air").catch(() => undefined);
  await arena?.close();
});

/** line: every knob of the round off; stop: the dig's stop kept and the gate's front, guarded's entry off; fix: all on. */
function setArm(arm: Arm): void {
  guardedKnobs.cancelAtEntry = arm === "fix";
  digStopKnobs.kept = arm !== "line";
  fightLookKnobs.front = arm !== "line";
}

/** The tunnel: x 0..8 at z 0, dy 1..2 air, the rest of the mass stone; the bot at its west end facing east. */
async function tunnel(): Promise<void> {
  await arena.cmd(`kill @e[tag=${TAG}]`);
  await h.fill(at(-3, 0, -3), at(10, 0, 3), "stone");
  await h.fill(at(-3, 1, -3), at(10, 6, 3), "air");
  await arena.cmd(`tp {bot} ${C.x + 0.5} ${C.y + 1} ${C.z + 0.5} -90 0`);
  await eventually(() => arena.bot.entity.position.distanceTo(new Vec3(C.x + 0.5, C.y + 1, C.z + 0.5)) < 0.05 && arena.bot.entity.onGround, "the bot at the tunnel's end", 10000);
  await h.fill(at(-3, 1, -3), at(10, 5, -1), "stone");
  await h.fill(at(-3, 1, 1), at(10, 5, 3), "stone");
  await h.fill(at(-3, 1, 0), at(-1, 5, 0), "stone");
  await h.fill(at(9, 1, 0), at(10, 5, 0), "stone");
  await h.fill(at(0, 3, 0), at(8, 5, 0), "stone");
  await eventually(() => h.nameAt(at(0, 3, 0)) === "stone" && h.nameAt(at(1, 1, 1)) === "stone", "the tunnel built", 5000);
}

async function kit(shield: boolean, pickInHand = false): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory");
  if (pickInHand) {
    // Run 25's hand: the stone pickaxe held since the mine before, so mine's dig asks no equip.
    await arena.cmd("item replace entity {bot} hotbar.0 with minecraft:stone_pickaxe");
    await arena.cmd("item replace entity {bot} hotbar.1 with minecraft:stone_sword");
    await arena.cmd("item replace entity {bot} hotbar.2 with minecraft:cobblestone 64");
  } else {
    await arena.cmd("item replace entity {bot} hotbar.0 with minecraft:stone_sword");
    await arena.cmd("item replace entity {bot} hotbar.1 with minecraft:cobblestone 64");
    // The pickaxe in the inventory's main part: its equip is a window click, an await of a few ticks.
    await arena.cmd("item replace entity {bot} inventory.0 with minecraft:stone_pickaxe");
  }
  if (shield) await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await eventually(() => bot.inventory.items().some((i) => i.name === "stone_pickaxe") && (!shield || bot.inventory.slots[45]?.name === "shield"), "the kit", 5000);
  bot.setQuickBarSlot(0);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await arena.cmd("effect give {bot} minecraft:resistance 120 4 true");
  if (shield) await readyShield(bot);
}

async function zombie(dx: number, tag: string, still = false): Promise<Entity> {
  const bot = arena.bot;
  const known = new Set(Object.keys(bot.entities).map(Number));
  await arena.cmd(`summon minecraft:zombie ${C.x + dx + 0.5} ${C.y + 1} ${C.z + 0.5} {PersistenceRequired:1b,IsBaby:0b,CanPickUpLoot:0b,${still ? "NoAI:1b," : ""}Rotation:[90f,0f],Tags:["${TAG}","${tag}"]}`);
  let found: Entity | undefined;
  await eventually(() => {
    found = Object.values(bot.entities).find((e) => !known.has(e.id) && e.name === "zombie" && !!e.position && Math.abs(e.position.x - (C.x + dx + 0.5)) < 0.6 && Math.abs(e.position.z - (C.z + 0.5)) < 0.6);
    return !!found;
  }, `the zombie ${tag}`, 5000);
  return found!;
}

interface Tally {
  /** Attack packets the bot wrote, by target id, with their times. */
  packets: Array<{ t: number; target: number }>;
  /** Blows that hurt, by mob id. */
  hurt: Record<number, number>;
  /** When each mob died or was gone, by id. */
  gone: Record<number, number>;
  strikes: Array<Record<string, unknown>>;
  stop(): void;
}

function tally(): Tally {
  const bot = arena.bot;
  const t: Tally = { packets: [], hurt: {}, gone: {}, strikes: [], stop: () => undefined };
  const client = bot._client as unknown as { serializer: { write: (packet: { name: string; params: Record<string, unknown> }) => boolean } };
  const write = client.serializer.write;
  client.serializer.write = function (this: unknown, packet) {
    if (packet.name === "use_entity" && packet.params.mouse === 1) t.packets.push({ t: Date.now(), target: Number(packet.params.target) });
    return write.call(client.serializer, packet);
  };
  const onDamage = (p: { entityId: number; sourceCauseId?: number }): void => {
    if ((p.sourceCauseId ?? 0) - 1 === bot.entity.id) t.hurt[p.entityId] = (t.hurt[p.entityId] ?? 0) + 1;
  };
  const onStrike = (d: Record<string, unknown>): void => {
    t.strikes.push(d);
  };
  const onGone = (e: Entity): void => {
    t.gone[e.id] ??= Date.now();
  };
  bot._client.on("damage_event", onDamage);
  bot.on("strike" as never, onStrike as never);
  bot.on("entityDead", onGone);
  bot.on("entityGone", onGone);
  t.stop = () => {
    bot.removeListener("entityDead", onGone);
    bot.removeListener("entityGone", onGone);
    client.serializer.write = write;
    bot._client.removeListener("damage_event", onDamage);
    bot.removeListener("strike" as never, onStrike as never);
  };
  return t;
}

function delta(before: FightLookReport, after: FightLookReport): string {
  return `gate: held off ${after.heldOff - before.heldOff}, unsettled ${after.heldUnsettled - before.heldUnsettled}, waived ${after.waived - before.waived}, front ${after.front - before.front}`;
}

/** The longest stretch from `from` to `to` with no attack packet. */
function longestGap(packets: Array<{ t: number }>, from: number, to: number): number {
  let last = from;
  let gap = 0;
  for (const p of packets) {
    if (p.t < from || p.t > to) continue;
    gap = Math.max(gap, p.t - last);
    last = p.t;
  }
  return Math.max(gap, to - last);
}

interface Rep {
  arm: string;
  firstBlowMs: number | null;
  longestGapMs: number;
  packets: number;
  hurt: string;
  digTicks: number;
  roofDug: boolean;
  reaction: string;
  words: string;
}

const results: Record<string, Rep[]> = {};

function say(t: TestContext, name: string, r: Rep): void {
  const line = `${name} ${r.arm}: first blow ${r.firstBlowMs === null ? "none" : `${(r.firstBlowMs / 1000).toFixed(2)} s`}, longest with none ${(r.longestGapMs / 1000).toFixed(2)} s, ${r.packets} attack packets, blows that hurt ${r.hurt || "none"}${name.startsWith("entry") || name.startsWith("turn") ? `, the dig going ${r.digTicks} ticks in the defend, the roof ${r.roofDug ? "dug" : "kept"}` : ""}; ${r.reaction}; ${r.words}`;
  t.diagnostic(line);
  log(line);
}

for (const kind of ["entry", "turn"] as const) {
  test(`strike1 ${kind} (tobycm1 run 25): the defend takes over ${kind === "entry" ? "in the pickaxe's equip" : "while the dig's look turns"}; the dig over the head stopped, the zombie struck`, { skip: !DRILLS.includes(kind), timeout: 20 * 60 * 1000 }, async (t) => {
    const bot = arena.bot;
    const body = arena.body;
    const cap = new Vec3(C.x, C.y + 3, C.z);
    for (const arm of ARMS) {
      for (let rep = 0; rep < REPS; rep++) {
        setArm(arm);
        await tunnel();
        await kit(false, kind === "turn");
        const gate0 = { ...fightLookReport(bot) };
        const tl = tally();
        let interrupted!: () => void;
        const cut = new Promise<void>((resolve) => (interrupted = resolve));
        let cutAt = 0;
        const ownInterrupt = (reason: string): boolean => {
          const done = Body.prototype.interrupt.call(body, reason);
          if (done) {
            cutAt = Date.now();
            log(`INTERRUPT ${cutAt} ${reason}`);
            interrupted();
          }
          return done;
        };
        (body as unknown as { interrupt: (r: string) => boolean }).interrupt = ownInterrupt;
        const equip = bot.equip;
        let held = false;
        let summoned: Promise<Entity> | null = null;
        if (kind === "entry") {
          bot.equip = async function (item, destination) {
            await equip.call(bot, item, destination);
            const name = typeof item === "number" ? bot.registry.items[item]?.name : item?.name;
            if (name === "stone_pickaxe" && !held) {
              held = true;
              summoned = zombie(2, `${TAG}e`);
              await Promise.race([cut, sleep(4000)]);
            }
          } as typeof bot.equip;
        } else {
          // A bot of a run has dug before (run 25's mc.mine at 1331 s): one dig of the wall beside it, so that mineflayer has put
          // its own stop on the bot (the line's hook is gone from then on), and the wall set back.
          const wall = bot.blockAt(new Vec3(C.x, C.y + 1, C.z + 1));
          if (wall?.name === "stone") await bot.dig(wall, true);
          // The client has the dig's end before the server: the command may come first, so it is sent again until it holds.
          for (let i = 0; i < 10 && h.nameAt(at(0, 1, 1)) !== "stone"; i++) {
            await sleep(300);
            await h.fill(at(0, 1, 1), at(0, 1, 1), "stone");
            await sleep(200);
          }
          assert.equal(h.nameAt(at(0, 1, 1)), "stone", "the wall set back");
          // Still, at hand (a hostile in the sword's reach is known at once), until the dig's call starts the reflexes.
          summoned = zombie(2, `${TAG}e`, true);
          await summoned;
        }
        // The dig over the head: for "turn", the reflexes started and ticked as its call returns (its look then turns for
        // a tick or more); STRIKE1_STACKS: each dig's caller, for the record of who digs in the defend.
        const digNow = bot.dig;
        let digCalls = 0;
        bot.dig = function (this: unknown, ...args: Parameters<typeof bot.dig>) {
          digCalls += 1;
          if (process.env.STRIKE1_STACKS) log(`DIG ${Date.now()} ${args[0]?.name} at ${args[0]?.position}\n${(new Error().stack ?? "").split("\n").slice(2, 14).join("\n")}`);
          const digging = digNow.apply(bot, args);
          if (kind === "turn" && digCalls === 1 && args[0]?.position?.equals(cap)) {
            // After the caller's synchronous rest (mine hands the dig to guarded at once): the abort finds guarded waiting.
            queueMicrotask(() => {
              body.reflexes.start();
              void (body.reflexes as unknown as { tick(): Promise<void> }).tick();
            });
          }
          return digging;
        } as typeof bot.dig;
        const onAborted = (): void => log(`DIG ABORTED ${Date.now()}`);
        bot.on("diggingAborted", onAborted);
        let reactionAt = 0;
        let reaction = "no reaction";
        const onReaction = (d: { name: string; why: string }): void => {
          if (reactionAt) return;
          reactionAt = Date.now();
          reaction = `${d.name}: ${d.why}`;
          log(`REACTION ${reactionAt} ${reaction}`);
        };
        bot.on("reaction_start" as never, onReaction as never);
        let digTicks = 0;
        const onTick = (): void => {
          if (reactionAt && Date.now() - reactionAt > 300 && (bot as unknown as { targetDigBlock?: unknown }).targetDigBlock) digTicks += 1;
        };
        bot.on("physicsTick", onTick);
        let words = "";
        let roofDug = false;
        try {
          if (kind === "entry") body.reflexes.start();
          const run = body.runProgram("const r = await mc.pillar(20);\nreturn r;", { timeoutMs: 30_000 }).then(
            (r) => `program ${r.status}${r.error ? `: ${JSON.stringify(r.error).slice(0, 160)}` : ""}`,
            (e: unknown) => `program threw: ${String(e)}`
          );
          await eventually(() => reactionAt > 0, "a reaction", 8000).catch(() => undefined);
          const start = reactionAt || Date.now();
          while (Date.now() - start < MS) {
            if (h.nameAt(at(0, 3, 0)) !== "stone") roofDug = true;
            await sleep(100);
          }
          const z = summoned ? await (summoned as Promise<Entity>).catch(() => null) : null;
          const zid = z?.id ?? -1;
          const mine = tl.packets.filter((p) => p.target === zid && p.t >= start);
          const first = mine.length > 0 ? mine[0].t - start : null;
          body.reflexes.stop();
          await body.reflexes.settled();
          words = `${await Promise.race([run, sleep(5000).then(() => "program still running")])}; the zombie ${tl.gone[zid] ? `dead at ${((tl.gone[zid] - start) / 1000).toFixed(2)} s` : "alive"}; cut ${cutAt && reactionAt ? `${cutAt - reactionAt} ms from the reaction's start` : "never"}; ${delta(gate0, fightLookReport(bot))}; strike lines ${JSON.stringify(tl.strikes).slice(0, 400)}`;
          const r: Rep = { arm, firstBlowMs: first, longestGapMs: longestGap(mine, start, Math.min(start + MS, tl.gone[zid] ?? Infinity)), packets: mine.length, hurt: Object.entries(tl.hurt).map(([id, n]) => `#${id} ${n}`).join(", "), digTicks, roofDug, reaction, words };
          say(t, `${kind} rep ${rep + 1}`, r);
          (results[kind] ??= []).push(r);
        } finally {
          body.reflexes.stop();
          tl.stop();
          bot.equip = equip;
          bot.dig = digNow;
          delete (body as unknown as { interrupt?: unknown }).interrupt;
          bot.removeListener("diggingAborted", onAborted);
          bot.removeListener("reaction_start" as never, onReaction as never);
          bot.removeListener("physicsTick", onTick);
          if ((bot as unknown as { targetDigBlock?: unknown }).targetDigBlock) bot.stopDigging();
          bot.clearControlStates();
          await arena.cmd(`kill @e[tag=${TAG}]`);
        }
      }
    }
    for (const r of (results[kind] ?? []).filter((x) => x.arm === "fix")) {
      assert.match(r.reaction, /^defend|^fight_close/, "the defend took over");
      assert.equal(r.digTicks, 0, "no dig over the head in the defend");
      assert.ok(r.firstBlowMs !== null && r.firstBlowMs <= 2500, `the zombie struck within 2.5 s: ${r.firstBlowMs}`);
    }
  });
}

for (const fight of ["shield", "sword"] as const) {
  test(`strike1 front ${fight} (tobycm1 run 56): two zombies in a one-wide tunnel, the fight at the far one; the blows go to the near one`, { skip: !DRILLS.includes("front"), timeout: 20 * 60 * 1000 }, async (t) => {
    const bot = arena.bot;
    for (const arm of ARMS) {
      for (let rep = 0; rep < REPS; rep++) {
        setArm(arm);
        await tunnel();
        await kit(fight === "shield");
        const gate0 = { ...fightLookReport(bot) };
        const near = await zombie(1, `${TAG}n`);
        const far = await zombie(2, `${TAG}f`);
        // They come at the bot: the near one up to it, the far one behind it.
        await sleep(800);
        const tl = tally();
        const stop = new AbortController();
        const timer = setTimeout(() => stop.abort("the rep's time"), MS + 500);
        const ctx = arena.body.context(stop.signal);
        const start = Date.now();
        let words = "";
        try {
          const result = fight === "shield" ? await fightMeleeWithShield(ctx, far.id, "stone_sword", MS) : await attack(ctx, far.id, { timeoutMs: MS, heal: false });
          words = JSON.stringify(result).slice(0, 200);
        } catch (e) {
          words = `threw: ${String(e).slice(0, 200)}`;
        } finally {
          clearTimeout(timer);
          tl.stop();
        }
        const end = Date.now();
        const mine = tl.packets.filter((p) => p.t >= start);
        const r: Rep = {
          arm,
          firstBlowMs: mine.length > 0 ? mine[0].t - start : null,
          longestGapMs: longestGap(mine, start, end),
          packets: mine.length,
          hurt: `near #${near.id} ${tl.hurt[near.id] ?? 0}, far #${far.id} ${tl.hurt[far.id] ?? 0}`,
          digTicks: 0,
          roofDug: false,
          reaction: `the fight ${((end - start) / 1000).toFixed(1)} s, packets at the near one ${mine.filter((p) => p.target === near.id).length}, at the far one ${mine.filter((p) => p.target === far.id).length}`,
          words: `${words}; ${delta(gate0, fightLookReport(bot))}; strike lines ${JSON.stringify(tl.strikes).slice(0, 400)}`
        };
        say(t, `front ${fight} rep ${rep + 1}`, r);
        (results[`front-${fight}`] ??= []).push(r);
        bot.deactivateItem();
        bot.clearControlStates();
        await arena.cmd(`kill @e[tag=${TAG}]`);
      }
    }
    for (const r of (results[`front-${fight}`] ?? []).filter((x) => x.arm === "fix")) {
      assert.ok(r.firstBlowMs !== null && r.firstBlowMs <= 2500, `a blow within 2.5 s: ${r.firstBlowMs}`);
      assert.ok(r.longestGapMs <= 3500, `no stretch of 3.5 s without a blow: ${r.longestGapMs}`);
    }
  });
}
