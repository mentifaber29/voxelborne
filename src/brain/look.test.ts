// The look tool (phase 5g): its rate, its limit per task, and its images on the way to the model.
import assert from "node:assert/strict";
import { test } from "node:test";
import { LOOKS_PER_TASK, LOOK_EVERY_MS, look, type Looker, type LookState } from "./look";
import { toInput } from "./llm/openaiClient";

const looker: Looker = { view: (yaw) => ({ png: Buffer.from(`png ${yaw === null ? "ahead" : yaw.toFixed(2)}`), ms: 5 }) };

test("look: four views round, then not again within a minute, and no more than the limit per task", async () => {
  const state: LookState = { last: 0, count: 0 };
  const t0 = 1_000_000;
  const round = await look(looker, { direction: "around", pitch: -10 }, state, t0);
  assert.equal(round.views, 4);
  assert.equal(round.images?.length, 4);
  assert.match(round.output, /north .* east .* south .* west/);
  const tooSoon = await look(looker, { direction: "ahead", pitch: 0 }, state, t0 + 1000);
  assert.equal(tooSoon.views, 0);
  assert.match(tooSoon.output, /look again in 59 s/);
  let t = t0;
  for (let i = 1; i < LOOKS_PER_TASK; i++) {
    t += LOOK_EVERY_MS;
    assert.equal((await look(looker, { direction: "ahead", pitch: 0 }, state, t)).views, 1);
  }
  const over = await look(looker, { direction: "north", pitch: 0 }, state, t + LOOK_EVERY_MS);
  assert.equal(over.views, 0);
  assert.match(over.output, /limit of 10 per task/);
  assert.match((await look(looker, { direction: "up" }, { last: 0, count: 0 }, t0)).output, /needs direction/);
});

test("a tool result with images goes to the Responses API as text and input_image parts", () => {
  const input = toInput([{ type: "tool_result", callId: "c1", output: "The view: north", images: [{ pngBase64: "AAAA", detail: "low" }] }]);
  assert.deepEqual(input, [
    {
      type: "function_call_output",
      call_id: "c1",
      output: [
        { type: "input_text", text: "The view: north" },
        { type: "input_image", image_url: "data:image/png;base64,AAAA", detail: "low" }
      ]
    }
  ]);
  assert.deepEqual(toInput([{ type: "tool_result", callId: "c2", output: "ok" }]), [{ type: "function_call_output", call_id: "c2", output: "ok" }]);
});
