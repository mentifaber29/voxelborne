// The model choosing the fortress search's way (5v, navigator.ts): the rate and the count of its
// decisions, the request it sends (the text, the images with the user's message), the answer read,
// the budget counted, a failure left to the search's own rule.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readChoice, type DecisionRequest } from "../body/searchChoice";
import { FakeLlmClient, callTool } from "./llm/fakeClient";
import { toInput } from "./llm/openaiClient";
import { searchViewsAllowed } from "./brainBody";
import { Brain } from "./loop";
import { fakeBody } from "./testing/fakeBody";
import { DECISIONS_AT_ONCE, DECISIONS_PER_HOUR, DECISION_EVERY_MS, IMAGES_AT_ONCE, IMAGES_PER_HOUR, LATER_IMAGES, ModelNavigator, decisionText, navigatorSystem, parseAnswer, viewKnowHow } from "./navigator";

const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
const request = (images: number): DecisionRequest => ({
  why: "dead end",
  state: "Decision: dead end. The bot stands at 1,64,2.",
  options: [{ label: "A", kind: "area", text: "A: open floor 40 off east", heading: 2, bearing: 90, target: { x: 41, y: 64, z: 2 } }],
  defaultChoice: "A",
  images: Array.from({ length: images }, (_, i) => ({ what: i === images - 1 ? "the sketch" : `the view ${i}`, png, ms: 300 }))
});

test("the rate and the count: the start always, later one a 20 s at most, 16 and 48 at once", () => {
  let now = 1_000_000;
  const counted: number[] = [];
  const nav = new ModelNavigator({ llm: new FakeLlmClient([]), signal: new AbortController().signal, count: (_u, images) => counted.push(images), trace: () => undefined, system: "s", now: () => now });
  assert.equal(nav.allowance("start"), 5, "four views and the sketch at the start");
  assert.equal(nav.allowance("dead end"), 2, "the view ahead and the sketch later");
  (nav as unknown as { last: number }).last = now;
  assert.equal(nav.allowance("leg end"), 0, "not within 20 s of the last");
  assert.equal(nav.allowance("start"), 5, "a start is always asked");
  now += DECISION_EVERY_MS;
  assert.equal(nav.allowance("leg end"), 2);
  (nav as unknown as { decisionsLeft: number }).decisionsLeft = 0.5;
  assert.equal(nav.allowance("start"), 0, "the decisions held used up");
  (nav as unknown as { decisionsLeft: number; imagesLeft: number }).decisionsLeft = DECISIONS_AT_ONCE;
  (nav as unknown as { imagesLeft: number }).imagesLeft = 1;
  assert.equal(nav.allowance("start"), 1, "the images left");
  const stop = new AbortController();
  stop.abort();
  const stopped = new ModelNavigator({ llm: new FakeLlmClient([]), signal: stop.signal, count: () => undefined, trace: () => undefined, system: "s" });
  assert.equal(stopped.allowance("start"), 0, "none once the run stopped");
});

test("9a: the budget by time: a search of hours gets 60 decisions and 150 images an hour after the 16 and 48 at once, never more held than those", async () => {
  let now = 5_000_000;
  const nav = new ModelNavigator({
    llm: new FakeLlmClient(Array.from({ length: 400 }, () => callTool("choose", { choice: "A", how: "walk", reason: "r" }))),
    signal: new AbortController().signal,
    count: () => undefined,
    trace: () => undefined,
    system: "s",
    now: () => now
  });
  // Three hours of a search with a decision point every 20 s: the decisions taken in each hour.
  const perHour: number[] = [];
  for (let hour = 0; hour < 3; hour++) {
    let taken = 0;
    for (let t = 0; t < 3_600_000; t += DECISION_EVERY_MS) {
      const n = nav.allowance("leg end");
      if (n > 0) {
        await nav.choose(request(n), new AbortController().signal);
        taken += 1;
      }
      now += DECISION_EVERY_MS;
    }
    perHour.push(taken);
  }
  // The first hour: the 16 at once and the hour's refill (the images, 2 each, bind: 48 + 150 = 198, 99 decisions at
  // most; the decisions bind first: 16 + 60 = 76). Later hours: the refill alone.
  assert.ok(perHour[0] >= DECISIONS_PER_HOUR + DECISIONS_AT_ONCE - 2 && perHour[0] <= DECISIONS_PER_HOUR + DECISIONS_AT_ONCE, `first hour ${perHour[0]}`);
  for (const n of perHour.slice(1)) assert.ok(n >= DECISIONS_PER_HOUR - 2 && n <= Math.min(DECISIONS_PER_HOUR, IMAGES_PER_HOUR / LATER_IMAGES) + 1, `a later hour ${n}`);
  // A pause of hours fills it up to what it holds at once, not more.
  now += 5 * 3_600_000;
  let burst = 0;
  while (nav.allowance("start", now) > 0 && burst < 100) {
    await nav.choose(request(nav.allowance("start", now)), new AbortController().signal);
    burst += 1;
  }
  assert.ok(burst <= DECISIONS_AT_ONCE && burst >= Math.floor(IMAGES_AT_ONCE / 5), `the burst after a pause: ${burst}`);
});

test("a decision: the text and images in one user message, the tool's answer read, the call and its images counted, traced", async () => {
  const llm = new FakeLlmClient([callTool("choose", { choice: "A", how: "bridge", reason: "the far side of the lava lake is open" }, { usage: { inputTokens: 2400, outputTokens: 120 } })]);
  const counts: Array<{ input: number; images: number }> = [];
  const traces: string[] = [];
  const nav = new ModelNavigator({ llm, signal: new AbortController().signal, count: (u, images) => counts.push({ input: u.inputTokens, images }), trace: (type) => traces.push(type), system: "know-how" });
  const outcome = await nav.choose(request(3), new AbortController().signal);
  assert.deepEqual(outcome.answer, { choice: "A", how: "bridge", reason: "the far side of the lava lake is open" });
  assert.equal(outcome.inputTokens, 2400);
  assert.deepEqual(counts, [{ input: 2400, images: 3 }]);
  assert.deepEqual(traces, ["brain_navigate", "brain_navigate_images"]);
  const sent = llm.requests[0];
  assert.equal(sent.system, "know-how");
  assert.deepEqual(sent.tools.map((t) => t.name), ["choose"]);
  const user = sent.items[0];
  assert.equal(user.type, "user");
  assert.equal(user.type === "user" ? user.images?.length : 0, 3);
  assert.match(user.type === "user" ? user.text : "", /A: open floor 40 off east[\s\S]*Images: 1 the view 0; 2 the view 1; 3 the sketch/);
  assert.deepEqual(nav.used(), { decisions: 1, images: 3 });
  // As the OpenAI client sends it: the text, then each image at detail low.
  const input = toInput(sent.items) as unknown as Array<{ content: Array<{ type: string; detail?: string }> }>;
  assert.deepEqual(input[0].content.map((c) => c.type), ["input_text", "input_image", "input_image", "input_image"]);
  assert.equal(input[0].content[1].detail, "low");
});

test("no answer: a failed call or no choose call goes to the search's rule, a failed call's images not counted", async () => {
  const llm = new FakeLlmClient([() => Promise.reject(new Error("network")), { text: "I think east." }]);
  const counts: number[] = [];
  const nav = new ModelNavigator({ llm, signal: new AbortController().signal, count: (_u, images) => counts.push(images), trace: () => undefined, system: "s" });
  const failed = await nav.choose(request(2), new AbortController().signal);
  assert.equal(failed.answer, null);
  assert.match(failed.error ?? "", /network/);
  assert.deepEqual(nav.used(), { decisions: 1, images: 0 });
  const talked = await nav.choose(request(2), new AbortController().signal);
  assert.equal(talked.answer, null);
  assert.deepEqual(counts, [2], "an answer without the tool still cost its call");
  assert.equal(parseAnswer('{"choice":" north ","how":"fly","reason":1}')?.how, "walk");
  assert.equal(parseAnswer("not json"), null);
});

test("the know-how is the nether pack's bullet on reading the views", () => {
  assert.equal(viewKnowHow("- a\n- Reading the views (5v): x y\n- b"), "Reading the views (5v): x y");
  const system = navigatorSystem();
  assert.match(system, /choose where a Minecraft bot goes next/);
  assert.match(system, /Reading the views/, "the shipped pack has the bullet");
  assert.match(decisionText(request(0)), /No images this time/);
});

test("9a: the switch: in the vanilla profile the search's navigator is on without the look tool (images=on), off by MC_SEARCH_NAVIGATOR=off", () => {
  assert.equal(searchViewsAllowed({ mode: "vanilla" }, {}), true, "the z1 profile: vanilla, no images=on");
  assert.equal(searchViewsAllowed({ mode: "vanilla" }, { MC_SEARCH_NAVIGATOR: "off" }), false);
  assert.equal(searchViewsAllowed({ mode: "open" }, {}), false, "the open profile sees through walls: the search asks no one");
  const navigatorOf = (body: ReturnType<typeof fakeBody>): unknown => (new Brain({ llm: new FakeLlmClient([]), body, goal: "g" }) as unknown as { navigator: unknown }).navigator;
  const body = fakeBody();
  assert.equal(navigatorOf(body), null, "no looker, no searchViews: none (as before)");
  assert.ok(navigatorOf({ ...body, searchViews: () => true }) instanceof ModelNavigator, "searchViews: the model's");
  assert.equal(navigatorOf({ ...body, searchViews: () => false }), null);
  // The look tool stays the images=on profile's alone.
  const brain = new Brain({ llm: new FakeLlmClient([]), body: { ...body, searchViews: () => true }, goal: "g" }) as unknown as { tools: Array<{ name: string }> };
  assert.ok(!brain.tools.some((t) => t.name === "look"), "no look tool without images=on");
});

test("9a: the compass ways the model may name: only those not searched yet (and the leg's), listed in the text; another reads as nothing", () => {
  const ways = ["east", "south-east", "north"];
  const text = decisionText({ ...request(0), ways });
  assert.match(text, /- or a compass direction not searched yet: east, south-east, north \(the other ways lead over ground searched before\): on that way\./);
  assert.doesNotMatch(text, /north-west\)/);
  const opts = request(0).options;
  assert.deepEqual(readChoice({ choice: "South-East", how: "walk", reason: "" }, opts, ways), { heading: 3 });
  assert.equal(readChoice({ choice: "west", how: "walk", reason: "backtrack to the last open place" }, opts, ways), null, "back over searched ground: the rule decides");
  assert.deepEqual(readChoice({ choice: "A", how: "walk", reason: "" }, opts, ways), { option: opts[0] }, "the options as before");
  assert.deepEqual(readChoice({ choice: "west", how: "walk", reason: "" }, opts), { heading: 6 }, "without ways, any way (as before 9a)");
});
