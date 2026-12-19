// Round 9p on the server: the death of z9l-s6 (2026-11-24, the line 151b40d, server 6, 23.2 min, "EvalBot was shot by
// Skeleton"). Bare (no armour), a stone sword, mc.stripMine({ want: { iron: 24 } }) at y 16: its tunnel's last cell
// (7102, 16, -2581) beside a cave, the shaft's cell there left open by a reflex's interrupt; 2 zombies and a skeleton
// came out of the cave, the group flight ran 18 west along the tunnel and sealed the passage behind it at the tunnel's
// end (one cobblestone, 3 of them shut off behind it). 25 s later the model called mc.stripMine({ want: { iron: 22 } }):
// "on in the tunnel of before at (7102, 16, -2581), east", the walk back 17 blocks to the seal, the digs on beside it into
// the same cave, the zombie at 2.7, two arrows, the second flight down through the cave toward another skeleton: dead.
//
// The place (B's frame; stone x -40..40, y 10..24, z 0..24 in a barrier shell, natural spawning off while the file runs):
// a corridor one wide and two high x -40..13 at z 8 (the run's tunnel of before and its stair behind the bot, the
// flight's room: in a closed place of fewer than 300 cells the flight walls in, "no way out", and a seal that leaves the
// bot fewer within 32 is none: the first tries), the bot at (13, 16, 8) east, an iron ore in the tunnel's north wall at
// (22, 16, 7). The flight's leg ends about 16 from the group (pickRefuge), within 24 of the tunnel's end (the call again
// goes on in the tunnel within 24), as the run's 18 west. The run's kit at 22.4 in short: a stone sword, 2
// stone pickaxes, 192 cobblestone, 18 raw iron, sweet berries and cooked beef; no armour; health and food full; easy;
// vanilla perception.
//  1. mc.stripMine({ want: { iron: 19 }, y: 16, direction: "east" }) with the reflexes off: the tunnel east to the ore
//     (seen in its wall as the feet cell (22, 16, 8) opens), stopped "found" there with the shafts at that cell not yet
//     dug (as the run's).
//  2. A cave (cave air x 21..32, y 16..19, z 10..20) and its mouth beside the tunnel's end (x 22..23, y 16..17, z 9: the
//     run's open cells south of the tunnel's last cell and the next one east); 2 zombies and a skeleton with a bow in
//     the cave by the mouth, set on the bot; the reflexes on: the defend, the group flight west along the tunnel, its seal.
//  3. Once the reflexes are quiet: the run's program, mc.stripMine({ want: { iron: 22 } }) (60 s here), the reflexes on;
//     then 20 s more. Measured: the call's first line, how near the bot came to the tunnel's end, the hurts and the
//     reactions after the call, a death.
// "later" (no lock, the owner's word): the same to the flight's end, then the group killed and 62 s waited with the
// reflexes on (the seal past its minute, or dug back by the tidy-up once safe); the call again goes on in the tunnel of
// before, as on the line.
// STRIP9P_CASES the cases (default "resume,later"); STRIP9P_REPS the reps of "resume" (default 2), "later" once;
// STRIP9P_EXPECT "line" (the resume into the group: the reproduction) or "fix" (default: a new tunnel from where the bot
// stands, away from them, never back at the seal); STRIP9P_LOG a file for the MEASURE lines. The file imports nothing of
// round 9p, so the same file runs on the line.
// Run with: npx tsx tools/coordinator/lockrun.ts 6 "9p resume" --limit 30 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/stripResume9p.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { ironReserveKnobs } from "./ironReserve";
import { inventoryCount } from "./items";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { forgetStripMine, stripMemoryOf, type StripMineResult } from "./stripMine";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

const CASES = (process.env.STRIP9P_CASES ?? "resume,later").split(",").map((s) => s.trim());
const REPS = Number(process.env.STRIP9P_REPS ?? 2);
const EXPECT = (process.env.STRIP9P_EXPECT ?? "fix").trim();
const LOG = process.env.STRIP9P_LOG ?? "";

let arena: Arena;
const B = { x: 15400, y: 0, z: 15000 };
/** The tunnel's last cell after step 1 (B's frame) and the cave's mouth beside it. */
const END = { x: 22, y: 16, z: 8 };
/** The group in the cave (B's frame, feet at y 16): two zombies and a skeleton with a bow. */
const GROUP: ReadonlyArray<[string, number, number]> = [["zombie", 22, 12], ["zombie", 21, 12], ["skeleton", 23, 11]];
const r1 = (v: number): number => Math.round(v * 10) / 10;
const run = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

/**
 * old4 (docs/phases/old4.md): the run's wants as the model asked them (iron 19 for the tunnel to the ore, 22 for the call
 * again), as on the run's line. Since 14s2 (2026-11-30, the owner's word: the iron reserve taken along at the first mining) a
 * call with iron asked goes on till ironWantFloor (ironBudget.ts) is carried: 46 for this kit (no armour, no iron sword), so
 * the tunnel never stopped "found" at the one ore and step 1 ended "time" 49 cells on (red on every line since). 9p's case is
 * the call again after the flight, not the reserve: 14s2's knob off while the file runs.
 */
const ironMine = ironReserveKnobs.mine;

before(async () => {
  ironReserveKnobs.mine = false;
  arena = await openArena("StripResumeBot");
  setPerception(arena.bot, VANILLA);
  await arena.cmd("gamerule spawn_mobs false");
  await run(`forceload add ${B.x - 44} ${B.z - 4} ${B.x + 44} ${B.z + 28}`);
});

after(async () => {
  ironReserveKnobs.mine = ironMine;
  arena?.body.reflexes.stop();
  await arena?.body.reflexes.settled().catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await run(`kill @e[type=!minecraft:player,x=${B.x - 42},y=${B.y + 8},z=${B.z - 2},dx=84,dy=20,dz=28]`).catch(() => undefined);
  await run(`forceload remove ${B.x - 44} ${B.z - 4} ${B.x + 44} ${B.z + 28}`).catch(() => undefined);
  if (arena) {
    setPerception(arena.bot, OPEN);
    await arena.cmd(`execute in minecraft:overworld run tp {bot} ${arena.origin.x + 0.5} ${arena.origin.y} ${arena.origin.z + 0.5}`).catch(() => undefined);
    await sleep(1500);
    await arena.close();
  }
});

/** A fill in B's frame, sliced along x to the command's limit, tried again while the chunks load. */
async function fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string): Promise<void> {
  const per = Math.max(1, Math.floor(32768 / ((Math.abs(y1 - y0) + 1) * (Math.abs(z1 - z0) + 1))));
  for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x += per) {
    for (let attempt = 0; ; attempt++) {
      const out = await run(`fill ${B.x + x} ${B.y + y0} ${B.z + z0} ${B.x + Math.min(Math.max(x0, x1), x + per - 1)} ${B.y + y1} ${B.z + z1} ${block}`);
      if (/^Successfully filled|^No blocks were filled/.test(out)) break;
      if (attempt > 60) throw new Error(`fill answered "${out}"`);
      await sleep(250);
    }
  }
}
const nameAt = (x: number, y: number, z: number): string | undefined => arena.bot.blockAt(new Vec3(B.x + x, B.y + y, B.z + z))?.name;

/** The site: stone in a barrier shell, every entity in it gone, the corridor, the ore. */
async function site(): Promise<void> {
  await run(`kill @e[type=!minecraft:player,x=${B.x - 42},y=${B.y + 8},z=${B.z - 2},dx=84,dy=20,dz=28]`);
  await fill(-41, 9, -1, 41, 25, 25, "minecraft:barrier");
  await fill(-40, 10, 0, 40, 24, 24, "minecraft:stone");
  await fill(-40, 16, 8, 13, 17, 8, "minecraft:air");
  await fill(22, 16, 7, 22, 16, 7, "minecraft:iron_ore");
}

/** The bot into the corridor's end facing east, the run's kit, healed and fed; the tunnel forgotten. */
async function placeBot(): Promise<void> {
  const bot = arena.bot;
  await run(`tp {bot} ${B.x + 13.5} ${B.y + 16} ${B.z + 8.5} -90 0`);
  await eventually(() => Math.abs(bot.entity.position.x - (B.x + 13.5)) < 0.3 && Math.abs(bot.entity.position.y - (B.y + 16)) < 0.2 && bot.entity.onGround, "in the corridor", 20000);
  await eventually(() => nameAt(13, 16, 8) === "air" && nameAt(14, 16, 8) === "stone" && nameAt(22, 16, 7) === "iron_ore", "the site at the client", 20000);
  await arena.cmd("clear {bot}");
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  const kit: Array<[string, number]> = [["stone_sword", 1], ["stone_pickaxe", 2], ["cobblestone", 192], ["raw_iron", 18], ["sweet_berries", 32], ["cooked_beef", 8], ["crafting_table", 1]];
  for (const [item, n] of kit) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => kit.every(([item, n]) => inventoryCount(bot, item) >= n), "the kit", 10000);
  forgetStripMine(bot);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  await sleep(1000);
}

interface Outcome {
  setup: string;
  flight: string;
  sealed: boolean;
  /** Cobblestone in the tunnel's region after the flight (the seal), B's frame. */
  sealCells: string[];
  /** The group at the call: name, B's frame, its distance to the tunnel's end. */
  groupAtCall: string[];
  /** The bot's distance to the tunnel's end at the call. */
  fromEnd: number;
  /** The seal's cells after the call: what is there now. */
  sealAfter: string[];
  /** Reactions to a mob from the call on (defend, flee_group, ...). */
  contact: number;
  callStatus: string;
  firstLine: string;
  lines: string[];
  /** The bot's nearest to the tunnel's end (its feet cell's centre) from the call on. */
  nearestToEnd: number;
  /** Hurts from the call on: seconds after it, by what, health. */
  hurts: string[];
  reactions: string[];
  lowest: number;
  died: boolean;
  track: string[];
}

const hostiles = (): Array<{ name: string; p: Vec3 }> =>
  Object.values(arena.bot.entities)
    .filter((e) => e !== arena.bot.entity && e.position && ["zombie", "skeleton"].includes(e.name ?? "") && (e as { health?: number }).health !== 0)
    .map((e) => ({ name: e.name as string, p: e.position }));

async function oneRep(rep: number, later = false): Promise<Outcome> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  await site();
  await placeBot();
  const o: Outcome = { setup: "", flight: "", sealed: false, sealCells: [], groupAtCall: [], fromEnd: 0, sealAfter: [], contact: 0, callStatus: "", firstLine: "", lines: [], nearestToEnd: Infinity, hurts: [], reactions: [], lowest: 20, died: false, track: [] };

  // ---- 1. the tunnel, the reflexes off ----
  const first = await arena.body.runProgram(`return await mc.stripMine({ want: { iron: 19 }, y: 16, maxSeconds: 150, direction: "east" });`, { timeoutMs: 200_000 });
  const v = first.status === "ok" ? (first.value as StripMineResult) : undefined;
  const trail = stripMemoryOf(bot)?.trail;
  const last = trail ? trail[trail.length - 1] : undefined;
  o.setup = `${first.status} ${v?.stoppedBecause ?? first.error?.message?.slice(0, 160) ?? ""}; last cell ${last ? `(${last.x - B.x}, ${last.y - B.y}, ${last.z - B.z})` : "none"}; ${v?.seconds ?? "?"} s, tunnel ${JSON.stringify(v?.tunnel)}`;
  if (!last || last.x - B.x !== END.x || last.y - B.y !== END.y || last.z - B.z !== END.z) return o;

  // ---- 2. the cave beside the tunnel's end, the group, the reflexes on: the flight ----
  await fill(21, 16, 10, 32, 19, 20, "minecraft:cave_air");
  await fill(22, 16, 9, 23, 17, 9, "minecraft:cave_air");
  await eventually(() => nameAt(22, 16, 9) === "cave_air" && nameAt(28, 17, 15) === "cave_air", "the cave at the client", 20000);
  // The run's group at its flight (22.08: "2 zombie (nearest 2.5), 1 skeleton (nearest 3)", the zombies held there by
  // the cave's ledge, the seal on the flight's first leg): in the cave by the mouth, in sight through it and within 5
  // of the bot (GROUP_NEAR), the zombies slowed for the flight's first 5 s. Without the slowness the first tries' zombies
  // ran at the flight's heels (within 1.2 to 1.5 all the way: no seal; a defend first had drawn the bot into the cave).
  for (const [type, x, z, extra] of GROUP.map(([t, x, z]) => [t, x, z, t === "zombie" ? ",IsBaby:0b" : ',equipment:{mainhand:{id:"minecraft:bow",count:1}}']) as Array<[string, number, number, string]>) {
    const out = await summonArmed(run, `summon minecraft:${type} ${B.x + x + 0.5} ${B.y + 16} ${B.z + z + 0.5} {PersistenceRequired:1b,CanPickUpLoot:0b${extra}}`);
    assert.match(out, /Summoned/, out);
  }
  await eventually(() => hostiles().length >= 3, "the group at the client", 10000);
  for (const [type, x, z] of GROUP) {
    const one = `@e[type=minecraft:${type},limit=1,sort=nearest,x=${B.x + x + 0.5},y=${B.y + 16},z=${B.z + z + 0.5},distance=..2]`;
    if (type === "zombie") await run(`effect give ${one} minecraft:slowness 5 2 true`);
    await run(`damage ${one} 1 minecraft:player_attack by {bot}`);
  }
  const t0 = Date.now();
  const secs = (): number => r1((Date.now() - t0) / 1000);
  let died = false;
  const onDeath = (): void => {
    died = true;
  };
  bot.once("death", onDeath);
  let callAt = 0;
  const hurts: string[] = [];
  const onDamage = (packet: { entityId: number; sourceCauseId: number; sourceDirectId: number }): void => {
    if (packet.entityId !== bot.entity.id || !callAt) return;
    const cause = bot.entities[packet.sourceCauseId - 1];
    const direct = bot.entities[packet.sourceDirectId - 1];
    hurts.push(`${r1((Date.now() - callAt) / 1000)}s ${cause?.name ?? "?"}${direct && direct !== cause ? ` (${direct.name})` : ""} h${r1(bot.health)}`);
  };
  bot._client.on("damage_event", onDamage);
  const reactions: string[] = [];
  const onStart = (data: { name: string; why: string }): void => {
    reactions.push(`${secs()} ${data.name}: ${data.why.slice(0, 140)}`);
  };
  bot.on("reaction_start" as never, onStart as never);
  const stripLines: string[] = [];
  const onLine = (l: unknown): void => {
    stripLines.push(`${callAt ? r1((Date.now() - callAt) / 1000) : "-"} ${String(l).slice(0, 300)}`);
  };
  bot.on("strip_mine" as never, onLine as never);
  // old4: a walk refused at an open cave (bareCave.ts says so on "cave_explore"), with the reactions.
  const onCave = (l: unknown): void => {
    reactions.push(`${secs()} cave_explore: ${String(l).slice(0, 300)}`);
  };
  bot.on("cave_explore" as never, onCave as never);
  const endCentre = new Vec3(B.x + END.x + 0.5, B.y + END.y, B.z + END.z + 0.5);
  let sampling = true;
  const sampler = (async () => {
    let lastTrack = 0;
    while (sampling) {
      const p = bot.entity.position;
      if (callAt) {
        o.nearestToEnd = Math.min(o.nearestToEnd, p.distanceTo(endCentre));
        o.lowest = Math.min(o.lowest, bot.health);
      }
      if (Date.now() - lastTrack >= 1000 && o.track.length < 240) {
        lastTrack = Date.now();
        o.track.push(`${secs()}s (${r1(p.x - B.x)},${r1(p.y - B.y)},${r1(p.z - B.z)}) h${r1(bot.health)} ${arena.body.reflexes.reacting ?? "-"}${callAt ? " CALL" : ""}`);
      }
      await sleep(100);
    }
  })();
  const cursor = arena.body.events.cursor();
  try {
    arena.body.reflexes.start();
    // The flight and its end: quiet for 2 s after a flee_group, at most 90 s.
    let fled = false;
    let quietSince = 0;
    while (Date.now() - t0 < 90_000 && !died) {
      const now = arena.body.reflexes.reacting;
      if (now === "flee_group") fled = true;
      if (fled && !now) {
        quietSince ||= Date.now();
        if (Date.now() - quietSince >= 2000) break;
      } else quietSince = 0;
      await sleep(100);
    }
    const reflexLines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
    o.flight = reflexLines.filter((l) => /^flee/.test(l)).map((l) => l.slice(0, 700)).join(" | ") || `none (${reflexLines.map((l) => l.slice(0, 120)).join(" | ")})`;
    o.sealed = reflexLines.some((l) => /sealed the passage/.test(l));
    for (let x = -40; x <= 34; x++) for (let y = 15; y <= 19; y++) for (let z = 3; z <= 14; z++) if (nameAt(x, y, z) === "cobblestone") o.sealCells.push(`(${x},${y},${z})`);
    if (later && !died) {
      // "later": the group gone (killed), a minute and more with the reflexes on (the seal ages past its minute; the
      // tidy-up may dig it back once it is safe).
      await run(`kill @e[type=!minecraft:player,x=${B.x - 42},y=${B.y + 8},z=${B.z - 2},dx=84,dy=20,dz=28]`);
      const until = Date.now() + 62_000;
      while (Date.now() < until && !died) await sleep(100);
    }
    o.groupAtCall = hostiles().map((e) => `${e.name}@(${r1(e.p.x - B.x)},${r1(e.p.y - B.y)},${r1(e.p.z - B.z)}) ${r1(e.p.distanceTo(endCentre))} from the end`);
    o.fromEnd = r1(bot.entity.position.distanceTo(endCentre));
    if (died) return o;

    // ---- 3. the run's program again, the reflexes on ----
    callAt = Date.now();
    o.reactions = reactions.splice(0);
    o.reactions.push(`-- call at ${secs()} s`);
    const out = await arena.body.runProgram("const r=await mc.stripMine({want:{iron:22},maxSeconds:60});log(r);return {inv:mc.inventory(),pos:mc.observe().position};", { timeoutMs: 90_000 });
    o.callStatus = `${out.status}${out.error ? ` ${out.error.code}: ${out.error.message.slice(0, 200)}` : ""}${out.logs?.length ? `; log ${String(out.logs[0]).slice(0, 400)}` : ""}`;
    const until = Date.now() + 20_000;
    while (Date.now() < until && !died) await sleep(100);
  } finally {
    sampling = false;
    await sampler;
    bot.removeListener("death", onDeath);
    bot._client.removeListener("damage_event", onDamage);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("strip_mine" as never, onLine as never);
    bot.removeListener("cave_explore" as never, onCave as never);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  o.died = died;
  if (died) o.lowest = 0;
  o.hurts = hurts;
  o.contact = reactions.length;
  o.reactions.push(...reactions);
  o.sealAfter = o.sealCells.map((c) => {
    const [x, y, z] = c.slice(1, -1).split(",").map(Number);
    return `${c} ${nameAt(x, y, z) ?? "unloaded"}`;
  });
  o.lines = stripLines.filter((l) => !l.startsWith("-"));
  o.firstLine = (o.lines[0] ?? "").replace(/^[\d.]+ /, "");
  o.nearestToEnd = r1(o.nearestToEnd);
  o.lowest = r1(o.lowest);
  const line = `MEASURE strip9p ${JSON.stringify({ case: later ? "later" : "resume", rep, expect: EXPECT, ...o, track: undefined })}`;
  console.log(line);
  if (LOG) fs.appendFileSync(LOG, `${line}\n${o.track.join("\n")}\n`);
  return o;
}

function report(t: { diagnostic(s: string): void }, o: Outcome): void {
  t.diagnostic(`setup: ${o.setup}`);
  t.diagnostic(`flight: ${o.flight}`);
  t.diagnostic(`sealed ${o.sealed}, cobblestone ${o.sealCells.join(" ") || "none"}; the group at the call: ${o.groupAtCall.join("; ") || "none"}; the bot ${o.fromEnd} from the end`);
  t.diagnostic(`the seal after: ${o.sealAfter.join(" ") || "none"}; ${o.contact} reactions from the call on`);
  t.diagnostic(`call: ${o.callStatus}`);
  t.diagnostic(`lines: ${o.lines.join(" | ")}`);
  t.diagnostic(`nearest to the end ${o.nearestToEnd}; ${o.died ? "DEAD" : `alive, lowest ${o.lowest}`} from the call on; hurts ${o.hurts.join("; ") || "none"}`);
  t.diagnostic(`reactions: ${o.reactions.join(" | ")}`);
  t.diagnostic(`track: ${o.track.join("; ")}`);
}

describe("9p: z9l-s6, mc.stripMine called again after the group flight sealed its tunnel's end", { timeout: 3_600_000 }, () => {
  test("later: the same flight and seal, then the group gone and a minute and more: the call again goes on in the tunnel of before (no lock)", { skip: !CASES.includes("later") }, async (t) => {
    const o = await oneRep(1, true);
    report(t, o);
    assert.match(o.setup, /found: all of it is carried; last cell \(22, 16, 8\)/, "the tunnel to the ore");
    assert.ok(o.sealed, `the flight sealed the passage: ${o.flight}`);
    assert.deepEqual(o.groupAtCall, [], "the group gone");
    // old4 (docs/phases/old4.md): the call goes on in the tunnel of before (no lock), from its end or from where the bot
    // stands. In 9p's "later" the gather reflex had dug the seal back for the drops by it, and the bot was 1 from the end at
    // the call. Since 9q (z9n-s1, the next round: the gather reflex's walks judged by the cave guard as the model's are) the
    // bare bot is not let into the passage beyond the seal, the cave's own cell: caves only in full gear, refused hard, also
    // by goTo or mine (the owner's word of 2026-11-23 and 2026-11-24, bareCave.ts; for flights too since 2026-12-02). So
    // the arrows there stay, the bot stays 16 off, and the call's walk back to the end is refused at that cell ("back into
    // the strip mine's tunnel: refused, its way goes into an open cave at (15421, 16, 15008)"): on from where it stands.
    assert.match(o.firstLine, /^on in the tunnel of before at \(/, o.lines.join(" | "));
    const refusedBack = o.reactions.some((r) => /cave_explore: .*back into the strip mine's tunnel: refused/.test(r));
    assert.ok(o.nearestToEnd <= 2 || refusedBack, `back at the tunnel's end (nearest ${o.nearestToEnd}), or the walk there refused at the cave: ${o.reactions.join(" | ")}`);
  });
  for (let rep = 1; rep <= REPS; rep++) {
    test(`resume (rep ${rep}): the tunnel's end beside a cave, the group out of it, the flight's seal, the call again${EXPECT === "line" ? ": on in the tunnel of before, back at the seal (the line)" : ": a new tunnel from where the bot stands, away from them"}`, { skip: !CASES.includes("resume") }, async (t) => {
      const o = await oneRep(rep);
      report(t, o);
      assert.match(o.setup, /found: all of it is carried; last cell \(22, 16, 8\)/, "the tunnel to the ore");
      assert.ok(o.sealed, `the flight sealed the passage: ${o.flight}`);
      if (EXPECT === "line") {
        // The walk back to the tunnel's end (the line says "on in the tunnel of before" once there; a reflex may cut the
        // walk first), through or by the seal. Whether the group is still at the seal then is the mobs' wandering (the
        // line's A/B: met again in 3 of 4), measured, not asserted.
        assert.ok(o.nearestToEnd <= 2, `back at the tunnel's end by the seal: nearest ${o.nearestToEnd}`);
        return;
      }
      assert.match(o.firstLine, /^not on in the tunnel of before at \(15422, 16, 15008\)/, o.lines.join(" | "));
      assert.match(o.firstLine, /a new tunnel from/, o.firstLine);
      assert.ok(o.nearestToEnd >= 5, `never back at the tunnel's end: nearest ${o.nearestToEnd}`);
      assert.ok(!o.died, "alive");
      assert.deepEqual(o.hurts, [], "not hurt from the call on");
    });
  }
});
