// Round ct3: a town's site managers as processes, without a server and without a model: how many
// are started and under which names, what each is started with, and that they are started, ended
// in order, started again after a bad end, and end themselves when their starter is gone (stand-in
// processes in place of the agent's command line).
import assert from "node:assert/strict";
import { test } from "node:test";
import { managerGoal } from "../../build/townTools";
import { STARTED_BY_ENV, TownManagers, dealNames, howManyOthers, managerNames, townManagersSetting, watchStarter } from "./managers";

const TOWN = { id: "town_abc123", name: "MrBob's town", districts: 5 };

test("how many site managers build at once: the owner's number, else the setting, cut by the districts and the server's places", () => {
  assert.equal(townManagersSetting({}), 2);
  assert.equal(townManagersSetting({ BRAIN_TOWN_MANAGERS: "4" }), 4);
  assert.throws(() => townManagersSetting({ BRAIN_TOWN_MANAGERS: "many" }), /BRAIN_TOWN_MANAGERS is a whole number from 1 to 16/);
  const base = { setting: 2, districts: 5, maxAgents: 4, places: null };
  assert.deepEqual(howManyOthers({ ...base, asked: null }), { others: 1, why: null });
  assert.deepEqual(howManyOthers({ ...base, asked: 4 }), { others: 3, why: null });
  // One manager: the first starts none (the others are started elsewhere, or the town is built in turns).
  assert.deepEqual(howManyOthers({ ...base, setting: 1, asked: null }), { others: 0, why: null });
  // Never more managers than districts.
  assert.deepEqual(howManyOthers({ ...base, asked: 8, districts: 3 }), { others: 2, why: "the town has 3 districts" });
  // A server of 20 with 2 online: the first manager's own pool (3 more), then 4 places a manager.
  const tight = howManyOthers({ ...base, asked: 8, places: { max: 20, online: 2 } });
  assert.equal(tight.others, 3);
  assert.match(tight.why ?? "", /the server takes 20 players and each site manager needs 4 places/);
  assert.equal(howManyOthers({ ...base, asked: 3, places: { max: 8, online: 6 } }).others, 0);
});

test("names: the managers' own list first, then <first>_m<n>; the builders' names dealt out so that no two teams share one", () => {
  assert.deepEqual(managerNames("MrBob", 2, {}), ["MrBob_m1", "MrBob_m2"]);
  assert.deepEqual(managerNames("MrBob", 3, { BRAIN_TOWN_MANAGER_NAMES: "Emma, Leo, mrbob" }), ["Emma", "Leo", "MrBob_m1"]);
  // A name the builders' list has is a builder's: two players of one name cannot be in the game.
  assert.deepEqual(managerNames("MrBob", 2, { BRAIN_TOWN_MANAGER_NAMES: "Emma, Leo", BRAIN_AGENT_NAMES: "Sara, Emma" }), ["Leo", "MrBob_m1"]);
  assert.deepEqual(managerNames("A_very_long_name1", 1, {}), ["A_very_long_n_m1"], "a player's name is 16 characters");
  assert.throws(() => managerNames("MrBob", 1, { BRAIN_TOWN_MANAGER_NAMES: "no spaces here" }), /is no player name/);
  const all = ["Sara", "Emma", "Leo", "Nora", "Finn", "Mia", "Tom"];
  const managers = ["MrBob", "Emma"];
  // Pools of 4: three builders a manager. The first keeps the first three that are no manager's name.
  assert.deepEqual(dealNames(all, managers, 3, 0), ["Sara", "Leo", "Nora"]);
  assert.deepEqual(dealNames(all, managers, 3, 1), ["Finn", "Mia", "Tom"]);
  assert.deepEqual(dealNames(all, managers, 3, 2), [], "past the list: <manager>_s<n>");
});

test("what a site manager is started with: the agent's own command, a seat beside, its task, its share", () => {
  const env = { BRAIN_AGENT_NAMES: "Sara,Kim,Ole,Nora,Finn,Mia,Tom", CONTROL_PORT: "8770", AGENT_WORLD_API_PORT: "18770", MC_USERNAME: "MrBob", OPENAI_API_KEY: "sk-test", BRAIN_TOWN_MANAGERS: "3" };
  const managers = new TownManagers({ first: "MrBob", env, maxAgents: 4, inherit: { BRAIN_OWNERS: "Ada" }, say: () => undefined, cores: 10 });
  const child = managers.child("Emma", 1, ["MrBob", "Emma", "Leo"], TOWN);
  assert.equal(child.file, process.execPath);
  // merge-build (docs/phases/merge-build.md): the path with either separator (Windows).
  assert.match(child.args.find((a) => /cli\.ts$/.test(a)) ?? "", /src[\\/]brain[\\/]cli\.ts$/);
  const flags = child.args.slice(child.args.findIndex((a) => a === "--bot"));
  assert.deepEqual(flags, ["--bot", "Emma", "--beside", "--until-empty", "--multiagent", "--goal", managerGoal(TOWN), "--teammate", "MrBob", "--teammate", "Leo"]);
  assert.equal(child.env[STARTED_BY_ENV], String(process.pid));
  // Its own bot, dashboard port and no world API: what is the first one's is not passed on.
  for (const key of ["MC_USERNAME", "CONTROL_PORT", "AGENT_WORLD_API_PORT"]) assert.equal(child.env[key], undefined, key);
  assert.deepEqual([child.env.BRAIN_TOWN_MANAGERS, child.env.BRAIN_MULTIAGENT, child.env.BRAIN_MAX_AGENTS, child.env.BRAIN_OWNERS], ["1", "on", "4", "Ada"]);
  assert.equal(child.env.BRAIN_AGENT_NAMES, "Nora,Finn,Mia", "its builders' names: the slice after the first manager's three");
  // Past the end of the list the variable is set and empty: unset, the manager's builders would take the
  // default names (src/brain/spawn/settings.ts), which another manager's builders have.
  assert.equal(managers.child("Leo", 3, ["MrBob", "Emma", "Leo"], TOWN).env.BRAIN_AGENT_NAMES, "");
  assert.equal(child.env.BRAIN_MAX_PROCESSES, "3", "nine cores among three managers' teams");
  assert.equal(child.env.OPENAI_API_KEY, "sk-test", "the model key is its environment's, as the first one's");
});

/** A stand-in for a manager's process: says it is there, leaves on an interrupt as an agent does. */
const POLITE = `console.log("joined " + process.argv[1]); process.on("SIGINT", () => { console.log("left in order"); process.exit(0); }); setInterval(() => {}, 1000);`;

function standIns(script: (name: string) => string, extra: Partial<ConstructorParameters<typeof TownManagers>[0]> = {}) {
  const lines: string[] = [];
  const managers = new TownManagers({ first: "MrBob", env: {}, maxAgents: 4, say: (line) => lines.push(line), command: (child) => ({ file: process.execPath, args: ["-e", script(child.name), child.name] }), graceMs: 3_000, restartAfterMs: 20, ...extra });
  return { managers, lines };
}

const until = async (what: () => boolean, ms = 5_000): Promise<void> => {
  for (let i = 0; i < ms / 20 && !what(); i++) await new Promise((r) => setTimeout(r, 20));
  assert.ok(what(), "timed out");
};

test("the site managers are started once, named in the answer, and ended in order with their starter", async () => {
  const { managers, lines } = standIns(() => POLITE);
  const answer = await managers.start(TOWN, 3);
  assert.equal(answer, "Site managers of their own are started for the other districts: MrBob_m1, MrBob_m2. Each joins the game as a new player, takes the next district without a manager and builds it with its own builders; message_manager reaches them.");
  assert.deepEqual(managers.names, ["MrBob_m1", "MrBob_m2"]);
  assert.equal(lines.filter((l) => /process \d+ started$/.test(l)).length, 2);
  // Asked again (plan_town after a restart of the task): those at work are not started twice.
  assert.match(await managers.start(TOWN, 3), /^Site managers of their own are at work for the other districts: MrBob_m1, MrBob_m2\./);
  assert.equal(lines.filter((l) => /process \d+ started$/.test(l)).length, 2);
  await new Promise((r) => setTimeout(r, 300));
  await managers.stop();
  assert.deepEqual(managers.names, []);
  assert.equal(lines.filter((l) => /its process ended \(its work is done\)$/.test(l)).length, 2, lines.join(" | "));
});

test("ct12: a manager that is in the game already is not started a second time under its name", async () => {
  const { managers, lines } = standIns(() => POLITE, { online: () => ["MrBob", "mrbob_m1", "Ada"] });
  const answer = await managers.start(TOWN, 3);
  assert.deepEqual(managers.names, ["MrBob_m2"]);
  assert.match(answer, /^Site managers of their own are started for the other districts: MrBob_m1, MrBob_m2\./);
  assert.ok(lines.includes("site manager MrBob_m1: in the game already, not started here"), lines.join(" | "));
  assert.equal(lines.filter((l) => /process \d+ started$/.test(l)).length, 1);
  await managers.stop();
});

test("one manager when the owner names none, none where the town is one district's or the setting says one", async () => {
  const two = standIns(() => POLITE);
  assert.match(await two.managers.start(TOWN, null), /^A site manager of its own is started for the other districts: MrBob_m1\./);
  await two.managers.stop();
  const none = standIns(() => POLITE, { env: { BRAIN_TOWN_MANAGERS: "1" } });
  assert.match(await none.managers.start(TOWN, null), /^No other site manager is started here: the districts are built one after the other, or by site managers started elsewhere with the task "Work as a site manager of the town MrBob's town \(town_abc123 at the build planner\)/);
  assert.deepEqual(none.managers.names, []);
});

test("a manager whose process ends badly is started again, a few times; one that will not leave is ended by force", async () => {
  // It crashes at once, every time: started, then started again three times, then left.
  const crash = standIns(() => `process.exit(3);`, { restarts: 3 });
  await crash.managers.start({ ...TOWN, districts: 2 }, null);
  await until(() => crash.lines.filter((l) => /started again/.test(l)).length === 3);
  await until(() => crash.lines.filter((l) => /its process ended \(code 3\)/.test(l)).length === 4);
  assert.match(crash.lines.find((l) => /started again/.test(l)) ?? "", /site manager MrBob_m1: process \d+ started again \(1 of 3\)/);
  assert.deepEqual(crash.managers.names, []);
  await crash.managers.stop();

  const stubborn = standIns(() => `process.on("SIGINT", () => {}); setInterval(() => {}, 1000);`, { graceMs: 300 });
  await stubborn.managers.start({ ...TOWN, districts: 2 }, null);
  await new Promise((r) => setTimeout(r, 300));
  await stubborn.managers.stop();
  assert.ok(stubborn.lines.some((l) => /still there after 0 s, ended by force/.test(l)), stubborn.lines.join(" | "));
});

test("a manager that another process started ends when that process is gone; one started by a person watches nothing", async () => {
  let gone = 0;
  let alive = true;
  const stop = watchStarter({ [STARTED_BY_ENV]: "4242" }, () => gone++, 10, (pid) => (assert.equal(pid, 4242), alive));
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(gone, 0);
  alive = false;
  await until(() => gone === 1);
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(gone, 1, "said once");
  stop();
  let never = 0;
  watchStarter({}, () => never++, 10, () => false)();
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(never, 0);
});

test("when the starter's own task ends it waits for its managers, which end by themselves when their work is done", async () => {
  // A manager whose work takes a moment and then ends well.
  const { managers, lines } = standIns(() => `setTimeout(() => process.exit(0), 250);`);
  await managers.start({ ...TOWN, districts: 3 }, 3);
  const began = Date.now();
  await managers.finished();
  assert.ok(Date.now() - began >= 200, "it waited");
  assert.deepEqual(managers.names, []);
  assert.equal(lines.filter((l) => /its process ended \(its work is done\)$/.test(l)).length, 2);
  assert.ok(!lines.some((l) => /by force|started again/.test(l)), "nobody was stopped or started again");
});
