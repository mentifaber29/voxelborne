// The owner's rule of 2026-11-18 evening: a plain click, then the cell set to the exact state by command.
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseBlockState } from "./blockState";
import { commandStateSetter, setStateSetting, setblockCommand, stateSetterFor } from "./stateSetter";

test("the setblock command: the whole state, in the bot's dimension, replace", () => {
  assert.equal(
    setblockCommand({ x: -15485, y: 65, z: -17741 }, parseBlockState("oak_stairs[facing=east,half=bottom,shape=straight,waterlogged=false]")),
    "execute in minecraft:overworld run setblock -15485 65 -17741 minecraft:oak_stairs[facing=east,half=bottom,shape=straight,waterlogged=false] replace"
  );
  assert.equal(setblockCommand({ x: 1, y: 2, z: 3 }, parseBlockState("minecraft:cobblestone"), "minecraft:the_nether"), "execute in minecraft:the_nether run setblock 1 2 3 minecraft:cobblestone replace");
});

test("nothing but a state gets into the command", () => {
  assert.throws(() => setblockCommand({ x: 1, y: 2, z: 3 }, { name: "stone replace\nop Mallory", properties: {} }), /not a block name/);
  assert.throws(() => setblockCommand({ x: 1, y: 2, z: 3 }, { name: "oak_stairs", properties: { facing: "east] replace\nop x" } }), /not a block property/);
  assert.throws(() => setblockCommand({ x: 1.5, y: 2, z: 3 }, { name: "stone", properties: {} }), /not a block position/);
  assert.throws(() => setblockCommand({ x: 1, y: 2, z: 3 }, { name: "stone", properties: {} }, "overworld run op x"), /not a dimension/);
});

test("the server's answer: changed or the same is done, anything else an error", async () => {
  const sent: string[] = [];
  const answer = { text: "Changed the block at 1, 2, 3" };
  const set = commandStateSetter(async (command) => {
    sent.push(command);
    return answer.text;
  });
  await set({ x: 1, y: 2, z: 3 }, parseBlockState("oak_door[facing=south,half=lower,hinge=left,open=false,powered=false]"));
  assert.match(sent[0]!, /setblock 1 2 3 minecraft:oak_door\[facing=south,half=lower,hinge=left,open=false,powered=false\] replace$/);
  answer.text = "Could not set the block";
  await set({ x: 1, y: 2, z: 3 }, parseBlockState("stone"));
  answer.text = "That position is not loaded";
  await assert.rejects(set({ x: 1, y: 2, z: 3 }, parseBlockState("stone")), /not loaded/);
});

test("BUILD_SET_STATE and the setter for a bot: off, no password, or a bot whose server is not known", async () => {
  assert.equal(setStateSetting({}), "on");
  assert.equal(setStateSetting({ BUILD_SET_STATE: "off" }), "off");
  assert.throws(() => setStateSetting({ BUILD_SET_STATE: "maybe" }), /on or off/);
  const bot = { _client: {} } as never;
  assert.equal(stateSetterFor(bot, { BUILD_SET_STATE: "off", RCON_PASSWORD: "x" }), null);
  assert.equal(stateSetterFor(bot, { RCON_PASSWORD: "" }), null, "no RCON without a password");
  // A bot with no known port: a setter, which refuses at its first use (the hands then go by look and click).
  const set = stateSetterFor(bot, { RCON_PASSWORD: "x" });
  assert.ok(set);
  await assert.rejects(set({ x: 1, y: 2, z: 3 }, parseBlockState("stone")), /not known/);
});

test("the exact state at a build's end: every written property, a bare name as its default, strict", async () => {
  const { blockDataFor } = await import("./blockData");
  const { exactState } = await import("./blockState");
  const data = blockDataFor();
  const defaults = (name: string) => data.defaults?.(name) ?? null;
  assert.deepEqual(defaults("spruce_stairs"), { facing: "north", half: "bottom", shape: "straight", waterlogged: "false" });
  assert.deepEqual(defaults("oak_log"), { axis: "y" });
  assert.deepEqual(defaults("stone"), {});
  // The game made it an outer corner when its neighbour went in; the schematic says straight.
  assert.deepEqual(
    exactState(parseBlockState("oak_stairs[facing=east,half=bottom,shape=straight]"), parseBlockState("oak_stairs[facing=east,half=bottom,shape=outer_left,waterlogged=false]"), defaults),
    parseBlockState("oak_stairs[facing=east,half=bottom,shape=straight,waterlogged=false]")
  );
  // A bare stair is vanilla's default, as a viewer draws it.
  assert.deepEqual(
    exactState(parseBlockState("spruce_stairs"), parseBlockState("spruce_stairs[facing=west,half=top,shape=inner_left,waterlogged=false]"), defaults),
    parseBlockState("spruce_stairs[facing=north,half=bottom,shape=straight,waterlogged=false]")
  );
  // As it is already, another block, a bare pane (its sides stay the game's), a bare door (half unknown): nothing.
  assert.equal(exactState(parseBlockState("oak_stairs[facing=east,half=bottom,shape=straight]"), parseBlockState("oak_stairs[facing=east,half=bottom,shape=straight,waterlogged=false]"), defaults), null);
  assert.equal(exactState(parseBlockState("oak_stairs[facing=east]"), parseBlockState("oak_planks"), defaults), null);
  assert.equal(exactState(parseBlockState("glass_pane"), parseBlockState("glass_pane[east=true,north=false,south=false,west=true,waterlogged=false]"), defaults), null);
  assert.equal(exactState(parseBlockState("oak_door"), parseBlockState("oak_door[facing=east,half=upper,hinge=right,open=false,powered=false]"), defaults), null);
  assert.match(setblockCommand({ x: 1, y: 2, z: 3 }, parseBlockState("oak_stairs[facing=east,shape=straight]"), "overworld", true), / strict$/);
});

test("one RCON connection per server for the whole process: two bots' channels share it, one command at a time (vanilla RCON's one reply buffer)", async () => {
  const { sharedChannel } = await import("./stateSetter");
  let connections = 0;
  let inFlight = 0;
  let most = 0;
  const fake = (async () => {
    connections += 1;
    let queue: Promise<unknown> = Promise.resolve();
    return {
      unref: () => undefined,
      close: () => undefined,
      send: (command: string) => {
        const run = queue.then(async () => {
          inFlight += 1;
          most = Math.max(most, inFlight);
          await new Promise((r) => setTimeout(r, 5));
          inFlight -= 1;
          return `ok ${command}`;
        });
        queue = run.catch(() => undefined);
        return run;
      }
    };
  }) as never;
  const a = sharedChannel("127.0.0.1", 65001, "pw", undefined, fake);
  const b = sharedChannel("127.0.0.1", 65001, "pw", undefined, fake);
  assert.equal(a, b, "one channel for the server");
  const answers = await Promise.all([a("one"), b("two"), a("three")]);
  assert.deepEqual(answers, ["ok one", "ok two", "ok three"]);
  assert.equal(connections, 1);
  assert.equal(most, 1, "never two at once");
  assert.notEqual(sharedChannel("127.0.0.1", 65002, "pw", undefined, fake), a, "another server, another channel");
});

test("ct10: a server that is gone is not asked again at once, and one command that gets through ends the wait", async () => {
  const { sharedChannel, retryPauseMs, RETRY_PAUSE_MS, RETRY_PAUSE_MAX_MS } = await import("./stateSetter");
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 40].map(retryPauseMs), [0, RETRY_PAUSE_MS, 500, 1000, 2000, RETRY_PAUSE_MAX_MS, RETRY_PAUSE_MAX_MS, RETRY_PAUSE_MAX_MS]);

  let up = false;
  let connects = 0;
  const fake = (async () => {
    connects += 1;
    if (!up) throw new Error("connect ECONNREFUSED 127.0.0.1:65003");
    return { unref: () => undefined, close: () => undefined, send: async (command: string) => `ok ${command}` };
  }) as never;
  const waits: number[] = [];
  const events: Array<Record<string, unknown>> = [];
  const send = sharedChannel("127.0.0.1", 65003, "pw", (e) => events.push(e), fake, async (ms) => void waits.push(ms));

  // The run's six seconds: the hands try their cell again and again. Each try is one command.
  for (let i = 0; i < 4; i++) await assert.rejects(send("setblock"), /ECONNREFUSED/);
  assert.equal(connects, 8, "two connections a command, as before");
  assert.equal(waits.length, 3, "the first command is not held; every one after a failure is");
  assert.ok(waits[0]! > 0 && waits[0]! <= RETRY_PAUSE_MS, `waited ${waits[0]} ms`);
  assert.ok(waits[1]! > RETRY_PAUSE_MS && waits[1]! <= 500 && waits[2]! > 500 && waits[2]! <= 1000, `waits grow: ${waits.join(", ")}`);
  assert.equal(events.length, 4);
  assert.deepEqual(events.map((e) => e.failedBefore ?? 0), [0, 1, 2, 3]);

  // The relay is back: the command goes through after its wait, and the next one is not held.
  up = true;
  assert.equal(await send("one"), "ok one");
  assert.equal(waits.length, 4);
  assert.equal(await send("two"), "ok two");
  assert.equal(waits.length, 4, "no wait after a command that got through");
});
