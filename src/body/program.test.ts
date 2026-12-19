import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { McApi } from "./api";
import { ActionError } from "./errors";
import { checkHelper, executeProgram, locateError, type HelperSource, type ProgramOutcome } from "./program";

interface Harness {
  calls: Array<{ name: string; args: unknown[] }>;
  run(code: string, timeoutMs?: number, helpers?: HelperSource[]): Promise<ProgramOutcome>;
  controller: AbortController;
  interrupt(reason: string): void;
}

/** A stand-in for the real actions, so the sandbox can be tested without a server. */
function harness(): Harness {
  const controller = new AbortController();
  const calls: Harness["calls"] = [];
  let interruptReason: string | null = null;
  const record = (name: string, args: unknown[]): void => {
    calls.push({ name, args });
  };
  const api = {
    observe: () => ({ position: { x: 1, y: 64, z: 2 }, inventory: { oak_log: 3 } }),
    inventory: () => ({ oak_log: 3 }),
    findBlocks: (name: string, options?: unknown) => {
      record("findBlocks", [name, options]);
      if (name === "nope") throw new ActionError("invalid_argument", 'no block is named "nope"');
      return [{ name, position: { x: 5, y: 64, z: 5 }, distance: 4 }];
    },
    craft: async (item: string, count?: number) => {
      record("craft", [item, count]);
      if (item === "diamond_pickaxe") {
        throw new ActionError("missing_ingredients", "cannot craft diamond_pickaxe: one craft needs 3 diamond (have 0)", { item });
      }
      return { crafted: { name: item, count: count ?? 1 }, usedTable: false };
    },
    wait: (ms: number) =>
      new Promise<void>((resolve, reject) => {
        if (controller.signal.aborted) return reject(new ActionError("aborted", "stopped"));
        const timer = setTimeout(resolve, ms);
        controller.signal.addEventListener("abort", () => {
          clearTimeout(timer);
          reject(new ActionError("aborted", "stopped"));
        });
      })
  } as unknown as McApi;

  return {
    calls,
    controller,
    interrupt: (reason) => {
      interruptReason = reason;
      controller.abort(reason);
    },
    run: (code, timeoutMs = 5000, helpers) => executeProgram(code, api, { timeoutMs, controller, interruptReason: () => interruptReason, ...(helpers ? { helpers } : {}) })
  };
}

test("returns the program's value and its log lines", async () => {
  const h = harness();
  const outcome = await h.run(`
    const blocks = mc.findBlocks("oak_log", { maxDistance: 16 });
    log("found", blocks.length, blocks[0].position);
    const made = await mc.craft("oak_planks", 4);
    console.log("crafted " + made.crafted.count);
    return { nearest: blocks[0].distance, planks: made.crafted.count };
  `);
  assert.deepEqual(outcome, {
    status: "ok",
    value: { nearest: 4, planks: 4 },
    logs: ['found 1 {"x":5,"y":64,"z":5}', "crafted 4"]
  });
  assert.deepEqual(h.calls, [
    { name: "findBlocks", args: ["oak_log", { maxDistance: 16 }] },
    { name: "craft", args: ["oak_planks", 4] }
  ]);
});

test("a skipped optional argument reaches the action as undefined", async () => {
  const h = harness();
  const outcome = await h.run(`return (await mc.craft("stick")).crafted.count;`);
  assert.equal(outcome.value, 1);
  assert.deepEqual(h.calls, [{ name: "craft", args: ["stick", undefined] }]);
});

test("an uncaught action error stops the program and is reported with code, data and line", async () => {
  const h = harness();
  const outcome = await h.run(`log("before");
await mc.craft("diamond_pickaxe");
log("never");`);
  assert.equal(outcome.status, "error");
  assert.deepEqual(outcome.error, {
    code: "missing_ingredients",
    message: "cannot craft diamond_pickaxe: one craft needs 3 diamond (have 0)",
    data: { item: "diamond_pickaxe" },
    line: 2
  });
  assert.deepEqual(outcome.logs, ["before"]);
});

test("a program can catch an action error and branch on its code", async () => {
  const h = harness();
  const outcome = await h.run(`
    try {
      await mc.craft("diamond_pickaxe");
    } catch (error) {
      if (error.code !== "missing_ingredients") throw error;
      return "fallback: " + (await mc.craft("stone_pickaxe")).crafted.name;
    }
  `);
  assert.deepEqual(outcome, { status: "ok", value: "fallback: stone_pickaxe", logs: [] });
});

test("errors from instant calls work the same way", async () => {
  const outcome = await harness().run(`mc.findBlocks("nope");`);
  assert.equal(outcome.status, "error");
  assert.equal(outcome.error?.code, "invalid_argument");
  assert.equal(outcome.error?.line, 1);
});

test("mistakes in the code are reported as program_error or syntax_error", async () => {
  const typo = await harness().run(`const o = mc.observe();
return o.inventry.oak_log;`);
  assert.equal(typo.status, "error");
  assert.equal(typo.error?.code, "program_error");
  assert.match(typo.error?.message ?? "", /TypeError/);
  assert.equal(typo.error?.line, 2);

  const syntax = await harness().run(`const = 3;`);
  assert.equal(syntax.status, "error");
  assert.equal(syntax.error?.code, "syntax_error");
});

test("the sandbox has no way out to the host", async () => {
  const h = harness();
  const globals = await h.run(`return [typeof require, typeof process, typeof setTimeout, typeof fetch, typeof globalThis.Buffer];`);
  assert.deepEqual(globals.value, ["undefined", "undefined", "undefined", "undefined", "undefined"]);

  // The classic escape: reach a Function constructor through an object's prototype chain.
  for (const code of [
    `return mc.observe.constructor("return typeof process")();`,
    `return helpers.constructor.constructor("return typeof process")();`,
    `return mc.observe().constructor.constructor("return typeof process")();`,
    `return (await mc.craft("stick")).constructor.constructor("return typeof process")();`,
    `try { await mc.craft("diamond_pickaxe"); } catch (e) { return e.constructor.constructor("return typeof process")(); }`
  ]) {
    const outcome = await harness().run(code);
    assert.equal(outcome.status, "error", code);
    assert.match(outcome.error?.message ?? "", /Code generation from strings disallowed/, code);
  }
});

test("values handed to the program are copies, so it cannot corrupt the host's objects", async () => {
  const h = harness();
  const outcome = await h.run(`
    const a = mc.observe();
    a.inventory.oak_log = 999;
    return mc.observe().inventory.oak_log;
  `);
  assert.equal(outcome.value, 3);
});

test("stops at the time limit", async () => {
  const h = harness();
  const startedAt = Date.now();
  const outcome = await h.run(`log("waiting"); await mc.wait(60000); log("never");`, 300);
  assert.equal(outcome.status, "timeout");
  assert.match(outcome.error?.message ?? "", /time limit/);
  assert.deepEqual(outcome.logs, ["waiting"]);
  assert.ok(Date.now() - startedAt < 2000, "an obedient program unwinds at once");
});

test("a program that ignores being stopped is still reported, and cannot spin the process", async () => {
  const h = harness();
  const startedAt = Date.now();
  const outcome = await h.run(`while (true) { try { await mc.wait(10); } catch {} }`, 200);
  assert.equal(outcome.status, "timeout");
  const elapsed = Date.now() - startedAt;
  assert.ok(elapsed >= 3000 && elapsed < 6000, `took ${elapsed} ms`);
  // The event loop is still responsive although the program never returned.
  await new Promise((resolve) => setTimeout(resolve, 50));
});

test("an interrupt from outside is reported with its reason", async () => {
  const h = harness();
  setTimeout(() => h.interrupt("attacked by zombie"), 100);
  const outcome = await h.run(`await mc.wait(60000);`);
  assert.equal(outcome.status, "interrupted");
  assert.equal(outcome.error?.code, "aborted");
  assert.match(outcome.error?.message ?? "", /attacked by zombie/);
});

test("long output is cut down", async () => {
  const outcome = await harness().run(`
    for (let i = 0; i < 300; i++) log("line " + i);
    log("x".repeat(2000));
    return "y".repeat(10000);
  `);
  assert.equal(outcome.logs.length, 201);
  assert.match(outcome.logs[0], /earlier lines dropped/);
  assert.ok(outcome.logs[200].length < 600);
  assert.deepEqual(Object.keys(outcome.value as object), ["truncated", "preview"]);
});

const PLANKS: HelperSource = {
  name: "planksFrom",
  code: `async (log, count) => {
  const made = await mc.craft(log.replace(/_log$/, "_planks"), count);
  return made.crafted.count;
}`
};

test("helpers are callable as helpers.<name> and can use mc and other helpers", async () => {
  const h = harness();
  const twice: HelperSource = { name: "twice", code: "async function (n) { return 2 * (await helpers.planksFrom('oak_log', n)); }" };
  const outcome = await h.run(`log(typeof helpers.planksFrom);\nreturn await helpers.twice(4);`, 5000, [PLANKS, twice]);
  assert.deepEqual(outcome, { status: "ok", value: 8, logs: ["function"] });
  assert.deepEqual(h.calls, [{ name: "craft", args: ["oak_planks", 4] }]);
});

test("an error inside a helper names the helper, its line and the calling line", async () => {
  const failing: HelperSource = {
    name: "fancyPickaxe",
    code: `async () => {
  log("in helper");
  await mc.craft("diamond_pickaxe");
}`
  };
  const outcome = await harness().run(`log("start");\nawait helpers.fancyPickaxe();`, 5000, [failing]);
  assert.equal(outcome.status, "error");
  assert.deepEqual(outcome.error, {
    code: "missing_ingredients",
    message: "in helper fancyPickaxe line 3: cannot craft diamond_pickaxe: one craft needs 3 diamond (have 0)",
    data: { item: "diamond_pickaxe" },
    line: 2,
    helper: { name: "fancyPickaxe", line: 3 }
  });

  const typo: HelperSource = { name: "broken", code: "(x) => {\n  return x.nope.deeper;\n}" };
  const thrown = await harness().run(`const a = 1;\nconst b = 2;\nreturn helpers.broken({});`, 5000, [typo]);
  assert.equal(thrown.error?.code, "program_error");
  assert.match(thrown.error?.message ?? "", /^in helper broken line 2: TypeError/);
  assert.equal(thrown.error?.line, 3);
});

test("errors in the program itself keep their own line when helpers are loaded", async () => {
  const outcome = await harness().run(`await helpers.planksFrom("oak_log", 4);\nawait mc.craft("diamond_pickaxe");`, 5000, [PLANKS]);
  assert.equal(outcome.error?.line, 2);
  assert.equal(outcome.error?.helper, undefined);
  assert.doesNotMatch(outcome.error?.message ?? "", /in helper/);
});

test("helpers are frozen, and a helper that does not load is left out with a log line", async () => {
  const bad: HelperSource = { name: "bad", code: "async () => { return 1" };
  const outcome = await harness().run(`helpers.extra = () => 1;\nreturn [typeof helpers.extra, typeof helpers.bad, typeof helpers.planksFrom];`, 5000, [bad, PLANKS]);
  assert.deepEqual(outcome.value, ["undefined", "undefined", "function"]);
  assert.match(outcome.logs[0], /^helper bad was not loaded: /);
  // Without helpers the global exists and is empty.
  assert.deepEqual((await harness().run(`return Object.keys(helpers);`)).value, []);
});

test("checkHelper accepts function expressions only and does not run them", () => {
  assert.equal(checkHelper(PLANKS), null);
  assert.equal(checkHelper({ name: "decl", code: "async function decl(a) { return a; }" }), null);
  assert.match(checkHelper({ name: "x", code: "async () => {" }) ?? "", /^SyntaxError/);
  assert.match(checkHelper({ name: "x", code: "42" }) ?? "", /not a function expression/);
  assert.match(checkHelper({ name: "two words", code: "() => 1" }) ?? "", /not a valid helper name/);
  // The body is not executed while checking.
  assert.equal(checkHelper({ name: "loop", code: "() => { while (true) {} }" }), null);
  assert.match(checkHelper({ name: "x", code: "(() => { while (true) {} })()" }) ?? "", /timed out|Script execution/);
});

test("locateError: the innermost program or helper frame decides", () => {
  assert.deepEqual(locateError("Error\n    at decode (bootstrap.js:4:21)\n    at async program.js:7:3"), { line: 7 });
  assert.deepEqual(locateError("Error\n    at decode (bootstrap.js:4:21)\n    at async a (helper:a.js:2:5)\n    at async program.js:9:1"), {
    helper: { name: "a", line: 2 },
    line: 9
  });
  assert.deepEqual(locateError("no frames here"), {});
});

test("llm4: a call the program did not wait for is named in its result, and stops with it", async () => {
  const h = harness();
  // Gemma's way (llm4's z1 run): main() started, not awaited; the program returns at once.
  const outcome = await h.run(`async function main() { await mc.wait(30); log("after the end"); await mc.craft("stick"); }\nmain();\nreturn "done";`);
  assert.equal(outcome.status, "ok");
  assert.equal(outcome.value, "done");
  assert.deepEqual(outcome.logs, ["mc.wait was still running when the program ended (not awaited): it was stopped with the program. Await every mc call, and a function that makes them (await main(), not main())."]);
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.deepEqual(h.calls, [], "the code let go of went no further: no craft");
  assert.equal(outcome.logs.length, 1, "nor did it write into the result");
});

/** Runs `body` in a child process (node:test's own listener counts every unhandled rejection as a failure); its status and output. */
function inChild(body: string): { status: number | null; out: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mc-program-child-"));
  const script = path.join(dir, "child.ts");
  fs.writeFileSync(
    script,
    `const { executeProgram } = require(${JSON.stringify(path.join(__dirname, "program"))});
const { ActionError } = require(${JSON.stringify(path.join(__dirname, "errors"))});
const controller = new AbortController();
const api = {
  goTo: (target: unknown) => new Promise((_, reject) => setTimeout(() => reject(new ActionError("invalid_argument", "goTo target must be {x, y, z} with finite numbers, got " + JSON.stringify(target))), 20)),
  wait: (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
};
const run = (code: string) => executeProgram(code, api, { timeoutMs: 5000, controller, interruptReason: () => null });
(async () => {
${body}
})();
`
  );
  const child = spawnSync(process.execPath, ["--import", "tsx", script], { cwd: path.join(__dirname, "..", ".."), encoding: "utf8", timeout: 60000 });
  return { status: child.status, out: `${child.stdout}${child.stderr}` };
}

test("llm4: a call a program let go of that fails does not end the agent's process; any other unhandled rejection still does", () => {
  const child = inChild(`
  // The z1 crash: main() not awaited, its goTo refused after the program returned.
  const gone = await run("async function main() { await mc.goTo(3473, 41, 15026); }\\nmain();");
  // A goTo not awaited that fails while the program still runs: its error goes into the log.
  const running = await run("mc.goTo(1, 2, 3);\\nawait mc.wait(100);\\nreturn 'went on';");
  // And main() not awaited failing while the program waits for something else.
  const inMain = await run("async function main() { await mc.goTo(4, 5, 6); }\\nmain();\\nawait mc.wait(100);\\nreturn 'went on';");
  await new Promise((resolve) => setTimeout(resolve, 200));
  console.log("RESULT " + JSON.stringify({ gone, running, inMain }));
`);
  assert.equal(child.status, 0, child.out);
  const { gone, running, inMain } = JSON.parse(/RESULT (.*)/.exec(child.out)?.[1] ?? "null") as Record<string, ProgramOutcome>;
  assert.equal(gone.status, "ok");
  assert.match(gone.logs.join("\n"), /mc\.goTo was still running when the program ended \(not awaited\)/);
  assert.deepEqual([running.status, running.value], ["ok", "went on"]);
  assert.deepEqual(running.logs, ["a call not awaited failed: ActionError: goTo target must be {x, y, z} with finite numbers, got 1"]);
  assert.deepEqual([inMain.status, inMain.value, inMain.logs], ["ok", "went on", ["a call not awaited failed: ActionError: goTo target must be {x, y, z} with finite numbers, got 4"]]);

  const other = inChild(`
  await run("return 1;");
  Promise.reject(new Error("not a program's"));
  await new Promise((resolve) => setTimeout(resolve, 200));
  console.log("still alive");
`);
  assert.notEqual(other.status, 0, other.out);
  assert.match(other.out, /not a program's/);
  assert.doesNotMatch(other.out, /still alive/);
});
