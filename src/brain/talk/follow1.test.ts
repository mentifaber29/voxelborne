// Round follow1 (docs/phases/follow1.md): the owner's word of 2026-12-14, in a game: the follow is to stay until they say
// stop; a reflex may cut its program, the following goes on. Before, a follow's program that came back "interrupted" (a
// reflex's reaction calls Body.interrupt, a death too) ended the order, and nobody was told: the bot stood where its
// flight had ended. Here: the body's own cut runs the program again; the order's own end (the owner's stop) still ends
// it, also when it comes while the next program waits for a reaction's end; every other order is as before.
// follow1b (the owner's answer the same day: out of sight for 20 s is to stay the follow's end, and the player is to
// know that the bot lost them, in a message a model writes and no fixed text): that end is told to the player through
// the voice (one short model call words it, in their language); the code's line is the call's content and its fallback.
// follow1c (the owner's "Yes, add it", translated): a follow from a boat whose row ended against the bank (the player went ashore)
// gets out of the boat and goes on on foot; before, it rowed against the bank for as long as the player stayed in view.
// follow1d (the owner's question whether the bot can gather the boat again by itself): out of the boat, it breaks the boat
// and picks its item up when nobody else sits in it (mc.dismount({ take: true })).
// Scripted LLM, fake body.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { TaskAgent } from "../agent";
import { FakeLlmClient, callTool, type FakeTurn } from "../llm/fakeClient";
import type { LlmClient, LlmRequest, UserItem } from "../llm/types";
import { MemoryStore } from "../memory/store";
import { TaskQueue } from "../tasks/queue";
import { TaskStore } from "../tasks/store";
import { fakeBody, type FakeBody, type ProgramBehaviour } from "../testing/fakeBody";
import { takesBoat } from "../../body/mount";
import { FOLLOW_LOST, followKnobs, followLostLine, orderProgram } from "./orders";
import { SAY_LINE, VOICE_SYSTEM } from "./voice";

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check: () => boolean, ms = 3000): Promise<void> {
  const deadline = Date.now() + ms;
  while (!check()) {
    if (Date.now() > deadline) throw new Error("timed out waiting");
    await sleep(10);
  }
}

function talkingBody(behaviour?: ProgramBehaviour): FakeBody & { spoken: Array<{ to: string | null; text: string }> } {
  const body = fakeBody(behaviour) as FakeBody & { spoken: Array<{ to: string | null; text: string }> };
  body.spoken = [];
  body.username = () => "Bot";
  body.speak = async (to, text) => {
    body.spoken.push({ to, text });
    body.addEvent({ type: "said", text, to });
  };
  return body;
}

/** An agent "Bot" owned by Ada. `voice`: with a profile of its own, the voice's short calls answered by these turns. */
function agentWith(chat: FakeTurn[], body: FakeBody, voice?: FakeTurn[]) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-follow1-test-"));
  const s = { memory: voice ? MemoryStore.forAgent(root, "w", "Bot", false) : MemoryStore.open(root, "w"), tasks: TaskStore.open(root, "w", "Bot"), queue: TaskQueue.open(root, "w", "Bot") };
  if (voice) fs.writeFileSync(s.memory.files!.profile, "# Profile of Bot\n\nBot is a dry, friendly miner who writes short lines in lower case.\n");
  const traces: Array<{ type: string; data: Record<string, unknown> }> = [];
  const client = new FakeLlmClient(chat);
  const voiceClient = new FakeLlmClient(voice ?? []);
  const voiceRequests: LlmRequest[] = [];
  const llm: LlmClient = {
    name: "fake:follow1",
    complete: (request) => {
      if (request.tools.length === 1 && request.tools[0].name === SAY_LINE.name) {
        voiceRequests.push(request);
        return voiceClient.complete(request);
      }
      return client.complete(request);
    }
  };
  const agent = new TaskAgent({ llm, body, ...s, owners: ["Ada"], pollMs: 15, checkIntervalMs: 10, trace: (type, data) => traces.push({ type, data }) });
  const ends = (kind: string) => traces.filter((t) => t.type === "agent_order_end" && t.data.kind === kind);
  return { agent, traces, ends, voiceRequests, ...s };
}

const isFollow = (code: string): boolean => /for \(let i = 0; i < 3000/.test(code);
/** What the body was told to stop for, without the agent's own words to its idle routine. */
const cutsOf = (body: FakeBody): string[] => body.interrupts.filter((r) => r !== "an order came" && r !== "a task came");
const order = (kind: string) => callTool("order", { player: "Ada", kind, item: null, count: null });

test("follow1: a follow's program cut by a reflex runs again and the order stays; the owner's stop ends it", async () => {
  const body = talkingBody((code, world) => (isFollow(code) ? world.sleep(5000).then(() => ({ value: { stopped: "x" } })) : { value: { done: true } }));
  const { agent, traces, ends } = agentWith([order("follow"), order("wait")], body);
  const running = agent.run();
  await until(() => agent.status().state === "idle");
  body.addEvent({ type: "heard", from: "Ada", text: "follow me", whisper: true });
  await until(() => agent.status().state === "order" && body.programs.length === 1);
  // The body's own cut, as a reaction of the reflexes sends it (reflexes.ts react: host.interrupt).
  body.interrupt("reflex flee: zombie 3 blocks away");
  await until(() => body.programs.length === 2);
  assert.equal(agent.status().state, "order", "still following");
  assert.equal(ends("follow").length, 0, "the order has not ended");
  assert.ok(isFollow(body.programs[1].code), "the follow's program again");
  const cut = traces.find((t) => t.type === "agent_order_cut");
  assert.equal(cut?.data.cuts, 1);
  assert.match(String(cut?.data.detail), /reflex flee: zombie 3 blocks away/);
  // A second cut, and a third program.
  body.interrupt("reflex surface: out of air");
  await until(() => body.programs.length === 3);
  assert.equal(agent.status().state, "order");
  body.addEvent({ type: "heard", from: "Ada", text: "stop", whisper: true });
  await until(() => ends("follow").length === 1);
  await until(() => agent.status().state === "idle");
  agent.stop();
  await running;
  assert.match(String(ends("follow")[0].data.endedBecause), /Ada said wait/);
  assert.equal(ends("follow")[0].data.cuts, 2);
  assert.equal(body.programs.length, 3, "no program after the stop");
  assert.deepEqual(cutsOf(body), ["reflex flee: zombie 3 blocks away", "reflex surface: out of air", "Ada said wait"], "the stop is told to the body once");
  assert.deepEqual(body.spoken.map((s) => s.text), ["Following you. Say stop when I should stop.", "Stopping here."], "a cut is no failure the owner is told of");
});

test("follow1: the owner's stop that comes while the next program waits for a reaction's end still ends the follow", async () => {
  const body = talkingBody((code, world) => (isFollow(code) ? world.sleep(5000).then(() => ({ value: { stopped: "x" } })) : { value: { done: true } }));
  // A real body's runProgram waits for the reflexes to let go before the program begins, and its interrupt reaches no
  // program meanwhile (Body.interrupt: false). The gate is that wait.
  const run = body.runProgram.bind(body);
  const interrupt = body.interrupt.bind(body);
  let gate: (() => void) | null = null;
  let held = false;
  let calls = 0;
  const refused: string[] = [];
  body.runProgram = async (code, options) => {
    calls += 1;
    if (calls === 2) {
      held = true;
      await new Promise<void>((resolve) => {
        gate = resolve;
      });
      held = false;
    }
    return run(code, options);
  };
  body.interrupt = (reason) => {
    if (held) {
      refused.push(reason);
      return false;
    }
    return interrupt(reason);
  };
  const { agent, ends } = agentWith([order("follow"), order("wait")], body);
  const running = agent.run();
  await until(() => agent.status().state === "idle");
  body.addEvent({ type: "heard", from: "Ada", text: "follow me", whisper: true });
  await until(() => agent.status().state === "order" && body.programs.length === 1);
  body.interrupt("reflex flee_group: 3 hostiles");
  await until(() => held);
  body.addEvent({ type: "heard", from: "Ada", text: "stop", whisper: true });
  await until(() => refused.length > 0);
  assert.equal(ends("follow").length, 0, "the order still waits in runProgram");
  const released = Date.now();
  (gate as (() => void) | null)?.();
  await until(() => ends("follow").length === 1);
  assert.ok(Date.now() - released < 2000, "ended by the watch's interrupt, not by the program's 5 s");
  await until(() => agent.status().state === "idle");
  agent.stop();
  await running;
  assert.match(String(ends("follow")[0].data.endedBecause), /Ada said wait/);
  assert.equal(body.programs.length, 2);
  assert.deepEqual(refused, ["Ada said wait"], "asked once while nothing ran");
  assert.deepEqual(cutsOf(body), ["reflex flee_group: 3 hostiles", "Ada said wait"], "and delivered once");
});

test("follow1: a follow that lost sight of the player ends as before, and a come that a reflex cut is not run again", async () => {
  let follows = 0;
  const body = talkingBody((code, world) => {
    if (isFollow(code)) {
      follows += 1;
      return { value: { stopped: FOLLOW_LOST } };
    }
    if (/mc\.goTo\(p\.position/.test(code)) return world.sleep(5000).then(() => ({ value: { arrived: 1.5 } }));
    return { value: { done: true } };
  });
  const { agent, traces, ends } = agentWith([order("follow"), order("come")], body);
  const running = agent.run();
  await until(() => agent.status().state === "idle");
  body.addEvent({ type: "heard", from: "Ada", text: "follow me", whisper: true });
  await until(() => ends("follow").length === 1);
  assert.equal(follows, 1, "out of sight: one program, the order over");
  assert.equal(ends("follow")[0].data.status, "ok");
  assert.equal(ends("follow")[0].data.cuts, undefined);
  await until(() => agent.status().state === "idle");
  // follow1b: the player is told, with where the bot is (no profile here: the code's own line).
  assert.equal(body.spoken[body.spoken.length - 1].text, "I lost sight of you and stopped following. I am at (10, 64, -4).");
  body.addEvent({ type: "heard", from: "Ada", text: "come here", whisper: true });
  await until(() => agent.status().state === "order");
  const before = body.programs.length;
  body.interrupt("reflex flee: creeper 4 blocks away");
  await until(() => ends("come").length === 1);
  await until(() => agent.status().state === "idle");
  agent.stop();
  await running;
  assert.equal(body.programs.length, before, "a come is one program");
  assert.equal(ends("come")[0].data.status, "interrupted");
  assert.equal(traces.filter((t) => t.type === "agent_order_cut").length, 0);
  assert.match(body.spoken[body.spoken.length - 1].text, /^I could not get to you: aborted: the program was interrupted: reflex flee: creeper 4 blocks away$/);
});

test("follow1b: the follow's program names its own end, and the line for it says where the bot is, or that it died", () => {
  assert.ok(orderProgram({ player: "Ada", kind: "follow" }).includes(`return { stopped: ${JSON.stringify(FOLLOW_LOST)} };`));
  assert.equal(followLostLine({ x: 10.5, y: 64, z: -3.5 }, false), "I lost sight of you and stopped following. I am at (10, 64, -4).");
  assert.equal(followLostLine({ x: -0.2, y: 70.9, z: 8 }, true), "I died while following you and came back at (-1, 70, 8), out of sight of you: I stopped following.");
});

test("follow1b: with a profile the lost follow is told in words a model writes: one short call of the voice, its content the code's line, the owner's last words with it", async () => {
  const body = talkingBody((code) => (isFollow(code) ? { value: { stopped: FOLLOW_LOST } } : { value: { done: true } }));
  const { agent, ends, voiceRequests } = agentWith([order("follow")], body, [
    callTool("say_line", { line: "en ello, dime para cuando quieras que pare" }),
    (request) => {
      assert.equal(request.system, VOICE_SYSTEM);
      const text = (request.items[0] as UserItem).text;
      assert.match(text, /The line for Ada, as the program wrote it: "I lost sight of you and stopped following\. I am at \(10, 64, -4\)\."/);
      assert.match(text, /What Ada last wrote to the player, oldest first:\n- "sígueme ahora"/);
      return callTool("say_line", { line: "te he perdido, estoy en 10 64 -4 y espero aquí" });
    }
  ]);
  const running = agent.run();
  await until(() => agent.status().state === "idle");
  body.addEvent({ type: "heard", from: "Ada", text: "sígueme ahora", whisper: true });
  await until(() => ends("follow").length === 1 && body.spoken.length === 2);
  await until(() => agent.status().state === "idle");
  agent.stop();
  await running;
  assert.equal(voiceRequests.length, 2, "the ack and the lost follow, a call each");
  assert.deepEqual(body.spoken, [
    { to: "Ada", text: "en ello, dime para cuando quieras que pare" },
    { to: "Ada", text: "te he perdido, estoy en 10 64 -4 y espero aquí" }
  ]);
});

test("follow1b: a follow a death cut, the player out of sight after it: the line says the bot died; a follow its owner stopped says nothing of the kind", async () => {
  let runs = 0;
  const body = talkingBody((code, world) => {
    if (!isFollow(code)) return { value: { done: true } };
    runs += 1;
    // The first program is cut by the body's death; the second finds no player.
    if (runs === 1) return { status: "interrupted", error: { code: "aborted", message: "the program was interrupted: the bot died" }, death: { position: { x: 80, y: 30, z: 80 }, dimension: "overworld", carried: {} } };
    if (runs === 2) return { value: { stopped: FOLLOW_LOST } };
    return world.sleep(5000).then(() => ({ value: { stopped: "x" } }));
  });
  const { agent, ends } = agentWith([order("follow"), order("follow"), order("wait")], body);
  const running = agent.run();
  await until(() => agent.status().state === "idle");
  body.addEvent({ type: "heard", from: "Ada", text: "follow me", whisper: true });
  await until(() => ends("follow").length === 1);
  await until(() => agent.status().state === "idle");
  assert.equal(ends("follow")[0].data.cuts, 1);
  assert.equal(body.spoken[body.spoken.length - 1].text, "I died while following you and came back at (10, 64, -4), out of sight of you: I stopped following.");
  body.addEvent({ type: "heard", from: "Ada", text: "follow me again", whisper: true });
  await until(() => agent.status().state === "order" && runs === 3);
  body.addEvent({ type: "heard", from: "Ada", text: "stop", whisper: true });
  await until(() => ends("follow").length === 2);
  await until(() => agent.status().state === "idle");
  agent.stop();
  await running;
  assert.equal(body.spoken.filter((s) => /lost sight|died while following/.test(s.text)).length, 1, "the owner's stop is no lost follow");
});

/** The follow's program run against a made-up `mc`: the player 30 blocks off for `sightings` looks, then gone. */
async function runFollow(seat: { steer?: "row" | "ride" } | null, firstWalk: { code: string; message: string } | null, sightings = 6) {
  const calls: string[] = [];
  let riding = seat;
  let looks = 0;
  let walks = 0;
  const mc = {
    nearbyEntities: () => (looks++ < sightings ? [{ name: "Ada", distance: 30, position: { x: 30, y: 64, z: 0 } }] : []),
    goTo: async () => {
      walks += 1;
      calls.push(riding ? `goTo from the ${riding.steer ?? "bare"} seat` : "goTo on foot");
      if (walks === 1 && firstWalk) throw Object.assign(new Error(firstWalk.message), firstWalk);
      return { position: { x: 0, y: 64, z: 0 } };
    },
    observe: () => ({ riding }),
    dismount: async (options?: { take?: boolean }) => {
      calls.push(options?.take ? "dismount, the boat taken" : "dismount");
      riding = null;
      return options?.take ? { left: "oak_boat", took: true, text: "took the oak_boat along" } : { left: "oak_boat" };
    },
    wait: async (ms: number) => {
      calls.push(`wait ${ms}`);
    }
  };
  const logs: string[] = [];
  const AsyncFunction = Object.getPrototypeOf(async () => undefined).constructor as new (...args: string[]) => (...args: unknown[]) => Promise<unknown>;
  const result = await new AsyncFunction("mc", "log", orderProgram({ player: "Ada", kind: "follow" }))(mc, (...parts: unknown[]) => logs.push(parts.join(" ")));
  return { calls: calls.slice(0, 4), logs, result, seated: riding !== null };
}

test("follow1c: a boat's row that ends against the bank: out of the boat and on on foot; anything else stays as it was", async () => {
  const bank = { code: "unreachable", message: "rowed the oak_boat 9 blocks to the bank at (6, 64, -4), 8 blocks short of the place, which is not on this water" };
  const rowed = await runFollow({ steer: "row" }, bank);
  assert.deepEqual(rowed.calls, ["goTo from the row seat", "dismount, the boat taken", "goTo on foot", "goTo on foot"], "no wait between the bank and the walk");
  assert.equal(rowed.seated, false);
  assert.match(rowed.logs.join(" | "), /follow unreachable rowed the oak_boat 9 blocks to the bank.* \| follow out of the oak_boat, on foot from here; took the oak_boat along/);
  assert.deepEqual(rowed.result, { stopped: FOLLOW_LOST }, "and the follow's own end as before, once the player is gone");

  // A row that only ran out of its 15 s goes on rowing; a horse whose way ends keeps its rider; on foot nothing gets off.
  const slow = await runFollow({ steer: "row" }, { code: "timeout", message: "rowed the oak_boat 40 blocks in the time given" });
  assert.deepEqual(slow.calls, ["goTo from the row seat", "wait 500", "goTo from the row seat", "goTo from the row seat"]);
  assert.equal(slow.seated, true);
  const horse = await runFollow({ steer: "ride" }, { code: "unreachable", message: "rode the horse 12 blocks; its way ends 9 blocks short of the place: water" });
  assert.deepEqual(horse.calls, ["goTo from the ride seat", "wait 500", "goTo from the ride seat", "goTo from the ride seat"]);
  assert.equal(horse.seated, true, "the horse is not left behind");
  const foot = await runFollow(null, { code: "unreachable", message: "no path" });
  assert.deepEqual(foot.calls, ["goTo on foot", "wait 500", "goTo on foot", "goTo on foot"]);

  // follow1d's knob off: out of the boat as follow1c had it, the boat left.
  followKnobs.take = false;
  try {
    const left = await runFollow({ steer: "row" }, bank);
    assert.deepEqual(left.calls, ["goTo from the row seat", "dismount", "goTo on foot", "goTo on foot"]);
    assert.match(left.logs.join(" | "), /follow out of the oak_boat, on foot from here$/);
  } finally {
    followKnobs.take = true;
  }
  // What is taken along: a boat or raft that is still there with nobody in it, and only when asked.
  assert.equal(takesBoat({ take: true, boat: true, there: true, others: 0 }), true);
  assert.equal(takesBoat({ take: true, boat: true, there: true, others: 1 }), false, "someone sits in it");
  assert.equal(takesBoat({ take: true, boat: false, there: true, others: 0 }), false, "a minecart, an animal");
  assert.equal(takesBoat({ take: true, boat: true, there: false, others: 0 }), false);
  assert.equal(takesBoat({ take: false, boat: true, there: true, others: 0 }), false, "mc.dismount() as before");

  // The knob off: the line before the round (the row against the bank again and again).
  followKnobs.ashore = false;
  try {
    const line = await runFollow({ steer: "row" }, bank);
    assert.deepEqual(line.calls, ["goTo from the row seat", "wait 500", "goTo from the row seat", "goTo from the row seat"]);
    assert.equal(line.seated, true);
    assert.doesNotMatch(orderProgram({ player: "Ada", kind: "follow" }), /dismount/);
  } finally {
    followKnobs.ashore = true;
  }
});
