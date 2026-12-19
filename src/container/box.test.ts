import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { COMPOSE_FILE, DEFAULT_OUT_PORTS, boxBehind, boxMove, composeEnv, containerCommand, forwardedNames, heldBackSecrets, imageFor, loopbackPorts, parseRun, runArgs, versionWords, type Found } from "./box";

const REPO_ROOT = path.resolve(__dirname, "..", "..");
const SCRIPTS = ["agent", "eval", "control", "test"];

test("a run gets the shell's own variables, never what .env says and never a place on the PC", () => {
  const file = { MC_PORT: "25565", BRAIN_MODEL: "model-a", OPENAI_API_KEY: "from-file" };
  const shell = {
    // As after dotenv loaded .env into the process: the same values are the file's, not the shell's.
    MC_PORT: "25565",
    OPENAI_API_KEY: "from-file",
    BRAIN_MODEL: "model-b",
    MC_SERVER: "3",
    MC_PERCEPTION: "vanilla",
    BRAIN_MEMORY_DIR: "C:\\somewhere\\memory",
    MC_LOCK_DIR: "C:\\locks",
    CONTROL_PORT: "8770",
    CONTROL_READONLY: "on",
    // Other tools' keys and settings in the same shell stay out of the box.
    ANTHROPIC_API_KEY: "another-tool",
    ANTHROPIC_BASE_URL: "https://example.invalid",
    GITHUB_TOKEN: "another-tool",
    AWS_SECRET_ACCESS_KEY: "another-tool",
    PATH: "/usr/bin",
    HOME: "/home/someone"
  };
  assert.deepEqual(forwardedNames(shell, file), ["BRAIN_MODEL", "CONTROL_READONLY", "MC_PERCEPTION", "MC_SERVER"]);
  assert.deepEqual(heldBackSecrets(shell, file), []);
});

test("no key or password goes from the shell into the box on its own; one that differs from .env's is named", () => {
  const file = { OPENAI_API_KEY: "from-file", RCON_PASSWORD: "local" };
  // The shell's key is another one (out of date, or another tool's): the box keeps to .env's.
  const shell = { OPENAI_API_KEY: "from-shell", RCON_PASSWORD: "local", PIPELINE_PLANNER_WORLD_API_TOKEN: "t", MC_SERVER: "9", ANTHROPIC_API_KEY: "another-tool" };
  assert.deepEqual(forwardedNames(shell, file), ["MC_SERVER"]);
  assert.deepEqual(heldBackSecrets(shell, file), ["OPENAI_API_KEY", "PIPELINE_PLANNER_WORLD_API_TOKEN"]);
  // Passed on purpose, it goes by its name, after the others.
  const args = runArgs(parseRun(["-e", "OPENAI_API_KEY", "eval"]), forwardedNames(shell, file), SCRIPTS);
  assert.deepEqual(args.slice(args.indexOf("-e"), args.indexOf("agent")), ["-e", "MC_SERVER", "-e", "OPENAI_API_KEY"]);
  // Another provider's key, or one a providers file names: said when .env sets it too, to another value.
  const others = { ANTHROPIC_API_KEY: "in-env-file", DEEPSEEK_API_KEY: "in-env-file", GEMINI_API_KEY: "same" };
  assert.deepEqual(heldBackSecrets({ ANTHROPIC_API_KEY: "of-the-shell", DEEPSEEK_API_KEY: "of-the-shell", GEMINI_API_KEY: "same", GITHUB_TOKEN: "another-tool" }, others), ["ANTHROPIC_API_KEY", "DEEPSEEK_API_KEY"]);
  assert.deepEqual(forwardedNames({ ANTHROPIC_API_KEY: "of-the-shell", BRAIN_PROVIDER: "anthropic", BRAIN_PROVIDERS_FILE: "C:\\somewhere\\llm-providers.json" }, others), ["BRAIN_PROVIDER"]);
});

test("a model server on the PC is found by its address, whatever else the addresses are", () => {
  assert.deepEqual(loopbackPorts(["http://127.0.0.1:11434/v1", "http://localhost:8000", "http://[::1]:9000/x", "http://LOCALHOST:11434", "http://127.0.0.1/v1", "https://localhost"]), [11434, 8000, 9000, 80, 443]);
  assert.deepEqual(loopbackPorts(["https://api.deepseek.com/anthropic", "http://192.168.1.20:8000/v1", "http://127.0.0.1.example:1234", "not an address", "", undefined]), []);
});

test("npm run <script> and a script's name alone both keep the script's flags for the script", () => {
  const wanted = ["npm", "run", "eval", "--", "-s", "t1", "-a", "brain"];
  assert.deepEqual(containerCommand(["npm", "run", "eval", "--", "-s", "t1", "-a", "brain"], SCRIPTS), wanted);
  // PowerShell swallowed the second "--".
  assert.deepEqual(containerCommand(["npm", "run", "eval", "-s", "t1", "-a", "brain"], SCRIPTS), wanted);
  assert.deepEqual(containerCommand(["eval", "-s", "t1", "-a", "brain"], SCRIPTS), wanted);
  assert.deepEqual(containerCommand(["control"], SCRIPTS), ["npm", "run", "control"]);
  assert.deepEqual(containerCommand(["npm", "run", "agent"], SCRIPTS), ["npm", "run", "agent"]);
  // Anything else is run as it is.
  assert.deepEqual(containerCommand(["npx", "tsx", "--test", "src/body/program.test.ts"], SCRIPTS), ["npx", "tsx", "--test", "src/body/program.test.ts"]);
  assert.deepEqual(containerCommand(["npm", "test"], SCRIPTS), ["npm", "test"]);
  assert.deepEqual(containerCommand(["npm", "run", "--silent", "eval"], SCRIPTS), ["npm", "run", "--silent", "eval"]);
});

test("parseRun reads -e and --no-build before the command and leaves the command's own flags alone", () => {
  assert.deepEqual(parseRun(["npm", "run", "agent", "--", "-e", "x"]), { env: [], build: true, command: ["npm", "run", "agent", "--", "-e", "x"] });
  assert.deepEqual(parseRun(["-e", "CAVE=1", "--no-build", "--env", "MC_SERVER", "eval", "--no-build"]), { env: ["CAVE=1", "MC_SERVER"], build: false, command: ["eval", "--no-build"] });
  assert.deepEqual(parseRun(["-e", "TEXT=a b=c", "eval"]).env, ["TEXT=a b=c"]);
  assert.throws(() => parseRun([]), /nothing to run/);
  assert.throws(() => parseRun(["-e", "CAVE=1"]), /nothing to run/);
  assert.throws(() => parseRun(["-e"]), /-e takes NAME or NAME=VALUE/);
  assert.throws(() => parseRun(["-e", "1BAD=x", "eval"]), /-e takes NAME or NAME=VALUE/);
});

test("a run never starts or restarts the box, and passes variables by name", () => {
  const args = runArgs(parseRun(["-e", "MC_SERVER=5", "-e", "CAVE=1", "eval", "-s", "t1"]), ["MC_PERCEPTION", "MC_SERVER", "OPENAI_API_KEY"], SCRIPTS);
  assert.deepEqual(args, ["compose", "-f", COMPOSE_FILE, "run", "--rm", "--no-deps", "--build", "--quiet-build", "-e", "MC_PERCEPTION", "-e", "OPENAI_API_KEY", "-e", "MC_SERVER=5", "-e", "CAVE=1", "agent", "npm", "run", "eval", "--", "-s", "t1"]);
  // A key of the shell goes by its name: its value is on no command line.
  assert.ok(!args.some((a) => a.startsWith("OPENAI_API_KEY=")));
  assert.ok(!runArgs(parseRun(["--no-build", "eval"]), [], SCRIPTS).includes("--build"));
});

// up2: on 2026-12-09 the box's forwarder and dashboard still ran the image of pvp1's commit, eleven commits back.
test("up2: a box that runs is behind when a container of it names another commit than the checkout, and only then", () => {
  const HEAD = "dfd53516|2026-12-09T02:15:51+01:00|stuck2: the stuck check";
  const OLD = "edfb135c|2026-12-08T15:31:49+01:00|pvp1: a real player's hits";
  assert.equal(boxBehind(HEAD, [OLD, OLD]), OLD);
  // The dashboard alone was made anew: the forwarder is still the old one.
  assert.equal(boxBehind(HEAD, [OLD, HEAD]), OLD);
  assert.equal(boxBehind(HEAD, [HEAD, OLD]), OLD);
  assert.equal(boxBehind(HEAD, [HEAD, HEAD]), null);
  // The same commit with another date or subject written (never seen; the commit decides).
  assert.equal(boxBehind(HEAD, ["dfd53516|x|y"]), null);
  // Git's short commit grows with the repository: one that begins the other is the same commit.
  assert.equal(boxBehind("dfd535161|2026-12-09T02:15:51+01:00|s", ["dfd53516|2026-12-09T02:15:51+01:00|s"]), null);
  assert.equal(boxBehind("dfd5351|d|s", ["dfd53516|d|s"]), null);
  // Nothing is said without a commit on either side: no git (a snapshot), a container that does not run or names none.
  assert.equal(boxBehind(null, [OLD]), null);
  assert.equal(boxBehind("", [OLD]), null);
  assert.equal(boxBehind(HEAD, [null, null]), null);
  assert.equal(boxBehind(HEAD, [null, ""]), null);
  assert.equal(boxBehind(HEAD, []), null);
  assert.equal(versionWords(OLD), "edfb135c (2026-12-08 15:31)");
  assert.equal(versionWords("edfb135c"), "edfb135c");
});

test("up2: a running box is renewed for a missing port or an older commit only when no run is in it; an older commit never refuses a start", () => {
  assert.equal(boxMove({ lacking: 0, behind: false, runs: 0 }), "keep");
  assert.equal(boxMove({ lacking: 0, behind: false, runs: 2 }), "keep");
  assert.equal(boxMove({ lacking: 0, behind: true, runs: 0 }), "renew");
  assert.equal(boxMove({ lacking: 0, behind: true, runs: 1 }), "keep_old");
  // sw2, as before: a port this start needs.
  assert.equal(boxMove({ lacking: 1, behind: false, runs: 0 }), "renew");
  assert.equal(boxMove({ lacking: 1, behind: false, runs: 1 }), "refuse");
  assert.equal(boxMove({ lacking: 2, behind: true, runs: 0 }), "renew");
  assert.equal(boxMove({ lacking: 2, behind: true, runs: 3 }), "refuse");
});

test("an image per checkout, the same for the same checkout", () => {
  const checkout = path.join(REPO_ROOT, "..", "agent");
  assert.equal(imageFor(checkout), imageFor(`${checkout}${path.sep}`));
  assert.equal(imageFor(checkout), imageFor(path.join(checkout, "src", "..")));
  assert.notEqual(imageFor(checkout), imageFor(`${checkout}-snap-1a2b3c4`));
  assert.match(imageFor(checkout), /^voxelborne-box:[0-9a-f]{10}$/);
});

const FOUND: Found = { checkout: "/code/agent", codeVersion: "1a2b3c4|2026-11-24T10:00:00+01:00|a subject", memoryDir: "/code/agent/memory", ledgerDir: "/code/main/memory", cacheDir: "/home/me/.cache/voxelborne", clientJar: null, providersFile: null, modelPorts: [], timeZone: "Europe/Berlin" };

test("compose gets what was found, and what the owner set wins", () => {
  const env = composeEnv({ PATH: "/usr/bin" }, FOUND);
  assert.equal(env.PATH, "/usr/bin");
  assert.equal(env.BOX_CODE_VERSION, FOUND.codeVersion);
  assert.equal(env.BOX_LEDGER_DIR, "/code/main/memory");
  assert.equal(env.TZ, "Europe/Berlin");
  assert.equal(env.BOX_IMAGE, imageFor("/code/agent"));
  // No jar: compose's placeholder, not a mount of nothing.
  assert.ok(!("BOX_CLIENT_JAR" in env));
  assert.equal(composeEnv({}, { ...FOUND, clientJar: "/jars/1.21.11.jar", codeVersion: null }).BOX_CLIENT_JAR, "/jars/1.21.11.jar");
  assert.ok(!("BOX_CODE_VERSION" in composeEnv({}, { ...FOUND, codeVersion: null })));
  const own = composeEnv({ TZ: "UTC", BOX_IMAGE: "mine:1", BOX_CACHE_DIR: "/elsewhere", BOX_MEMORY_DIR: "  " }, FOUND);
  assert.deepEqual([own.TZ, own.BOX_IMAGE, own.BOX_CACHE_DIR, own.BOX_MEMORY_DIR], ["UTC", "mine:1", "/elsewhere", "/code/agent/memory"]);
});

test("the providers file is mounted when there is one, and a model server's port on the PC goes out of the box", () => {
  const none = composeEnv({}, FOUND);
  // No file: compose's file with no provider; no server: compose's own ports.
  assert.ok(!("BOX_PROVIDERS_FILE" in none) && !("BOX_OUT_PORTS" in none));
  const local: Found = { ...FOUND, providersFile: "/code/agent/llm-providers.json", modelPorts: [11434, 8768] };
  const env = composeEnv({}, local);
  assert.equal(env.BOX_PROVIDERS_FILE, "/code/agent/llm-providers.json");
  // After the default, which compose.agent.yaml must name the same.
  assert.equal(env.BOX_OUT_PORTS, `${DEFAULT_OUT_PORTS} 11434`);
  assert.ok(fs.readFileSync(path.join(REPO_ROOT, COMPOSE_FILE), "utf8").includes(`BOX_OUT_PORTS: \${BOX_OUT_PORTS:-${DEFAULT_OUT_PORTS}}`));
  // After what the owner names, in the shell or else in .env; nothing twice.
  assert.equal(composeEnv({ BOX_OUT_PORTS: "9000" }, local, { BOX_OUT_PORTS: "9100" }).BOX_OUT_PORTS, "9000 11434 8768");
  assert.equal(composeEnv({}, local, { BOX_OUT_PORTS: "9100 11434" }).BOX_OUT_PORTS, "9100 11434 8768");
  assert.ok(!("BOX_OUT_PORTS" in composeEnv({}, local, { BOX_OUT_PORTS: "8768, 11000-11500" })));
});

// The files the box is made of say the same things in three places; these keep them together.

test("every place the launcher keeps out of a run is one the compose file gives the container", () => {
  const compose = fs.readFileSync(path.join(REPO_ROOT, COMPOSE_FILE), "utf8");
  for (const name of ["MC_LOCK_DIR", "MC_CLIENT_JAR", "BRAIN_MEMORY_DIR", "BRAIN_PROVIDERS_FILE", "EVAL_LEDGER_DIR", "BUILD_STRUCTURES_DIR", "CONTROL_PORT", "CONTROL_REGISTRY_DIR"]) {
    assert.match(compose, new RegExp(`^  ${name}: `, "m"), `${name} is not set for the agent's containers`);
    assert.deepEqual(forwardedNames({ [name]: "x" }, {}), [], `${name} would be sent into a run`);
  }
});

test("the compose file keeps the box closed: no key in an image or an environment, no root, the dashboard on 127.0.0.1 only", () => {
  const compose = fs.readFileSync(path.join(REPO_ROOT, COMPOSE_FILE), "utf8");
  assert.ok(!/env_file|API_KEY|docker\.sock|privileged/.test(compose), "a key, the Docker socket or privileged mode is named");
  for (const line of ["user: node", "read_only: true", "cap_drop: [ALL]", 'security_opt: ["no-new-privileges:true"]', "./.env:/app/.env:ro"]) assert.ok(compose.includes(line), line);
  const published = [...compose.matchAll(/^\s+- (\S*\$\{BOX_CONTROL_PORT\S*)$/gm)].map((m) => m[1]);
  assert.deepEqual(published, ["127.0.0.1:${BOX_CONTROL_PORT:-8770}:${BOX_CONTROL_PORT:-8770}"]);
});

test("nothing but named files reaches the image's build, and no .env among them", () => {
  const ignore = fs.readFileSync(path.join(REPO_ROOT, ".dockerignore"), "utf8").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  assert.equal(ignore[0], "*", "the list must start by leaving everything out");
  assert.ok(ignore.indexOf("**/.env") > ignore.lastIndexOf("!pipeline/ui"), ".env must be left out after the last directory is let in");
  assert.ok(ignore.includes("**/.env.*"));
  const dockerfile = fs.readFileSync(path.join(REPO_ROOT, "docker", "agent.Dockerfile"), "utf8");
  // .env.example files carry no value and may be copied; a .env or a key may not be named at all.
  assert.ok(!/API_KEY|\.env(?!\.example)\b/.test(dockerfile.replace(/^#.*$/gm, "")), "the Dockerfile names a key or .env outside a comment");
  assert.match(dockerfile, /^USER node$/m);
  // Stopping a container must reach the agent behind `npm run` (it was killed after 30 s with its lock
  // left behind): the first process passes the signal to the whole group, and a stop is sent as Ctrl-C.
  assert.ok(dockerfile.split(/\r?\n/).includes('ENTRYPOINT ["/usr/bin/tini", "-g", "-s", "--"]'), "tini -g is not the image's first process");
  assert.match(fs.readFileSync(path.join(REPO_ROOT, COMPOSE_FILE), "utf8"), /^  stop_signal: SIGINT$/m);
});

test("the box has nothing of the supervisor: no variable, no port, no directory (ctl1c)", () => {
  // The Control page is the supervisor's own page on the PC; the box's dashboard is a source of data.
  const compose = fs.readFileSync(path.join(REPO_ROOT, COMPOSE_FILE), "utf8");
  assert.ok(!/supervisor/i.test(compose), "compose.agent.yaml names the supervisor");
  assert.ok(!/\b8780\b/.test(compose), "the supervisor's port goes out of the box");
  assert.match(compose, /BOX_OUT_PORTS: \$\{BOX_OUT_PORTS:-8768 8766\}/);
  assert.equal(DEFAULT_OUT_PORTS, "8768 8766");
  assert.ok(!("BOX_OUT_PORTS" in composeEnv({}, FOUND)), "box.ts adds no port of its own");
});
