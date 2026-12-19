// rt9 (docs/phases/rt9.md), the owner's word of 2026-12-13: the two short calls about a chat line (rt6: is a public
// line spoken to the whole team; rt7: did an answer only promise an action) are asked in an eval run too, as
// npm run agent asks them. The word lists are the net everywhere; BRAIN_ROUTER=rules gives a run of before.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CHAT_RULINGS_ENV, chatRulingsOn } from "../brain/router";
import { chatRulingsOf } from "./agents/brainAgent";

test("the two chat rulings follow the router's switch; BRAIN_CHAT_RULINGS=words is the measurement's knob", () => {
  assert.equal(chatRulingsOn({}, "model"), true, "npm run agent and an eval run with nothing set");
  assert.equal(chatRulingsOn({}, "rules"), false, "a caller whose default is the rules");
  assert.equal(chatRulingsOn({ BRAIN_ROUTER: "rules" }, "model"), false, "by hand: the words, as before rt6");
  assert.equal(chatRulingsOn({ BRAIN_ROUTER: "model" }, "rules"), true);
  assert.equal(CHAT_RULINGS_ENV, "BRAIN_CHAT_RULINGS");
  assert.equal(chatRulingsOn({ BRAIN_CHAT_RULINGS: "words" }, "model"), false, "the router stays, these two are the words'");
  assert.equal(chatRulingsOn({ BRAIN_CHAT_RULINGS: " Model " }, "model"), true);
  assert.throws(() => chatRulingsOn({ BRAIN_CHAT_RULINGS: "off" }, "model"), /BRAIN_CHAT_RULINGS must be model or words/);
  assert.throws(() => chatRulingsOn({ BRAIN_ROUTER: "off" }, "model"), /BRAIN_ROUTER must be model or rules/);
});

test("an eval run's agents have both rulings unless BRAIN_ROUTER=rules; with no small model named, on the task's own", () => {
  assert.deepEqual(chatRulingsOf({}, "Bot", {}), { teamRulings: true, judgePromises: true }, "no voice client: the agent's own model is asked");
  assert.deepEqual(chatRulingsOf({}, "Bot", { BRAIN_ROUTER: "model" }), { teamRulings: true, judgePromises: true });
  assert.deepEqual(chatRulingsOf({}, "Bot", { BRAIN_ROUTER: "rules" }), {}, "a run of before: the words");
  assert.deepEqual(chatRulingsOf({}, "Bot", { BRAIN_CHAT_RULINGS: "words" }), {});
});
