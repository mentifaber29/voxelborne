// Round 14m (docs/phases/14m.md): the way home through the End's exit portal after the dragon (endExit.ts), its pure
// halves: the credits' answer (1.21.11's first exit sends win_game 0, Mineflayer answers only 1), the fountain read, the
// dragon's state, the reflexes' judge, and what in a goal is a further task in the End (brain/endRun.ts endStayGoal).
import assert from "node:assert/strict";
import { test } from "node:test";
import { endRunGoal, endStayGoal } from "../brain/endRun";
import { FOUNTAIN_CELLS, dragonStateOf, judgeEndExit, litFountain, winGameAnswer, type EndExitWatch } from "./endExit";

test("14m the credits: Mineflayer answers the value 1, the body the 0 of 1.21.11's first exit (and any other), none with WIN_RESPAWN=off", () => {
  assert.equal(winGameAnswer(4, 0, true), "body", "1.21.11 sends 0 at a first exit: Mineflayer leaves it");
  assert.equal(winGameAnswer("win_game", 0, true), "body", "the mapped name as node-minecraft-protocol gives it");
  assert.equal(winGameAnswer("win_game", 1, true), "mineflayer", "game.js writes the respawn itself at 1: not twice");
  assert.equal(winGameAnswer("win_game", 0, false), "none", "the line: unanswered");
  assert.equal(winGameAnswer("win_game", 0.5, true), "body");
  assert.equal(winGameAnswer("change_game_mode", 0, true), null);
  assert.equal(winGameAnswer(3, 1, true), null);
  assert.equal(winGameAnswer("start_raining", 0, true), null);
});

test("14m the fountain: 20 portal cells round the pillar, read at their level (the hint first); none unlit or unloaded", () => {
  assert.equal(FOUNTAIN_CELLS.length, 20);
  assert.ok(!FOUNTAIN_CELLS.some((c) => c.dx === 0 && c.dz === 0), "the pillar's own cell is bedrock");
  assert.ok(FOUNTAIN_CELLS.every((c) => c.dx * c.dx + c.dz * c.dz < 6.25), "within 2.5 of the middle");
  const portalAt = (level: number, lit: (dx: number, dz: number) => boolean) => (x: number, y: number, z: number): string | null => {
    if (y !== level) return y < level ? "bedrock" : "air";
    if (x === 0 && z === 0) return "bedrock";
    return x * x + z * z < 6.25 && lit(x, z) ? "end_portal" : x * x + z * z < 12.25 ? "bedrock" : "end_stone";
  };
  const lit = litFountain(portalAt(61, () => true));
  assert.equal(lit?.y, 61);
  assert.equal(lit?.cells.length, 20);
  assert.equal(litFountain(portalAt(61, () => true), 61)?.cells.length, 20, "the hint's level");
  assert.equal(litFountain(portalAt(61, () => false)), null, "unlit (the dragon alive): air in the basin");
  assert.equal(litFountain(() => null), null, "the fountain not loaded");
  // A level found earlier no longer lit, the portal at another (another island's): looked for again.
  assert.equal(litFountain(portalAt(66, () => true), 61)?.y, 66);
});

test("14m the dragon: alive while one lives that is not dying, dying (phase 9 or dead), none when the client has none", () => {
  assert.equal(dragonStateOf([]), "none");
  assert.equal(dragonStateOf([{ phase: 0, dead: false }]), "alive");
  assert.equal(dragonStateOf([{ phase: null, dead: false }]), "alive", "no phase known: alive");
  assert.equal(dragonStateOf([{ phase: 9, dead: false }]), "dying", "the killed dragon's flight to the portal, its health held at 1");
  assert.equal(dragonStateOf([{ phase: 5, dead: true }]), "dying");
  assert.equal(dragonStateOf([{ phase: 9, dead: true }, { phase: 0, dead: false }]), "alive", "a second one (summoned) lives");
});

const calm = (over: Partial<EndExitWatch> = {}): EndExitWatch => ({
  stay: null,
  busy: false,
  calls: [],
  fighting: false,
  free: true,
  underWay: false,
  now: 100_000,
  quietUntil: 0,
  cutQuietUntil: 0,
  unsafe: () => null,
  portal: () => ({ y: 61, cells: 20 }),
  dragon: () => "none",
  ...over
});

test("14m the reflexes' judge: home between programs once the portal is lit and no dragon lives; a program's walk or wait cut, nothing else", () => {
  const home = judgeEndExit(calm());
  assert.ok(home, "between programs, the portal lit, no dragon");
  assert.equal(home.cut, false);
  assert.match(home.why, /the exit portal in the middle lit \(20 blocks at y 61\): home through it/);
  const walk = judgeEndExit(calm({ busy: true, calls: ["goTo"] }));
  assert.equal(walk?.cut, true, "a walk cut");
  assert.match(walk?.why ?? "", /cutting into the program's goTo/);
  assert.equal(judgeEndExit(calm({ busy: true, calls: ["wait"] }))?.cut, true, "a wait cut");
  assert.equal(judgeEndExit(calm({ busy: true, calls: ["collect"] })), null, "a collect is the model's own: the next pause");
  assert.equal(judgeEndExit(calm({ busy: true, calls: ["goTo", "attack"] })), null);
  assert.equal(judgeEndExit(calm({ busy: true, calls: [] })), null, "a program between its calls");
  assert.equal(judgeEndExit(calm({ busy: true, calls: ["goTo"], cutQuietUntil: 200_000 })), null, "a cut not again soon");
});

test("14m the reflexes' judge: stays for a further task in the End, a fight, a dragon, a danger, a quiet time, an unlit portal", () => {
  assert.equal(judgeEndExit(calm({ stay: "end_city" })), null, "the task names an End city");
  assert.equal(judgeEndExit(calm({ fighting: true })), null);
  assert.equal(judgeEndExit(calm({ free: false })), null, "in the air, the hand busy, a dig");
  assert.equal(judgeEndExit(calm({ underWay: true })), null, "one way home at a time");
  assert.equal(judgeEndExit(calm({ quietUntil: 200_000 })), null, "after a failed one");
  assert.equal(judgeEndExit(calm({ portal: () => null })), null, "not lit: the dragon not dead yet");
  assert.equal(judgeEndExit(calm({ dragon: () => "alive" })), null, "a living dragon with the portal lit (a summoned one)");
  assert.equal(judgeEndExit(calm({ dragon: () => "dying" })), null);
  assert.equal(judgeEndExit(calm({ unsafe: () => "enderman 3 blocks away" })), null);
  // The costly reads only when the cheap ones pass.
  let read = 0;
  judgeEndExit(calm({ stay: "elytra", portal: () => (read++, { y: 61, cells: 20 }) }));
  assert.equal(read, 0);
});

test("14m the goal: a further task in the End is read from the ask (an End city, elytra, shulkers, the egg, a gateway); the default home", () => {
  for (const goal of ["Kill the ender dragon.", "Kill the ender dragon. You start as a new player in a part of the world no one has been to, with an empty inventory: everything from the first log to the End is yours to do.", "Kill the ender dragon. Its 10 end crystals heal it while they stand: destroy them first. You are on the obsidian arrival platform under the edge of the End's main island.", "Kill the dragon and go home through the exit portal.", "Kill the ender dragon, then come back to the overworld."]) {
    assert.equal(endRunGoal(goal), true, goal);
    assert.equal(endStayGoal(goal), null, `home by default: ${goal}`);
  }
  assert.equal(endStayGoal("Kill the ender dragon, then go to an End city."), "end_city");
  assert.equal(endStayGoal("Kill the ender dragon and find an elytra."), "elytra");
  assert.equal(endStayGoal("Kill the dragon and bring back shulker shells."), "shulker");
  assert.equal(endStayGoal("Kill the ender dragon and take its egg."), "egg");
  assert.equal(endStayGoal("Kill the dragon, then go through the end gateway."), "gateway");
  assert.equal(endStayGoal("Kill the ender dragon and collect the dragon's breath."), "dragon_s_breath");
  assert.equal(endStayGoal("Kill the ender dragon and stay in the End."), "stay_in_the");
  // Only the ask counts, not the sentences that tell the situation.
  assert.equal(endStayGoal("Kill the ender dragon. The End city is far out beyond the gateway."), null);
});
