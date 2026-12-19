// rt10 (docs/phases/rt10.md), the owner's word of 2026-12-13: the instructions' sentence on knowledge packs says what
// happens since rt2. It said the digest "marks the ones that fit your task"; with a step router a first context marks
// none by the task's words, and a step's packs end the tool result that began the step (src/brain/stepRouter.ts).
// The sentence is 12 characters longer than the old one: the team prompt stays under its bound (apiReference.test.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { SYSTEM_PROMPT } from "./prompt";
import { stepLine } from "./stepRouter";

test("the instructions say where a step's packs are named, and the note they speak of is the step router's", () => {
  const line = SYSTEM_PROMPT.split("\n").find((l) => l.startsWith("- Knowledge packs hold the facts"));
  assert.ok(line, "the sentence on packs");
  assert.match(line, /The digest lists them; when a plan step begins, the result names its packs\. Read a pack with recall and its name before you plan or work on that part\.$/);
  assert.doesNotMatch(SYSTEM_PROMPT, /marks the ones that fit your task/, "the sentence of before rt2");
  // What "the result names" is: the note that ends the result which began the step.
  const note = stepLine("Cast the portal", ["nether", "obsidian"]);
  assert.match(note ?? "", /For the step you are on now \("Cast the portal"\)/);
  assert.match(note ?? "", /recall/);
  assert.equal(stepLine("Cast the portal", []), null, "every pack of the step read already: nothing is said");
});
