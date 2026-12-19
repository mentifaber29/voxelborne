import assert from "node:assert/strict";
import { test } from "node:test";
import type { BodyEvent, NewBodyEvent } from "../body/events";
import { isOwnDeathLine, matchDeaths } from "./deaths";

const at = (t: number, event: NewBodyEvent): BodyEvent => ({ t, ...event }) as BodyEvent;
const say = (t: number, message: string): BodyEvent => at(t, { type: "chat", message, source: "system" });
const die = (t: number, x = 0): BodyEvent => at(t, { type: "death", position: { x, y: 12, z: 0 }, dimension: "overworld", carried: {} });

test("the bot's death line is found whether it comes just before the death event, as in the game, or after it", () => {
  // k4 run 1 of 5a: "EvalBot drowned" at t 283019, the death event at 283020.
  assert.deepEqual(matchDeaths([say(283019, "EvalBot drowned"), die(283020)], "EvalBot").deaths, [{ position: { x: 0, y: 12, z: 0 }, dimension: "overworld", message: "EvalBot drowned" }]);
  // w4 of the review: both in the same millisecond, the line first.
  assert.equal(matchDeaths([say(261047, "EvalBot was slain by Zombie"), die(261047)], "EvalBot").deaths[0].message, "EvalBot was slain by Zombie");
  assert.equal(matchDeaths([die(1000), say(1400, "EvalBot fell from a high place")], "EvalBot").deaths[0].message, "EvalBot fell from a high place");
  // Too far apart, or nobody's name known: no message.
  assert.equal(matchDeaths([say(1000, "EvalBot drowned"), die(9000)], "EvalBot").deaths[0].message, undefined);
  assert.equal(matchDeaths([say(1000, "EvalBot drowned"), die(1001)], undefined).deaths[0].message, undefined);
});

test("a line is used for one death only, the nearest one", () => {
  const { deaths, unused } = matchDeaths([say(1000, "EvalBot drowned"), die(1001, 1), die(1800, 2), say(1799, "EvalBot was slain by Zombie")], "EvalBot");
  assert.deepEqual(deaths.map((d) => [d.position.x, d.message]), [
    [1, "EvalBot drowned"],
    [2, "EvalBot was slain by Zombie"]
  ]);
  assert.deepEqual(unused, []);
  // Two deaths, one line: the second death gets none.
  assert.deepEqual(matchDeaths([say(1000, "EvalBot drowned"), die(1001, 1), die(1500, 2)], "EvalBot").deaths.map((d) => d.message), ["EvalBot drowned", undefined]);
  // A line from the batch before still counts.
  const before = matchDeaths([say(5000, "EvalBot blew up")], "EvalBot");
  assert.deepEqual(before.deaths, []);
  assert.equal(matchDeaths([die(5002)], "EvalBot", before.unused).deaths[0].message, "EvalBot blew up");
});

test("lines that start with the bot's name but are no death message are not taken", () => {
  const line = (message: string): BodyEvent => say(1000, message);
  for (const message of [
    "EvalBot has made the advancement [Stone Age]",
    "EvalBot has reached the goal [Sky's the Limit]",
    "EvalBot has completed the challenge [Monsters Hunted]",
    "EvalBot joined the game",
    "EvalBot left the game",
    "EvalBot (formerly known as OldBot) joined the game",
    "EvalBotty drowned",
    "<EvalBot> I drowned"
  ]) {
    assert.equal(isOwnDeathLine(line(message), "EvalBot"), false, message);
  }
  assert.equal(isOwnDeathLine(at(1000, { type: "chat", message: "EvalBot drowned", source: "chat" }), "EvalBot"), false, "player chat is not the server");
  assert.equal(isOwnDeathLine(line("EvalBot was doomed to fall by Ender Dragon"), "EvalBot"), true);
  // The advancement right before the death does not become its message.
  assert.equal(matchDeaths([say(999, "EvalBot drowned"), say(1000, "EvalBot has made the advancement [Stone Age]"), die(1001)], "EvalBot").deaths[0].message, "EvalBot drowned");
  assert.equal(matchDeaths([say(1000, "EvalBot has made the advancement [Stone Age]"), die(1001)], "EvalBot").deaths[0].message, undefined);
});
