// Round 21h on a test server (docs/phases/21h.md), the owner's word of 2026-12-06: the agent's memory is the world's, not the
// server's; and a new world has a random seed. Two worlds on one port, one after the other, as `npm run agent` meets them
// (cli.ts: the bot joins, the world told by its login, src/core/worldSeen.ts; then enterWorld, src/brain/memory/worlds.ts):
//   A     the test server as the runner made it (the tests' seed, mcagent-eval): a place saved in its memory.
//   B     the same server and port, its world moved aside and the server started again with no seed (SEED="", as compose gives
//         every server whose MC_SEED is empty, and as the supervisor's reset of a server with no seed does): a random world,
//         though the data's server.properties said mcagent-eval (read there); a new key, A's place not seen, B's saved.
//   A2    B's world deleted (this test's own), A's world back, the server started with the tests' seed again: the same key as A,
//         A's place there, B's not.
// 21h2 (docs/phases/21h2.md, the owner's word): a helper saved in each world too; the helpers are no world's, so A's is there in B
// and both are there in A2, while the places stay each world's.
// The test leaves the server as the runner had it (the tests' seed, easy, A's world), also when it fails on the way: a finally
// puts A's world back. Its own memory root is a temporary directory; nothing of BRAIN_MEMORY_DIR is touched.
// Run with: npm run test:file -- --keep src/brain/memory/worlds21h.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { hashedSeedOf, waitWorldSeen, type WorldSeen } from "../../core/worldSeen";
import { loadEvalConfig } from "../../eval/config";
import { connectBot, disconnect } from "../../eval/runner";
import { COMPOSE_FILE, mainCheckout, systemDocker } from "../../server/dockerPool";
import { TEST_SEED } from "../../server/pool";
import { stopTestServer, testComposeEnv, testDataDir, testServer, testServerForGamePort, type TestServer } from "../../server/testServers";
import { MemoryStore } from "./store";
import { enterWorld, readRegistry, serverName, type Entered } from "./worlds";

const BOT = "Worlds21h";
const ASIDE = "world.21h-a";

function measure(step: string, data: Record<string, unknown>): void {
  console.log(`MEASURE worlds21h ${step} ${JSON.stringify(data)}`);
}

/** A rename tried again for a few seconds: Windows holds a file for a moment after the server's stop. */
async function move(from: string, to: string): Promise<void> {
  for (let tries = 0; ; tries++) {
    try {
      fs.renameSync(from, to);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code ?? "";
      if (tries >= 40 || !["EPERM", "EBUSY", "EACCES"].includes(code)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
}

function levelSeedLine(dataDir: string): string | null {
  try {
    return fs.readFileSync(path.join(dataDir, "server.properties"), "utf8").split(/\r?\n/).filter((l) => l.startsWith("level-seed=")).pop() ?? null;
  } catch {
    return null;
  }
}

test("21h: two worlds on one port, one after the other: each its own memory, the first one's places back with it", { timeout: 30 * 60 * 1000 }, async () => {
  const config = loadEvalConfig();
  const t = testServerForGamePort(config.mcPort);
  assert.ok(t !== null, `not a test server's port: ${config.mcPort}`);
  const server: TestServer = testServer(t);
  const root = await mainCheckout();
  const dataDir = testDataDir(root, server);
  const world = path.join(dataDir, "world");
  const aside = path.join(dataDir, ASIDE);
  assert.ok(fs.existsSync(world), `the test server's world is at ${world}`);
  assert.ok(!fs.existsSync(aside), `${aside} is left from a run before: look at it first`);
  const memoryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "worlds21h-"));
  const where = serverName(config.mcHost, config.mcPort);
  const testsSeed = hashedSeedOf(TEST_SEED);

  const up = async (seed: string): Promise<number> => {
    const started = Date.now();
    await systemDocker(["compose", "-f", COMPOSE_FILE, "-p", server.project, "up", "-d", "--wait", "--wait-timeout", "900"], {
      env: testComposeEnv(process.env, server, dataDir, { seed, difficulty: "easy" }),
      timeoutMs: 960000
    });
    return Math.round((Date.now() - started) / 1000);
  };
  const down = (): Promise<void> => stopTestServer(systemDocker, server, root, process.env);

  /** One join: the world as the client is told it, the memory it opens, what is in it; a place and (21h2) a helper saved when asked. */
  const visit = async (step: string, save: string | null, helper: string | null = null): Promise<{ seen: WorldSeen; entered: Entered; places: string[]; helpers: string[] }> => {
    let bot: Bot | null = null;
    try {
      bot = await connectBot({ ...config, botUsername: BOT });
      const seen = await waitWorldSeen(bot, 10000);
      const entered = enterWorld(memoryRoot, where, seen, { seeds: [] });
      const memory = MemoryStore.forAgent(memoryRoot, entered.key, BOT, false);
      const places = memory.places.map((p) => p.name);
      const helpers = memory.helpers.map((h) => h.name);
      if (save) {
        const p = bot.entity.position;
        memory.savePlace({ name: save, kind: "base", position: { x: p.x, y: p.y, z: p.z }, dimension: "overworld" });
      }
      if (helper) memory.saveHelper(helper, `saved in ${step}`, "async () => mc.inventory()");
      measure(step, { hashedSeed: seen.hashedSeed, age: seen.age, key: entered.key, isNew: entered.isNew, previous: entered.previous, places, saved: save, helpers, savedHelper: helper });
      return { seen, entered, places, helpers };
    } finally {
      await disconnect(bot);
    }
  };

  // A: the tests' world, as the runner made it.
  const a = await visit("A", "home of A", "helperOfA");
  assert.equal(a.seen.hashedSeed, testsSeed, "the runner's server has the tests' world");
  assert.ok(a.seen.age !== null && a.seen.age > 0);
  assert.equal(a.entered.isNew, true);
  assert.equal(a.entered.key, `world-${testsSeed}`);
  assert.deepEqual(a.places, []);
  assert.deepEqual(a.helpers, []);
  measure("A-properties", { line: levelSeedLine(dataDir) });

  let b: Awaited<ReturnType<typeof visit>> | null = null;
  try {
    // B: the same port, a new world with no seed.
    await down();
    await move(world, aside);
    const seconds = await up("");
    measure("B-start", { seconds, properties: levelSeedLine(dataDir) });
    b = await visit("B", "home of B", "helperOfB");
  } finally {
    // A's world back, whatever happened: the server as the runner had it.
    if (fs.existsSync(aside)) {
      await down();
      if (fs.existsSync(world)) fs.rmSync(world, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
      await move(aside, world);
      const seconds = await up(TEST_SEED);
      measure("A2-start", { seconds, properties: levelSeedLine(dataDir) });
    }
  }
  assert.ok(b);
  assert.notEqual(b.seen.hashedSeed, null);
  assert.notEqual(b.seen.hashedSeed, testsSeed, "no seed is a random world, also on data whose server.properties said mcagent-eval");
  assert.equal(b.entered.isNew, true);
  assert.notEqual(b.entered.key, a.entered.key);
  assert.equal(b.entered.previous, a.entered.key);
  assert.deepEqual(b.places, [], "the first world's places are not seen in the second");
  assert.deepEqual(b.helpers, ["helperOfA"], "21h2: the first world's helper is there in the second");

  // A2: the first world back on the same port.
  const a2 = await visit("A2", null);
  assert.equal(a2.seen.hashedSeed, testsSeed);
  assert.ok((a2.seen.age ?? 0) >= (a.seen.age ?? 0), "the same world: its age went on");
  assert.equal(a2.entered.isNew, false);
  assert.equal(a2.entered.key, a.entered.key);
  assert.equal(a2.entered.previous, b.entered.key);
  assert.deepEqual(a2.places, ["home of A"], "the first world's places back with it, the second's not");
  assert.deepEqual(a2.helpers, ["helperOfA", "helperOfB"], "21h2: the helpers of both worlds");
  const reg = readRegistry(memoryRoot);
  assert.deepEqual(reg.worlds.map((w) => w.key).sort(), [a.entered.key, b.entered.key].sort());
  assert.equal(reg.servers[where]?.world, a.entered.key);
  measure("registry", { worlds: reg.worlds.map((w) => ({ key: w.key, age: w.age, servers: w.servers })) });
  fs.rmSync(memoryRoot, { recursive: true, force: true });
});
