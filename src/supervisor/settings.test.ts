// A pool server's settings: every value checked against its closed set or pattern, and exactly the
// variables compose gets for them, the mods from compose.yaml's own pinned list.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { COMPOSE_FILE, composeEnv, settingVariables } from "../server/dockerPool";
import { poolServer } from "../server/pool";
import {
  SettingsError,
  checkSettings,
  composeMods,
  defaultSettings,
  pendingChanges,
  readServerSettings,
  runningSettings,
  serverNumber,
  settingsEnv,
  writeServerSettings
} from "./settings";

const COMPOSE = fs.readFileSync(COMPOSE_FILE, "utf8");
const MODS = composeMods(COMPOSE);
const GOOD = { type: "FABRIC", replay: true, seed: "mcagent-eval", difficulty: "easy" };

test("the mods come from compose.yaml's pinned list: ServerReplay and its library apart from the rest", () => {
  assert.deepEqual(MODS, { base: ["fabric-api:0.141.6+1.21.11"], replay: ["fabric-language-kotlin:1.14.2+kotlin.2.4.21", "server-replay:3.3.1+1.21.11"] });
  assert.throws(() => composeMods("MODRINTH_PROJECTS: x"), /no default/);
  assert.throws(() => composeMods('X: "${MC_MODRINTH_PROJECTS:-fabric-api:1,$(rm -rf /):2}"'), /slug:version/);
  assert.throws(() => composeMods('X: "${MC_MODRINTH_PROJECTS:-fabric-api:1}"'), /server-replay/);
});

test("the variables compose gets for a server's settings, exactly", () => {
  assert.deepEqual(settingsEnv(checkSettings(GOOD), MODS), {
    MC_SERVER_TYPE: "FABRIC",
    MC_MODRINTH_PROJECTS: "fabric-api:0.141.6+1.21.11,fabric-language-kotlin:1.14.2+kotlin.2.4.21,server-replay:3.3.1+1.21.11",
    MC_SEED: "mcagent-eval",
    MC_DIFFICULTY: "easy"
  });
  assert.deepEqual(settingsEnv({ type: "FABRIC", replay: false, seed: "-4172144997902289642", difficulty: "hard" }, MODS), {
    MC_SERVER_TYPE: "FABRIC",
    MC_MODRINTH_PROJECTS: "fabric-api:0.141.6+1.21.11",
    MC_SEED: "-4172144997902289642",
    MC_DIFFICULTY: "hard"
  });
  // VANILLA keeps compose's own list, as MC_SERVER_TYPE=VANILLA in .env always did.
  assert.deepEqual(settingsEnv({ type: "VANILLA", replay: false, seed: "w1", difficulty: "peaceful" }, MODS), {
    MC_SERVER_TYPE: "VANILLA",
    MC_MODRINTH_PROJECTS: "fabric-api:0.141.6+1.21.11,fabric-language-kotlin:1.14.2+kotlin.2.4.21,server-replay:3.3.1+1.21.11",
    MC_SEED: "w1",
    MC_DIFFICULTY: "peaceful"
  });
  // The server's ports and world come last and win over anything the environment or settings say.
  const env = composeEnv({ PATH: "/bin", MC_PORT: "25565", MC_SEED: "from-env" }, poolServer(9), "/worlds/server-data-9", settingsEnv(checkSettings({ ...GOOD, seed: "s9" }), MODS));
  assert.deepEqual(env, {
    PATH: "/bin",
    MC_PORT: "25573",
    RCON_PORT: "25583",
    MC_DATA_DIR: "/worlds/server-data-9",
    MC_SEED: "s9",
    MC_SERVER_TYPE: "FABRIC",
    MC_MODRINTH_PROJECTS: "fabric-api:0.141.6+1.21.11,fabric-language-kotlin:1.14.2+kotlin.2.4.21,server-replay:3.3.1+1.21.11",
    MC_DIFFICULTY: "easy"
  });
});

test("every value outside its closed set or pattern is refused", () => {
  assert.deepEqual(checkSettings(GOOD), GOOD);
  const refused: Array<[unknown, RegExp]> = [
    [null, /object/],
    [[GOOD], /object/],
    ["FABRIC", /object/],
    [{ ...GOOD, image: "evil:latest" }, /unknown setting/],
    [{ ...GOOD, env: { RCON_PASSWORD: "x" } }, /unknown setting/],
    [{ ...GOOD, type: "PAPER" }, /type must be/],
    [{ ...GOOD, type: "fabric" }, /type must be/],
    [{ ...GOOD, replay: "true" }, /replay must be/],
    [{ ...GOOD, replay: 1 }, /replay must be/],
    [{ ...GOOD, seed: " " }, /seed must be/],
    [{ ...GOOD, seed: "a".repeat(65) }, /seed must be/],
    [{ ...GOOD, seed: "a b" }, /seed must be/],
    [{ ...GOOD, seed: "x;rm -rf /" }, /seed must be/],
    [{ ...GOOD, seed: "${RCON_PASSWORD}" }, /seed must be/],
    [{ ...GOOD, seed: "a\nb" }, /seed must be/],
    [{ ...GOOD, seed: 42 }, /seed must be/],
    [{ ...GOOD, difficulty: "Hard" }, /difficulty must be/],
    [{ ...GOOD, difficulty: "insane" }, /difficulty must be/],
    [{ ...GOOD, type: "VANILLA", replay: true }, /Fabric mod/],
    [{ type: "FABRIC", replay: true, seed: "x" }, /difficulty must be/]
  ];
  for (const [raw, why] of refused) assert.throws(() => checkSettings(raw), (e: unknown) => e instanceof SettingsError && why.test(e.message), JSON.stringify(raw));
  assert.equal(checkSettings({ ...GOOD, seed: "a".repeat(64) }).seed.length, 64);
  // 21h: no seed is a setting too: a new world of a random seed.
  assert.equal(checkSettings({ ...GOOD, seed: "" }).seed, "");
});

test("a server's number is 1 to 16 written plainly, nothing else", () => {
  for (let n = 1; n <= 16; n++) assert.equal(serverNumber(String(n)), n);
  for (const raw of ["0", "17", "09", "010", "+1", "-1", " 1", "1 ", "1.0", "1e0", "1e1", "", "%31", "x"]) assert.equal(serverNumber(raw), null, raw);
});

test("today's settings come from .env, else compose.yaml; a value outside the sets falls back and is named", () => {
  // 21h: no MC_SEED is no seed, a random world (the tests' seed is the test servers' alone).
  assert.deepEqual(defaultSettings({}, COMPOSE), { settings: { type: "FABRIC", replay: true, seed: "", difficulty: "easy" }, problems: [] });
  assert.deepEqual(defaultSettings({ MC_SEED: "  " }, COMPOSE).settings.seed, "");
  assert.deepEqual(defaultSettings({ MC_SERVER_TYPE: "vanilla", MC_DIFFICULTY: "PEACEFUL", MC_SEED: "123" }, COMPOSE).settings, { type: "VANILLA", replay: false, seed: "123", difficulty: "peaceful" });
  assert.equal(defaultSettings({ MC_MODRINTH_PROJECTS: "fabric-api:0.141.6+1.21.11" }, COMPOSE).settings.replay, false);
  const odd = defaultSettings({ MC_SERVER_TYPE: "PAPER", MC_SEED: "my world" }, COMPOSE);
  assert.deepEqual(odd.settings, { type: "FABRIC", replay: true, seed: "", difficulty: "easy" });
  assert.equal(odd.problems.length, 2);
  assert.match(odd.problems.join(" "), /MC_SEED is not one the supervisor takes; none \(a random world\) is used/);
  assert.ok(!odd.problems.join(" ").includes("my world"), "a value of .env is not repeated");
});

test("a container's settings are read from its environment, the password never kept; what differs is pending", () => {
  const vars = settingVariables(["RCON_PASSWORD=secret-pass", "TYPE=FABRIC", "MODRINTH_PROJECTS=fabric-api:0.141.6+1.21.11", "SEED=mcagent-eval", "DIFFICULTY=easy", "EULA=TRUE", "BROKEN"]);
  assert.deepEqual(vars, { TYPE: "FABRIC", MODRINTH_PROJECTS: "fabric-api:0.141.6+1.21.11", SEED: "mcagent-eval", DIFFICULTY: "easy" });
  const running = runningSettings(vars);
  assert.deepEqual(running, { type: "FABRIC", replay: false, seed: "mcagent-eval", difficulty: "easy", mods: ["fabric-api:0.141.6+1.21.11"] });
  assert.deepEqual(pendingChanges(running, checkSettings(GOOD)), ["replay"]);
  assert.deepEqual(pendingChanges(running, { type: "VANILLA", replay: false, seed: "other", difficulty: "hard" }), ["type", "seed", "difficulty"]);
  assert.deepEqual(pendingChanges(null, checkSettings(GOOD)), []);
  // 21h: a container made with no seed (compose's SEED="") and a server wanting none: nothing pending.
  assert.deepEqual(pendingChanges(runningSettings({ ...vars, SEED: "" }), { type: "FABRIC", replay: false, seed: "", difficulty: "easy" }), []);
  assert.deepEqual(pendingChanges(running, { type: "FABRIC", replay: false, seed: "", difficulty: "easy" }), ["seed"]);
  assert.deepEqual(runningSettings({ TYPE: "VANILLA", MODRINTH_PROJECTS: "server-replay:1" }).replay, false);
});

test("the settings file keeps each server's own; a broken entry is named and left out", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mc-supervisor-settings-"));
  const file = path.join(dir, "servers.json");
  assert.deepEqual(readServerSettings(file).servers.size, 0);
  writeServerSettings(file, 9, checkSettings({ ...GOOD, seed: "nine" }));
  writeServerSettings(file, 2, checkSettings({ ...GOOD, replay: false }));
  writeServerSettings(file, 5, checkSettings({ ...GOOD, seed: "" }));
  const read = readServerSettings(file);
  assert.deepEqual([...read.servers.keys()], [2, 5, 9]);
  assert.equal(read.servers.get(9)?.seed, "nine");
  assert.equal(read.servers.get(5)?.seed, "");
  fs.writeFileSync(file, JSON.stringify({ version: 1, servers: { "3": { ...GOOD, seed: "bad seed" }, "17": GOOD, "4": GOOD, "12": GOOD } }));
  const broken = readServerSettings(file);
  assert.deepEqual([...broken.servers.keys()], [4, 12], "server 12 is the pool's since pool1, 17 is not");
  assert.equal(broken.problems.length, 2);
  fs.writeFileSync(file, "{");
  assert.match(readServerSettings(file).problems[0], /not valid JSON/);
});

test("review 5: an unknown key is not repeated, so an answer never tells whether a guess was a secret", () => {
  for (const guess of ["hunter2", "rcon-secret-4711", "x".repeat(30)]) {
    assert.throws(
      () => checkSettings({ ...GOOD, [guess]: 1 }),
      (e: unknown) => e instanceof SettingsError && !e.message.includes(guess) && /1 unknown setting/.test(e.message)
    );
  }
});
