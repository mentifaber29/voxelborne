// Round mode5 (docs/phases/mode5.md): 16f's quiet way at the places where it stood still. mode4's second wave: in the run
// of ac5-warden-called at the second city of the tests' seed, in the cell (-13312, -50, -331), a warden 11.8 blocks off
// that did not attack yet (it came from its shrieker 28 blocks west), the reaction quiet_away moved the bot 2 blocks in
// 23 s ("wedged_replan ... to the middle" eight times), was stopped for the next program, the warden walked up, sniffed
// and attacked, and the bot was dead 49 s later; in the run of ac1-warden at the first city the same in the cell
// (-13667, -50, -2538), 0 blocks in 11.9 s.
// The probes put the bot at such a place of the world (the tests' seed: a city's blocks are the same in every world of
// it, its sculk sensors and shriekers are not), summon a warden that does not attack 12 blocks from it on the nearest
// floor, and let the quiet way (deepDarkWalk.ts quietAway) go:
//  - "plain": quietAway called by the test, for 30 s.
//  - "cut": as the runs had it. The reflexes on, a program's mc.sneakTo to the place the model named under way for 3 s,
//    then the warden: the reaction quiet_away cuts the sneaking walk and has the body, for 35 s.
//  - "plainLine", "cutLine": the same with deepDarkWalk.ts's quietWalkKnobs.stepDown off (16f's reckoning of a step down).
//  - "cornerLine": "plain" with quietWalkKnobs.corners off (the plugin's diagonals past a corner). The round's own run at
//    the fourth city stood in the cell (-16542, -50, -3531), the warden 25 blocks north of it:
//    QUIET_AT=-16542,-50,-3531 QUIET_WARDEN=4,25 QUIET_STILL=1 MODE5QUIET=cornerLine,plain
//    (QUIET_STILL: the warden summoned with no AI, so that it stays where the run's stood: 25 blocks off it wanders
//    out of the 27 by itself in some tries, and the way is over before its first step.)
// One MEASURE line each: how far the bot got, the walk's wedges, the warden's distance, pose and anger every 2 s, the
// quiet way's own words. Read the lines, not the green.
// Env: MODE5QUIET (a comma list; default plain,cut), QUIET_AT (x,y,z of the bot's cell; default the second city's),
// QUIET_WARDEN (dx,dz of the warden from it; default -12,-2), QUIET_TO (x,y,z the program sneaks to; default the model's
// at the second city), QUIET_KIT (shield: a shield in the off hand and an iron sword, as the scenarios' kits have).
// Run: MODE5QUIET=plain,cut npm run test:file -- src/body/quietWayMode5.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { POSE, boxAway, readWarden } from "./deepDark";
import { quietAway, quietWalkKnobs } from "./deepDarkWalk";
import { standUp } from "./sneakWalk";
import { openArena, type Arena } from "./testing/arena";
import { sleep } from "./testing/helpers";

const ASKED = (process.env.MODE5QUIET ?? "plain,cut").split(",").map((p) => p.trim());
const skip = (probe: string): { skip: boolean } => ({ skip: !ASKED.includes(probe) });
const AT = (process.env.QUIET_AT ?? "-13312,-50,-331").split(",").map(Number);
const WARDEN = (process.env.QUIET_WARDEN ?? "-12,-2").split(",").map(Number);
const TO = (process.env.QUIET_TO ?? "-13285,-49,-333").split(",").map(Number);
const KIT = (process.env.QUIET_KIT ?? "").trim();
const STILL = (process.env.QUIET_STILL ?? "").trim() === "1";
let arena: Arena;

before(async () => {
  arena = await openArena("Mode5QuietBot");
});
after(async () => {
  await arena?.cmd("execute in minecraft:overworld run kill @e[type=minecraft:warden]").catch(() => undefined);
  await arena?.cmd("effect clear {bot}").catch(() => undefined);
  await arena?.close();
});

const world = (command: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${command}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const poseName = (pose: number | undefined): string => (pose === POSE.EMERGING ? "emerging" : pose === POSE.SNIFFING ? "sniffing" : pose === POSE.ROARING ? "roaring" : pose === POSE.DIGGING ? "digging" : String(pose ?? "?"));
const wardenOf = (): Entity | undefined => Object.values(arena.bot.entities).find((e) => e.name === "warden" && e.isValid);

/** A cell a warden can stand in (a full block under it, three of air) nearest `near`, within 4 across and 5 up or down. */
function standFor(near: Vec3): Vec3 | null {
  const { bot } = arena;
  const free = (p: Vec3): boolean => bot.blockAt(p)?.boundingBox === "empty" && !/water|lava/.test(bot.blockAt(p)?.name ?? "");
  let best: Vec3 | null = null;
  for (let dx = -4; dx <= 4; dx++) {
    for (let dz = -4; dz <= 4; dz++) {
      for (let dy = -5; dy <= 5; dy++) {
        const p = near.offset(dx, dy, dz);
        if (bot.blockAt(p.offset(0, -1, 0))?.boundingBox !== "block" || /sculk_(sensor|shrieker)/.test(bot.blockAt(p.offset(0, -1, 0))?.name ?? "")) continue;
        if (!free(p) || !free(p.offset(0, 1, 0)) || !free(p.offset(0, 2, 0))) continue;
        if (!best || p.distanceTo(near) < best.distanceTo(near)) best = p;
      }
    }
  }
  return best;
}

async function probe(cut: boolean, fix = true, corners = true): Promise<void> {
  const { bot } = arena;
  await world("kill @e[type=minecraft:warden]");
  await arena.reset();
  await arena.cmd("gamemode survival {bot}");
  await arena.cmd("effect give {bot} minecraft:resistance 600 3 true");
  await arena.cmd("effect give {bot} minecraft:saturation 600 0 true");
  if (KIT === "shield") {
    await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
    await arena.cmd("give {bot} minecraft:iron_sword 1");
  }
  const place = new Vec3(AT[0], AT[1], AT[2]);
  await world(`tp {bot} ${place.x + 0.5} ${place.y} ${place.z + 0.5}`);
  // The city's chunks: until the block under the place is read and the bot stands.
  const until = Date.now() + 40_000;
  while (Date.now() < until) {
    const under = bot.blockAt(bot.entity.position.floored().offset(0, -1, 0));
    if (under && bot.entity.onGround && bot.entity.position.distanceTo(place.offset(0.5, 0, 0.5)) < 6) break;
    await sleep(250);
  }
  await sleep(2000);
  const stood = bot.entity.position.clone();
  const name = (p: Vec3): string => bot.blockAt(p)?.name ?? "?";
  const feet = stood.floored();
  const ground = `${name(feet.offset(0, -1, 0))}/${name(feet)}/${name(feet.offset(0, 1, 0))}`;
  const stand = standFor(new Vec3(place.x + WARDEN[0], place.y, place.z + WARDEN[1]));
  assert.ok(stand, "a floor for the warden 12 blocks from the place");
  quietWalkKnobs.stepDown = fix;
  quietWalkKnobs.corners = corners;
  // As the run had it: a sneaking walk of a program's under way when the warden is known.
  const reactions: string[] = [];
  const began = Date.now();
  const onStart = (d: { name: string; why: string }): void => void reactions.push(`${Math.round((Date.now() - began) / 100) / 10} START ${d.name}: ${d.why.slice(0, 90)}`);
  const onEnd = (d: { name: string; outcome: string }): void => void reactions.push(`${Math.round((Date.now() - began) / 100) / 10} END ${d.name}: ${String(d.outcome).slice(0, 230)}`);
  let program: Promise<unknown> | null = null;
  if (cut) {
    bot.on("reaction_start" as never, onStart as never);
    bot.on("reaction_end" as never, onEnd as never);
    arena.body.reflexes.start();
    program = arena.body
      .runProgram(`try { await mc.sneakTo({ x: ${TO[0]}, y: ${TO[1]}, z: ${TO[2]} }, { range: 2, timeoutMs: 60000 }); return "there"; } catch (e) { return "error: " + e.message; }`, { timeoutMs: 70_000 })
      .then((r) => `${r.status}${r.status === "ok" ? `: ${String(r.value)}` : ""}`.slice(0, 160));
    await sleep(3000);
  }
  const cutAt = bot.entity.position.clone();
  const summon = await world(`summon minecraft:warden ${stand.x + 0.5} ${stand.y} ${stand.z + 0.5} {PersistenceRequired:1b${STILL ? ",NoAI:1b" : ""},Brain:{memories:{"minecraft:dig_cooldown":{value:{},ttl:12000L}}}}`);
  let entity: Entity | undefined;
  for (let i = 0; i < 40 && !entity; i++) {
    entity = wardenOf();
    if (!entity) await sleep(100);
  }
  assert.ok(entity, `the warden was there (${summon.slice(0, 60)})`);
  const t0 = Date.now();
  const sec = (): number => r1((Date.now() - t0) / 1000);
  const wedges: string[] = [];
  const onWedge = (what: string): void => void wedges.push(`${sec()} ${String(what).slice(0, 60)}`);
  bot.on("wedged_replan" as never, onWedge as never);
  const track: string[] = [];
  let nearest = Infinity;
  let sneakTicks = 0;
  let shieldTicks = 0;
  let ticks = 0;
  const onTick = (): void => {
    ticks += 1;
    if (bot.getControlState("sneak")) sneakTicks += 1;
    if ((bot as unknown as { usingHeldItem?: boolean }).usingHeldItem) shieldTicks += 1;
  };
  bot.on("physicsTick", onTick);
  const timer = setInterval(() => {
    const w = wardenOf();
    const read = w ? readWarden(bot, w) : null;
    const d = w ? w.position.distanceTo(bot.entity.position) : Infinity;
    nearest = Math.min(nearest, d);
    track.push(`${sec()}: moved ${r1(bot.entity.position.distanceTo(stood))} at (${r1(bot.entity.position.x)}, ${r1(bot.entity.position.y)}, ${r1(bot.entity.position.z)}) warden ${w ? `${r1(d)} off, ${r1(boxAway(w.position, bot.entity.position))} every way, ${poseName(read?.pose)} ${read?.anger ?? 0}` : "gone"}`);
  }, 2000);
  const controller = new AbortController();
  const stop = setTimeout(() => controller.abort("the probe's 30 s"), 30_000);
  let said = "";
  try {
    if (cut) {
      const until = Date.now() + 35_000;
      while (Date.now() < until && bot.health > 0) await sleep(250);
      arena.body.interrupt("the probe's time");
      said = `the program: ${String(await program)}`;
    } else {
      said = await quietAway(arena.body.context(controller.signal), entity.id).catch((error: unknown) => `cut: ${String(error instanceof Error ? error.message : error).slice(0, 80)}`);
    }
  } finally {
    clearTimeout(stop);
    clearInterval(timer);
    arena.body.reflexes.stop();
    quietWalkKnobs.stepDown = true;
    quietWalkKnobs.corners = true;
    bot.removeListener("wedged_replan" as never, onWedge as never);
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    standUp(bot);
    bot.clearControlStates();
  }
  const w = wardenOf();
  const read = w ? readWarden(bot, w) : null;
  console.log(
    `MEASURE mode5quiet ${corners ? `${cut ? "cut" : "plain"}${fix ? "" : "Line"}` : "cornerLine"} ${JSON.stringify({ gameMode: bot.game.gameMode, stepDown: fix, corners, kit: KIT, shieldUp: shieldTicks && ticks ? r1(shieldTicks / ticks) : 0, place: [feet.x, feet.y, feet.z], ground, wardenAt: [stand.x, stand.y, stand.z], seconds: sec(), moved: r1(bot.entity.position.distanceTo(stood)), movedSinceWarden: r1(bot.entity.position.distanceTo(cutAt)), reactions, sneaking: ticks ? r1(sneakTicks / ticks) : 0, wedges: wedges.length, nearest: r1(nearest), wardenAtEnd: w ? { off: r1(w.position.distanceTo(bot.entity.position)), everyWay: r1(boxAway(w.position, bot.entity.position)), pose: poseName(read?.pose), anger: read?.anger ?? 0 } : null, health: r1(bot.health), said: said.slice(0, 300), wedgeLog: wedges, track })}`
  );
  await world("kill @e[type=minecraft:warden]");
}

test("mode5 quiet plain: 16f's quiet way from a warden 12 blocks off, at a place it stood wedged", skip("plain"), () => probe(false));
test("mode5 quiet cut: the reaction cuts a program's sneaking walk and has the body", skip("cut"), () => probe(true));
test("mode5 quiet plainLine: 16f's reckoning of a step down", skip("plainLine"), () => probe(false, false));
test("mode5 quiet cutLine: 16f's reckoning of a step down, a program's sneaking walk cut", skip("cutLine"), () => probe(true, false));
test("mode5 quiet cornerLine: the plugin's diagonals past a corner", skip("cornerLine"), () => probe(false, true, false));
