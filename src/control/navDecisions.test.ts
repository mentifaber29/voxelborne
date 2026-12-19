// nav1: the navigator's decisions as the dashboard reads them from the trace records (brain_navigate,
// brain_navigate_images, the search's fortress_search line), the records as z9p-s4 and z9t-s7 wrote them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { DECISIONS_KEPT, IMAGES_KEPT, NavDecisions, chosenOption, optionLabel, pngOf, positionOf } from "./navDecisions";

/** A tiny PNG (its signature and a few bytes): the reader checks the signature only. */
const fakePng = (tag: number): Buffer => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from([tag, 1, 2, 3])]);

const STATE = "Decision: dead end. The bot stands at -2134,41,289 (its feet's y 40) in the Nether, 12 s into this search call (548 s left), 48 blocks walked in it, on leg 1 heading north.";
const OPTIONS = [
  "A: open floor 68 off south-east (bearing 140), y 51 (11 below your feet), about 192 square blocks of it seen",
  "B: open floor 15 off south (bearing 161), y 65 (3 above your feet), about 1296 square blocks of it seen"
];

/** A decision's two records as the navigator writes them. */
function navigateRecords(n: number, o: { why?: string; state?: string; options?: string[]; choice?: string; images?: number } = {}) {
  const count = o.images ?? 2;
  const names = Array.from({ length: count }, (_, i) => (i === count - 1 ? "the sketch (north up, 160 blocks across)" : `the view ${["north", "east", "south", "west"][i]}`));
  return {
    navigate: {
      turn: 140 + n,
      why: o.why ?? "dead end",
      n,
      ms: 9173,
      usage: { inputTokens: 1638, cachedInputTokens: 0, outputTokens: 243 },
      images: names.map((what, i) => ({ what, renderMs: 10 + i, bytes: fakePng(n).length })),
      options: o.options ?? OPTIONS,
      defaultChoice: "north-west (on through the rock)",
      state: o.state ?? STATE,
      answer: { choice: o.choice ?? "B", how: "walk", reason: "B leads to a broad open floor at fortress height." },
      taskId: "20261124T140333-dcc316"
    },
    images: { turn: 140 + n, n, images: names.map((what, i) => ({ what, pngBase64: fakePng(n * 10 + i).toString("base64") })), taskId: "20261124T140333-dcc316" }
  };
}

test("the small readers: the place from the state text, an option's label, the chosen option, a PNG", () => {
  assert.deepEqual(positionOf(STATE), { x: -2134, y: 41, z: 289 });
  assert.equal(positionOf("no place here"), null);
  assert.equal(optionLabel(OPTIONS[1]), "B");
  assert.equal(optionLabel("pie: the pie chart's lead, 120 off east"), "pie");
  assert.equal(optionLabel("no label here"), null);
  assert.equal(chosenOption("b", OPTIONS), "B", "the label, case aside, as the search reads it");
  assert.equal(chosenOption("south", OPTIONS), null, "a compass direction names no option");
  assert.equal(chosenOption(null, OPTIONS), null);
  assert.ok(pngOf(fakePng(1).toString("base64")));
  assert.equal(pngOf(Buffer.from("not a png at all").toString("base64")), null);
  assert.equal(pngOf("[a PNG of 13,652 base64 characters]"), null);
});

test("a decision from brain_navigate, its images from the record after it, the search's line on it", () => {
  const nav = new NavDecisions(() => 1_000);
  const r = navigateRecords(2);
  const made = nav.take("Alex", "brain_navigate", r.navigate);
  assert.ok(made);
  assert.equal(made.id, 1);
  assert.equal(made.agent, "Alex");
  assert.equal(made.why, "dead end");
  assert.equal(made.n, 2);
  assert.equal(made.at, 1_000);
  assert.deepEqual(made.position, { x: -2134, y: 41, z: 289 });
  assert.deepEqual(made.answer, { choice: "B", how: "walk", reason: "B leads to a broad open floor at fortress height." });
  assert.equal(made.chosenOption, "B");
  assert.equal(made.defaultChoice, "north-west (on through the rock)");
  assert.deepEqual(made.usage, { inputTokens: 1638, cachedInputTokens: 0, outputTokens: 243 });
  assert.deepEqual(made.images.map((im) => [im.what, im.kept]), [["the view north", false], ["the sketch (north up, 160 blocks across)", false]]);
  assert.equal(nav.image("Alex", 1, 0), null, "no image before its record");

  const pictured = nav.take("Alex", "brain_navigate_images", r.images);
  assert.ok(pictured);
  assert.equal(pictured.id, 1, "the same decision, changed");
  assert.deepEqual(pictured.images.map((im) => im.kept), [true, true]);
  assert.deepEqual(nav.image("Alex", 1, 1), fakePng(21));
  assert.equal(nav.image("Alex", 1, 2), null);
  assert.equal(nav.image("Sam", 1, 0), null, "another agent's decision is not this one");

  // The search's own line on it; its copy at the call's end finds it taken.
  const line = "decision (dead end) at -2134,41,289: A B, 2 images (129 ms to render); the model: B (walk): B leads to a broad open floor at fortress height.; 9173 ms, 1638 tokens in, 243 out";
  assert.equal(nav.take("Alex", "fortress_search", { line: "round at -2134,41,289: 136 floors in sight" }), null);
  assert.equal(nav.take("Alex", "fortress_search", { line: line.replace("dead end", "leg end") }), null, "another why: not this decision's");
  assert.equal(nav.take("Alex", "fortress_search", { line: line.replace("-2134,41,289", "-2151,32,325") }), null, "another place: not this decision's");
  assert.equal(nav.take("Alex", "fortress_search", { line })?.searchLine, line);
  assert.equal(nav.take("Alex", "fortress_search", { line }), null, "the copy at the call's end");
  assert.equal(nav.take("Alex", "brain_llm", { turn: 3 }), null, "other records are none of its business");
  assert.deepEqual(nav.all().map((d) => d.id), [1]);
});

test("a failed call: the error, no images; the next decision's images go to the next decision", () => {
  const nav = new NavDecisions();
  const failed = nav.take("Alex", "brain_navigate", { turn: 150, why: "leg end", n: 10, ms: 30_000, error: "OpenAI request failed: no status Request was aborted." });
  assert.ok(failed);
  assert.equal(failed.answer, null);
  assert.equal(failed.chosenOption, null);
  assert.match(failed.error ?? "", /aborted/);
  assert.deepEqual(failed.images, []);
  const r = navigateRecords(11, { choice: "north", images: 2 });
  nav.take("Alex", "brain_navigate", r.navigate);
  nav.take("Alex", "brain_navigate_images", r.images);
  const [first, second] = nav.of("Alex");
  assert.deepEqual(first.images, []);
  assert.equal(second.chosenOption, null, "a compass direction");
  assert.deepEqual(second.images.map((im) => im.kept), [true, true]);
});

test("the navigator's n starts again with a new brain loop: images go to the latest decision of that n", () => {
  const nav = new NavDecisions();
  for (const n of [1, 2, 1]) {
    const r = navigateRecords(n);
    nav.take("Alex", "brain_navigate", r.navigate);
    nav.take("Alex", "brain_navigate_images", r.images);
  }
  assert.deepEqual(nav.of("Alex").map((d) => [d.id, d.n, d.images.every((im) => im.kept)]), [[1, 1, true], [2, 2, true], [3, 1, true]]);
  // An images record of an n with no decision waiting is dropped, not put on an older decision.
  assert.equal(nav.take("Alex", "brain_navigate_images", navigateRecords(7).images), null);
});

test("an images record that names its own images (a record without them in brain_navigate): its names", () => {
  const nav = new NavDecisions();
  const r = navigateRecords(1, { images: 5, why: "start" });
  nav.take("Alex", "brain_navigate", { ...r.navigate, images: undefined });
  const pictured = nav.take("Alex", "brain_navigate_images", r.images);
  assert.deepEqual(pictured?.images.map((im) => im.what), ["the view north", "the view east", "the view south", "the view west", "the sketch (north up, 160 blocks across)"]);
  assert.ok(pictured?.images.every((im) => im.kept && im.bytes === fakePng(1).length));
});

test("only the latest decisions keep their images, only so many decisions are kept", () => {
  const nav = new NavDecisions();
  const total = DECISIONS_KEPT + 5;
  for (let n = 1; n <= total; n++) {
    const r = navigateRecords(n);
    nav.take("Alex", "brain_navigate", r.navigate);
    nav.take("Alex", "brain_navigate_images", r.images);
  }
  const kept = nav.of("Alex");
  assert.equal(kept.length, DECISIONS_KEPT);
  assert.equal(kept[0].n, 6, "the oldest dropped");
  const withImages = kept.filter((d) => d.images.some((im) => im.kept));
  assert.equal(withImages.length, IMAGES_KEPT);
  assert.equal(withImages[0].n, total - IMAGES_KEPT + 1);
  assert.equal(nav.image("Alex", total - IMAGES_KEPT, 0), null, "an older decision's image is let go");
  assert.ok(nav.image("Alex", total, 0));
});
