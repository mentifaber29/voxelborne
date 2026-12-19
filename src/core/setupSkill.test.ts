// doc2: the setup skill (.agents/skills/setup) held to the repository it sets up. The skill is
// instructions for a user's coding agent and a script that runs before `npm install`, so neither can
// import the code: what they say of it (commands, settings, files, the lines a start prints, a
// server's memory, the providers' keys, the ports) is repeated there. These tests fail when a
// repetition is wrong, and they hold the script to its one promise: a key is never printed.
// A copy of the code without the skill (the box's image) has nothing to hold: the tests are skipped.
//
// lan2 (the owner, 2026-12-11): the usual place of the agent is the user's singleplayer world, opened to LAN at the
// game port, and the project's own server is the second way. So the look no longer counts the EULA, the console's
// password and a server's memory among what is still to do; the world's port is what it says instead. What the skill
// says of the game itself (the buttons of "Open to LAN") no test can hold: no file of the game is in the repository.
// One state keeps a server's needs among what is to do (the round's second rehearsal of the skill): the EULA accepted
// and nothing at the game port, where `npm run up` starts the project's own server and refuses without them.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { LLM_PROVIDERS, PROVIDER_DEFAULTS } from "../brain/config";
import { readCustomProviders } from "../brain/llm/customProviders";
import { DEFAULT_BOT_NAME } from "../brain/spawn/settings";
import { MAX_SERVERS, memoryNeeded, poolServer } from "../server/pool";

const ROOT = path.resolve(__dirname, "..", "..");
const SKILL_DIR = path.join(ROOT, ".agents", "skills", "setup");
const SKILL_FILE = path.join(SKILL_DIR, "SKILL.md");
const LOOK_FILE = path.join(SKILL_DIR, "scripts", "look.mjs");
const skip = fs.existsSync(SKILL_FILE) ? false : "no setup skill in this copy of the code";

interface Fact {
  id: string;
  state: "ok" | "missing" | "decide" | "info";
  what: string;
  says: string;
}

/** What scripts/look.mjs exports: its figures and the pure half of the look. */
interface Look {
  DOCKER_NEED_BYTES: number;
  DISK_NEED_BYTES: number;
  PROVIDERS: Record<string, { key: string; keyNeeded: boolean; hasModel: boolean }>;
  parseEnv(text: string): Record<string, string>;
  nodeNeed(packageJson: unknown): number;
  nodeFact(version: string | null, need: number): Fact;
  npmFact(env: Record<string, string | undefined>): Fact;
  gamePort(env: Record<string, string>): number;
  eulaAccepted(env: Record<string, string>): boolean;
  serverStarts(answers: boolean, env: Record<string, string>): boolean;
  worldFact(port: number, answers: boolean, eula: boolean): Fact;
  envFacts(text: string | null, shell?: Record<string, string>, starts?: boolean, entries?: string[]): Fact[];
  providerEntries(root: string, env: Record<string, string>, shell?: Record<string, string | undefined>): string[];
  dockerFacts(seen: {
    version: string | null;
    info: { memory: number; server: string; engine?: string } | null;
    compose: string | null;
    running?: { name: string; dir: string; from: "here" | "elsewhere" | "unknown" }[];
    denied?: boolean;
    starts?: boolean;
  }): Fact[];
  runningFrom(listed: string, root: string, same?: (a: string, b: string) => boolean): { name: string; dir: string; from: "here" | "elsewhere" | "unknown" }[];
  diskFact(freeBytes: number | null): Fact;
  render(facts: Fact[]): string;
}

// The script is an ES module outside src/, so it is loaded by its path at run time.
const look = (): Promise<Look> => import(pathToFileURL(LOOK_FILE).href) as Promise<Look>;

const GIB = 1024 ** 3;
const skill = (): string => fs.readFileSync(SKILL_FILE, "utf8");
const stateOf = (facts: Fact[], id: string): string | undefined => facts.find((f) => f.id === id)?.state;

/** The skill's front matter as its lines `name: value`, and the text after it. */
function parts(text: string): { front: Record<string, string>; body: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(text);
  assert.ok(m, "SKILL.md begins with front matter between two lines of ---");
  const front: Record<string, string> = {};
  for (const line of m[1].split(/\r?\n/)) {
    const field = /^([a-z-]+):\s+(.*)$/.exec(line);
    assert.ok(field, `a front matter line is "name: value" on one line, which every reader of the format takes: ${line.slice(0, 60)}`);
    front[field[1]] = field[2];
  }
  return { front, body: m[2] };
}

/** The code spans of a text, without their marks. */
const spans = (text: string): string[] => [...text.matchAll(/`([^`\n]+)`/g)].map((m) => m[1]);

test("doc2: the setup skill has the form of the Agent Skills format", { skip }, () => {
  const { front, body } = parts(skill());
  // agentskills.io/specification: the name is the directory's, lower case with single hyphens, 64 characters at most.
  assert.equal(front.name, path.basename(SKILL_DIR));
  assert.match(front.name, /^[a-z0-9]+(-[a-z0-9]+)*$/);
  assert.ok(front.name.length <= 64);
  // The description is what an agent decides by whether to load the skill: 1,024 characters at most, with the user's sentence in it.
  assert.ok(front.description.length > 100 && front.description.length <= 1024, `the description has ${front.description.length} characters`);
  assert.ok(front.description.includes('"Make it work"'));
  // A plain value on one line: a colon and a space, or a hash after a space, would end it for a YAML reader.
  for (const [name, value] of Object.entries(front)) assert.ok(!/: | #/.test(value) && !/^["'>|[{&*!%@`]/.test(value), `${name} is a plain value`);
  if (front.compatibility !== undefined) assert.ok(front.compatibility.length <= 500);
  assert.ok(body.split(/\r?\n/).length < 500, "the body stays under the format's 500 lines");
});

test("doc2: every command the setup skill names exists", { skip }, () => {
  const scripts = new Set(Object.keys((JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")) as { scripts: Record<string, string> }).scripts));
  const named = [...skill().matchAll(/\bnpm run ([a-z][a-z0-9:-]*)/g)].map((m) => m[1]);
  assert.ok(named.length >= 5, "the skill was read");
  assert.deepEqual(named.filter((name) => !scripts.has(name)), []);
  assert.ok(skill().includes("node .agents/skills/setup/scripts/look.mjs"), "the skill names its script by the path from the repository's root");
});

// env1 (the owner, 2026-12-18): .env.example is what a start needs set and nothing else; every other setting has its
// default in the code and its row on the guide's Settings page. The skill has the user fill in lines of the copied
// template ("The template has each line already"), so each of those lines is in .env.example; a setting it only
// names (AGENT_RUNTIME, which it tells the agent to leave alone) is on the Settings page.
test("doc2: every line the setup skill has the user fill in is in .env.example, and every setting it names is a setting", { skip }, () => {
  const text = skill();
  const inExample = new Set([...fs.readFileSync(path.join(ROOT, ".env.example"), "utf8").matchAll(/^#?([A-Z][A-Z0-9_]*)=/gm)].map((m) => m[1]));
  const nameOf = (span: string): string[] => (/^([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)(?:=.*)?$/.exec(span) ?? []).slice(1);
  const named = new Set(spans(text).flatMap(nameOf));
  assert.ok(named.has("MC_EULA") && named.has("BRAIN_PROVIDER") && named.size >= 8, "the skill was read");
  // The table "Lines in `.env`" by provider, and the two lines of the project's own server.
  const rows = text.split(/\r?\n/).filter((line) => /^\| (?!---)/.test(line) && /`[A-Z][A-Z0-9_]*=/.test(line));
  const lines = new Set([...rows.flatMap((row) => spans(row).flatMap(nameOf)), "MC_EULA", "RCON_PASSWORD"]);
  assert.ok(lines.has("OPENAI_API_KEY") && lines.has("BRAIN_BASE_URL") && lines.size >= 9, "the skill's table of lines was read");
  assert.deepEqual([...lines].filter((name) => !inExample.has(name)).sort(), [], "a line the skill has the user fill in is not in .env.example");
  const settingsPage = path.join(ROOT, "guide", "reference", "settings.md");
  if (fs.existsSync(settingsPage)) {
    const onPage = new Set([...fs.readFileSync(settingsPage, "utf8").matchAll(/^\| `([A-Z][A-Z0-9_]*)` \|/gm)].map((m) => m[1]));
    assert.deepEqual([...named].filter((name) => !onPage.has(name)).sort(), [], "the skill names a setting that guide/reference/settings.md does not list");
  }
});

test("doc2: every file and heading the setup skill names is there", { skip }, () => {
  const text = skill();
  // Named in the skill and made on the user's machine, not part of the repository.
  const made = new Set([".env", ".wslconfig"]);
  const files = new Set(spans(text).filter((span) => /^[\w./-]+\.(md|mjs|ts|json|ya?ml|example)$/.test(span) && !made.has(span)));
  assert.ok(files.size >= 5, "the skill was read");
  assert.deepEqual([...files].filter((file) => !fs.existsSync(path.join(ROOT, file))).sort(), []);
  // "Heading" in `guide/page.md`: the page has that heading.
  const places = [...text.matchAll(/"([^"\n]+)"\s+in\s+`(guide\/[\w./-]+\.md)`/g)];
  assert.ok(places.length >= 3, "the skill's places in the guide were read");
  // lan2: the two ways are two headings of one page, named together, so the first is added by hand.
  assert.ok(text.replace(/\s+/g, " ").includes('"A singleplayer world opened to LAN" and "A server the project starts" in `guide/worlds-and-servers.md`'));
  for (const [, heading, page] of [...places, ["", "A singleplayer world opened to LAN", "guide/worlds-and-servers.md"]]) {
    const headings = fs.readFileSync(path.join(ROOT, page), "utf8").split(/\r?\n/).flatMap((line) => (/^#{1,6}\s+(.+?)\s*$/.exec(line) ?? []).slice(1));
    assert.ok(headings.includes(heading), `${page} has no heading "${heading}"`);
  }
});

test("doc2: the lines of a start that the setup skill quotes are the code's", { skip }, () => {
  // The skill's text with its line breaks taken out: a quoted line may be wrapped there.
  const text = skill().replace(/\s+/g, " ");
  const quoted: [said: string, inFile: string, asWritten?: string][] = [
    ["starting the agent in the box", "src/up.ts"],
    ["dashboard http://127.0.0.1:8770/", "src/up.ts", "dashboard ${controlUrl}/"],
    ["[up]", "src/up.ts", "[up] "],
    ["nothing to do; waiting", "src/brain/cli.ts"],
    ["Building is off", "src/up.ts"],
    ["No budget is set", "src/brain/loop.ts"],
    // lan2: the line by which a start shows that it found the user's world, and the red one when the world was not open.
    ["and is used as it is", "src/server/ensureServer.ts"],
    ["No Minecraft server answers", "src/server/ensureServer.ts"],
    // The same for the way of the project's own server (the second rehearsal read these lines out of the code).
    ["so the project's own server is started there", "src/server/ensureServer.ts"],
    ["pool server 1 is up", "src/server/ensureServer.ts", "pool server ${n} is up at"]
  ];
  for (const [said, inFile, asWritten] of quoted) {
    assert.ok(text.includes(said), `the skill no longer quotes: ${said}`);
    assert.ok(fs.readFileSync(path.join(ROOT, inFile), "utf8").includes(asWritten ?? said), `${inFile} no longer says "${asWritten ?? said}": the skill's section 5 quotes it`);
  }
  // The one model call of a default start that no task asked for (sw1b, chat2): the first agent says at its join that
  // building is off, and with a profile the voice puts that line into its own words.
  assert.ok(text.includes("says once in the chat that building is switched off"), "the skill names the call a default start makes");
  assert.ok(fs.readFileSync(path.join(ROOT, "src", "brain", "cli.ts"), "utf8").includes("agent.announce(BUILD_OFF_JOIN_LINE)"), "src/brain/cli.ts no longer says the line at the join: the skill's section 5 counts its call");
  // The look's line for another copy of the project, which the skill's section 5 names.
  assert.ok(text.includes('"Another copy runs"') && fs.readFileSync(LOOK_FILE, "utf8").includes('"Another copy runs"'));
  // The bot's name and the first world's directory, as the skill tells them before the first start. The name is the
  // code's default (env1: .env.example names none).
  assert.ok(text.includes(`\`${DEFAULT_BOT_NAME}\``));
  assert.ok(text.includes("`server-data/`") && poolServer(1).dataDir === "server-data");
  assert.ok(text.includes("`localhost:25565`") && poolServer(1).gamePort === 25565);
  // lan2: the port the user types into the game is the one `npm run up` looks at, and the second port goes with --server 2.
  assert.ok(text.includes("Type `25565` into **Port Number**") && text.includes("looks at the game port, 25565"));
  assert.ok(text.includes("port `25566` and the agent started with `npm run up -- --server 2`") && poolServer(2).gamePort === 25566);
  // The container the look names when the project's own server holds the port.
  assert.ok(text.includes(`\`${poolServer(1).container}\``), "the skill names pool server 1's container");
});

test("doc2: the look counts as the code does", { skip }, async () => {
  const l = await look();
  // One server in Docker with its headroom (src/server/pool.ts): what `npm run up` refuses below.
  assert.equal(l.DOCKER_NEED_BYTES, memoryNeeded(1));
  // The skill and Getting started say that figure in whole gigabytes, for the project's own server alone (lan2).
  const whole = Math.ceil(memoryNeeded(1) / GIB);
  assert.ok(skill().includes(`${whole} GB`), `the skill names ${whole} GB`);
  const started = path.join(ROOT, "guide", "getting-started.md");
  if (fs.existsSync(started)) assert.ok(fs.readFileSync(started, "utf8").includes(`at least ${whole} GB`), `Getting started names ${whole} GB`);
  // The providers and the key each reads (src/brain/config.ts).
  assert.deepEqual(Object.keys(l.PROVIDERS).sort(), [...LLM_PROVIDERS].sort());
  for (const provider of LLM_PROVIDERS) {
    const own = PROVIDER_DEFAULTS[provider];
    assert.deepEqual(l.PROVIDERS[provider], { key: own.keyVariable, keyNeeded: own.keyNeeded, hasModel: own.model !== null }, provider);
    assert.ok(skill().includes(`\`${own.keyVariable}=\``), `the skill's table has the line of ${own.keyVariable}`);
  }
  // The game port by the server's number (src/server/pool.ts).
  for (let n = 1; n <= MAX_SERVERS; n++) assert.equal(l.gamePort({ MC_SERVER: String(n) }), poolServer(n).gamePort, `server ${n}`);
  assert.equal(l.gamePort({}), poolServer(1).gamePort);
  // `npm run up` always names a pool server (src/up.ts), so a port that only .env sets is not used (src/server/pool.ts).
  assert.equal(l.gamePort({ MC_PORT: "25570" }), poolServer(1).gamePort);
  // The Node.js the package asks for, as the skill's heading says it.
  const packageJson = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")) as { name: string; engines: { node: string } };
  assert.equal(packageJson.engines.node, `>=${l.nodeNeed(packageJson)}`);
  assert.ok(skill().includes(`### Node.js, ${l.nodeNeed(packageJson)} or newer`));
  // The package's name, by which the look knows the repository's folder.
  assert.ok(fs.readFileSync(LOOK_FILE, "utf8").includes(`packageJson?.name === "${packageJson.name}"`));
});

test("doc2: the look never prints a key or a password", { skip }, async () => {
  const l = await look();
  // The last one has a key's shape and is pasted where the provider's name goes: a name of letters, digits, "-"
  // and "_" may be a key (SK-07).
  const secrets = ["sk-proj-Abc123-not-a-real-key", "hunter2-not-real", "sk-ant-other-not-real", "shell-key-not-real", "NotA-Real_Key0123456789-abcdefGHIJKLmnop"];
  const file = [`OPENAI_API_KEY=${secrets[0]}`, `RCON_PASSWORD="${secrets[1]}"`, `ANTHROPIC_API_KEY=${secrets[2]}`, "MC_EULA=TRUE"].join("\n");
  const cases: Fact[][] = [
    l.envFacts(file),
    l.envFacts(file, { OPENAI_API_KEY: secrets[3] }),
    l.envFacts(`BRAIN_PROVIDER=anthropic\n${file}`, { ANTHROPIC_API_KEY: secrets[3] }),
    l.envFacts(`BRAIN_PROVIDER=compatible\nBRAIN_API_KEY=${secrets[0]}\nBRAIN_BASE_URL=http://127.0.0.1:11434/v1`),
    l.envFacts(`BRAIN_PROVIDER=my-server\n${file}`),
    l.envFacts(`BRAIN_PROVIDER=${secrets[4]}\n${file}`),
    l.envFacts(`BRAIN_PROVIDER=${secrets[4]}\n${file}`, {}, false, ["my-server"])
  ];
  for (const facts of cases) {
    // Without case: the look reads the provider's name in lower case, as the code does (SK-08).
    const said = `${JSON.stringify(facts)}\n${l.render(facts)}`.toLowerCase();
    for (const secret of secrets) assert.ok(!said.includes(secret.toLowerCase()), "a secret's value is in what the look says");
  }
  // The script itself prints nothing but the facts: no line of it writes the file's text or the environment.
  const source = fs.readFileSync(LOOK_FILE, "utf8");
  assert.equal((source.match(/console\.(log|error|warn|info)\(/g) ?? []).length, 1, "one place prints, the overview at the end");
  assert.ok(!/\b(writeFile|appendFile|rmSync|unlink|rename|mkdir|copyFile)\w*\(/.test(source), "the look writes and removes nothing");
});

test("doc2: what the look says of .env", { skip }, async () => {
  const l = await look();
  // No file yet: the file and the key are still to come, and the first overview says so. The EULA is a note (lan2):
  // only the project's own server asks for it, and a start in a singleplayer world never does.
  assert.deepEqual(
    l.envFacts(null).map((f) => [f.id, f.state]),
    [
      ["env", "missing"],
      ["eula", "info"],
      ["key", "missing"]
    ]
  );
  // The template as it is copied: the key empty, the EULA not accepted and nothing to do, the server's password there.
  const template = l.envFacts(fs.readFileSync(path.join(ROOT, ".env.example"), "utf8"));
  assert.deepEqual(
    template.map((f) => [f.id, f.state]),
    [
      ["env", "ok"],
      ["eula", "info"],
      ["key", "missing"]
    ]
  );
  assert.match(template[1].says, /only the project's own Minecraft server needs it, a singleplayer world opened to LAN does not/);
  // The EULA as src/server/ensureServer.ts reads it: TRUE in any case, nothing else.
  assert.equal(stateOf(l.envFacts("MC_EULA=true"), "eula"), "ok");
  assert.equal(stateOf(l.envFacts("MC_EULA= TRUE  # accepted on 2026-12-10"), "eula"), "ok");
  assert.equal(stateOf(l.envFacts("MC_EULA=yes"), "eula"), "info");
  assert.equal(stateOf(l.envFacts("#MC_EULA=TRUE"), "eula"), "info");
  assert.deepEqual([l.eulaAccepted({ MC_EULA: " true " }), l.eulaAccepted({ MC_EULA: "yes" }), l.eulaAccepted({})], [true, false, false]);
  // The console's password is the project's own server's too: empty, it is said and holds no start in a world.
  assert.equal(stateOf(l.envFacts("MC_EULA=TRUE\nRCON_PASSWORD="), "rcon"), "info");
  // Unless a start would bring that server up (the EULA accepted, nothing at the game port): `npm run up` refuses
  // without the password then, so it is missing, and the line says the other way out too.
  const noPassword = l.envFacts("MC_EULA=TRUE\nRCON_PASSWORD=", {}, true).find((f) => f.id === "rcon");
  assert.equal(noPassword?.state, "missing");
  assert.match(noPassword?.says ?? "", /npm run up would start the project's own Minecraft server now .* A singleplayer world opened to LAN at the port needs none$/);
  assert.equal(stateOf(l.envFacts("MC_EULA=TRUE\nRCON_PASSWORD=local-dev", {}, true), "rcon"), undefined);
  // The key of the provider in use, and only that one.
  assert.equal(stateOf(l.envFacts("OPENAI_API_KEY=x-not-real"), "key"), "ok");
  assert.equal(stateOf(l.envFacts("BRAIN_PROVIDER=anthropic\nOPENAI_API_KEY=x-not-real"), "key"), "missing");
  assert.equal(stateOf(l.envFacts("BRAIN_PROVIDER=anthropic\nANTHROPIC_API_KEY=x-not-real"), "key"), "ok");
  // A provider without a model of its own needs BRAIN_MODEL; a server of the user's own its address, and no key.
  assert.equal(stateOf(l.envFacts("BRAIN_PROVIDER=openrouter\nOPENROUTER_API_KEY=x-not-real"), "model"), "missing");
  assert.equal(stateOf(l.envFacts("BRAIN_PROVIDER=openrouter\nOPENROUTER_API_KEY=x-not-real\nBRAIN_MODEL=some/model"), "model"), undefined);
  const own = l.envFacts("BRAIN_PROVIDER=compatible\nBRAIN_MODEL=some-model");
  assert.deepEqual([stateOf(own, "key"), stateOf(own, "base-url")], ["info", "missing"]);
  // The provider's name in any case, as src/brain/config.ts reads it: its key is looked for (SK-08).
  assert.equal(stateOf(l.envFacts("BRAIN_PROVIDER=Anthropic"), "key"), "missing");
  assert.equal(stateOf(l.envFacts("BRAIN_PROVIDER=Anthropic\nANTHROPIC_API_KEY=x-not-real"), "key"), "ok");
  // An entry of the providers file: its key's variable is named there, so nothing is said of a key. A name that is
  // neither built in nor an entry is refused at the start, so it is missing, and its value is not said (M2, SK-07).
  const entry = l.envFacts("BRAIN_PROVIDER=My-Server", {}, false, ["my-server"]).find((f) => f.id === "key");
  assert.equal(entry?.state, "info");
  assert.match(entry?.says ?? "", /^provider my-server is an entry of the providers file/);
  const unknown = l.envFacts("BRAIN_PROVIDER=my-server").find((f) => f.id === "key");
  assert.equal(unknown?.state, "missing");
  assert.ok(!(unknown?.says ?? "").includes("my-server"), "the value of a name that is no provider is not said");
  // The entries as the agent finds and reads the file (src/brain/llm/customProviders.ts): BRAIN_PROVIDERS_FILE of the
  // shell or .env, else llm-providers.json.
  const example = Object.keys(readCustomProviders(path.join(ROOT, "llm-providers.example.json"), LLM_PROVIDERS) ?? {});
  assert.ok(example.length >= 2, "the example was read");
  assert.deepEqual(l.providerEntries(ROOT, { BRAIN_PROVIDERS_FILE: "llm-providers.example.json" }), example);
  assert.deepEqual(l.providerEntries(ROOT, { BRAIN_PROVIDERS_FILE: "no-such-file.json" }, { BRAIN_PROVIDERS_FILE: "llm-providers.example.json" }), example);
  assert.deepEqual(l.providerEntries(ROOT, { BRAIN_PROVIDERS_FILE: "no-such-file.json" }), []);
  assert.deepEqual(l.parseEnv('A=1\n# B=2\nexport C="x y"\nD=plain # note\nE=\n not a line'), { A: "1", C: "x y", D: "plain", E: "" });
});

test("doc2: what the look says of Node.js, Docker and the disk", { skip }, async () => {
  const l = await look();
  assert.equal(l.nodeFact("v22.0.0", 22).state, "ok");
  assert.equal(l.nodeFact("v20.19.1", 22).state, "missing");
  assert.equal(l.nodeFact(null, 22).state, "missing");
  // Not installed: one line, and nothing is said of what cannot be known.
  assert.deepEqual(l.dockerFacts({ version: null, info: null, compose: null }).map((f) => [f.id, f.state]), [["docker", "missing"]]);
  // Installed and not running: the commonest first finding on a PC with Docker Desktop.
  const asleep = l.dockerFacts({ version: "Docker version 29.8.1", info: null, compose: "5.5.1" });
  assert.deepEqual(asleep.map((f) => [f.id, f.state]), [["docker", "missing"], ["compose", "ok"]]);
  assert.match(asleep[0].says, /not running/);
  // Installed and running, but not for this user (Linux, a user outside the docker group): said as that.
  assert.match(l.dockerFacts({ version: "Docker version 29.8.1", info: null, compose: "5.5.1", denied: true })[0].says, /permission denied/);
  // Docker's memory against one server's need, at the line where `npm run up` refuses to start the project's own
  // server. Below it nothing is missing since lan2: the agent's containers are all a singleplayer world asks of Docker.
  const withMemory = (memory: number): Fact[] => l.dockerFacts({ version: "Docker version 29.8.1", info: { memory, server: "29.8.1" }, compose: "5.5.1" });
  assert.equal(stateOf(withMemory(memoryNeeded(1)), "docker-memory"), "ok");
  assert.equal(stateOf(withMemory(memoryNeeded(1) - 1), "docker-memory"), "info");
  assert.equal(stateOf(withMemory(4 * GIB), "docker-memory"), "info");
  assert.match(withMemory(4 * GIB).find((f) => f.id === "docker-memory")?.says ?? "", /^4\.0 GiB: .* only the project's own Minecraft server needs 5\.3 GiB, so 6 GB or more for that way/);
  // Where a start would bring the project's own server up, too little memory is missing: `npm run up` refuses there
  // ("one more does not fit" in src/server/ensureServer.ts). Enough memory is enough either way.
  const starting = (memory: number): Fact[] => l.dockerFacts({ version: "Docker version 29.8.1", info: { memory, server: "29.8.1" }, compose: "5.5.1", starts: true });
  assert.equal(stateOf(starting(memoryNeeded(1)), "docker-memory"), "ok");
  assert.equal(stateOf(starting(memoryNeeded(1) - 1), "docker-memory"), "missing");
  assert.match(starting(4 * GIB).find((f) => f.id === "docker-memory")?.says ?? "", /^4\.0 GiB: too little for the project's own Minecraft server, which npm run up would start now .* needs 5\.3 GiB, so 6 GB or more .* A singleplayer world opened to LAN at the port needs none of it$/);
  assert.ok(fs.readFileSync(path.join(ROOT, "src", "server", "ensureServer.ts"), "utf8").includes("one more does not fit"));
  assert.equal(stateOf(l.dockerFacts({ version: "Docker version 29.8.1", info: { memory: 8 * GIB, server: "29.8.1" }, compose: null }), "compose"), "missing");
  // The project's containers that already run (rehearsal A: a copy that runs, and a second clone beside it). Started from
  // this folder they are a note; started from another folder they are the user's to decide about, since the
  // server, the box and the dashboard exist once on a machine and a start here would join or renew them.
  const up = (from: "here" | "elsewhere" | "unknown"): Fact[] =>
    l.dockerFacts({ version: "Docker version 29.8.1", info: { memory: 8 * GIB, server: "29.8.1", engine: "Docker Desktop" }, compose: "5.5.1", running: [{ name: "voxelborne-server-mc-1", dir: "/another/clone", from }] });
  assert.deepEqual([stateOf(up("here"), "docker-running"), stateOf(up("here"), "docker-elsewhere")], ["info", undefined]);
  assert.deepEqual([stateOf(up("unknown"), "docker-running"), stateOf(up("unknown"), "docker-elsewhere")], ["info", undefined]);
  assert.deepEqual([stateOf(up("elsewhere"), "docker-running"), stateOf(up("elsewhere"), "docker-elsewhere")], [undefined, "decide"]);
  assert.match(up("elsewhere").find((f) => f.id === "docker-elsewhere")?.says ?? "", /voxelborne-server-mc-1, started from \/another\/clone/);
  assert.match(l.render(up("elsewhere")), /Still to do: Another copy runs\.$/);
  // Where each was started, from the lines of `docker ps`: the folder compose was called in. Another program's
  // containers are left out; one that compose did not start (a run of the supervisor) has no folder and is no alarm.
  const same = (a: string, b: string): boolean => a === b;
  const listed = "voxelborne-server-mc-1|/clone/one\nvoxelborne-box|/clone/one\r\nsomething-else|/clone/two\nvoxelborne-run-7|\n";
  assert.deepEqual(l.runningFrom(listed, "/clone/one", same).map((r) => [r.name, r.from]), [["voxelborne-server-mc-1", "here"], ["voxelborne-box", "here"], ["voxelborne-run-7", "unknown"]]);
  assert.deepEqual(l.runningFrom(listed, "/clone/two", same).map((r) => [r.name, r.from, r.dir]), [["voxelborne-server-mc-1", "elsewhere", "/clone/one"], ["voxelborne-box", "elsewhere", "/clone/one"], ["voxelborne-run-7", "unknown", ""]]);
  assert.deepEqual(l.runningFrom("", "/clone/one", same), []);
  assert.equal(stateOf(l.dockerFacts({ version: "Docker version 29.8.1", info: { memory: 8 * GIB, server: "29.8.1" }, compose: "5.5.1", running: l.runningFrom(listed, "/clone/two", same) }), "docker-elsewhere"), "decide");
  // The system the engine reports is named: the project is tried with Docker Desktop only.
  assert.match(up("here")[0].says, /^running \(29\.8\.1, Docker Desktop\)$/);
  assert.equal(l.diskFact(l.DISK_NEED_BYTES).state, "ok");
  assert.equal(l.diskFact(2 * GIB).state, "decide");
  assert.equal(l.diskFact(null).state, "info");
  // The overview ends by saying what is still to do, each thing once. The EULA is not among it (lan2).
  const overview = l.render([...l.envFacts("MC_EULA=\nRCON_PASSWORD=local-dev"), ...asleep]);
  assert.match(overview, /Still to do: Model key, Docker\.$/);
  assert.match(l.render(l.envFacts("MC_EULA=TRUE\nOPENAI_API_KEY=x-not-real\nRCON_PASSWORD=local-dev")), /Everything is there: npm run up starts it\.$/);
});

// SK-06: even `npm --version` writes a debug log into npm's cache and may delete an older one there, so the look
// runs no npm: it finds npm on the PATH and reads the version from npm's own package.
test("doc2: the look finds npm on the PATH and reads its version without running it", { skip }, async () => {
  const l = await look();
  const win = process.platform === "win32";
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "look-npm-"));
  try {
    const bin = path.join(dir, "bin");
    const empty = path.join(dir, "empty");
    const shim = path.join(dir, "shim");
    // As Node.js lays npm out: on Windows npm.cmd beside node_modules/npm, elsewhere bin/npm a link into lib/node_modules.
    const pkg = win ? path.join(bin, "node_modules", "npm") : path.join(dir, "lib", "node_modules", "npm");
    for (const d of [bin, empty, shim, path.join(pkg, "bin")]) fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(pkg, "package.json"), JSON.stringify({ name: "npm", version: "10.9.8" }));
    fs.writeFileSync(path.join(pkg, "bin", "npm-cli.js"), "");
    if (win) fs.writeFileSync(path.join(bin, "npm.cmd"), "");
    else fs.symlinkSync(path.join("..", "lib", "node_modules", "npm", "bin", "npm-cli.js"), path.join(bin, "npm"));
    const at = (...dirs: string[]): Record<string, string> => ({ PATH: dirs.join(path.delimiter), PATHEXT: ".EXE;.CMD" });
    assert.deepEqual(l.npmFact(at(empty, bin)), { id: "npm", state: "ok", what: "npm", says: "10.9.8" });
    assert.equal(l.npmFact(at(empty)).state, "missing");
    // The first npm on the PATH counts; a version manager's shim is found, and its version is not read.
    fs.writeFileSync(path.join(shim, win ? "npm.cmd" : "npm"), "");
    assert.deepEqual([l.npmFact(at(shim, bin)).state, l.npmFact(at(shim, bin)).says], ["ok", "found; its version was not read"]);
    if (win) {
      // Node.js's own npm.cmd hands over to the npm of the global prefix, %APPDATA%\npm by default.
      const global = path.join(dir, "appdata", "npm", "node_modules", "npm");
      fs.mkdirSync(global, { recursive: true });
      fs.writeFileSync(path.join(global, "package.json"), JSON.stringify({ name: "npm", version: "11.0.1" }));
      assert.equal(l.npmFact({ ...at(bin), APPDATA: path.join(dir, "appdata") }).says, "11.0.1");
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  assert.ok(!/\b(run|spawnSync)\(\s*"npm/.test(fs.readFileSync(LOOK_FILE, "utf8")), "the look runs npm");
});

test("lan2: what the look says of the world the agent will join", { skip }, async () => {
  const l = await look();
  // Something answers at the game port: the user's world opened to LAN, or a server. `npm run up` uses it as it is.
  const there = l.worldFact(25565, true, false);
  assert.deepEqual([there.id, there.state, there.what], ["game-port", "info", "World (port 25565)"]);
  assert.match(there.says, /^something answers there: npm run up takes it for the Minecraft world or server, uses it as it is and starts none$/);
  assert.equal(l.worldFact(25565, true, true).says, there.says, "whatever the EULA's line says");
  // Nothing answers and the EULA is not accepted, the state of a fresh setup: `npm run up` would refuse, and opening
  // a world is the user's own step in the game. It is what is still to do, with the port to type.
  const open = l.worldFact(25566, false, false);
  assert.equal(open.state, "decide");
  assert.match(open.says, /the user opens a singleplayer world to LAN at port 25566 \(in the game: Esc, Open to LAN, Port Number 25566\), or chooses the project's own server/);
  // Nothing answers and the EULA is accepted: `npm run up` starts the project's own server by itself, so nothing is open.
  const own = l.worldFact(25565, false, true);
  assert.equal(own.state, "info");
  assert.match(own.says, /npm run up starts the project's own Minecraft server \(MC_EULA=TRUE\)\. For a singleplayer world instead, the user opens it to LAN at port 25565 before the start$/);
  // A setup that has everything but the open world ends on exactly that, and with the world open on nothing.
  const ready = l.envFacts("OPENAI_API_KEY=x-not-real\nRCON_PASSWORD=local-dev");
  assert.match(l.render([...ready, open]), /Still to do: World \(port 25566\)\.$/);
  assert.match(l.render([...ready, there]), /Everything is there: npm run up starts it\.$/);
  // When a start would bring the project's own server up: nothing answers and the EULA is accepted, nothing else.
  assert.deepEqual(
    [l.serverStarts(false, { MC_EULA: "TRUE" }), l.serverStarts(true, { MC_EULA: "TRUE" }), l.serverStarts(false, {}), l.serverStarts(false, { MC_EULA: "yes" })],
    [true, false, false, false]
  );
  // The second rehearsal's case: the EULA and the key set, no world open, Docker at 4 GiB. A start would refuse
  // ("one more does not fit"), so the overview ends on the memory and not on "Everything is there". With a world
  // open at the port the same machine has all it needs.
  const accepted = "MC_EULA=TRUE\nOPENAI_API_KEY=x-not-real\nRCON_PASSWORD=local-dev";
  const small = (starts: boolean): Fact[] => l.dockerFacts({ version: "Docker version 29.8.1", info: { memory: 4 * GIB, server: "29.8.1" }, compose: "5.5.1", starts });
  const noWorld = l.serverStarts(false, l.parseEnv(accepted));
  assert.match(l.render([...small(noWorld), ...l.envFacts(accepted, {}, noWorld), own]), /Still to do: Docker's memory\.$/);
  const withWorld = l.serverStarts(true, l.parseEnv(accepted));
  assert.match(l.render([...small(withWorld), ...l.envFacts(accepted, {}, withWorld), there]), /Everything is there: npm run up starts it\.$/);
});

test("doc2: AGENTS.md, the README and Getting started lead to the setup skill", { skip }, () => {
  const file = ".agents/skills/setup/SKILL.md";
  const agents = fs.readFileSync(path.join(ROOT, "AGENTS.md"), "utf8");
  // An agent that does not look into .agents/skills by itself reads AGENTS.md: its top names the skill and the user's sentence.
  const top = agents.slice(0, agents.indexOf("\n## 1."));
  assert.ok(top.includes(file) && top.includes('"Make it work"'), "the top of AGENTS.md names the skill and the sentence");
  const readme = fs.readFileSync(path.join(ROOT, "README.md"), "utf8");
  assert.ok(readme.includes("Make it work") && readme.includes(file));
  const started = path.join(ROOT, "guide", "getting-started.md");
  if (fs.existsSync(started)) {
    const page = fs.readFileSync(started, "utf8");
    assert.ok(page.includes("Make it work") && page.includes(`\`${file}\``), "Getting started names the sentence and the skill's file");
  }
});
