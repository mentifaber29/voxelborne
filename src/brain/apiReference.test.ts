import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { ACTING, API_REFERENCE, ERROR_CODES, ERROR_REFERENCE, LOOKING, MODE_SKILLS } from "./apiReference";
import { TASK_MODES } from "../core/taskModes";
import { SYSTEM_PROMPT } from "./prompt";

const bodyDir = path.join(__dirname, "..", "body");

/** Method names declared in `interface McApi { ... }` of src/body/api.ts. */
function mcApiMethods(): string[] {
  const source = fs.readFileSync(path.join(bodyDir, "api.ts"), "utf8");
  const block = /export interface McApi \{([\s\S]*?)\n\}/.exec(source)?.[1];
  assert.ok(block, "McApi interface not found in src/body/api.ts");
  const withoutComments = block.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  return [...withoutComments.matchAll(/^\s*(\w+)\(/gm)].map((m) => m[1]);
}

/** The codes of `type ActionErrorCode = ...` in src/body/errors.ts. */
function actionErrorCodes(): string[] {
  const source = fs.readFileSync(path.join(bodyDir, "errors.ts"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const block = /export type ActionErrorCode =([\s\S]*?);/.exec(source)?.[1];
  assert.ok(block, "ActionErrorCode not found in src/body/errors.ts");
  return [...block.matchAll(/"(\w+)"/g)].map((m) => m[1]);
}

test("every method of McApi is in the API reference, and nothing else", () => {
  const methods = mcApiMethods();
  assert.ok(methods.length >= 18, `found only ${methods.length} methods: ${methods.join(", ")}`);
  const modes = Object.keys(MODE_SKILLS);
  for (const name of methods) {
    // mode2: a task mode's skill is in its mode's pack, and in no task's reference.
    if (modes.includes(name)) assert.doesNotMatch(API_REFERENCE, new RegExp(`mc\\.${name}\\b`), `mc.${name} is a mode's skill: not in the reference every task reads`);
    else assert.match(API_REFERENCE, new RegExp(`mc\\.${name}\\(`), `mc.${name} is missing from the API reference`);
  }
  assert.deepEqual([...Object.keys(LOOKING), ...Object.keys(ACTING), ...modes].sort(), [...methods].sort());
  const mentioned = [...API_REFERENCE.matchAll(/mc\.(\w+)\(/g)].map((m) => m[1]);
  for (const name of mentioned) {
    assert.ok(methods.includes(name), `the reference mentions mc.${name}, which McApi does not have`);
  }
});

test("mode2: a task mode's skill is told in a pack of its mode, as the table says it, and in no pack every task can read", () => {
  const dir = path.join(__dirname, "..", "..", "packs");
  const packs = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .map((f) => ({ file: f, text: fs.readFileSync(path.join(dir, f), "utf8") }));
  const modes = new Set(TASK_MODES.map((m) => m.id));
  for (const [name, line] of Object.entries(MODE_SKILLS)) {
    const telling = packs.filter((p) => p.text.includes(`mc.${name}`));
    assert.ok(telling.length > 0, `mc.${name} is told in no pack: the model cannot know of it`);
    for (const p of telling) assert.ok(modes.has(/^when: (\w+)$/m.exec(p.text)?.[1] ?? ""), `${p.file} names mc.${name} and is no task mode's pack`);
    assert.ok(telling.some((p) => p.text.includes(line)), `no pack says mc.${name} as the table does: ${line}`);
    assert.doesNotMatch(SYSTEM_PROMPT, new RegExp(`mc\\.${name}\\b`), "nor does the system prompt");
  }
});

test("every ActionError code is explained", () => {
  const codes = actionErrorCodes();
  assert.ok(codes.length >= 15, `found only ${codes.length} codes`);
  assert.deepEqual(Object.keys(ERROR_CODES).sort(), [...codes].sort());
  for (const code of codes) {
    assert.match(ERROR_REFERENCE, new RegExp(`- ${code}: `), code);
  }
});

test("the system prompt carries the references and stays one stable text", () => {
  assert.ok(SYSTEM_PROMPT.includes(API_REFERENCE));
  assert.ok(SYSTEM_PROMPT.includes(ERROR_REFERENCE));
  for (const tool of ["run_program", "update_plan", "observe", "finish"]) {
    assert.match(SYSTEM_PROMPT, new RegExp(`\\b${tool}\\b`));
  }
  // Nothing that changes between runs or turns may end up in the cached prefix.
  assert.doesNotMatch(SYSTEM_PROMPT, /\$\{|undefined|\[object Object\]/);
  // Large enough to be cached (1,024 tokens minimum), small enough to stay cheap.
  const tokens = SYSTEM_PROMPT.length / 4;
  // 5c added talking (a section, three tools, three API entries): about 9,000 since; 5b moved the
  // facts for some tasks only into packs (src/brain/packs): about 8,600 since; 4k added the dragon
  // fight at the portal (attack's atPortal) and what perched and attack do at it.
  // 5e to 5g added the death section, 4k and 4n the fight at the portal and what perched, attack and
  // shoot do, 5g the vanilla perception profile's fields: about 9,650 since. 5i (the death notice's
  // lava rule, the KIT line, the spawn ground) and 4o (under water) together: about 10,140; 5j to 5m
  // brought it to 10,497 of 10,500. 5o moved what serves one stage (the End fight, the crystals, the
  // dragon's reflexes, the Nether's mobs and arrival, the eye, under water, obsidian) into its pack:
  // about 8,980. The bound is that and about 500 on purpose, room for the rounds to come: a text that
  // serves one stage goes into its pack (packs/*.md), not here. The owner (2026-11-21): the prompt may
  // grow beyond 9,500, provided nothing old or redundant is left in it; 6m to 6s and 6q merged at about
  // 9,509 (6q's exploreCave line), so the bound is 9,600 until the prompt audit that follows them.
  // pa1, that audit (docs/phases/pa1.md): what later rounds made stale, what an observation line, a
  // result's hint, a tool's description or a pack already says, cut: 9,508.5 to 8,791.5. The bound is
  // that and about 300, room for the next rounds once nothing old is left to cut.
  assert.ok(tokens > 1500 && tokens < 9300, `about ${Math.round(tokens)} tokens`);
});

test("the Team section only for an agent with teammates: the solo prompt has none of it, the team prompt has it once before Death (the owner, 2026-11-22)", async () => {
  const { SYSTEM_PROMPT: solo, TEAM_SYSTEM_PROMPT: team, TEAM_SECTION } = await import("./prompt");
  assert.doesNotMatch(solo, /^# Team$/m);
  assert.ok(team.includes(TEAM_SECTION));
  assert.equal(team.split("\n# Death\n").length, 2);
  assert.ok(team.indexOf("# Team") < team.indexOf("# Death"));
  assert.equal(team.length - solo.length, TEAM_SECTION.length + 2);
  // 19g and 19k at their merge (2026-12-04): each cut an old clause for its line (19g the craft line's "one log gives 4
  // planks"), the two together 9,306 in the team prompt; the coordinator's bound (the owner, 2026-11-21: the prompt may grow
  // once nothing old is left to cut) is 9,400 for the team prompt until the next prompt audit. stone1 (2026-12-13, the owner's word:
  // the bound raised only as much as its lines need, after the three old lines the owner cut for them): 9,412, so 9,420. smelt1
  // (2026-12-13, the owner's word: mc.smelt takes the output too): the smelt line's 16 tokens, 9,425 (9,428 on stone1's line), so 9,430.
  assert.ok(team.length / 4 < 9430, `team prompt about ${Math.round(team.length / 4)} tokens`);
});
