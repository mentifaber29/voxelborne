// Round pvp1 (playerFoe.ts, docs/phases/pvp1.md): a second, real player strikes the bot in the arena. With the watch
// off its hits are nothing to the body, as before; with it on a hit is struck back once where the bot stands, the
// player a player still; hits that come thick make it a foe that the reflexes fight as they fight a hostile mob.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import mineflayer, { type Bot } from "mineflayer";
import { loadEvalConfig } from "../eval/config";
import { howKnown } from "./mobKnown";
import { nearbyEntities } from "./observe";
import { isPlayerFoe, playerFoes, regardPlayer, watchPlayerHits, type PlayerHit } from "./playerFoe";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

let arena: Arena;
let peer: Bot;
const PEER = "FoePeer";
const told: PlayerHit[] = [];
const ended: string[] = [];
/** The second player's lowest health since the stage was set (it heals by itself within seconds). */
let peerLow = 20;

before(async () => {
  arena = await openArena("FoeTestBot");
  const config = loadEvalConfig();
  peer = await new Promise<Bot>((resolve, reject) => {
    const bot = mineflayer.createBot({ host: config.mcHost, port: config.mcPort, username: PEER, auth: "offline", ...(config.mcVersion !== "auto" ? { version: config.mcVersion } : {}) });
    const timer = setTimeout(() => reject(new Error("the second player did not spawn within 30 s")), 30000);
    bot.once("spawn", () => {
      clearTimeout(timer);
      resolve(bot);
    });
    bot.once("error", reject);
  });
  peer.on("error", () => undefined);
  peer.on("health", () => {
    peerLow = Math.min(peerLow, peer.health);
  });
  await arena.cmd(`gamemode survival ${PEER}`);
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.body.reflexes.settled().catch(() => undefined);
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, 3000);
    peer?.once("end", () => {
      clearTimeout(timer);
      resolve();
    });
    peer?.quit();
  });
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The second player `dx` blocks east of the bot, healed, facing it; the bot with a sword in hand, healed. */
async function stage(dx: number, sword = "iron_sword"): Promise<void> {
  await arena.reset();
  const p = arena.at(dx, 0, 0);
  // The count of the test before is not this one's (the watch may be off still: then nothing to forget).
  regardPlayer(arena.bot, PEER, "friend", null);
  await arena.cmd(`clear ${PEER}`);
  await arena.cmd(`effect give ${PEER} minecraft:instant_health 1 10 true`);
  await arena.cmd(`tp ${PEER} ${p.x + 0.5} ${p.y} ${p.z + 0.5} 90 0`);
  await arena.cmd(`give {bot} ${sword}`);
  await eventually(
    () => Math.abs(peer.entity.position.x - (p.x + 0.5)) < 0.5 && Math.abs((arena.bot.players[PEER]?.entity?.position.x ?? Infinity) - (p.x + 0.5)) < 0.5 && arena.bot.heldItem?.name === sword && !!peer.players[arena.bot.username]?.entity,
    "the second player in the arena, each in the other's view; the sword in hand"
  );
  await eventually(() => peer.health >= 19.5, "the second player healed");
  // The sword's first swing at full strength (taking it into the hand begins its recharge).
  await sleep(800);
  peerLow = peer.health;
}

/** The second player steps up to the bot (1.5 blocks east of where it is now) and strikes it once, as its client would: turned to it, then the attack. */
async function strike(): Promise<void> {
  const b = arena.bot.entity.position;
  if (peer.entity.position.distanceTo(b) > 2.2) {
    await arena.cmd(`tp ${PEER} ${(b.x + 1.5).toFixed(2)} ${b.y.toFixed(2)} ${b.z.toFixed(2)} 90 0`);
    await eventually(() => peer.entity.position.distanceTo(arena.bot.entity.position) < 2.2 && (arena.bot.players[PEER]?.entity?.position.distanceTo(arena.bot.entity.position) ?? Infinity) < 2.2, "the second player beside the bot");
  }
  const target = peer.players[arena.bot.username]?.entity;
  assert.ok(target, "the second player sees the bot");
  await peer.lookAt(target.position.offset(0, 1.2, 0), true);
  peer.attack(target);
}

/** The damage the bot took since `cursor`, hit by hit. */
const hurts = (cursor: number): number[] => arena.body.events.since(cursor).flatMap((e) => (e.type === "damage" ? [e.amount] : []));

const reflexNames = (cursor: number): string[] => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [e.name] : []));
const reflexLines = (cursor: number): string[] => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));

test("off: five hits of a player in six seconds are nothing to the body: no blow back, no reaction, the player a player", async () => {
  await stage(2);
  const cursor = arena.body.events.cursor();
  arena.body.reflexes.start();
  try {
    for (let i = 0; i < 5; i++) {
      await strike();
      await sleep(700);
    }
    await sleep(1500);
  } finally {
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
  assert.ok(hurts(cursor).length >= 4, `the hits landed (${hurts(cursor).join(", ")})`);
  assert.ok(peerLow >= 19.5, `nothing struck the player (its lowest health ${peerLow})`);
  assert.deepEqual(reflexNames(cursor).filter((n) => n !== "eat" && n !== "heal_up"), []);
  assert.deepEqual(nearbyEntities(arena.bot, { kind: "player" }).map((e) => e.name), [PEER]);
  assert.deepEqual(nearbyEntities(arena.bot, { kind: "hostile" }), []);
});

test("on: one hit is struck back once where the bot stands; the player stays a player and no reaction starts", async () => {
  watchPlayerHits(arena.bot, { onHit: (h) => told.push(h), onEnd: (p, why) => ended.push(`${p}: ${why}`) });
  await stage(2);
  told.length = 0;
  const cursor = arena.body.events.cursor();
  const from = arena.bot.entity.position.clone();
  arena.body.reflexes.start();
  try {
    await strike();
    await eventually(() => reflexNames(cursor).includes("strike_back"), "the blow back", 5000);
    await sleep(1500);
  } finally {
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
  console.log(`one hit: ${reflexLines(cursor).join(" | ")}; the player's lowest health ${peerLow}; the bot moved ${arena.bot.entity.position.distanceTo(from).toFixed(2)}`);
  assert.deepEqual(told.map((h) => [h.by, h.hits, h.foe]), [[PEER, 1, false]]);
  assert.match(reflexLines(cursor).find((l) => l.startsWith("strike_back")) ?? "", /^strike_back: the player FoePeer hit you: struck back once with iron_sword, between programs$/);
  assert.ok(peerLow < 19.5 && peerLow >= 20 - 7, `one blow of an iron sword on the player, no more (its lowest health ${peerLow})`);
  assert.deepEqual(reflexNames(cursor).filter((n) => n !== "strike_back"), [], "no reaction: nothing took the body over");
  assert.deepEqual(nearbyEntities(arena.bot, { kind: "player" }).map((e) => e.name), [PEER]);
  assert.equal(isPlayerFoe(arena.bot, arena.bot.players[PEER]?.entity), false);
});

test("on: four hits within seconds make the player a foe: hostile to the reflexes, which fight it; its death ends it", async () => {
  // A wooden sword: the three blows back (4 each) leave the player alive for its fourth hit.
  await stage(2, "wooden_sword");
  told.length = 0;
  ended.length = 0;
  const cursor = arena.body.events.cursor();
  let died = false;
  peer.once("death", () => void (died = true));
  arena.body.reflexes.start();
  try {
    for (let i = 0; i < 4 && !died; i++) {
      await strike();
      await sleep(700);
    }
    assert.equal(hurts(cursor).length, 4, "four hits landed");
    await eventually(() => told.some((h) => h.became), "a foe by its hits", 5000);
    // Standing where it is, as a mob at hand: the reflexes' fight.
    await eventually(() => died, "the reflexes fought the foe to its death", 30000);
    await sleep(500);
  } finally {
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
  console.log(`a foe: ${reflexLines(cursor).join(" | ")}; hits ${told.map((h) => `${h.hits}${h.became ? "!" : ""}`).join(",")}; ended ${ended.join(", ")}; the bot's health ${arena.bot.health}`);
  const reactions = reflexNames(cursor).filter((n) => n !== "strike_back" && n !== "foe_over");
  assert.ok(reactions.length > 0, "a reaction took the fight");
  assert.deepEqual(ended, [`${PEER}: it died`]);
  assert.deepEqual(playerFoes(arena.bot), []);
  assert.ok(arena.bot.health > 0, "the bot lives");
});

test("on: at low health a foe that strikes is answered as a hostile mob that strikes is: a reaction takes the body; a friend again is left alone", async () => {
  await stage(3);
  told.length = 0;
  assert.match(regardPlayer(arena.bot, PEER, "foe", null), /is a foe for the next 5 minutes/);
  // Its blow makes it known to the reflexes wherever the bot looks (a hostile out of view and silent triggers nothing, 12m).
  // Told by the watch, not read from the health: a blow in the tick of a healed point leaves the health as it was.
  for (let i = 0; i < 3 && told.length === 0; i++) {
    await strike();
    await eventually(() => told.length > 0, "the foe's blow landed", 1500).catch(() => undefined);
  }
  assert.ok(told.length > 0, "the foe's blow landed");
  // Low health right after the blow (the other order, the blow after the hurt, fell into the half second in which a hurt
  // player takes no further hit, and a foe that stands still 3.5 blocks off after its one blow is nothing to answer).
  await arena.cmd("damage {bot} 15");
  await eventually(() => arena.bot.health <= 6.5, "the bot at low health");
  const cursor = arena.body.events.cursor();
  const from = arena.bot.entity.position.clone();
  const health = arena.bot.health;
  const seen: string[] = [];
  const knownAt: string[] = [];
  const t0 = Date.now();
  const note = setInterval(() => {
    const now = arena.body.reflexes.reacting;
    if (now && seen[seen.length - 1] !== now) seen.push(now);
    const foe = arena.bot.players[PEER]?.entity;
    const line = `${howKnown(arena.bot, foe) ?? "unknown"} ${foe ? foe.position.distanceTo(arena.bot.entity.position).toFixed(1) : "?"}`;
    if (knownAt.length < 12 && knownAt[knownAt.length - 1]?.split(": ")[1] !== line) knownAt.push(`${Date.now() - t0} ms: ${line}`);
  }, 50);
  arena.body.reflexes.start();
  try {
    // The hold to heal up is the answer to no mob near; a foe's blow within the last seconds is a mob's.
    await eventually(() => seen.length > 0, "a reaction to the foe at low health", 8000);
    assert.notEqual(seen[0], "heal_up", "no healing up beside a foe that just struck");
    await eventually(() => arena.body.reflexes.reacting === null, "the reaction over", 20000).catch(() => undefined);
    assert.match(regardPlayer(arena.bot, PEER, "friend", null), /no foe any more/);
    assert.deepEqual(nearbyEntities(arena.bot, { kind: "hostile" }), []);
  } finally {
    clearInterval(note);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    console.log(`low health (${health.toFixed(1)}), the foe known ${knownAt.join(", ")}: reactions ${seen.join(", ") || "none"}; ${reflexLines(cursor).join(" | ")}; the bot moved ${arena.bot.entity.position.distanceTo(from).toFixed(1)}, health ${arena.bot.health}; the player's lowest health ${peerLow}, ${peer.entity.position.distanceTo(arena.bot.entity.position).toFixed(1)} off`);
  }
  assert.ok(arena.bot.health > 0, "the bot lives");
  assert.deepEqual(reflexNames(cursor).filter((n) => n === "strike_back"), [], "a foe's hit is the reactions', not the one blow back");
});
