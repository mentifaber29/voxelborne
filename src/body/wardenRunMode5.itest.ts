// Round mode5 (docs/phases/mode5.md): a warden that attacks, after a bot that goes from it down a straight, level corridor
// (170 long, 5 wide, 6 high, of barriers with a stone floor, in the sky beside the arena). Each probe is one MEASURE line;
// the probes assert only that their warden was there. Read the lines, not the green.
// The warden is summoned 12 blocks behind the bot with the anger given at the bot (150 unless RUN_ANGER says otherwise) and
// the memory that keeps it from going back into the ground at once (16f's recipe); the bot has Resistance IV, so that a
// probe goes on after its blows, and each hurt is in the line.
// The game's facts, the keys pressed by the test, no reflexes:
//  - "walk", "sprint", "jump" (the sprint with the jump key held): the bot goes when the warden walks. The bot's pace, the
//    gap between them every half second, the warden's charges, booms and blows.
//  - "still": the sprint with the jump key held for 70 blocks, then still and sneaking for 90 s: whether the warden comes
//    on to a bot it no longer hears.
// The body's own answer, the reflexes on, no key by the test:
//  - "line": wardenRunKnobs.run off (16k's flight alone), for 40 s.
//  - "run": the round's run.
//    How far the bot got, the gap, the warden's anger, the booms and blows, and each reaction with how it ended.
//  - "calm", "calmLine": the run from a warden 20 blocks behind the bot, out of its hearing (16), with an anger of 92 at
//    it, for 70 s: unheard, the anger falls by 1 a second and is under the attack's 80 while the bot still runs. With
//    wardenRunKnobs.calmGap on, and off (the run ends the moment the warden no longer attacks). Where the run ended, and
//    what the warden did after. (An anger set by command in the run reads 0 at the client for a moment, and set in the
//    roar it leaves the warden roaring where it stands: the first two cuts of these probes measured neither arm.)
//  - "wall", "wallLine": a warden that does not attack 12 blocks behind the bot with a stone wall across the corridor
//    between them, for 30 s: with mobKnown.ts's mobKnownKnobs.wardenHeard on, and off (12m's rule: a mob heard behind a
//    wall is turned to, not answered). Whether and when the quiet way began.
// Env: MODE5RUN (a comma list of the probes; default line,run), RUN_ANGER (the warden's anger at the bot, default 150 for
// the facts and 110 for the body's probes: a warden roused by sounds attacks from 80).
// Run: MODE5RUN=line,run npm run test:file -- src/body/wardenRunMode5.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { POSE, readWarden } from "./deepDark";
import { soundName } from "./hearing";
import { openArena, type Arena } from "./testing/arena";
import { sleep } from "./testing/helpers";
import { mobKnownKnobs } from "./mobKnown";
import { wardenRunKnobs } from "./wardenRun";

const ASKED = (process.env.MODE5RUN ?? "line,run").split(",").map((p) => p.trim());
const skip = (probe: string): { skip: boolean } => ({ skip: !ASKED.includes(probe) });
const ANGER = Number(process.env.RUN_ANGER ?? "0");
let arena: Arena;
const LONG = 170;
const X0 = 8200 - 85;
const Z0 = 8200 + 40;
const Y = 200;
const ZMID = Z0 + 2;

const world = (command: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${command}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const poseName = (pose: number | undefined): string => (pose === POSE.EMERGING ? "emerging" : pose === POSE.SNIFFING ? "sniffing" : pose === POSE.ROARING ? "roaring" : pose === POSE.DIGGING ? "digging" : String(pose ?? "?"));
const wardenOf = (): Entity | undefined => Object.values(arena.bot.entities).find((e) => e.name === "warden" && e.isValid);

function uuidInts(uuid: string): number[] {
  const hex = uuid.replace(/-/g, "");
  return [0, 8, 16, 24].map((i) => parseInt(hex.slice(i, i + 8), 16) | 0);
}

before(async () => {
  arena = await openArena("Mode5RunBot");
  await world(`forceload add ${X0 - 2} ${Z0 - 2} ${X0 + LONG + 2} ${Z0 + 6}`);
  for (let i = 0; i < 40; i++) {
    const reply = await world(`fill ${X0 - 1} ${Y - 2} ${Z0 - 1} ${X0 + LONG + 1} ${Y + 6} ${Z0 + 5} minecraft:barrier outline`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) break;
    await sleep(250);
  }
  await world(`fill ${X0} ${Y} ${Z0} ${X0 + LONG} ${Y + 5} ${Z0 + 4} minecraft:air`);
  await world(`fill ${X0} ${Y - 1} ${Z0} ${X0 + LONG} ${Y - 1} ${Z0 + 4} minecraft:stone`);
});
after(async () => {
  await world("kill @e[type=minecraft:warden]").catch(() => undefined);
  await world(`forceload remove ${X0 - 2} ${Z0 - 2} ${X0 + LONG + 2} ${Z0 + 6}`).catch(() => undefined);
  await arena?.cmd("effect clear {bot}").catch(() => undefined);
  await arena?.close();
});

type Probe = "walk" | "sprint" | "jump" | "still" | "line" | "run" | "calm" | "calmLine" | "wall" | "wallLine";

async function chase(mode: Probe): Promise<void> {
  const { bot } = arena;
  const calm = mode === "calm" || mode === "calmLine";
  const wall = mode === "wall" || mode === "wallLine";
  const body = mode === "line" || mode === "run" || calm || wall;
  const anger = wall ? 0 : ANGER > 0 ? ANGER : calm ? 92 : body ? 110 : 150;
  await world("kill @e[type=minecraft:warden]");
  await arena.reset();
  await arena.cmd("gamemode survival {bot}");
  await arena.cmd("effect give {bot} minecraft:resistance 600 3 true");
  await arena.cmd("effect give {bot} minecraft:saturation 600 0 true");
  const startX = X0 + 30;
  await arena.cmd(`execute in minecraft:overworld run tp {bot} ${startX + 0.5} ${Y} ${ZMID + 0.5} -90 0`);
  await sleep(2500);
  await bot.lookAt(new Vec3(X0 + LONG + 300, Y + 1.62, ZMID + 0.5), true);
  const u = uuidInts(bot.player.uuid);
  const wx = startX - (calm ? 20 : 12);
  const t0 = Date.now();
  const sec = (): number => r1((Date.now() - t0) / 1000);
  const events: string[] = [];
  const gap = (): number | null => {
    const w = wardenOf();
    return w ? r1(Math.hypot(w.position.x - bot.entity.position.x, w.position.z - bot.entity.position.z)) : null;
  };
  const onSound = (packet: { sound?: unknown; soundId?: number }): void => {
    const name = soundName(bot, packet.sound as never, packet.soundId) ?? "";
    if (/warden\.(sonic_charge|sonic_boom|roar|attack_impact)/.test(name)) events.push(`${sec()} ${name.replace("entity.warden.", "")} gap ${gap()}`);
  };
  const reactions: string[] = [];
  const onStart = (d: { name: string; why: string }): void => void reactions.push(`${sec()} START ${d.name}: ${d.why.slice(0, 110)}`);
  const onEnd = (d: { name: string; outcome: string }): void => void reactions.push(`${sec()} END ${d.name}: ${String(d.outcome).slice(0, 330)}`);
  const plans: string[] = [];
  const onPlan = (d: { cells: number; allowed: number; goal: { x: number; steps: number } | null; warden: number }): void =>
    void plans.push(`${sec()} cells ${d.cells}/${d.allowed} goal ${d.goal ? `${r1(d.goal.x - X0)} (${d.goal.steps} steps)` : "none"} warden ${d.warden}`);
  bot._client.on("sound_effect", onSound);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("warden_run_plan" as never, onPlan as never);
  let health = bot.health;
  let lowest = bot.health;
  const track: string[] = [];
  let n = 0;
  const timer = setInterval(() => {
    if (bot.health < health - 0.01) events.push(`${sec()} HURT ${r1(health)}->${r1(bot.health)} gap ${gap()}`);
    health = bot.health;
    lowest = Math.min(lowest, bot.health);
    n += 1;
    if (n % 10 !== 0) return;
    const w = wardenOf();
    const read = w ? readWarden(bot, w) : null;
    track.push(`${sec()}: bot ${r1(bot.entity.position.x - X0)} warden ${w ? r1(w.position.x - X0) : "-"} gap ${gap()} ${read ? `${poseName(read.pose)} ${read.anger ?? 0}` : ""}`);
  }, 100);
  wardenRunKnobs.run = mode !== "line";
  wardenRunKnobs.calmGap = mode !== "calmLine";
  mobKnownKnobs.wardenHeard = mode !== "wallLine";
  // The wall of the wall probes: stone across the corridor, 5 blocks behind the bot.
  const wallAt = `${startX - 5} ${Y} ${Z0} ${startX - 5} ${Y + 5} ${Z0 + 4}`;
  if (wall) await world(`fill ${wallAt} minecraft:stone`);
  const suspects = wall ? "" : `,anger:{suspects:[{uuid:[I;${u.join(",")}],anger:${anger}}]}`;
  const summon = await world(`summon minecraft:warden ${wx + 0.5} ${Y} ${ZMID + 0.5} {PersistenceRequired:1b,Brain:{memories:{"minecraft:dig_cooldown":{value:{},ttl:12000L}}}${suspects}}`);
  let seen = false;
  try {
    let waited = "";
    const endX = X0 + LONG - 6;
    if (body) {
      arena.body.reflexes.start();
      const began = Date.now();
      const until = began + (calm ? 70_000 : wall ? 30_000 : 40_000);
      while (Date.now() < until && bot.health > 0) {
        if (wardenOf()) seen = true;
        await sleep(100);
      }
    } else {
      // Until it walks (its roar first): then the bot goes.
      const w0 = Date.now();
      let roared = "";
      while (Date.now() - w0 < 15_000) {
        const w = wardenOf();
        if (w) seen = true;
        if (w && readWarden(bot, w).pose === POSE.ROARING && !roared) roared = `roaring after ${r1((Date.now() - w0) / 1000)} s`;
        if (w && Math.abs(w.position.x - (wx + 0.5)) > 0.4) break;
        await sleep(25);
      }
      waited = `${roared}; walked after ${r1((Date.now() - w0) / 1000)} s`;
      const stopAt = mode === "still" ? startX + 70 : endX;
      bot.setControlState("forward", true);
      if (mode !== "walk") bot.setControlState("sprint", true);
      if (mode === "jump" || mode === "still") bot.setControlState("jump", true);
      const until = Date.now() + 45_000;
      while (Date.now() < until && bot.entity.position.x < stopAt && bot.health > 0) await sleep(50);
      bot.clearControlStates();
      if (mode === "still") {
        bot.setControlState("sneak", true);
        const stillUntil = Date.now() + 90_000;
        while (Date.now() < stillUntil && bot.health > 0) await sleep(100);
        bot.setControlState("sneak", false);
      }
    }
    const ranS = sec();
    const ran = r1(bot.entity.position.x - (startX + 0.5));
    const w = wardenOf();
    console.log(
      `MEASURE mode5run ${mode} ${JSON.stringify({ gameMode: bot.game.gameMode, anger, summon: summon.slice(0, 24), waited, ran, ranS, pace: r1(ran / ranS), health: r1(bot.health), lowest: r1(lowest), gapAtEnd: gap(), angerAtEnd: w ? (readWarden(bot, w).anger ?? null) : null, booms: events.filter((e) => e.includes("sonic_boom")).length, blows: events.filter((e) => e.includes("attack_impact")).length, hurts: events.filter((e) => e.includes("HURT")).length, events, reactions, plans, track })}`
    );
  } finally {
    clearInterval(timer);
    arena.body.reflexes.stop();
    wardenRunKnobs.run = true;
    wardenRunKnobs.calmGap = true;
    mobKnownKnobs.wardenHeard = true;
    if (wall) await world(`fill ${wallAt} minecraft:air`);
    bot._client.removeListener("sound_effect", onSound);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("warden_run_plan" as never, onPlan as never);
    bot.clearControlStates();
    await world("kill @e[type=minecraft:warden]");
  }
  assert.ok(seen, "the warden was there");
}

test("mode5 walk: a warden after a walking bot", skip("walk"), () => chase("walk"));
test("mode5 sprint: a warden after a sprinting bot", skip("sprint"), () => chase("sprint"));
test("mode5 jump: a warden after a bot that sprints with the jump key held", skip("jump"), () => chase("jump"));
test("mode5 still: a warden after a bot that stops 70 blocks on, still and sneaking", skip("still"), () => chase("still"));
test("mode5 line: 16k's flight alone from a warden that attacks", skip("line"), () => chase("line"));
test("mode5 run: the run from a warden that attacks", skip("run"), () => chase("run"));
test("mode5 calmLine: the run ends the moment the warden no longer attacks", skip("calmLine"), () => chase("calmLine"));
test("mode5 calm: the run goes on until the warden is too far to smell the body before its anger is gone", skip("calm"), () => chase("calm"));
test("mode5 wallLine: a warden heard behind a wall is not answered", skip("wallLine"), () => chase("wallLine"));
test("mode5 wall: a warden heard behind a wall is known, and the quiet way begins", skip("wall"), () => chase("wall"));
