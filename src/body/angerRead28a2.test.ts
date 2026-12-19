// Round 28a2 (docs/phases/28a2.md): the shared read of an enderman angry at the bot (gaze.ts angryAtBot): provoked, or its target a
// player (the game's creepy flag) held by its look-for-player goal (stared_at) and that player the bot (the tie). An enderman angry
// at something else (an endermite, the dragon: the flag without stared_at) is not angry at the bot; nothing else counts (the owner's
// word: no approach, no look of its head). The knob off: each place's read of the line 33c2f132.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import {
  ANGER_KEPT_MS,
  ENDERMAN_EYE_HEIGHT,
  PLAYER_FOLLOW,
  STARE_TIE_MS,
  angerAtBot,
  angerBook,
  angerReadKnobs,
  angryAtBot,
  angryByFlag,
  angryForBody,
  guardGaze,
  otherPlayerNear,
  stareCones,
  stareOnPurpose,
  staredTie,
  vectorToPacket
} from "./gaze";
import { describeEntity } from "./observe";
import { provoke } from "./threats";

/* eslint-disable @typescript-eslint/no-require-imports */
const WorldFor = require("prismarine-world")("1.21.11");
const ChunkFor = require("prismarine-chunk")("1.21.11");
const registry = require("minecraft-data")("1.21.11");
/* eslint-enable @typescript-eslint/no-require-imports */
const KEYS: string[] = registry.entitiesByName.enderman.metadataKeys;

function withKnob<T>(on: boolean, fn: () => T): T {
  const was = angerReadKnobs.bot;
  angerReadKnobs.bot = on;
  try {
    return fn();
  } finally {
    angerReadKnobs.bot = was;
  }
}

interface Fake {
  bot: Bot;
  enderman: (id: number, feet: Vec3, flags?: { creepy?: boolean; staredAt?: boolean }) => Entity;
  player: (id: number, feet: Vec3, name?: string) => Entity;
  flags: (e: Entity, flags: { creepy?: boolean; staredAt?: boolean }) => void;
  tick: () => void;
  /** The server's look of the bot, written as mineflayer writes it (the guard records it). */
  lookAt: (p: Vec3) => void;
}

/** A bot at (0.5, 64, 0.5) with the gaze guard on (its book of the anger read), no blocks round it. */
function fake(): Fake {
  const w = new WorldFor(null).sync;
  for (let cx = -3; cx < 3; cx++) for (let cz = -3; cz < 3; cz++) w.setColumn(cx, cz, new ChunkFor({ minY: -64, worldHeight: 384 }));
  const emitter = new EventEmitter();
  const self = { id: 1, type: "player", name: "player", username: "Toby", position: new Vec3(0.5, 64, 0.5), yaw: 0, pitch: 0, onGround: true, eyeHeight: 1.62, height: 1.8, width: 0.6 };
  const entities: Record<number, unknown> = { 1: self };
  const bot = Object.assign(emitter, {
    _client: { write: () => undefined },
    entity: self,
    entities,
    players: { Toby: { gamemode: 0 } } as Record<string, { gamemode: number }>,
    registry: { entitiesByName: registry.entitiesByName },
    inventory: { slots: [] as unknown[] },
    game: { gameMode: "survival", dimension: "minecraft:overworld" },
    health: 20,
    world: w,
    blockAt: (p: Vec3) => w.getBlock(p),
    getControlState: () => false,
    attack: () => undefined,
    look: async () => undefined,
    lookAt: async () => undefined
  }) as unknown as Bot;
  guardGaze(bot);
  const flags = (e: Entity, f: { creepy?: boolean; staredAt?: boolean }): void => {
    const m = e.metadata as unknown[];
    if (f.creepy !== undefined) m[KEYS.indexOf("creepy")] = f.creepy;
    if (f.staredAt !== undefined) m[KEYS.indexOf("stared_at")] = f.staredAt;
  };
  return {
    bot,
    flags,
    enderman: (id, feet, f = {}) => {
      const e = { id, name: "enderman", type: "hostile", position: feet, metadata: [] as unknown[], isValid: true, width: 0.6, height: 2.9 } as unknown as Entity;
      flags(e, { creepy: f.creepy ?? false, staredAt: f.staredAt ?? false });
      entities[id] = e;
      return e;
    },
    player: (id, feet, name = "Ada") => {
      const p = { id, name: "player", type: "player", username: name, position: feet, metadata: [], isValid: true } as unknown as Entity;
      entities[id] = p;
      (bot as unknown as { players: Record<string, { gamemode: number }> }).players[name] = { gamemode: 0 };
      return p;
    },
    tick: () => emitter.emit("physicsTick"),
    lookAt: (p: Vec3) => {
      const r = vectorToPacket(p.minus(self.position.offset(0, 1.62, 0)), 0);
      bot._client.write("look", { yaw: r.yaw, pitch: r.pitch, flags: { onGround: true } });
    }
  };
}

test("28a2: staredTie, the player its goal holds is the bot: its look met the eyes lately, provoked, angry at it lately, or no other player near", () => {
  const none = { metMsAgo: null, provoked: false, angryMsAgo: null, otherPlayerNear: true };
  assert.equal(staredTie(none), false, "another player near and nothing of the bot's: the other's");
  assert.equal(staredTie({ ...none, metMsAgo: STARE_TIE_MS }), true);
  assert.equal(staredTie({ ...none, metMsAgo: STARE_TIE_MS + 1 }), false);
  assert.equal(staredTie({ ...none, provoked: true }), true);
  assert.equal(staredTie({ ...none, angryMsAgo: ANGER_KEPT_MS }), true, "the hurt-by goal's 15 s and the persistent anger's 39 s");
  assert.equal(staredTie({ ...none, angryMsAgo: ANGER_KEPT_MS + 1 }), false);
  assert.equal(staredTie({ ...none, otherPlayerNear: false }), true, "the bot the only player it can have");
  assert.equal(ANGER_KEPT_MS, 54000);
  assert.ok(PLAYER_FOLLOW >= 64, "the look-for-player goal's follow range is 64");
});

test("28a2: angerAtBot, provoked alone, or the flag with stared_at tied to the bot; the flag alone never", () => {
  const no = { provoked: false, creepy: false, staredAt: false, tied: false };
  assert.equal(angerAtBot(no), false);
  assert.equal(angerAtBot({ ...no, provoked: true }), true, "a blow between them within 30 s, the flag down for the goal's hand-over or not");
  assert.equal(angerAtBot({ ...no, creepy: true }), false, "an endermite, the dragon, a mob that hurt it: angry at something else");
  assert.equal(angerAtBot({ ...no, creepy: true, tied: true }), false);
  assert.equal(angerAtBot({ ...no, creepy: true, staredAt: true }), false, "another player's");
  assert.equal(angerAtBot({ ...no, creepy: true, staredAt: true, tied: true }), true);
  assert.equal(angerAtBot({ ...no, staredAt: true, tied: true }), false, "noticed, its aggro time running: not angry yet");
});

test("28a2: angry at an endermite or the dragon (the flag alone): not at the bot, calm to the body and 'neutral' to the model; the line read it angry", () => {
  const f = fake();
  const e = f.enderman(10, new Vec3(6.5, 64, 0.5), { creepy: true });
  f.tick();
  assert.equal(angryAtBot(f.bot, e), false);
  assert.equal(angryForBody(f.bot, e), false);
  assert.equal(angryByFlag(f.bot, e), false);
  assert.equal(describeEntity(f.bot, e).kind, "neutral");
  // The stare guard keeps its cone: a stare would turn it on the bot (its look-for-player goal takes the lower goals' target).
  assert.ok(stareCones(f.bot, f.bot.entity.position.offset(0, 1.62, 0)).some((c) => c.entity.id === e.id));
  withKnob(false, () => {
    assert.equal(angryForBody(f.bot, e), true, "the line: the flag, or provoked");
    assert.equal(angryByFlag(f.bot, e), true, "the line: the flag");
    assert.equal(describeEntity(f.bot, e).kind, "neutral", "the line's observation: provoked only");
    assert.ok(!stareCones(f.bot, f.bot.entity.position.offset(0, 1.62, 0)).some((c) => c.entity.id === e.id), "the line left it unguarded");
  });
});

test("28a2: angry at the bot by its stare or a stare at it: the flag with stared_at, the bot alone: angry, 'hostile' to the model, unguarded", () => {
  const f = fake();
  const e = f.enderman(11, new Vec3(-6.5, 64, 0.5), { creepy: true, staredAt: true });
  f.tick();
  assert.equal(angryAtBot(f.bot, e), true);
  assert.equal(angryForBody(f.bot, e), true);
  assert.equal(angryByFlag(f.bot, e), true);
  assert.equal(describeEntity(f.bot, e).kind, "hostile");
  assert.ok(!stareCones(f.bot, f.bot.entity.position.offset(0, 1.62, 0)).some((c) => c.entity.id === e.id));
  assert.deepEqual(angerBook(f.bot).tied, { 11: true });
  withKnob(false, () => assert.equal(describeEntity(f.bot, e).kind, "neutral", "the line: 'neutral' unless provoked (z28e's #35310)"));
});

test("28a2: provoked by the bot: angry whatever the flags show (the flag down for the goal's hand-over); 'hostile' on both arms", () => {
  const f = fake();
  const e = f.enderman(12, new Vec3(2.5, 64, 0.5));
  provoke(f.bot, e);
  assert.equal(angryAtBot(f.bot, e), true);
  assert.equal(angryForBody(f.bot, e), true);
  assert.equal(describeEntity(f.bot, e).kind, "hostile");
  withKnob(false, () => {
    assert.equal(angryForBody(f.bot, e), true);
    assert.equal(angryByFlag(f.bot, e), false, "the line's flag-only places missed it");
    assert.equal(describeEntity(f.bot, e).kind, "hostile");
  });
});

test("28a2: another player near: stared_at is the other's unless the bot's look met its eyes as it rose; the tie is latched while stared_at stays", () => {
  const f = fake();
  f.player(50, new Vec3(30.5, 64, 0.5));
  assert.equal(otherPlayerNear(f.bot, f.enderman(13, new Vec3(-30.5, 64, 0.5))), true);
  // The other's stare: the flags rise with the bot's look elsewhere.
  const other = f.enderman(14, new Vec3(0.5, 64, 8.5));
  f.lookAt(new Vec3(0.5, 64, -20));
  f.tick();
  f.flags(other, { staredAt: true });
  f.tick();
  f.flags(other, { creepy: true });
  f.tick();
  assert.equal(angryAtBot(f.bot, other), false, "another player's stare: not at the bot");
  assert.equal(describeEntity(f.bot, other).kind, "neutral");
  // The bot's stare (on purpose, as the hunt's: the guard lets it through): its look on the eyes as stared_at rises.
  const mine = f.enderman(15, new Vec3(0.5, 64, -8.5));
  stareOnPurpose(f.bot, 15);
  f.lookAt(mine.position.offset(0, ENDERMAN_EYE_HEIGHT, 0));
  f.tick();
  f.flags(mine, { staredAt: true });
  f.tick();
  f.lookAt(new Vec3(20, 64, 0.5));
  f.flags(mine, { creepy: true });
  f.tick();
  assert.equal(angryAtBot(f.bot, mine), true, "the bot's stare");
  // Latched: the look gone off it long since, still the bot's while stared_at stays.
  assert.equal(angerBook(f.bot).tied[15], true);
  // stared_at falls (its target lost): the tie goes; the flag again without it is something else's.
  f.flags(mine, { staredAt: false, creepy: false });
  f.tick();
  assert.equal(angerBook(f.bot).tied[15], undefined);
  f.flags(mine, { creepy: true });
  f.tick();
  assert.equal(angryAtBot(f.bot, mine), false);
});

test("28a2: angry at the bot lately (within ANGER_KEPT_MS): the goal that takes it again by stared_at is read the bot's, other players near or not", () => {
  const f = fake();
  f.player(51, new Vec3(20.5, 64, 0.5));
  const e = f.enderman(16, new Vec3(0.5, 64, 10.5));
  provoke(f.bot, e);
  f.tick();
  assert.ok(angerBook(f.bot).angry.includes(16));
  // Its goal takes the bot again (stared_at, then the flag) with the bot's look elsewhere and another player near.
  f.flags(e, { staredAt: true });
  f.tick();
  f.flags(e, { creepy: true });
  f.tick();
  assert.equal(angerBook(f.bot).tied[16], true);
});
