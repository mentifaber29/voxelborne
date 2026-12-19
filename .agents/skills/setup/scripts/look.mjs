#!/usr/bin/env node
// What this machine has for Voxelborne, as one overview: the first step of the setup skill (doc2).
//
//   node .agents/skills/setup/scripts/look.mjs [--root <the repository>] [--json]
//
// It only looks. Nothing is installed, written or started, and a key or password is never printed:
// a secret is "set" or "empty". Plain Node with no package, because it runs before `npm install`.
// What it counts by is the code's own (the memory of a server, the providers' keys, the ports):
// src/core/setupSkill.test.ts fails when the two differ.
//
// lan2: the usual place of the agent is a singleplayer world of the user's, opened to LAN at the game
// port. The look cannot see the game, only whether the port answers, so the world is one line: there,
// or still the user's to open. What only the project's own Minecraft server needs (the EULA, the
// console's password, 5.3 GiB of Docker's memory) is said as that, and is nothing to do for a start.
// One state is the exception (the round's second rehearsal): with the EULA accepted and nothing at the
// game port, `npm run up` starts that server, and refuses without the password or the memory. There
// the two are missing, not notes: the overview must not end on "Everything is there".
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const GIB = 1024 ** 3;

/**
 * One Minecraft server of the project's own and Docker's headroom, as src/server/pool.ts counts them
 * (3.8 GiB and 1.5 GiB). A singleplayer world opened to LAN runs in the user's game and needs none of it.
 */
export const DOCKER_NEED_BYTES = 1 * (2.5 * GIB + 1.3 * GIB) + 1.5 * GIB;

/**
 * Room for either way, with one figure: the agent's image (1.2 GB) and the packages (0.7 GB), and with
 * the project's own server its image too (1.3 GB) and a world that grows. Measured on 2026-12-10.
 */
export const DISK_NEED_BYTES = 5 * GIB;

/** The built-in providers: the key each reads from .env, and whether it has a model of its own (src/brain/config.ts). */
export const PROVIDERS = {
  openai: { key: "OPENAI_API_KEY", keyNeeded: true, hasModel: true },
  anthropic: { key: "ANTHROPIC_API_KEY", keyNeeded: true, hasModel: true },
  gemini: { key: "GEMINI_API_KEY", keyNeeded: true, hasModel: true },
  openrouter: { key: "OPENROUTER_API_KEY", keyNeeded: true, hasModel: false },
  compatible: { key: "BRAIN_API_KEY", keyNeeded: false, hasModel: false }
};

const fact = (id, state, what, says) => ({ id, state, what, says });

export function gib(bytes) {
  return `${(bytes / GIB).toFixed(1)} GiB`;
}

/** The lines `NAME=value` of a .env file. Comments and what is no such line are left out. */
export function parseEnv(text) {
  const out = {};
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/.exec(line);
    if (!m) continue;
    let value = m[2].trim();
    const quoted = /^(["'])(.*)\1$/.exec(value);
    value = quoted ? quoted[2] : value.replace(/\s+#.*$/, "");
    out[m[1]] = value;
  }
  return out;
}

/** The Node.js version the package asks for ("engines" of package.json). */
export function nodeNeed(packageJson) {
  const m = /(\d+)/.exec(packageJson?.engines?.node ?? "");
  return m ? Number(m[1]) : 22;
}

export function nodeFact(version, need) {
  const major = Number(/^v?(\d+)/.exec(version ?? "")?.[1]);
  if (!Number.isFinite(major)) return fact("node", "missing", "Node.js", `not found: ${need} or newer is needed`);
  if (major < need) return fact("node", "missing", "Node.js", `${version} is too old: ${need} or newer is needed`);
  return fact("node", "ok", "Node.js", `${version} (${need} or newer is needed)`);
}

/**
 * npm as a shell here finds it, with the version its package names. npm itself is not run: even `npm --version`
 * writes a debug log into npm's cache, and npm's clean-up there can delete one of the user's older logs. On Windows
 * Node.js's own npm.cmd hands over to the npm of the global prefix where one is installed there (%APPDATA%\npm
 * unless the user's npm config names another prefix), so that version comes first. "found" without a version where
 * the npm on the PATH is a version manager's shim.
 */
export function npmFact(env = process.env) {
  const win = process.platform === "win32";
  const names = win ? String(env.PATHEXT || ".COM;.EXE;.BAT;.CMD").split(";").filter(Boolean).map((ext) => `npm${ext.toLowerCase()}`) : ["npm"];
  let found = null;
  for (const entry of String(env.PATH ?? "").split(path.delimiter)) {
    const dir = entry.trim().replace(/^"(.*)"$/, "$1");
    const name = dir ? names.find((n) => isFile(path.join(dir, n))) : undefined;
    if (name) {
      found = path.join(dir, name);
      break;
    }
  }
  if (!found) return fact("npm", "missing", "npm", "not found: it comes with Node.js");
  const own = path.join(path.dirname(found), "node_modules", "npm", "package.json");
  // Elsewhere the npm on the PATH is a link to npm/bin/npm-cli.js, whose package.json is one folder above bin.
  const places = win
    ? [...(env.APPDATA && fs.existsSync(own) ? [path.join(env.APPDATA, "npm", "node_modules", "npm", "package.json")] : []), own]
    : [path.join(path.dirname(path.dirname(realPath(found))), "package.json")];
  for (const place of places) {
    const version = npmVersionAt(place);
    if (version) return fact("npm", "ok", "npm", version);
  }
  return fact("npm", "ok", "npm", "found; its version was not read");
}

function isFile(p) {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

function realPath(p) {
  try {
    return fs.realpathSync(p);
  } catch {
    return p;
  }
}

/** The version in npm's own package.json, or null. */
function npmVersionAt(file) {
  try {
    const pkg = JSON.parse(fs.readFileSync(file, "utf8"));
    return pkg?.name === "npm" && typeof pkg.version === "string" ? pkg.version : null;
  } catch {
    return null;
  }
}

/**
 * The game port `npm run up` joins: it always names a pool server, MC_SERVER's or 1 (src/up.ts, src/server/pool.ts),
 * so an MC_PORT that only .env sets is not used.
 */
export function gamePort(env) {
  const n = Number((env.MC_SERVER ?? "").trim());
  if (Number.isInteger(n) && n >= 1 && n <= 16) return n <= 9 ? 25565 + n - 1 : 25600 + n;
  return 25565;
}

/** Whether .env accepts the Minecraft EULA, as src/server/ensureServer.ts reads it: TRUE in any case, nothing else. */
export function eulaAccepted(env) {
  return (env.MC_EULA ?? "").trim().toUpperCase() === "TRUE";
}

/**
 * Whether `npm run up` would start the project's own server now, as src/server/ensureServer.ts decides it: nothing
 * answers at the game port and the EULA is accepted. Only then are that server's needs a start's needs.
 */
export function serverStarts(answers, env) {
  return !answers && eulaAccepted(env);
}

/** The EULA's line when it is not accepted: only the project's own server asks for it (lan2), so it is nothing to do. */
const EULA_OPEN = "not accepted: only the project's own Minecraft server needs it, a singleplayer world opened to LAN does not (MC_EULA=TRUE in .env is the user's own line to set, https://aka.ms/MinecraftEULA)";

/**
 * What .env says of what a start reads there: the model key, which every start needs, and the two
 * lines only the project's own server needs, the EULA and the console's password. `text` is the
 * file's content, or null when there is no file. A secret's value is compared and never put into a line.
 * `starts`: a start would bring the project's own server up (`serverStarts`), so its password is needed now.
 * `entries`: the names of the providers file's entries (`providerEntries`).
 */
export function envFacts(text, shell = {}, starts = false, entries = []) {
  if (text === null) {
    // No file yet: what only the user can put into it is still to come, and the overview says so at once.
    return [
      fact("env", "missing", ".env", "not there yet: it is a copy of .env.example"),
      fact("eula", "info", "Minecraft EULA", EULA_OPEN),
      fact("key", "missing", "Model key", "none yet: the user makes one at the provider and puts it into .env themselves")
    ];
  }
  const env = parseEnv(text);
  const value = (name) => (env[name] ?? "").trim();
  const facts = [fact("env", "ok", ".env", "there")];
  facts.push(eulaAccepted(env) ? fact("eula", "ok", "Minecraft EULA", "accepted (MC_EULA=TRUE): the project's own server may be started") : fact("eula", "info", "Minecraft EULA", EULA_OPEN));
  if (!value("RCON_PASSWORD")) {
    facts.push(
      starts
        ? fact("rcon", "missing", "RCON_PASSWORD", "empty in .env: npm run up would start the project's own Minecraft server now (MC_EULA=TRUE, nothing answers at the game port), and that server needs it (its console's password, any word; .env.example has one). A singleplayer world opened to LAN at the port needs none")
        : fact("rcon", "info", "RCON_PASSWORD", "empty in .env: only the project's own server needs it (its console's password, any word; .env.example has one)")
    );
  }
  // Lower case, as src/brain/config.ts reads it.
  const provider = value("BRAIN_PROVIDER").toLowerCase() || "openai";
  // hasOwnProperty, not Object.hasOwn: the look has to run on an old Node.js too, to say that it is too old.
  const known = Object.prototype.hasOwnProperty.call(PROVIDERS, provider) ? PROVIDERS[provider] : null;
  if (!known) {
    // An entry's name is said: the providers file holds no key. Any other value is not, since a key may have gone
    // into that line, and the agent refuses it at its start (src/brain/config.ts).
    facts.push(
      entries.includes(provider)
        ? fact("key", "info", "Model key", `provider ${provider} is an entry of the providers file, which names its key's variable`)
        : fact("key", "missing", "Model key", "BRAIN_PROVIDER names no built-in provider and no entry of the providers file (llm-providers.json), so the start would refuse it; its value is not shown, since a key may have gone into that line")
    );
    return facts;
  }
  if (value(known.key)) facts.push(fact("key", "ok", "Model key", `${known.key} is set in .env (provider ${provider})`));
  else if (known.keyNeeded) facts.push(fact("key", "missing", "Model key", `${known.key} is empty in .env (provider ${provider}): the user puts the key in themselves`));
  else facts.push(fact("key", "info", "Model key", `provider ${provider}: ${known.key} only when the server asks for one`));
  const inShell = (shell[known.key] ?? "").trim();
  if (inShell && inShell !== value(known.key)) {
    facts.push(fact("key-shell", "info", "Model key", `the shell sets ${known.key} too, to another value: the agent in its container reads .env's`));
  }
  if (!known.hasModel && !value("BRAIN_MODEL")) facts.push(fact("model", "missing", "Model", `BRAIN_MODEL has to name a model for provider ${provider}`));
  if (provider === "compatible" && !value("BRAIN_BASE_URL")) {
    facts.push(fact("base-url", "missing", "Model server", "BRAIN_BASE_URL has to name the server's address for provider compatible"));
  }
  return facts;
}

/**
 * The names of the providers file's entries, as the agent finds the file (src/brain/llm/customProviders.ts, and its
 * mount into the box, src/container/box.ts): BRAIN_PROVIDERS_FILE of the shell or of .env, else llm-providers.json,
 * from the repository's folder. The file holds no key, only the names of the variables that do. None where there is
 * no such file or it cannot be read.
 */
export function providerEntries(root, env, shell = {}) {
  const named = String(shell.BRAIN_PROVIDERS_FILE ?? "").trim() || String(env.BRAIN_PROVIDERS_FILE ?? "").trim() || "llm-providers.json";
  try {
    const providers = JSON.parse(fs.readFileSync(path.resolve(root, named), "utf8"))?.providers;
    if (typeof providers !== "object" || providers === null || Array.isArray(providers)) return [];
    // The code's rule for an entry's name, and never a built-in one.
    return Object.keys(providers).filter((name) => /^[a-z0-9][a-z0-9._-]{0,39}$/.test(name) && !Object.prototype.hasOwnProperty.call(PROVIDERS, name));
  } catch {
    return [];
  }
}

/**
 * Docker, from what its commands said: `version` is `docker --version` (null: not installed), `info`
 * the daemon's memory in bytes, its version and the system it reports as its own, `engine` ("Docker
 * Desktop" for Docker Desktop; null: it does not answer; `denied`: because this user may not ask it),
 * `compose` the version of `docker compose`, `running` this project's containers that are up
 * (`runningFrom`), `starts` whether a start would bring the project's own server up (`serverStarts`).
 *
 * Another folder's containers are the user's to decide about, not a note: the project's server, the
 * agent's container and the dashboard have one name and one set of ports on a machine, so a start from
 * this folder would join them, and stopping here would stop them (the skill's section 5).
 */
export function dockerFacts({ version, info, compose, running = [], denied = false, starts = false }) {
  if (!version) return [fact("docker", "missing", "Docker", "not installed: the docker command is not found")];
  const facts = [];
  if (!info && denied) {
    facts.push(fact("docker", "missing", "Docker", `installed (${version}), but this user may not use it (permission denied): on Linux the user has to be in the docker group`));
  } else if (!info) {
    facts.push(fact("docker", "missing", "Docker", `installed (${version}), but it does not answer: it is not running`));
  } else {
    facts.push(fact("docker", "ok", "Docker", `running (${[info.server, info.engine].filter(Boolean).join(", ")})`));
    // lan2: the agent's containers are all a singleplayer world asks of Docker (about 0.75 GiB with one agent at work,
    // measured on 2026-12-11), so memory below a server's need is said and is nothing to do. Unless a start would
    // bring that server up: then `npm run up` refuses ("one more does not fit"), and the memory is missing.
    facts.push(
      info.memory >= DOCKER_NEED_BYTES
        ? fact("docker-memory", "ok", "Docker's memory", `${gib(info.memory)} (the project's own Minecraft server would need ${gib(DOCKER_NEED_BYTES)}; a singleplayer world opened to LAN needs none of it)`)
        : starts
          ? fact("docker-memory", "missing", "Docker's memory", `${gib(info.memory)}: too little for the project's own Minecraft server, which npm run up would start now (MC_EULA=TRUE, nothing answers at the game port) and which needs ${gib(DOCKER_NEED_BYTES)}, so 6 GB or more (Docker Desktop: Settings, Resources; with WSL 2 on Windows: memory= under [wsl2] in .wslconfig). A singleplayer world opened to LAN at the port needs none of it`)
          : fact("docker-memory", "info", "Docker's memory", `${gib(info.memory)}: the agent's containers took about 0.75 GiB with one agent at work; only the project's own Minecraft server needs ${gib(DOCKER_NEED_BYTES)}, so 6 GB or more for that way (Docker Desktop: Settings, Resources; with WSL 2 on Windows: memory= under [wsl2] in .wslconfig)`)
    );
    const elsewhere = running.filter((r) => r.from === "elsewhere");
    const others = running.filter((r) => r.from !== "elsewhere");
    if (others.length > 0) {
      const fromHere = others.every((r) => r.from === "here") ? " (started from this folder)" : "";
      facts.push(fact("docker-running", "info", "Already running", `${others.map((r) => r.name).join(", ")}${fromHere}`));
    }
    if (elsewhere.length > 0) {
      const dirs = [...new Set(elsewhere.map((r) => r.dir))].join(", ");
      const names = elsewhere.map((r) => r.name).join(", ");
      facts.push(fact("docker-elsewhere", "decide", "Another copy runs", `${names}, started from ${dirs}: the project's server, container and dashboard exist once on a machine, whatever the folder`));
    }
  }
  facts.push(
    compose
      ? fact("compose", "ok", "Docker Compose", compose)
      : fact("compose", "missing", "Docker Compose", "docker compose is not there: it comes with Docker Desktop, on Linux as the compose plugin")
  );
  return facts;
}

/**
 * This project's containers that are up, from the lines `name|folder` of `docker ps`. The folder is
 * the one compose was called in (its label) and is empty for a container that compose did not start.
 * Each is told where it was started `from`: "here" (the folder `root`), "elsewhere" (another folder,
 * `dir`) or "unknown".
 */
export function runningFrom(listed, root, same = samePlace) {
  const out = [];
  for (const line of listed.split(/\r?\n/)) {
    const at = line.indexOf("|");
    const name = (at < 0 ? line : line.slice(0, at)).trim();
    const dir = at < 0 ? "" : line.slice(at + 1).trim();
    if (!name.startsWith("voxelborne-")) continue;
    out.push({ name, dir, from: !dir ? "unknown" : same(dir, root) ? "here" : "elsewhere" });
  }
  return out;
}

export function diskFact(freeBytes) {
  if (freeBytes === null) return fact("disk", "info", "Free disk space", "not read on this system");
  if (freeBytes >= DISK_NEED_BYTES) return fact("disk", "ok", "Free disk space", gib(freeBytes));
  return fact("disk", "decide", "Free disk space", `${gib(freeBytes)}: a first start takes about 2 GB (the agent's image and the packages); the project's own server adds 1.3 GB and a world that grows as it is played`);
}

/**
 * The world the agent will join, from what the game port says (lan2). The look cannot see the game: a port
 * that answers is taken for the world or server, as `npm run up` takes it. A port where nothing answers is
 * the user's to settle while the EULA is not accepted: they open a singleplayer world to LAN there, which is
 * theirs to do in the game, or choose the project's own server. With the EULA accepted `npm run up` starts
 * that server by itself, so nothing is open.
 */
export function worldFact(port, answers, eula) {
  const what = `World (port ${port})`;
  if (answers) return fact("game-port", "info", what, "something answers there: npm run up takes it for the Minecraft world or server, uses it as it is and starts none");
  if (eula) return fact("game-port", "info", what, `nothing answers there: npm run up starts the project's own Minecraft server (MC_EULA=TRUE). For a singleplayer world instead, the user opens it to LAN at port ${port} before the start`);
  return fact("game-port", "decide", what, `nothing answers there yet: before the start the user opens a singleplayer world to LAN at port ${port} (in the game: Esc, Open to LAN, Port Number ${port}), or chooses the project's own server, which needs the Minecraft EULA accepted`);
}

/** The overview as text: one line a fact, then what is still to do. */
export function render(facts) {
  const width = Math.max(...facts.map((f) => f.what.length));
  const lines = facts.map((f) => `  ${f.state.padEnd(8)}${f.what.padEnd(width)}  ${f.says}`);
  const open = [...new Set(facts.filter((f) => f.state === "missing" || f.state === "decide").map((f) => f.what))];
  const end = open.length > 0 ? `Still to do: ${open.join(", ")}.` : "Everything is there: npm run up starts it.";
  return ["What is here for Voxelborne (nothing was changed):", "", ...lines, "", end].join("\n");
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: "utf8", timeout: 20_000, windowsHide: true, ...options });
  if (result.error || result.status !== 0) return null;
  return (result.stdout ?? "").trim();
}

/** Whether two paths are the same folder (a link resolved; no case on the systems whose disks have none). */
function samePlace(a, b) {
  const real = (p) => {
    try {
      return fs.realpathSync(p);
    } catch {
      return path.resolve(p);
    }
  };
  const [x, y] = [real(a), real(b)];
  return process.platform === "win32" || process.platform === "darwin" ? x.toLowerCase() === y.toLowerCase() : x === y;
}

function portAnswers(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: "127.0.0.1", port });
    const done = (answer) => {
      socket.destroy();
      resolve(answer);
    };
    socket.setTimeout(500, () => done(false));
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
  });
}

/** Looks at the machine and the repository at `root`. Runs read-only commands only. */
export async function look(root, shell = process.env) {
  const facts = [];

  let packageJson = null;
  try {
    packageJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  } catch {
    // no package.json: said below
  }
  const here = packageJson?.name === "voxelborne" && fs.existsSync(path.join(root, ".env.example")) && fs.existsSync(path.join(root, "compose.yaml"));
  facts.push(here ? fact("repository", "ok", "Repository", `${root} (version ${packageJson.version})`) : fact("repository", "missing", "Repository", `${root} is not Voxelborne's folder`));

  facts.push(nodeFact(process.version, nodeNeed(packageJson)));
  facts.push(npmFact(shell));

  // .env and the game port first: whether a start would bring the project's own server up decides what
  // Docker's memory and the console's password are, a note or something missing. The lines keep their order.
  let text = null;
  try {
    text = fs.readFileSync(path.join(root, ".env"), "utf8");
  } catch {
    // no .env: said by envFacts
  }
  const env = text === null ? {} : parseEnv(text);
  const game = gamePort(env);
  const answers = await portAnswers(game);
  const starts = serverStarts(answers, env);

  const version = run("docker", ["--version"]);
  let info = null;
  let running = [];
  let denied = false;
  if (version) {
    const asked = spawnSync("docker", ["info", "--format", "{{.MemTotal}}|{{.ServerVersion}}|{{.OperatingSystem}}"], { encoding: "utf8", timeout: 20_000, windowsHide: true });
    const said = /^(\d+)\|([^|]*)\|(.*)$/.exec(asked.status === 0 ? String(asked.stdout ?? "").trim() : "");
    if (said) {
      info = { memory: Number(said[1]), server: said[2], engine: said[3] };
      running = runningFrom(run("docker", ["ps", "--format", '{{.Names}}|{{.Label "com.docker.compose.project.working_dir"}}']) ?? "", root);
    } else {
      denied = /permission denied/i.test(String(asked.stderr ?? ""));
    }
  }
  facts.push(...dockerFacts({ version, info, running, denied, starts, compose: version ? run("docker", ["compose", "version", "--short"]) : null }));

  let free = null;
  try {
    if (typeof fs.statfsSync === "function") {
      const disk = fs.statfsSync(root);
      free = Number(disk.bavail) * Number(disk.bsize);
    }
  } catch {
    // not read: said by diskFact
  }
  facts.push(diskFact(free));

  const tsx = path.join(root, "node_modules", ".bin", process.platform === "win32" ? "tsx.cmd" : "tsx");
  facts.push(fs.existsSync(tsx) ? fact("packages", "ok", "Packages", "installed (node_modules/)") : fact("packages", "missing", "Packages", "not installed yet: npm install"));

  facts.push(...envFacts(text, shell, starts, providerEntries(root, env, shell)));

  facts.push(worldFact(game, answers, eulaAccepted(env)));
  // The dashboard is the box's unless the agent runs on the PC (src/up.ts, compose.agent.yaml).
  const control = Number((((env.AGENT_RUNTIME ?? "").trim().toLowerCase() === "node" ? env.CONTROL_PORT : env.BOX_CONTROL_PORT) ?? "").trim()) || 8770;
  facts.push(
    (await portAnswers(control))
      ? fact("dashboard-port", "info", `Port ${control}`, "something answers there: a dashboard of this project, or another program")
      : fact("dashboard-port", "info", `Port ${control}`, "free: the dashboard's")
  );

  facts.push(fact("client", "info", "Minecraft", "not looked for: Java Edition 1.21.11, in which the user opens a singleplayer world to LAN for the agent; with the project's own server it is needed only to watch the agent and to talk to it"));
  facts.push(
    process.platform === "linux"
      ? fact("platform", "info", "Platform", `linux ${process.arch}: the agent's container is untested on Linux (guide/troubleshooting.md, "Platforms")`)
      : fact("platform", "info", "Platform", `${process.platform} ${process.arch}`)
  );
  return facts;
}

async function main() {
  const args = process.argv.slice(2);
  const at = args.indexOf("--root");
  const own = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");
  const root = path.resolve(at >= 0 && args[at + 1] ? args[at + 1] : own);
  const facts = await look(root);
  console.log(args.includes("--json") ? JSON.stringify({ root, facts }, null, 2) : render(facts));
}

const self = fs.realpathSync(fileURLToPath(import.meta.url));
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === self) await main();
