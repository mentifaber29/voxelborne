// The card's line about what a start or a restart does to a server's container (cardText.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { changeNotice, pendingText, remakeText, variableText } from "./cardText";
import type { RemakeView, VariableChange } from "./types";

type Card = Parameters<typeof changeNotice>[0];

const VIEW: VariableChange = { name: "VIEW_DISTANCE", from: "10", to: "12", hidden: false };
const SEED: VariableChange = { name: "SEED", from: "one", to: "two", hidden: false };
const remake = (o: Partial<RemakeView> = {}): RemakeView => ({ differs: true, changes: [VIEW], ...o });
const SAME: RemakeView = { differs: false, changes: [] };

function card(o: Partial<Card> = {}): Card {
  return { container: "voxelborne-server-9-mc-1", phase: "stopped", pending: [], worldExists: true, foreignWorld: false, remake: null, ...o };
}

test("the live test's case: a stopped container that a start makes again says so, with what changes", () => {
  assert.deepEqual(changeNotice(card({ remake: remake() })), { tone: "warn", text: "Its next start makes the container again: VIEW_DISTANCE 10 → 12. Its world stays.", restart: false });
});

test("a container that is as compose would make it says nothing, stopped or up", () => {
  assert.equal(changeNotice(card({ remake: SAME })), null);
  assert.equal(changeNotice(card({ phase: "healthy", remake: SAME })), null);
  assert.equal(changeNotice(card({ container: null, phase: "absent" })), null, "no container: nothing to make again");
});

test("up: a restart applies what differs, the page's settings first, and the card offers it", () => {
  const up = card({ phase: "healthy", pending: ["difficulty"], remake: remake({ changes: [{ name: "DIFFICULTY", from: "easy", to: "hard", hidden: false }, VIEW] }) });
  assert.deepEqual(changeNotice(up), { tone: "warn", text: "Restart to apply: difficulty, VIEW_DISTANCE 10 → 12.", restart: true });
  // compose.yaml alone changed: Restart is offered for it too (before, only for the page's settings).
  assert.equal(changeNotice(card({ phase: "healthy", remake: remake() }))?.restart, true);
  assert.equal(changeNotice(card({ phase: "out-of-memory", remake: remake() }))?.text, "Restart to apply: VIEW_DISTANCE 10 → 12.");
  // One whose world is another checkout's can be restarted too: the restart keeps its world there.
  assert.equal(changeNotice(card({ phase: "healthy", foreignWorld: true, remake: remake() }))?.restart, true);
});

test("the seed of a world that exists: no reason to restart a server that is up, but said before a start that remakes for it", () => {
  // ctl1d's review: "Restart to apply: SEED a → b" stood beside "this one keeps its own", and the restart changed nothing in the game.
  const seedOnly = { pending: ["seed" as const], worldExists: true, remake: remake({ changes: [SEED] }) };
  assert.equal(changeNotice(card({ phase: "healthy", ...seedOnly })), null);
  assert.equal(changeNotice(card({ phase: "healthy", ...seedOnly, remake: remake({ changes: [SEED, VIEW] }) }))?.text, "Restart to apply: VIEW_DISTANCE 10 → 12.");
  assert.equal(changeNotice(card(seedOnly))?.text, "Its next start makes the container again: SEED one → two. Its world stays.");
  // For a world that is not made yet the seed is a setting and counts.
  assert.equal(changeNotice(card({ phase: "healthy", ...seedOnly, worldExists: false }))?.text, "Restart to apply: seed.");
  assert.equal(pendingText({ pending: ["seed"], worldExists: true }), null);
});

test("a setting is named once: its variables are not listed again beside it", () => {
  const changes: VariableChange[] = [
    { name: "TYPE", from: "FABRIC", to: "VANILLA", hidden: false },
    { name: "MODRINTH_PROJECTS", from: "a:1", to: "a:1,b:2", hidden: false },
    SEED,
    VIEW
  ];
  assert.equal(remakeText({ pending: ["type", "replay", "seed"], worldExists: false, remake: remake({ changes }) }), "type, ServerReplay, seed, VIEW_DISTANCE 10 → 12");
});

test("a variable's words: hidden without a value, one the container lacks, an empty one, and the mods by what differs", () => {
  assert.equal(variableText({ name: "RCON_PASSWORD", from: null, to: null, hidden: true }), "RCON_PASSWORD (not shown)");
  assert.equal(variableText({ name: "MOTD", from: null, to: "hello", hidden: false }), "MOTD hello (it has none)");
  assert.equal(variableText({ name: "MOTD", from: "", to: "hello", hidden: false }), "MOTD (empty) → hello");
  // 21h: an empty SEED is no seed: a random world.
  assert.equal(variableText({ name: "SEED", from: "mcagent-eval", to: "", hidden: false }), "SEED mcagent-eval → (none: a random world)");
  assert.equal(changeNotice(card({ pending: ["seed"], remake: remake({ changes: [{ name: "SEED", from: "mcagent-eval", to: "", hidden: false }] }) }))?.text, "Its next start makes the container again: SEED mcagent-eval → (none: a random world). Its world stays.");
  const mods = (from: string, to: string): string => variableText({ name: "MODRINTH_PROJECTS", from, to, hidden: false });
  assert.equal(mods("fabric-api:0.141.6,kotlin:1.14.2,server-replay:3.3.1", "fabric-api:0.142.0,kotlin:1.14.2,carpet:1.0"), "mods (fabric-api 0.141.6 → 0.142.0, carpet added, server-replay removed)");
  assert.equal(mods("a:1,b:2", "b:2,a:1"), "mods (their order)");
});

test("compose's hash differs but no variable does (ports, the image's name): said in general", () => {
  assert.equal(changeNotice(card({ remake: remake({ changes: [] }) }))?.text, "Its next start makes the container again: what changed in compose.yaml or .env since it was made. Its world stays.");
  assert.equal(changeNotice(card({ phase: "healthy", remake: remake({ changes: [] }) }))?.text, "Restart to apply: what changed in compose.yaml or .env since it was made.");
});

test("a stopped container whose world is another checkout's is started as it is: no line here, whatever compose says or does not", () => {
  // The card has its own line for it ("a start leaves it as it is"); "Its next start applies ..." would not be true.
  const foreign = card({ foreignWorld: true, pending: ["difficulty"], remake: remake() });
  assert.equal(changeNotice(foreign), null);
  assert.equal(changeNotice({ ...foreign, remake: null }), null);
  assert.equal(changeNotice({ ...foreign, remake: SAME }), null);
});

test("compose did not say, or says it is the same: the page's settings as before", () => {
  assert.deepEqual(changeNotice(card({ pending: ["type", "replay"] })), { tone: "info", text: "Its next start applies: type, ServerReplay.", restart: false });
  assert.deepEqual(changeNotice(card({ pending: ["difficulty"], remake: SAME })), { tone: "info", text: "Its next start applies: difficulty.", restart: false });
  assert.equal(changeNotice(card()), null);
  assert.deepEqual(changeNotice(card({ phase: "healthy", pending: ["replay"] })), { tone: "warn", text: "Restart to apply: ServerReplay.", restart: true });
});
