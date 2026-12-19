// rloop1 (reactionLock.ts): a reaction of the body that begins again and again and gets nowhere, without a server. The loops
// are the two of tobycm5 (run 10: free_head on a boat's top; run 55: defend at a hoglin across a gap) with their traces' own
// words and times; the repeats that must not be found are those of the runs that killed the dragon and the owner's list.
import assert from "node:assert/strict";
import { test } from "node:test";
import { LOCK_RULES, ReactionLocks, lockKey, lockKnobs, lockWords, nothingChanged, type LockFinding, type LockNow, type LockSigns } from "./reactionLock";
import { dealtIn, replayLocks } from "./reactionLockReplay";

const S = 1000;
const PILLAR = { x: -917.5, y: 51, z: 735.5 };
const LEDGE = { x: -920.8, y: 51, z: 736 };
const HOGLIN = 25857;
const BOAT_TOP = { x: -324.3, y: 63.1, z: 22.3 };
const KIT = "blaze_rod:9,netherrack:602,shield:3,stone_sword:1";

function signs(at: number, over: Partial<LockSigns> = {}): LockSigns {
  return { at, position: PILLAR, dimension: "the_nether", health: 20, inventory: KIT, hurts: 0, blocked: 0, dealt: 0, target: null, ...over };
}

function now(at: number, over: Partial<LockNow> = {}): LockNow {
  return { at, position: PILLAR, dimension: "the_nether", health: 20, hurts: 0, blocked: 0, danger: null, ...over };
}

/**
 * `count` starts of one reaction, each lasting `lastsMs` and the next beginning `gapMs` after its end; `each` gives a start's
 * signs. The findings, with the index of the start that made each.
 */
function run(locks: ReactionLocks, name: string, why: (i: number) => string, count: number, lastsMs: number, gapMs: number, each: (i: number, at: number) => LockSigns, from = 0): Array<{ i: number; found: LockFinding }> {
  const out: Array<{ i: number; found: LockFinding }> = [];
  let at = from;
  for (let i = 0; i < count; i++) {
    const found = locks.started(name, why(i), each(i, at));
    if (found) out.push({ i, found });
    at += lastsMs;
    locks.ended(at);
    at += gapMs;
  }
  return out;
}

const hoglinAt = (i: number): string => `hoglin ${i % 2 ? 3.1 : 2.8} blocks away`;
const atHoglin = (_i: number, at: number): LockSigns => signs(at, { target: { id: HOGLIN, position: LEDGE } });

test("the key: the same reaction for the same reason with other numbers at the same mob", () => {
  assert.equal(lockKey("defend", "hoglin 3.1 blocks away", 7), lockKey("defend", "hoglin 2.8 blocks away", 7));
  assert.notEqual(lockKey("defend", "hoglin 3.1 blocks away", 7), lockKey("defend", "hoglin 3.1 blocks away", 8));
  assert.notEqual(lockKey("defend", "hoglin 3.1 blocks away", 7), lockKey("defend", "zombie 3.1 blocks away", 7));
  assert.notEqual(lockKey("defend", "hoglin 3.1 blocks away", 7), lockKey("guard", "hoglin 3.1 blocks away", 7));
  assert.equal(lockKey("free_head", "head in grass_block at (-325, 64, 22)"), lockKey("free_head", "head in grass_block at (-325, 64, 23)"));
});

test("tobycm5 run 55: defend at the hoglin across the gap, 20 s each and the next 100 ms later, is found at the start 100 s in", () => {
  const locks = new ReactionLocks();
  const found = run(locks, "defend", hoglinAt, 7, 20 * S, 100, atHoglin);
  // 5 starts are there at 80 s, the 90 s at the sixth.
  assert.deepEqual(found.map((f) => f.i), [5]);
  assert.equal(found[0].found.starts, 6);
  assert.equal(Math.round(found[0].found.seconds), 101);
  assert.equal(found[0].found.name, "defend");
});

test("tobycm5 run 55 as the trace has it: defends stopped for the next program after seconds count as well", () => {
  const locks = new ReactionLocks();
  // "stopped: it held up the next program" after 2 to 6 s, then one that ran its 20 s, as in the run.
  const lasts = [6400, 20000, 2900, 20000, 2100, 20000, 20000, 400, 20000, 2400, 20000];
  let at = 0;
  let foundAt = -1;
  for (let i = 0; i < lasts.length; i++) {
    if (locks.started("defend", "hoglin 3.1 blocks away", atHoglin(i, at)) && foundAt < 0) foundAt = at;
    at += lasts[i];
    locks.ended(at);
    at += 70;
  }
  // The eighth start: 91.9 s after the first, seven starts in all would have been 71.8 s.
  assert.equal(foundAt, 6400 + 20000 + 2900 + 20000 + 2100 + 20000 + 20000 + 7 * 70);
});

test("tobycm5 run 10: free_head on the boat's top, 8 s each and the next 10 ms later, is found at the start 96 s in", () => {
  const locks = new ReactionLocks();
  const found = run(locks, "free_head", () => "head in grass_block at (-325, 64, 22)", 30, 8 * S, 10, (_i, at) => signs(at, { position: BOAT_TOP, dimension: "overworld" }));
  assert.equal(found[0].i, 12);
  assert.equal(found[0].found.starts, 13);
  // Only watched, the circle goes on and is found again each 90 s: the count began anew at the finding.
  assert.deepEqual(found.map((f) => f.i), [12, 24]);
});

test("short of the time or of the starts nothing is found", () => {
  // show_to_dragon in the runs that killed the dragon: 20 starts in 36 s while the dragon flies in.
  assert.equal(run(new ReactionLocks(), "show_to_dragon", () => "the dragon is landing on the exit portal before its first look at the bot", 20, 1200, 600, (_i, at) => signs(at, { dimension: "the_end" })).length, 0);
  // Four starts over two minutes: long enough, too few.
  assert.equal(run(new ReactionLocks(), "defend", hoglinAt, 4, 40 * S, 100, atHoglin).length, 0);
});

test("a repeat that is wanted is never found: something changes at each start", () => {
  const cases: Array<[string, (i: number, at: number) => LockSigns]> = [
    // A fight that lands its hits: the blows dealt go up (one mob after another, the blaze cage, a shield fight).
    ["a fight that lands hits", (i, at) => signs(at, { dealt: 3 * i, target: { id: HOGLIN, position: LEDGE } })],
    // A fight in which the bot is hit.
    ["hurts taken", (i, at) => signs(at, { hurts: i, health: 20 - (i % 3) })],
    // Blows on the raised shield: no hurt, no health lost, and still the danger acting.
    ["blows on the shield", (i, at) => signs(at, { blocked: i })],
    // The health alone: poison, hunger, the rest behind blocks until it is back.
    ["health going down", (i, at) => signs(at, { health: 20 - i * 0.5 })],
    ["health coming back", (i, at) => signs(at, { health: 8 + i * 0.5 })],
    // A flight that gets somewhere; an escape from lava or water that moves.
    ["a flight", (i, at) => signs(at, { position: { x: PILLAR.x + 6 * i, y: PILLAR.y, z: PILLAR.z } })],
    ["a climb", (i, at) => signs(at, { position: { x: PILLAR.x, y: PILLAR.y + 3 * i, z: PILLAR.z } })],
    // Cooking, eating, a shot (an arrow less), a rod picked up, a block dug or set.
    ["the inventory", (i, at) => signs(at, { inventory: `arrow:${64 - i},bow:1` })],
    // The mob comes nearer.
    ["the mob moves", (i, at) => signs(at, { target: { id: HOGLIN, position: { x: LEDGE.x + 2.5 * i, y: LEDGE.y, z: LEDGE.z } } })],
    // One mob after another.
    ["another mob each time", (i, at) => signs(at, { target: { id: 100 + i, position: LEDGE } })]
  ];
  for (const [what, each] of cases) {
    assert.equal(run(new ReactionLocks(), "defend", hoglinAt, 30, 20 * S, 100, each).length, 0, what);
  }
  // Another reason each time: one mob kind after another at hand.
  assert.equal(run(new ReactionLocks(), "defend", (i) => `${["zombie", "spider", "husk", "piglin", "hoglin", "zoglin", "drowned"][i % 7]} at hand, ${"x".repeat(i)}`, 30, 20 * S, 100, (_i, at) => signs(at)).length, 0);
});

test("a repeat between which the model's programs have the body is never found", () => {
  // benny1 run 13: `surface` 21 times in 7 minutes of work under water, a program of some 10 s between each.
  assert.equal(run(new ReactionLocks(), "surface", () => "running out of air (6/20)", 21, 9 * S, 11 * S, (_i, at) => signs(at, { dimension: "overworld" })).length, 0);
  // A program that had the body for 2.1 s: the chain begins anew, however often.
  assert.equal(run(new ReactionLocks(), "defend", hoglinAt, 40, 20 * S, LOCK_RULES.againMs + 100, atHoglin).length, 0);
  // At 1.9 s it is still back to back (the quiet half second and a tick are 0.8 s).
  assert.equal(run(new ReactionLocks(), "defend", hoglinAt, 7, 20 * S, LOCK_RULES.againMs - 100, atHoglin).length, 1);
});

test("one change in the middle begins the count anew from there", () => {
  const locks = new ReactionLocks();
  // The hoglin strikes once before the fourth start: found 100 s after that start, not after the first.
  const found = run(locks, "defend", hoglinAt, 12, 20 * S, 100, (i, at) => signs(at, { hurts: i >= 3 ? 1 : 0, health: i >= 3 ? 17 : 20, target: { id: HOGLIN, position: LEDGE } }));
  assert.equal(found[0].i, 8);
  assert.equal(found[0].found.starts, 6);
});

test("two reactions taking turns back to back are each found", () => {
  const locks = new ReactionLocks();
  const names: string[] = [];
  let at = 0;
  for (let i = 0; i < 16; i++) {
    const name = i % 2 ? "defend" : "off_the_rim";
    const found = locks.started(name, name === "defend" ? "hoglin 3.1 blocks away" : "hoglin 7.8 blocks away coming at the bot", atHoglin(i, at));
    if (found) names.push(`${found.name}@${i}`);
    at += 12 * S;
    locks.ended(at);
    at += 50;
  }
  assert.deepEqual(names, ["off_the_rim@8", "defend@9"]);
});

test("a reaction that preempts another does not end the chains", () => {
  const locks = new ReactionLocks();
  // free_head begun while a defend is still under way, long after the last end: no reaction-free time in between.
  locks.started("defend", "hoglin 3.1 blocks away", atHoglin(0, 0));
  assert.equal(locks.started("free_head", "head in stone at (1, 2, 3)", signs(30 * S)), null);
  locks.ended(31 * S);
  locks.ended(31 * S);
  assert.equal(run(locks, "defend", hoglinAt, 6, 20 * S, 100, atHoglin, 31 * S + 100).length, 1);
});

test("nothingChanged: each sign by itself", () => {
  const first = signs(0, { target: { id: HOGLIN, position: LEDGE } });
  assert.equal(nothingChanged(first, signs(5000, { target: { id: HOGLIN, position: { x: LEDGE.x - 0.1, y: LEDGE.y, z: LEDGE.z + 0.2 } }, position: { x: PILLAR.x + 1.4, y: PILLAR.y + 0.4, z: PILLAR.z } })), true);
  assert.equal(nothingChanged(first, signs(5000, { target: { id: HOGLIN, position: LEDGE }, position: { x: PILLAR.x + 2.1, y: PILLAR.y, z: PILLAR.z } })), false);
  assert.equal(nothingChanged(first, signs(5000, { target: { id: HOGLIN, position: LEDGE }, dimension: "overworld" })), false);
  assert.equal(nothingChanged(first, signs(5000, { target: null })), false);
  assert.equal(nothingChanged(first, signs(5000, { target: { id: HOGLIN, position: null } })), false);
  assert.equal(nothingChanged(signs(0, { target: { id: HOGLIN, position: null } }), signs(5000, { target: { id: HOGLIN, position: null } })), true);
  assert.equal(nothingChanged(signs(0), signs(5000, { health: 20.02 })), true);
  assert.equal(nothingChanged(signs(0), signs(5000, { health: 19.5 })), false);
});

function heldLoop(): { locks: ReactionLocks; at: number } {
  const locks = new ReactionLocks();
  let at = 0;
  for (let i = 0; i < 6; i++) {
    const s = atHoglin(i, at);
    const found = locks.started("defend", "hoglin 3.1 blocks away", s);
    if (found) locks.hold(found, s);
    at += 20 * S;
    locks.ended(at);
    at += 100;
  }
  return { locks, at };
}

test("a reaction found circling waits: for that reason at that mob, and no other", () => {
  const { locks, at } = heldLoop();
  assert.equal(locks.holding, true);
  const here = now(at, { target: LEDGE });
  const answer = locks.held("defend", "hoglin 2.9 blocks away", HOGLIN, here);
  assert.equal(answer.state, "held");
  assert.match(answer.state === "held" ? answer.words : "", /^defend waits: it began 6 times in 101 s at \(-917, 51, 736\)/);
  // Another hoglin, a zombie, another reaction at the same hoglin: free.
  assert.equal(locks.held("defend", "hoglin 2.9 blocks away", HOGLIN + 1, here).state, "free");
  assert.equal(locks.held("defend", "zombie 2.9 blocks away", HOGLIN, here).state, "free");
  assert.equal(locks.held("off_the_rim", "hoglin 2.9 blocks away", HOGLIN, here).state, "free");
  // Still held four minutes on.
  assert.equal(locks.held("defend", "hoglin 3.1 blocks away", HOGLIN, now(at + 4 * 60 * S, { target: LEDGE })).state, "held");
});

test("a hold is over at once when the danger acts, and stays over", () => {
  const lifts: Array<[string, Partial<LockNow>, RegExp]> = [
    ["a hurt", { hurts: 1 }, /hurt/],
    ["a blow on the shield", { blocked: 1 }, /shield/],
    ["less health", { health: 19 }, /health/],
    ["in lava", { danger: "the bot is in lava" }, /lava/],
    ["the mob comes", { target: { x: LEDGE.x + 1.6, y: LEDGE.y, z: LEDGE.z } }, /moved/],
    ["the mob is gone", { target: null }, /gone/],
    ["another mob", { mobs: [{ id: HOGLIN, distance: 3.1 }, { id: 7, distance: 7.5 }] }, /another mob came near$/],
    ["the bot left", { position: { x: PILLAR.x, y: PILLAR.y + 5, z: PILLAR.z } }, /left/],
    ["another dimension", { dimension: "overworld" }, /left/]
  ];
  for (const [what, over, why] of lifts) {
    const { locks, at } = heldLoop();
    const answer = locks.held("defend", "hoglin 3.1 blocks away", HOGLIN, now(at, { target: LEDGE, ...over }));
    assert.equal(answer.state, "lifted", what);
    assert.match(answer.state === "lifted" ? answer.why : "", why, what);
    assert.equal(locks.held("defend", "hoglin 3.1 blocks away", HOGLIN, now(at + 250, { target: LEDGE })).state, "free", what);
    assert.equal(locks.holding, false, what);
  }
  // Its time: five minutes.
  const { locks, at } = heldLoop();
  assert.equal(locks.held("defend", "hoglin 3.1 blocks away", HOGLIN, now(at + LOCK_RULES.holdMs - 30 * S, { target: LEDGE })).state, "held");
  assert.equal(locks.held("defend", "hoglin 3.1 blocks away", HOGLIN, now(at + LOCK_RULES.holdMs, { target: LEDGE })).state, "lifted");
});

test("the health coming back, the mob shifting a little and the bot shifting a little end no hold", () => {
  const { locks, at } = heldLoop();
  assert.equal(locks.held("defend", "hoglin 3.1 blocks away", HOGLIN, now(at, { health: 20, target: { x: LEDGE.x - 0.1, y: LEDGE.y, z: LEDGE.z + 0.2 }, position: { x: PILLAR.x + 0.4, y: PILLAR.y + 0.4, z: PILLAR.z } })).state, "held");
});

test("another hostile mob ends a hold when it is new within 8 blocks or has come nearer; one that stays or is far does not", () => {
  const begin = (): { locks: ReactionLocks; at: number } => {
    const locks = new ReactionLocks();
    let at = 0;
    for (let i = 0; i < 6; i++) {
      const s = atHoglin(i, at);
      const found = locks.started("defend", "hoglin 3.1 blocks away", s);
      // A piglin 6 off stood there when the hold began.
      if (found) locks.hold(found, s, [{ id: HOGLIN, distance: 3.1 }, { id: 50, distance: 6 }]);
      at += 20 * S;
      locks.ended(at);
      at += 100;
    }
    return { locks, at };
  };
  const ask = (mobs: Array<{ id: number; distance: number }>): string => {
    const { locks, at } = begin();
    const answer = locks.held("defend", "hoglin 3.1 blocks away", HOGLIN, now(at, { target: LEDGE, mobs }));
    return answer.state === "lifted" ? answer.why : answer.state;
  };
  assert.equal(ask([{ id: HOGLIN, distance: 3.1 }, { id: 50, distance: 6.4 }]), "held");
  assert.equal(ask([{ id: HOGLIN, distance: 3.1 }, { id: 50, distance: 4.8 }]), "held");
  assert.equal(ask([{ id: HOGLIN, distance: 3.1 }, { id: 50, distance: 4.4 }]), "another mob came nearer");
  assert.equal(ask([{ id: HOGLIN, distance: 3.1 }, { id: 50, distance: 6 }, { id: 51, distance: 7.9 }]), "another mob came near");
  assert.equal(ask([{ id: HOGLIN, distance: 3.1 }, { id: 51, distance: 8.5 }]), "held");
  // The mob it is about has its own rule (where it stands), whatever its distance reads.
  assert.equal(ask([{ id: HOGLIN, distance: 1.2 }]), "held");
});

test("after a hold's end the circle has to be seen anew before it waits again", () => {
  const { locks, at } = heldLoop();
  assert.equal(locks.held("defend", "hoglin 3.1 blocks away", HOGLIN, now(at, { hurts: 1, target: LEDGE })).state, "lifted");
  // It begins again at once: five more starts over 80 s find nothing, the sixth does.
  const found = run(locks, "defend", hoglinAt, 6, 20 * S, 100, (_i, t) => signs(t, { hurts: 1, target: { id: HOGLIN, position: LEDGE } }), at);
  assert.deepEqual(found.map((f) => f.i), [5]);
});

test("a hold nobody asks for any more is dropped when its time is over", () => {
  const { locks, at } = heldLoop();
  // The hoglin's defend is never asked again; a zombie's is, six minutes on.
  assert.equal(locks.holding, true);
  assert.equal(locks.held("defend", "zombie 2.0 blocks away", 9, now(at + 60 * S)).state, "free");
  assert.equal(locks.holding, true);
  assert.equal(locks.held("defend", "zombie 2.0 blocks away", 9, now(at + 6 * 60 * S)).state, "free");
  assert.equal(locks.holding, false);
});

test("a death forgets what circled and what waits", () => {
  const { locks, at } = heldLoop();
  locks.reset();
  assert.equal(locks.holding, false);
  assert.equal(locks.held("defend", "hoglin 3.1 blocks away", HOGLIN, now(at, { target: LEDGE })).state, "free");
});

test("the words for the model name the reaction, the count, the place, the reason and how the hold ends", () => {
  const words = lockWords({ name: "defend", why: "hoglin 3.1 blocks away", starts: 6, seconds: 100.5, at: PILLAR, key: "k" });
  assert.match(words, /^defend began 6 times in 101 s at \(-917, 51, 736\), each right after the last, for the same reason \(hoglin 3\.1 blocks away\) and nothing changed/);
  assert.match(words, /it waits now: for 5 min, or until the bot is 3 blocks from here, or until something hurts the bot, what it is about moves or another mob comes near\./);
  assert.match(words, /Your programs are not cut for it meanwhile/);
});

test("the switch is on unless RLOOP1 says otherwise", () => {
  if (!process.env.RLOOP1) assert.equal(lockKnobs.mode, "on");
});

test("the replay: a blow that landed is read from a reaction's outcome", () => {
  assert.equal(dealtIn("it still lives after 0 hits"), false);
  assert.equal(dealtIn("hoglin at hand, its blow's push over a deadly edge: no stand within 2 where it is not; it still lives after 0 hits"), false);
  assert.equal(dealtIn("stopped: it held up the next program"), false);
  assert.equal(dealtIn("it still lives after 20 s and 0 blows"), false);
  assert.equal(dealtIn("killed 0 magma cubes, kept out of their touch (2 steps), 0 hits taken, health 20"), false);
  assert.equal(dealtIn("it went out of reach after 1 hits"), true);
  assert.equal(dealtIn("killed it with 7 hits, the shield between its swings"), true);
  assert.equal(dealtIn("it still lives after 20 s and 26 blows"), true);
  assert.equal(dealtIn("killed spider"), true);
});

function trace(records: Array<Record<string, unknown>>): string[] {
  return records.map((r) => JSON.stringify(r));
}

test("the replay finds tobycm5 run 55's defends in a trace's records, and none where the fight lands hits", () => {
  const state = { type: "state", x: -918, y: 51, z: 735, dimension: "the_nether", health: 20, inventory: { netherrack: 602, shield: 3 } };
  const loop: Array<Record<string, unknown>> = [{ t: 0, ...state }];
  const fight: Array<Record<string, unknown>> = [{ t: 0, ...state }];
  for (let i = 0; i < 8; i++) {
    const t = 1000 + i * 20100;
    loop.push({ t, type: "reaction_start", name: "defend", why: "hoglin 3.1 blocks away" }, { t: t + 20000, type: "reaction_end", name: "defend", outcome: "it still lives after 0 hits" }, { t: t + 20050, ...state });
    fight.push({ t, type: "reaction_start", name: "defend", why: "zombie 3.1 blocks away" }, { t: t + 20000, type: "reaction_end", name: "defend", outcome: "killed it with 3 hits, the shield between its swings" }, { t: t + 20050, ...state });
  }
  const found = replayLocks(trace(loop));
  assert.equal(found.reactions, 8);
  assert.equal(found.findings.length, 1);
  assert.deepEqual({ name: found.findings[0].name, starts: found.findings[0].starts, t: found.findings[0].t }, { name: "defend", starts: 6, t: 102 });
  assert.equal(replayLocks(trace(fight)).findings.length, 0);
  // A hurt in the middle of the same loop: nothing within these eight starts.
  const hurt = [...loop.slice(0, 10), { t: 62000, type: "hurt", damage: "mob_attack", health: [20, 17.8] }, ...loop.slice(10)];
  assert.equal(replayLocks(trace(hurt)).findings.length, 0);
});
