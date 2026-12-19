import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { test } from "node:test";
import { stopInOrder, type Started } from "./upStop";

/** A child that prints "ready" once its handlers stand. */
async function child(code: string): Promise<ChildProcess> {
  const c = spawn(process.execPath, ["-e", `${code}; console.log("ready"); setInterval(() => {}, 1000);`], { stdio: ["ignore", "pipe", "inherit"] });
  await once(c.stdout!, "data");
  return c;
}

const exitOf = async (c: ChildProcess): Promise<{ code: number | null; signal: NodeJS.Signals | null }> => {
  if (c.exitCode === null && c.signalCode === null) await once(c, "exit");
  return { code: c.exitCode, signal: c.signalCode };
};

const skip = process.platform === "win32" ? "no signals on Windows" : false;

test("ct44: the agent ends in order on its interrupt before the services are told to end", { skip }, async () => {
  // The agent takes a moment for its stop (its session, the lock) and says when it is through.
  const agent = await child(`process.on("SIGINT", () => setTimeout(() => process.exit(0), 300)); process.on("SIGTERM", () => process.exit(99))`);
  const planner = await child(`process.on("SIGTERM", () => process.exit(7))`);
  const order: string[] = [];
  agent.once("exit", () => order.push("agent"));
  planner.once("exit", () => order.push("planner"));
  // Started in this order by `up`: the agent first, the planner after it.
  const children: Started[] = [
    { name: "agent", child: agent, interrupts: true },
    { name: "planner", child: planner, interrupts: false }
  ];
  await stopInOrder(children, { times: { orderlyMs: 5000, termMs: 5000 } });
  assert.deepEqual(await exitOf(agent), { code: 0, signal: null }, "its own stop ran to its end: no SIGTERM cut it");
  assert.deepEqual(await exitOf(planner), { code: 7, signal: null });
  assert.deepEqual(order, ["planner", "agent"], "last started, first stopped");
});

test("ct44: a child that does not end in its time is told harder, then killed; a second Ctrl-C ends the waiting", { skip }, async () => {
  const slow = await child(`process.on("SIGINT", () => {})`);
  const said: string[] = [];
  await stopInOrder([{ name: "agent", child: slow, interrupts: true }], { times: { orderlyMs: 200, termMs: 2000 }, say: (l) => said.push(l) });
  assert.deepEqual(await exitOf(slow), { code: null, signal: "SIGTERM" });
  assert.match(said.join("\n"), /agent did not end within 0 s of its stop/);

  const deaf = await child(`process.on("SIGINT", () => {}); process.on("SIGTERM", () => {})`);
  const began = Date.now();
  await stopInOrder([{ name: "agent", child: deaf, interrupts: true }], { times: { orderlyMs: 60_000, termMs: 60_000 }, hurry: new Promise((r) => setTimeout(r, 150)) });
  assert.deepEqual(await exitOf(deaf), { code: null, signal: "SIGKILL" });
  assert.ok(Date.now() - began < 5000, "no waiting after the second Ctrl-C");
});

test("ct44: a child that has ended is left alone", { skip }, async () => {
  const gone = await child(`setTimeout(() => process.exit(0), 10)`);
  await exitOf(gone);
  await stopInOrder([{ name: "/v1", child: gone, interrupts: false }], { times: { orderlyMs: 100, termMs: 100 } });
  assert.equal(gone.exitCode, 0);
});
