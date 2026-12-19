// 21h (docs/phases/21h.md): the agent's memory per world. The key (the same world keeps its key, a world remade from the same
// seed gets a new one), the old per-server directories (adopted, moved aside, never deleted), the tasks that follow the
// agent into another world (21h3: only the ones given for the next join), the owner's profile that follows its bot into a world where it has none, and the queue commands
// with no bot joined (homeBeforeJoin, and the CLI itself).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { hashedSeedOf, type WorldSeen } from "../../core/worldSeen";
import { TeamBoard, type BoardTask } from "../team/board";
import { TaskQueue, isOpen, type QueuedTask } from "../tasks/queue";
import { profileText } from "./markdown";
import { MemoryStore } from "./store";
import { AGE_SLACK_TICKS, LEGACY_TICKS_PER_SECOND, WORLDS_FILE, boardTaskFollows, bringProfiles, describeEntered, enterWorld, homeBeforeJoin, matchWorld, newWorldKey, noteWorldAge, queueTaskFollows, readRegistry, serverName, writtenIn } from "./worlds";

const SERVER = serverName("127.0.0.1", 25565);
const OTHER = serverName("127.0.0.1", 25566);
const TEST_HASH = hashedSeedOf("mcagent-eval")!;
const A = "1111111111111111";
const B = "2222222222222222";
const seen = (hashedSeed: string | null, age: number | null): WorldSeen => ({ hashedSeed, age });

function tempRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "worlds21h-"));
}

/** Every file under a directory, relative, sorted. */
function filesUnder(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string, rel: string): void => {
    for (const name of fs.readdirSync(d)) {
      const at = path.join(d, name);
      if (fs.statSync(at).isDirectory()) walk(at, `${rel}${name}/`);
      else out.push(`${rel}${name}`);
    }
  };
  walk(dir, "");
  return out.sort();
}

const ticks = (): (() => Date) => {
  let t = Date.parse("2026-12-06T20:00:00Z");
  return () => new Date((t += 1000));
};

test("21h: the same world keeps its key; another seed is another world; the first world back is the first key again", () => {
  const root = tempRoot();
  const now = ticks();
  const a1 = enterWorld(root, SERVER, seen(A, 5000), { now, seeds: [] });
  assert.equal(a1.key, `world-${A}`);
  assert.equal(a1.isNew, true);
  const a2 = enterWorld(root, SERVER, seen(A, 9000), { now, seeds: [] });
  assert.deepEqual([a2.key, a2.isNew, a2.previous], [a1.key, false, null]);
  const b = enterWorld(root, SERVER, seen(B, 100), { now, seeds: [] });
  assert.deepEqual([b.key, b.isNew, b.previous], [`world-${B}`, true, a1.key]);
  const back = enterWorld(root, SERVER, seen(A, 9500), { now, seeds: [] });
  assert.deepEqual([back.key, back.isNew, back.previous], [a1.key, false, b.key]);
  const reg = readRegistry(root);
  assert.equal(reg.servers[SERVER]?.world, a1.key);
  assert.equal(reg.worlds.find((w) => w.key === a1.key)?.age, 9500);
});

test("21h: a world remade from the same seed is younger than the old one was seen: a new key; within a minute's slack it is the same", () => {
  const root = tempRoot();
  const now = ticks();
  const old = enterWorld(root, SERVER, seen(A, 200000), { now, seeds: [] });
  // Another agent of the same world read its age a moment before the first one noted it.
  assert.equal(enterWorld(root, SERVER, seen(A, 200000 - AGE_SLACK_TICKS), { now, seeds: [] }).key, old.key);
  noteWorldAge(root, old.key, 250000, now);
  const remade = enterWorld(root, SERVER, seen(A, 3000), { now, seeds: [] });
  assert.deepEqual([remade.key, remade.isNew, remade.previous], [`world-${A}-2`, true, old.key]);
  // The remade one goes on and keeps its own key; the old one's record is not touched by it.
  assert.equal(enterWorld(root, SERVER, seen(A, 4000), { now, seeds: [] }).key, remade.key);
  assert.equal(readRegistry(root).worlds.find((w) => w.key === old.key)?.age, 250000);
});

test("21h: the same seed on another server is a world of its own (two servers of one named seed are two worlds)", () => {
  const root = tempRoot();
  const now = ticks();
  const one = enterWorld(root, SERVER, seen(A, 5000), { now, seeds: [] });
  const two = enterWorld(root, OTHER, seen(A, 90000), { now, seeds: [] });
  assert.notEqual(two.key, one.key);
  assert.equal(two.isNew, true);
  assert.equal(enterWorld(root, SERVER, seen(A, 6000), { now, seeds: [] }).key, one.key);
  assert.equal(enterWorld(root, OTHER, seen(A, 90100), { now, seeds: [] }).key, two.key);
});

test("21h: the match and the key, pure", () => {
  const w = (key: string, hashedSeed: string, age: number, servers: string[], lastSeen: string) => ({ key, hashedSeed, age, servers, lastSeen, firstSeen: lastSeen });
  const reg = {
    worlds: [w("world-a", A, 10000, [SERVER], "2026-12-01T00:00:00Z"), w("world-a-2", A, 50000, [SERVER], "2026-12-02T00:00:00Z")],
    servers: { [SERVER]: { world: "world-a", at: "" } }
  };
  // Both fit an age of 90000: the server's own last one first.
  assert.equal(matchWorld(reg, SERVER, seen(A, 90000))?.key, "world-a");
  // Without a pointer to one of them: the one seen last.
  assert.equal(matchWorld({ ...reg, servers: {} }, SERVER, seen(A, 90000))?.key, "world-a-2");
  // Younger than both, past the slack: none.
  assert.equal(matchWorld(reg, SERVER, seen(A, 10000 - AGE_SLACK_TICKS - 1)), null);
  assert.equal(matchWorld(reg, SERVER, seen(A, 10000 - AGE_SLACK_TICKS))?.key, "world-a");
  // world-a-2 (50000) is too old for 20000: world-a fits, though the other was seen last.
  assert.equal(matchWorld({ ...reg, servers: {} }, SERVER, seen(A, 20000))?.key, "world-a");
  // No age came: the seed and the server decide.
  assert.equal(matchWorld(reg, SERVER, seen(A, null))?.key, "world-a");
  assert.equal(matchWorld(reg, OTHER, seen(A, 90000)), null);
  assert.equal(matchWorld(reg, SERVER, seen(B, 90000)), null);
  assert.equal(newWorldKey(A, () => false), `world-${A}`);
  assert.equal(newWorldKey(A, (k) => k === `world-${A}` || k === `world-${A}-2`), `world-${A}-3`);
  assert.equal(newWorldKey(null, () => false), "world-unknown");
});

test("21h: the queue commands with no bot joined: the server's own directory first, then the world it had last", () => {
  const root = tempRoot();
  const now = ticks();
  assert.equal(homeBeforeJoin(root, SERVER), SERVER);
  TaskQueue.open(root, homeBeforeJoin(root, SERVER), "Bob", now).add({ goal: "Craft a stone sword.", by: "cli" });
  // The first join: a directory of tasks only is the world's, whatever world it is.
  const entered = enterWorld(root, SERVER, seen(A, 100), { now, seeds: [] });
  assert.equal(entered.adopted, SERVER);
  assert.equal(fs.existsSync(path.join(root, SERVER)), false);
  assert.equal(homeBeforeJoin(root, SERVER), entered.key);
  assert.deepEqual(TaskQueue.open(root, homeBeforeJoin(root, SERVER), "Bob", now).list().map((t) => t.goal), ["Craft a stone sword."]);
});

test("21h3: of a world's open tasks only the ones given for the next join follow the agent into another world; what was begun or given there stays, with its plan, and goes on there", () => {
  const root = tempRoot();
  const now = ticks();
  const a = enterWorld(root, SERVER, seen(A, 100), { now, seeds: [] });
  const dirA = path.join(root, a.key);
  const board = TeamBoard.open(root, a.key, now);
  const posted = board.post({ goal: "Build a hut.", by: "Ada" });
  board.post({ goal: "Fetch logs for the hut.", by: "Bob", parent: posted.task.id });
  const done = board.post({ goal: "Light the road.", by: "Ada" });
  board.claim("Bob", done.task.id);
  board.end(done.task.id, "Bob", { outcome: "finished" });
  board.claim("Bob", posted.task.id);
  const queue = TaskQueue.open(root, a.key, "Bob", now);
  // The owner's game of 2026-12-14: a task of the chat, begun in this world.
  const begun = queue.add({ goal: "Build a bridge from where the player is standing across the ravine.", by: "Ada", said: "build a bridge here where I'm standing" }).task;
  queue.update(begun.id, (t) => {
    t.state = "running";
    t.startedAt = now().toISOString();
  });
  const inChat = queue.add({ goal: "Collect 10 sand at the beach.", by: "Ada", said: "get 10 sand from the beach" }).task;
  const claimed = queue.add({ goal: "Build a hut.", by: "board", board: posted.task.id }).task;
  // Typed at the command line while an agent played here: a task of this world too.
  const early = queue.add({ goal: "Craft a stone sword.", by: "cli" }).task;
  const ended = queue.add({ goal: "Eat.", by: "cli" }).task;
  queue.update(ended.id, (t) => {
    t.state = "done";
    t.outcome = "finished";
  });
  fs.mkdirSync(path.join(dirA, "plans.Bob"), { recursive: true });
  fs.writeFileSync(path.join(dirA, "plans.Bob", `${begun.id}.json`), "{}");
  fs.writeFileSync(path.join(dirA, "plans.Bob", `${ended.id}.json`), "{}");
  // A sub-agent's part stays with its parent's world.
  fs.writeFileSync(path.join(dirA, "spawn.json"), JSON.stringify({ version: 1, spawns: [{ name: "Bob_s1" }] }));
  TaskQueue.open(root, a.key, "Bob_s1", now).add({ goal: "Mine 4 iron at the parent's mine.", by: "Bob" });
  const memory = MemoryStore.open(root, a.key, now, null, "Bob");
  memory.savePlace({ name: "home", kind: "base", position: { x: 10, y: 64, z: 10 }, dimension: "overworld" });
  // The agent is seen here a last time and ends. What is given after that is given for the next join.
  noteWorldAge(root, a.key, 300, now);
  const later = queue.add({ goal: "Kill the ender dragon.", by: "cli" }).task;
  const laterOnBoard = board.post({ goal: "Get 64 iron ingots.", by: "cli" });
  fs.writeFileSync(path.join(dirA, "plans.Bob", `${later.id}.json`), "{}");
  // The world changes under the server.
  const b = enterWorld(root, SERVER, seen(B, 50), { now, seeds: [] });
  assert.equal(b.previous, a.key);
  assert.deepEqual(b.carried, [{ from: a.key, tasks: { Bob: 1 }, board: 1, stayed: 6 }], "of Bob's queue four stay, of the board the claimed task and its part");
  assert.match(describeEntered(b, root), /Open tasks that came along from world-1111111111111111: 1 of Bob, 1 on the team's board\. 6 open tasks begun or given in world-1111111111111111 stayed there and go on when an agent is in that world again\./);
  assert.deepEqual(TaskQueue.open(root, b.key, "Bob", now).list().map((t) => [t.id, t.state]), [[later.id, "waiting"]]);
  assert.deepEqual(TeamBoard.open(root, b.key, now).list().map((t) => [t.id, t.goal, t.state]), [["b1", "Get 64 iron ingots.", "open"]]);
  assert.equal(fs.existsSync(path.join(root, b.key, "plans.Bob", `${later.id}.json`)), true);
  // What stays in A: the bridge with its plan, the task of the chat, the board's claim, the task typed while an agent played, the ended one; the board's claimed task and its part; the sub-agent's part; the places.
  assert.deepEqual(TaskQueue.open(root, a.key, "Bob", now).list().map((t) => [t.id, t.state]).sort(), [[begun.id, "running"], [inChat.id, "waiting"], [claimed.id, "waiting"], [early.id, "waiting"], [ended.id, "done"]].sort());
  assert.equal(fs.existsSync(path.join(dirA, "plans.Bob", `${begun.id}.json`)), true);
  assert.deepEqual(TeamBoard.open(root, a.key, now).list().map((t) => [t.goal, t.state]), [["Build a hut.", "claimed"], ["Fetch logs for the hut.", "open"], ["Light the road.", "done"]]);
  assert.equal(laterOnBoard.task.goal, "Get 64 iron ingots.");
  assert.equal(TaskQueue.open(root, a.key, "Bob_s1", now).list().filter(isOpen).length, 1);
  assert.deepEqual(MemoryStore.open(root, b.key, now, null, "Bob").places, []);
  // A back: its tasks are there as they were left, the bridge still running; what went to B and was not begun there stays in B (it is B's now).
  const back = enterWorld(root, SERVER, seen(A, 400), { now, seeds: [] });
  assert.equal(back.key, a.key);
  assert.deepEqual(back.carried, [{ from: b.key, tasks: {}, board: 0, stayed: 2 }]);
  assert.deepEqual(TaskQueue.open(root, a.key, "Bob", now).list().map((t) => t.id).sort(), [begun.id, inChat.id, claimed.id, early.id, ended.id].sort());
  assert.deepEqual(MemoryStore.open(root, a.key, now, null, "Bob").places.map((p) => p.name), ["home"]);
});

test("21h3: which task is given for the next join, pure: never begun, no words of the game's chat, added since an agent was last seen in that world", () => {
  const since = "2026-12-14T00:09:41.111Z";
  const task = (over: Partial<QueuedTask> = {}): QueuedTask => ({ id: "t", goal: "Kill the ender dragon.", priority: "normal", addedAt: "2026-12-14T01:00:00.000Z", addedBy: "cli", state: "waiting", ...over });
  assert.equal(queueTaskFollows(task(), { since }), true);
  assert.equal(queueTaskFollows(task({ addedBy: "dashboard" }), { since }), true);
  assert.equal(queueTaskFollows(task(), { since: null }), true, "no record of the world: the rest decides");
  assert.equal(queueTaskFollows(task({ addedAt: "2026-12-13T23:34:27.000Z" }), { since }), false, "given while an agent played there");
  assert.equal(queueTaskFollows(task({ said: "build a bridge here" }), { since }), false, "a player's words in the game");
  for (const state of ["running", "set_aside", "stopped"] as const) assert.equal(queueTaskFollows(task({ state }), { since }), false, state);
  assert.equal(queueTaskFollows(task({ startedAt: "2026-12-14T01:01:00.000Z" }), { since }), false, "begun once");
  assert.equal(queueTaskFollows(task({ putAside: 1 }), { since }), false);
  assert.equal(queueTaskFollows(task({ board: "b1" }), { since }), false, "a claim of that world's board");
  const onBoard = (over: Partial<BoardTask> = {}): BoardTask => ({ id: "b1", goal: "Get 64 iron ingots.", postedBy: "cli", for: "cli", postedAt: "2026-12-14T01:00:00.000Z", state: "open", ...over });
  assert.equal(boardTaskFollows(onBoard(), { since }), true);
  assert.equal(boardTaskFollows(onBoard({ postedAt: "2026-12-13T23:00:00.000Z" }), { since }), false);
  assert.equal(boardTaskFollows(onBoard({ state: "claimed", claimedBy: "Bob" }), { since }), false);
  assert.equal(boardTaskFollows(onBoard({ parent: "b0" }), { since }), false, "a part of a task of that world");
  assert.equal(boardTaskFollows(onBoard({ source: { from: "Ada", text: "build a hut" } }), { since }), false, "a line in the game's chat");
  assert.equal(boardTaskFollows(onBoard({ tried: ["Bob"] }), { since }), false, "worked on once");
});

test("21h: a task whose goal is open in the other world already stays where it was", () => {
  const root = tempRoot();
  const now = ticks();
  const a = enterWorld(root, SERVER, seen(A, 100), { now, seeds: [] });
  const b = enterWorld(root, SERVER, seen(B, 100), { now, seeds: [] });
  const inB = TaskQueue.open(root, b.key, "Bob", now).add({ goal: "Craft a stone sword.", by: "cli" }).task;
  const inA = TaskQueue.open(root, a.key, "Bob", now).add({ goal: "craft a  stone sword.", by: "Ada" }).task;
  const back = enterWorld(root, SERVER, seen(A, 200), { now, seeds: [] });
  assert.deepEqual(back.carried, []);
  assert.deepEqual(TaskQueue.open(root, b.key, "Bob", now).list().map((t) => [t.id, t.state]), [[inB.id, "waiting"]]);
  assert.deepEqual(TaskQueue.open(root, a.key, "Bob", now).list().map((t) => [t.id, t.state]), [[inA.id, "waiting"]]);
});

/** An old per-server directory as round 20 left it: places, a journal of `worked` seconds, a queue with one open task. */
function oldDirectory(root: string, server: string, worked: number): { open: string } {
  const now = ticks();
  const memory = MemoryStore.open(root, server, now, "Bob", "Bob");
  memory.savePlace({ name: "chest at 240,63,1", kind: "chest", position: { x: 240, y: 63, z: 1 }, dimension: "overworld" });
  fs.writeFileSync(path.join(root, server, "journal.Bob.json"), JSON.stringify([{ id: "t1", goal: "Mine.", workedSeconds: worked - 100 }, { id: "t2", goal: "Dig.", workedSeconds: 100 }]));
  fs.writeFileSync(path.join(root, server, "journal.Bob_s1.json"), JSON.stringify([{ id: "t3", goal: "Part.", workedSeconds: 50 }]));
  const queue = TaskQueue.open(root, server, "Bob", now);
  const open = queue.add({ goal: "Obtain a diamond.", by: "Ada" }).task;
  return { open: open.id };
}

test("21h: the old directory of a server is the world's when the world is the seed's it was written in and old enough", () => {
  const root = tempRoot();
  const { open } = oldDirectory(root, SERVER, 4944);
  const before = filesUnder(path.join(root, SERVER));
  const entered = enterWorld(root, SERVER, seen(TEST_HASH, 4944 * LEGACY_TICKS_PER_SECOND + 1), { seeds: ["mcagent-eval"] });
  assert.equal(entered.key, `world-${TEST_HASH}`);
  assert.equal(entered.adopted, SERVER);
  assert.equal(entered.movedAside, null);
  assert.deepEqual(filesUnder(path.join(root, entered.key)), before);
  assert.equal(readRegistry(root).worlds[0]?.adopted, SERVER);
  assert.deepEqual(TaskQueue.open(root, entered.key, "Bob").list().map((t) => t.id), [open]);
  assert.deepEqual(MemoryStore.open(root, entered.key, undefined, null, "Bob").places.map((p) => p.name), ["chest at 240,63,1"]);
});

test("21h: an old directory in another world is moved aside with a note, its open tasks carried, nothing deleted", () => {
  for (const [label, world] of [
    ["a random world", seen(B, 10_000_000)],
    ["the seed's world, made new (too young)", seen(TEST_HASH, 4944 * LEGACY_TICKS_PER_SECOND - 1)],
    ["no age came", seen(TEST_HASH, null)]
  ] as const) {
    const root = tempRoot();
    const { open } = oldDirectory(root, SERVER, 4944);
    const before = filesUnder(path.join(root, SERVER));
    const entered = enterWorld(root, SERVER, world, { now: () => new Date("2026-12-06T21:30:00Z"), seeds: ["mcagent-eval"] });
    assert.equal(entered.adopted, null, label);
    assert.equal(entered.movedAside?.to, `${SERVER}.aside-20261206T213000`, label);
    assert.equal(fs.existsSync(path.join(root, SERVER)), false, label);
    const aside = path.join(root, entered.movedAside!.to);
    const after = filesUnder(aside);
    // Every file is still there (the queue too, without its open task), and the note beside them.
    assert.deepEqual(after.filter((f) => f !== "MOVED-ASIDE.md"), before, label);
    assert.match(fs.readFileSync(path.join(aside, "MOVED-ASIDE.md"), "utf8"), /Nothing was deleted/, label);
    assert.deepEqual(TaskQueue.at(aside, "Bob").list(), [], label);
    assert.deepEqual(TaskQueue.open(root, entered.key, "Bob").list().map((t) => t.id), [open], label);
    assert.deepEqual(MemoryStore.open(root, entered.key, undefined, null, "Bob").places, [], label);
    assert.deepEqual(entered.carried, [{ from: SERVER, tasks: { Bob: 1 }, board: 0 }], label);
  }
});

test("21h: written in: the seed's hash and the age against the most worked seconds of one agent", () => {
  const root = tempRoot();
  oldDirectory(root, SERVER, 1000);
  const dir = path.join(root, SERVER);
  assert.equal(writtenIn(dir, seen(TEST_HASH, 10000), ["mcagent-eval"]).yes, true);
  assert.equal(writtenIn(dir, seen(TEST_HASH, 9999), ["mcagent-eval"]).yes, false);
  assert.equal(writtenIn(dir, seen(A, 10_000_000), ["mcagent-eval"]).yes, false);
  // A user's own named seed (MC_SEED) counts too.
  assert.equal(writtenIn(dir, seen(hashedSeedOf("my-seed"), 10000), ["mcagent-eval", "my-seed"]).yes, true);
});

test("21h: two old directories of two servers, both the seed's world: each server's world takes its own", () => {
  const root = tempRoot();
  oldDirectory(root, SERVER, 100);
  oldDirectory(root, OTHER, 100);
  const one = enterWorld(root, SERVER, seen(TEST_HASH, 5000), { seeds: ["mcagent-eval"] });
  const two = enterWorld(root, OTHER, seen(TEST_HASH, 7000), { seeds: ["mcagent-eval"] });
  assert.deepEqual([one.key, one.adopted], [`world-${TEST_HASH}`, SERVER]);
  assert.deepEqual([two.key, two.adopted], [`world-${TEST_HASH}-2`, OTHER]);
  assert.ok(fs.existsSync(path.join(root, WORLDS_FILE)));
});

test("21h: the queue commands of the CLI run with no server: --add, --list and --cancel in the world the server had last", () => {
  const root = tempRoot();
  const a = enterWorld(root, SERVER, seen(A, 100), { seeds: [] });
  const repo = path.resolve(__dirname, "..", "..", "..");
  const env: NodeJS.ProcessEnv = { ...process.env, BRAIN_MEMORY_DIR: root, MC_SERVER: "1", MC_HOST: "127.0.0.1" };
  delete env.MC_PORT;
  delete env.RCON_PORT;
  const cli = (...args: string[]) => spawnSync(process.execPath, ["--import", "tsx", path.join(repo, "src", "brain", "cli.ts"), ...args], { cwd: repo, env, encoding: "utf8", timeout: 60000 });
  const added = cli("--add", "Craft a stone sword.", "--bot", "Bob");
  assert.equal(added.status, 0, added.stderr);
  assert.deepEqual(TaskQueue.open(root, a.key, "Bob").list().map((t) => t.goal), ["Craft a stone sword."]);
  const listed = cli("--list", "--bot", "Bob");
  assert.equal(listed.status, 0, listed.stderr);
  assert.match(listed.stdout, new RegExp(`${a.key}.queue\\.Bob\\.json`));
  assert.match(listed.stdout, /Craft a stone sword/);
  const cancelled = cli("--cancel", "1", "--bot", "Bob");
  assert.equal(cancelled.status, 0, cancelled.stderr);
  assert.equal(TaskQueue.open(root, a.key, "Bob").list()[0]?.state, "cancelled");
  // No world dir was made for the server's address.
  assert.equal(fs.existsSync(path.join(root, SERVER)), false);
});

/** An owner's profile of `bot` in a directory of the memory root (a world's, or an old one). */
function writeProfile(root: string, dir: string, bot: string, text: string): void {
  fs.mkdirSync(path.join(root, dir, "agents", bot), { recursive: true });
  fs.writeFileSync(path.join(root, dir, "agents", bot, "profile.md"), `# Profile of ${bot}

${text}
`);
}

/** What the owner wrote in a bot's own profile.md there (not the shipped one a store falls back to); "" for none. */
const profileOf = (root: string, dir: string, bot: string): string => {
  try {
    return profileText(fs.readFileSync(path.join(root, dir, "agents", bot, "profile.md"), "utf8"));
  } catch {
    return "";
  }
};

test("21h: an owner's profile follows its bot into a world where it has none, from the world it was in last; one with text is never overwritten", () => {
  const root = tempRoot();
  const now = ticks();
  const a = enterWorld(root, SERVER, seen(A, 5000), { now, seeds: [] });
  assert.deepEqual(bringProfiles(root, a, ["Bob"], now), [], "nothing to bring into the first world");
  assert.equal(readRegistry(root).agents.bob?.world, a.key);
  writeProfile(root, a.key, "Bob", "You are Ada's miner.");
  const b = enterWorld(root, SERVER, seen(B, 100), { now, seeds: [] });
  assert.deepEqual(bringProfiles(root, b, ["Bob"], now), [{ bot: "Bob", from: a.key }]);
  assert.equal(profileOf(root, b.key, "Bob"), "You are Ada's miner.");
  assert.equal(readRegistry(root).agents.bob?.world, b.key);
  // The owner writes another one in B; back in A, A's own stays as it is.
  writeProfile(root, b.key, "Bob", "You are the town's builder.");
  const back = enterWorld(root, SERVER, seen(A, 9000), { now, seeds: [] });
  assert.deepEqual(bringProfiles(root, back, ["Bob"], now), []);
  assert.equal(profileOf(root, a.key, "Bob"), "You are Ada's miner.");
  assert.equal(profileOf(root, b.key, "Bob"), "You are the town's builder.");
});

test("21h: where a profile comes from: the bot's last world first, then the server's world before; only the template there counts as none", () => {
  const root = tempRoot();
  const now = ticks();
  // Bob was last in a world on another server, with his owner's profile there.
  const c = enterWorld(root, OTHER, seen("3333333333333333", 700), { now, seeds: [] });
  bringProfiles(root, c, ["Bob"], now);
  writeProfile(root, c.key, "Bob", "Bob of the other server.");
  // This server's world before: profiles of Bob and Alice, Alice never noted anywhere.
  const a = enterWorld(root, SERVER, seen(A, 5000), { now, seeds: [] });
  writeProfile(root, a.key, "Bob", "Bob of this server.");
  writeProfile(root, a.key, "Alice", "You are Alice, the scout.");
  const b = enterWorld(root, SERVER, seen(B, 100), { now, seeds: [] });
  // A store opened in B before (its first opening writes the template): still no profile.
  MemoryStore.forAgent(root, b.key, "Alice", true);
  assert.equal(profileOf(root, b.key, "Alice"), "");
  assert.match(fs.readFileSync(path.join(root, b.key, "agents", "Alice", "profile.md"), "utf8"), /Profile of Alice/);
  assert.deepEqual(bringProfiles(root, b, ["Bob", "Alice", "Carl"], now), [
    { bot: "Bob", from: c.key },
    { bot: "Alice", from: a.key }
  ]);
  assert.equal(profileOf(root, b.key, "Bob"), "Bob of the other server.");
  assert.equal(profileOf(root, b.key, "Alice"), "You are Alice, the scout.");
  assert.equal(fs.existsSync(path.join(root, b.key, "agents", "Carl", "profile.md")), false, "none anywhere: nothing is made");
  assert.deepEqual(Object.keys(readRegistry(root).agents).sort(), ["alice", "bob", "carl"]);
});

test("21h: an old directory moved aside gives its bots' profiles to the world that came instead", () => {
  const root = tempRoot();
  oldDirectory(root, SERVER, 4944);
  writeProfile(root, SERVER, "Bob", "You are Ada's miner, from before 21h.");
  const entered = enterWorld(root, SERVER, seen(B, 10_000_000), { now: () => new Date("2026-12-06T21:30:00Z"), seeds: ["mcagent-eval"] });
  assert.equal(entered.movedAside?.to, `${SERVER}.aside-20261206T213000`);
  assert.deepEqual(bringProfiles(root, entered, ["Bob"]), [{ bot: "Bob", from: entered.movedAside!.to }]);
  assert.equal(profileOf(root, entered.key, "Bob"), "You are Ada's miner, from before 21h.");
  // Copied, not moved: the old directory keeps it.
  assert.equal(profileOf(root, entered.movedAside!.to, "Bob"), "You are Ada's miner, from before 21h.");
});
