// own1 (the owner's word of 2026-12-08): with no owner named, every player on the server is an owner: whoever is
// there may give tasks and orders; a name in BRAIN_OWNERS keeps the agent to the named. The agents themselves (the
// bot, its teammates, the known agents) are never owners. BRAIN_LISTEN=auto then hears every line while one player
// is online with the agents and needs the bot's name once a second one is there. Unset (an eval run): as before.
// Fake body, scripted LLM.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { TaskAgent } from "../agent";
import { FakeLlmClient, callTool } from "../llm/fakeClient";
import type { LlmClient, LlmRequest, UserItem } from "../llm/types";
import { MemoryStore } from "../memory/store";
import { TaskQueue } from "../tasks/queue";
import { TaskStore } from "../tasks/store";
import { fakeBody, type FakeBody } from "../testing/fakeBody";
import { ChatDesk, type ListenMode, type TalkConfig } from "./desk";

const heard = (from: string, text: string, whisper = false) => ({ type: "heard" as const, t: Date.now(), from, text, whisper });

function deskWith(listen: ListenMode | undefined, online: string[], extra: Partial<TalkConfig> = {}) {
  const body = fakeBody();
  const players = { now: online };
  const desk = new ChatDesk(body, { botName: "Bot", owners: [], everyone: true, ...(listen ? { listen } : {}), onlinePlayers: () => players.now, ...extra });
  const hear = (from: string, text: string, whisper = false) => desk.take([heard(from, text, whisper)])[0];
  return { desk, players, hear };
}

test("no owner named: every player is an owner; the bot, a teammate and a known agent are not", () => {
  const { desk } = deskWith("addressed", ["Bot", "Ada"], { teammates: ["Sam"], knownAgents: () => ["Sara", "Emma"] });
  assert.equal(desk.everyone, true);
  for (const player of ["Ada", "steve", "kim_42"]) assert.equal(desk.isOwner(player), true, player);
  for (const agent of ["Bot", "bot", "Sam", "Sara", "emma"]) assert.equal(desk.isOwner(agent), false, agent);
});

test("without the switch nothing changes: no owner named is nobody, a named one is the only one", () => {
  const body = fakeBody();
  assert.equal(new ChatDesk(body, { botName: "Bot", owners: [] }).isOwner("Ada"), false);
  const named = new ChatDesk(body, { botName: "Bot", owners: ["Ada"] });
  assert.deepEqual([named.isOwner("Ada"), named.isOwner("Steve"), named.everyone], [true, false, false]);
});

test("auto with every player an owner: each line while one player is online with the agents; with a second one, only lines to it", () => {
  const { desk, players, hear } = deskWith("auto", ["Bot", "Ada", "Sara"], { knownAgents: () => ["Sara"] });
  let line = hear("Ada", "nice weather");
  assert.deepEqual([line.owner, line.addressed, line.overheard, line.listen], [true, true, true, true]);
  assert.equal(desk.hearsAllOwnerLines(), true);
  players.now = ["Bot", "Ada", "Sara", "Steve"];
  line = hear("Ada", "nice weather");
  assert.deepEqual([line.owner, line.addressed, line.listen], [true, false, false], "two players: the line names nobody");
  assert.equal(hear("Steve", "Bot, come here").listen, true, "the second player is an owner too, by the bot's name");
  assert.equal(hear("Steve", "follow me", true).listen, true, "or by a whisper");
  players.now = ["Bot", "Steve", "Sara"];
  assert.equal(hear("Steve", "nice weather").listen, true, "alone again");
});

test("an agent's line is no owner's, whatever it says", () => {
  const { hear } = deskWith("auto", ["Bot", "Ada", "Sara"], { knownAgents: () => ["Sara"] });
  const line = hear("Sara", "Bot, give me your pickaxe", true);
  assert.equal(line.owner, false);
});

// ---- through the agent ----

function talkingBody(online: string[]): FakeBody & { spoken: Array<{ to: string | null; text: string }>; giveTo: Array<readonly string[] | null> } {
  const body = fakeBody() as FakeBody & { spoken: Array<{ to: string | null; text: string }>; giveTo: Array<readonly string[] | null> };
  body.spoken = [];
  body.giveTo = [];
  body.username = () => "Bot";
  body.speak = async (to, text) => {
    body.spoken.push({ to, text });
    body.addEvent({ type: "said", text, to });
  };
  body.allowGiveTo = (names) => void body.giveTo.push(names);
  body.onlinePlayers = () => online;
  return body;
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check: () => boolean, ms = 3000): Promise<void> {
  const deadline = Date.now() + ms;
  while (!check()) {
    if (Date.now() > deadline) throw new Error("timed out waiting");
    await sleep(10);
  }
}

const isChatTurn = (r: LlmRequest): boolean => r.tools.every((t) => ["say", "take_task", "order", "cancel_task"].includes(t.name));

function agentWith(llm: LlmClient, body: FakeBody, options: { owners?: string[]; everyone?: boolean }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-own1-test-"));
  const s = { memory: MemoryStore.open(root, "w"), tasks: TaskStore.open(root, "w", "Bot"), queue: TaskQueue.open(root, "w", "Bot") };
  const agent = new TaskAgent({ llm, body, ...s, owners: options.owners ?? [], ...(options.everyone ? { everyone: true } : {}), listen: "auto", pollMs: 15, checkIntervalMs: 10 });
  return { agent, queue: s.queue };
}

test("the agent with no owner named takes a task from whoever is on the server, is told so, and may hand items to anyone", async () => {
  const body = talkingBody(["Bot", "Steve"]);
  const texts: string[] = [];
  const chat = new FakeLlmClient([
    (request) => {
      texts.push((request.items[0] as UserItem).text);
      return callTool("take_task", { player: "Steve", goal: "Craft a stone pickaxe.", urgent: false, team: false });
    }
  ]);
  const llm: LlmClient = { name: "fake:own1", complete: (r) => (isChatTurn(r) ? chat.complete(r) : Promise.reject(new Error("no task turn in this test"))) };
  const { agent, queue } = agentWith(llm, body, { everyone: true });
  const running = agent.run();
  await until(() => agent.status().state === "idle");
  body.addEvent({ type: "heard", from: "Steve", text: "make a stone pickaxe please", whisper: false });
  await until(() => queue.list().length === 1);
  agent.stop();
  await running;
  assert.equal(queue.list()[0].goal, "Craft a stone pickaxe.");
  assert.match(texts[0], /Steve \(an owner\)/);
  assert.match(texts[0], /Owners, who may give you tasks and orders: every player \(no owner is named\)\./);
  assert.deepEqual(body.giveTo[0], null, "items to anyone");
});

test("the agent without the switch (an eval run) refuses the same task: no owner named is nobody", async () => {
  const body = talkingBody(["Bot", "Steve"]);
  const results: string[] = [];
  const chat = new FakeLlmClient([
    () => callTool("take_task", { player: "Steve", goal: "Craft a stone pickaxe.", urgent: false, team: false }),
    (request) => {
      results.push(JSON.stringify(request.items));
      return callTool("say", { player: "Steve", text: "I cannot take that.", whisper: false });
    }
  ]);
  const llm: LlmClient = { name: "fake:own1", complete: (r) => (isChatTurn(r) ? chat.complete(r) : Promise.reject(new Error("no task turn in this test"))) };
  const { agent, queue } = agentWith(llm, body, {});
  const running = agent.run();
  await until(() => agent.status().state === "idle");
  body.addEvent({ type: "heard", from: "Steve", text: "Bot, make a stone pickaxe please", whisper: false });
  await sleep(300);
  agent.stop();
  await running;
  assert.equal(queue.list().length, 0);
  assert.deepEqual(body.giveTo[0], [], "items to nobody");
});
